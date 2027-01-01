/**
 * `gkm migrate`, `gkm seed` and `gkm migration` — applying a construct's
 * migrations, running its seeds, and writing its next migration.
 *
 * Both work on a stage this machine reconciles: its containers up, its roles
 * provisioned, its owner URLs resolved. A deployed stage is migrated by the
 * deploy that ships it, which is the one thing that can reach its database.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EnvironmentParser } from '@geekmidas/envkit';
import {
	type ConstructManifest,
	canonicalId,
	type MigrationTarget,
	migrationTargets,
} from '@geekmidas/manifest';
import {
	type ServiceRegisterOptions,
	serviceContext,
} from '@geekmidas/services';
import { loadWorkspaceConfig } from '../config';
import { loadSecretsForApp } from '../credentials';
import { GkmError } from '../errors';
import { stageProviders } from '../providers/resolution.js';
import { type ConstructSource, discover } from '../reconcile/discover';
import { stageEnv } from '../reconcile/env.js';
import {
	backendsOf,
	constructGlobs,
	reconcileWorkspace,
} from '../reconcile/workspace.js';
import { secretsStoreFor } from '../secrets/store.js';
import { runStage, TEST_STAGE } from '../workspace/stages';
import type { NormalizedWorkspace } from '../workspace/types.js';
import {
	type MigrationRun,
	migrateAndSeed,
	migrateDatabases,
	NoSuchMigrationTarget,
	pendingMigrations,
	type SeedRun,
} from './databases';
import { slug, stamp } from './names';

export {
	KyselyNotFound,
	MigrationFailed,
	type MigrationRun,
	MigrationsOutsideFolder,
	migrateAndSeed,
	migrateDatabases,
	NoSuchMigrationTarget,
	type PendingMigrations,
	pendingMigrations,
	SeedFailed,
	type SeedOptions,
	type SeedRun,
	seedDatabases,
	UnknownDatabaseFolder,
	UnknownMigrationFolder,
} from './databases';
export { slug, stamp } from './names';
export {
	DuplicateMigration,
	MigrationHasNoUp,
	SeedHasNoSeed,
} from './provider';
export {
	registerSeedDrivers,
	type SeedBackends,
	SeedDriversUnresolved,
} from './seedDrivers';

const logger = console;

/** `gkm migrate --stage` named a stage only a deploy can reach. */
export class MigrateDeployedStage extends GkmError {
	constructor(
		readonly stage: string,
		readonly local: string,
	) {
		super(
			`'${stage}' is a deployed stage, and its database is migrated by ` +
				`\`gkm deploy --stage ${stage}\`, which is what can reach it. ` +
				`\`gkm migrate\` runs against '${local}' or '${TEST_STAGE}'.`,
		);
		this.name = 'MigrateDeployedStage';
	}
}

/** `gkm migration` for a Kysely database, with no name for the file. */
export class MigrationNeedsName extends GkmError {
	constructor(readonly construct: string) {
		super(
			`Name the migration: \`gkm migration ${construct} add_workouts\`. ` +
				`The name is what the file — and the history — calls it.`,
		);
		this.name = 'MigrationNeedsName';
	}
}

export interface MigrateOptions {
	/** The stage to migrate: the project's local one, or `test`. */
	stage?: string;
	/** One construct, by name. All of them when absent. */
	construct?: string;
}

/** A workspace's stage, reconciled and ready to migrate. */
export interface ReadyStage {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	sources: Record<string, ConstructSource>;
	/**
	 * What the stage's apps are given: its stored secrets — a third party's
	 * key, an admin's email — under every URL it resolved, the owner URLs
	 * among them.
	 */
	env: Record<string, string>;
	/** The stage it is: the local one, or `test`. */
	stage: string;
}

/**
 * Reconcile a stage so it can be migrated: containers up, databases, schemas,
 * roles and grants in place, owner URLs resolved.
 *
 * Migrating assumes the roles exist, and this is what makes that true rather
 * than something a developer has to have run first.
 */
export async function readyStage(
	cwd: string,
	stage?: string,
): Promise<ReadyStage> {
	const { workspace } = await loadWorkspaceConfig(cwd);
	const local = workspace.stages.local;
	const target = stage ?? local;
	if (target !== local && target !== TEST_STAGE) {
		throw new MigrateDeployedStage(target, local);
	}

	const sources: Record<string, ConstructSource> = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		sources,
		providers: stageProviders(workspace, target),
	});

	const reconciled = await reconcileWorkspace(workspace, {
		stage: target,
		manifest,
		start: true,
	});

	// The local stage's store for `test` too, as `gkm test` reads it: one store
	// serves both, and only the resources reconcile names differ.
	const secrets = await loadSecretsForApp(
		await secretsStoreFor(workspace, local),
		local,
	);

	return {
		workspace,
		manifest,
		sources,
		env: stageEnv(secrets, reconciled.env),
		stage: target,
	};
}

/** `gkm migrate [construct]`. */
export async function migrateCommand(
	options: MigrateOptions = {},
): Promise<void> {
	const ready = await readyStage(process.cwd(), options.stage);

	const runs = await migrateDatabases({
		root: ready.workspace.root,
		manifest: ready.manifest,
		sources: ready.sources,
		env: ready.env,
		...(options.construct ? { only: options.construct } : {}),
	});

	if (runs.length === 0) {
		logger.log('🗄️  No database constructs to migrate.');
		return;
	}

	logMigrations(runs);
}

/**
 * `gkm seed [construct]` — migrate, then run the seeds.
 *
 * Always migrates first: a seed is written against the schema its migrations
 * build, and against an older one it fails on a table that is not there yet.
 */
export async function seedCommand(options: MigrateOptions = {}): Promise<void> {
	const ready = await readyStage(process.cwd(), options.stage);

	const { migrations, seeds } = await migrateAndSeed({
		root: ready.workspace.root,
		manifest: ready.manifest,
		sources: ready.sources,
		env: ready.env,
		stage: ready.stage,
		backends: backendsOf(ready.workspace),
		...(options.construct ? { only: options.construct } : {}),
	});

	if (migrations.length === 0) {
		logger.log('🗄️  No database constructs to seed.');
		return;
	}

	logMigrations(migrations);
	logSeeds(seeds);
}

/** One line per construct: up to date, or what was applied. */
export function logMigrations(
	runs: readonly MigrationRun[],
	log: (line: string) => void = logger.log,
): void {
	for (const { target, applied } of runs) {
		if (applied.length === 0) {
			log(`🗄️  ${target.migrations}: up to date`);
			continue;
		}
		log(`🗄️  ${target.migrations}: applied ${applied.length}`);
		for (const name of applied) log(`   ✓ ${name}`);
	}
}

/** One line per construct that has seeds, and each seed it ran. */
export function logSeeds(
	runs: readonly SeedRun[],
	log: (line: string) => void = logger.log,
): void {
	for (const { target, seeded } of runs) {
		if (seeded.length === 0) continue;
		log(`🌱 ${target.seeds}: ran ${seeded.length}`);
		for (const name of seeded) log(`   ✓ ${name}`);
	}
}

/**
 * What `gkm dev` prints: one line per construct whose folder is ahead of its
 * history, and nothing when every folder is applied.
 *
 * Reported, never applied. A migration being written would otherwise run the
 * moment its file is saved, half-finished, against the database the developer
 * is working in.
 */
export async function reportPendingMigrations(
	workspace: NormalizedWorkspace,
	env: Readonly<Record<string, string>>,
): Promise<void> {
	const sources: Record<string, ConstructSource> = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		sources,
	});

	const pending = await pendingMigrations({
		root: workspace.root,
		manifest,
		sources,
		env,
	});

	for (const { target, pending: names } of pending) {
		logger.log(
			`⚠️  ${target.migrations}: ${names.length} pending (${names.join(', ')}) — run gkm migrate`,
		);
	}
}

/**
 * What `gkm dev --migrate` and `gkm dev --seed` do before the apps start:
 * migrate, and with `seed`, run the seeds after — once, at startup, never on a
 * save, for the reason {@link reportPendingMigrations} gives.
 *
 * A failure here is thrown, unlike the report's: the developer asked for the
 * database to be brought up to date, and apps started against one in an
 * unknown state would fail somewhere less obvious.
 */
export async function prepareDevDatabases(
	workspace: NormalizedWorkspace,
	env: Readonly<Record<string, string>>,
	{ seed = false }: { seed?: boolean } = {},
): Promise<void> {
	const sources: Record<string, ConstructSource> = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		sources,
	});
	const options = { root: workspace.root, manifest, sources, env };

	if (!seed) {
		logMigrations(await migrateDatabases(options));
		return;
	}

	const { migrations, seeds } = await migrateAndSeed({
		...options,
		stage: runStage(workspace.stages.local),
		backends: backendsOf(workspace),
	});
	logMigrations(migrations);
	logSeeds(seeds);
}

export interface MigrationOptions {
	/** The construct the migration is for, by name. */
	construct: string;
	/** What the file is called, after its timestamp. */
	name?: string;
	/** The file's timestamp; the current time when absent. */
	now?: Date;
}

/**
 * `gkm migration <construct> [name]` — write the construct's next migration.
 *
 * For a database, an empty `up`/`down` to fill in. For an auth server, what
 * its schema is missing, computed against its tenant once every committed
 * migration has been applied — so the file is only the change, and is
 * reviewed and committed like any other.
 */
export async function migrationCommand(
	options: MigrationOptions,
): Promise<string | undefined> {
	const ready = await readyStage(process.cwd());
	const targets = migrationTargets(ready.manifest);
	const id = canonicalId(options.construct);

	const auth = authConstruct(ready.sources, id);
	if (auth) {
		const target = targets.find((t) => t.id === auth.databaseId);
		if (!target) {
			throw new NoSuchMigrationTarget(auth.databaseId, ids(targets));
		}
		return writeAuthMigration(ready, auth, target, options);
	}

	const target = targets.find((t) => t.id === id);
	if (!target) {
		throw new NoSuchMigrationTarget(options.construct, [
			...ids(targets),
			...authIds(ready.sources),
		]);
	}
	if (!options.name) throw new MigrationNeedsName(options.construct);

	const file = await write(
		ready.workspace.root,
		target,
		`${stamp(options.now)}_${slug(options.name)}.ts`,
		STUB,
	);
	logger.log(`📝 ${file}`);
	return file;
}

/** What an auth construct offers `gkm migration`, duck-typed across copies. */
interface AuthConstruct {
	id: string;
	databaseId: string;
	/** What its migration file is named when `--name` is not given. */
	migrationName?: string;
	pendingMigration(
		options: ServiceRegisterOptions,
	): Promise<string | undefined>;
}

function authConstruct(
	sources: Readonly<Record<string, ConstructSource>>,
	id: string,
): AuthConstruct | undefined {
	const construct = sources[id]?.construct as
		| Partial<AuthConstruct>
		| undefined;
	return construct &&
		typeof construct.pendingMigration === 'function' &&
		typeof construct.databaseId === 'string'
		? (construct as AuthConstruct)
		: undefined;
}

function authIds(sources: Readonly<Record<string, ConstructSource>>): string[] {
	return Object.keys(sources).filter((id) => authConstruct(sources, id));
}

async function writeAuthMigration(
	ready: ReadyStage,
	auth: AuthConstruct,
	target: MigrationTarget,
	options: MigrationOptions,
): Promise<string | undefined> {
	// Against a tenant already at its committed migrations, so the comparison
	// finds only what the files do not yet say.
	await migrateDatabases({
		root: ready.workspace.root,
		manifest: ready.manifest,
		sources: ready.sources,
		env: ready.env,
		only: target.id,
	});

	// Its secret and URL come from the stage's secrets; the tenant's owner URL
	// from the reconcile, which wins.
	const pending = await auth.pendingMigration({
		envParser: new EnvironmentParser(ready.env),
		context: serviceContext,
	});

	if (!pending) {
		logger.log(`✓ ${target.migrations}: ${auth.id} is up to date`);
		return undefined;
	}

	const file = await write(
		ready.workspace.root,
		target,
		`${stamp(options.now)}_${slug(options.name ?? auth.migrationName ?? 'better_auth')}.sql`,
		`${pending.trim()}\n`,
	);
	logger.log(`📝 ${file}`);
	return file;
}

const STUB = `import type { Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  // await db.schema.createTable('…').addColumn(…).execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // await db.schema.dropTable('…').execute();
}
`;

async function write(
	root: string,
	target: MigrationTarget,
	file: string,
	content: string,
): Promise<string> {
	const folder = join(root, target.migrations);
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, file), content, { flag: 'wx' });
	return `${target.migrations}/${file}`;
}

function ids(targets: readonly MigrationTarget[]): string[] {
	return targets.map((target) => target.id);
}

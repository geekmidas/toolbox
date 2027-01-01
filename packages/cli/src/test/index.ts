import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { TestStage } from '@geekmidas/constructs';
import { clientTelemetry } from '../build/index.js';
import { loadWorkspaceConfig } from '../config';
import {
	createCredentialsPreload,
	loadEnvFiles,
	prepareEntryCredentials,
} from '../credentials';
import { sniffAppEnvironment } from '../deploy/sniffer';
import { GkmError } from '../errors';
import { generateOpenApi } from '../openapi';
import { stageProviders } from '../providers/resolution.js';
import { pgClient } from '../reconcile/clients.js';
import { primaryPortKey } from '../reconcile/containers';
import { assertTestCredentials } from '../reconcile/fakes.js';
import type { ReconcileResult } from '../reconcile/index.js';
import { readLocalCredentials } from '../reconcile/localCredentials.js';
import { postgresDatabaseNames } from '../reconcile/provision.js';
import { backendsOf, constructGlobs } from '../reconcile/workspace.js';
import { appKey } from '../workspace/derive.js';
import type { NormalizedWorkspace } from '../workspace/index.js';
import { TEST_STAGE } from '../workspace/stages';
import { writeStageTypes } from '../workspace/stageTypes';
import {
	DEFAULT_FACTORIES_DIR,
	TEST_MANIFEST_ENV,
	writeTestHarness,
} from './harness';
import { TEST_READY_ENV, TEST_READY_FILE, type TestReady } from './ready';
import {
	assertSitePackages,
	DEFAULT_SITES_DIR,
	type ServedSite,
	servedSites,
	withFakeMapsKeys,
	writeServedSites,
} from './sites';
import { dropTestDatabases } from './teardown';

export interface TestOptions {
	/** Stage to load secrets from (default: development) */
	stage?: string;
	/** `--profile`: the AWS profile for the stage's account. */
	profile?: string;
	/** Run tests once without watch mode */
	run?: boolean;
	/** Vitest file shard, as index/total */
	shard?: string;
	/** Enable watch mode */
	watch?: boolean;
	/** Generate coverage report */
	coverage?: boolean;
	/** Open the runner's UI */
	ui?: boolean;
	/**
	 * Run the `.e2e.ts` files instead: every app started on a stage of its own,
	 * with Playwright's runner.
	 */
	e2e?: boolean;
	/** Pattern to filter tests */
	pattern?: string;
	/**
	 * Generate a fresh stage (secrets + encryption key) from the workspace config
	 * when none exists, instead of requiring committed secrets / a shared key.
	 * Intended for CI. Also enabled by the GKM_AUTO_SETUP env var.
	 */
	autoSetup?: boolean;
	/**
	 * Write the test manifest and the harness generated from it, then stop —
	 * no containers started, no suite run. What typechecking a suite needs:
	 * `#test` is generated, so a typecheck that runs before `gkm test` has
	 * nothing to resolve it to without this.
	 */
	prepare?: boolean;
	/**
	 * Everything the suite needs, then stop: the stage reconciled, its
	 * databases migrated, the harness and credentials written. What the Vitest
	 * global setup (`@geekmidas/cli/vitest`) runs, so a suite started by plain
	 * `vitest` — or an editor — gets the same stage `gkm test` would give it.
	 */
	setup?: boolean;
	/**
	 * Drop the test stage's databases the last setup created, then stop — what
	 * the Vitest global setup's teardown runs when the suite ends.
	 */
	teardown?: boolean;
}

/**
 * Run tests with secrets, dependency URLs, and .env files loaded.
 * Environment variables are sniffed to inject only what the app needs.
 */
export async function testCommand(options: TestOptions = {}): Promise<void> {
	const cwd = process.cwd();
	// The project's local stage unless one was named: \`gkm test\` reads the
	// secrets a developer's own \`gkm dev\` does.
	const stage =
		options.stage ??
		(await loadWorkspaceConfig(cwd)
			.then((loaded) => loaded.workspace.stages.local)
			.catch(() => undefined));
	if (options.teardown) {
		await teardown(cwd);
		return;
	}

	if (!stage) {
		throw new NoStageToTest();
	}

	if (options.e2e) {
		const { e2eCommand } = await import('./e2e.js');
		return e2eCommand({ ...options, cwd, stage });
	}

	console.log(`\n🧪 Running tests with ${stage} environment...\n`);

	await prepareStage(cwd, stage, options);

	// A run killed before its teardown left its databases behind, migrated —
	// so an edited migration would not run again. Dropped before reconciling,
	// which then creates them afresh.
	if (!options.prepare) {
		await teardown(cwd);
	}

	// 2. Prepare credentials: loads secrets and reconciles the test stage —
	//    starts its containers and resolves every declared address
	const result = await prepareEntryCredentials({
		stage,
		...(options.profile ? { profile: options.profile } : {}),
		// Preparing writes files; it has no suite to start containers for.
		startDocker: !options.prepare,
		secretsFileName: 'test-secrets.json',
		// The same reconcile `gkm dev` runs, differing only in what the resources
		// are called: one container and one role pair serve both stages, so the
		// suffix is the whole of the isolation.
		reconcileStage: 'test',
	});

	// Every credential the suite can reach, resolved now — its fake's value,
	// or one the stage stores — so one with neither fails here, naming the
	// fake to add, rather than as a schema error in the first handler that
	// asks for it.
	const credentials = result.reconciled
		? assertTestCredentials(
				result.secretsRoot,
				result.reconciled.plan,
				result.credentials,
			)
		: {};

	let finalCredentials = { ...result.credentials };

	// 3. Sniff env vars to filter only what the app needs (workspace only)
	if (result.appInfo) {
		const sniffed = await sniffAppEnvironment(
			result.appInfo.app,
			result.appInfo.appName,
			result.appInfo.workspaceRoot,
			{ logWarnings: false },
		);

		const names = Object.keys(sniffed.environment);
		if (names.length > 0) {
			// Sniffed *plus* declared. A construct reads its own key inside
			// `@geekmidas/constructs` rather than in application code, so a walk of
			// the app finds no `get('MAIL_URL')` and sniffing alone reports it as
			// unneeded — which is how a suite that resolved 25 declared URLs
			// started with 13 and failed on the first construct to look for one of
			// the other 12.
			const needed = new Set([...names, ...result.declaredKeys]);
			const filtered: Record<string, string> = {};
			for (const [key, value] of Object.entries(finalCredentials)) {
				if (needed.has(key)) {
					filtered[key] = value;
				}
			}
			// A credential is read inside its construct, so no walk of the app
			// finds it: kept whatever the sniff saw.
			finalCredentials = { ...filtered, ...credentials };
			console.log(
				`  🔍 Sniffed ${names.length} env var(s)` +
					(result.declaredKeys.length > 0
						? `, kept ${result.declaredKeys.length} declared`
						: ''),
			);
		}
	}

	console.log('');

	// Before anything is migrated or run: what the project's sites are tested
	// with is installed, or the run stops and says what to install.
	const project = await loadWorkspaceConfig(cwd)
		.then((loaded) => loaded.workspace)
		.catch(() => undefined);
	const sites =
		project && result.reconciled
			? servedSites(
					project,
					result.reconciled,
					withFakeMapsKeys(result.reconciled.manifest, result.credentials),
					stage,
				)
			: [];
	if (project && !options.prepare) assertSitePackages(project.root, sites);

	// 4. Write final credentials and create preload script
	await writeFile(
		result.secretsJsonPath,
		JSON.stringify(finalCredentials, null, 2),
	);

	const gkmDir = join(cwd, '.gkm');
	const preloadPath = join(gkmDir, 'test-credentials-preload.ts');
	await createCredentialsPreload(preloadPath, result.secretsJsonPath);

	// 5. The test manifest: what was discovered and resolved above, kept for the
	//    suite, so a feature test is built from it rather than declaring it all
	//    again — and the harness generated from it, `it` and a `Browser` with a
	//    typed client per surface.
	const workspace = project;
	const manifestPath = workspace
		? await writeProjectHarness(workspace, {
				stage: TEST_STAGE,
				env: finalCredentials,
				sites,
			})
		: undefined;

	if (options.prepare) {
		console.log(
			manifestPath
				? `  🧪 Test harness written beside ${manifestPath}`
				: '  🧪 Nothing to prepare: this project declares no constructs',
		);
		return;
	}

	// 6. The databases, migrated and seeded — once, here, for every construct,
	//    before any project's tests start. Not a Vitest `globalSetup` per
	//    project: one of those runs only when its project has a matching test,
	//    and two of them run twice.
	if (workspace) {
		await migrateTestStage(workspace, result.credentials);
	}

	// What the Vitest global setup loads, and how it knows this run already did
	// its work.
	const readyPath = join(cwd, TEST_READY_FILE);
	const sitesPath = join(gkmDir, 'test-sites.json');
	if (sites.length > 0) await writeServedSites(sitesPath, sites);
	await writeFile(
		readyPath,
		JSON.stringify(
			{
				env: result.secretsJsonPath,
				...(manifestPath ? { manifest: manifestPath } : {}),
				...(sites.length > 0 ? { sites: sitesPath } : {}),
				...testDatabases(result.reconciled),
			} satisfies TestReady,
			null,
			2,
		),
	);

	if (options.setup) {
		console.log(`  🧪 Test stage ready: ${TEST_READY_FILE}`);
		return;
	}

	// Merge NODE_OPTIONS with existing value (if any)
	const existingNodeOptions = process.env.NODE_OPTIONS ?? '';
	const tsxImport = '--import=tsx';
	const preloadImport = `--import=${preloadPath}`;
	const nodeOptions = [existingNodeOptions, tsxImport, preloadImport]
		.filter(Boolean)
		.join(' ');

	// Build vitest args
	const args: string[] = [];

	if (options.run || options.shard) {
		args.push('run');
	} else if (options.watch) {
		args.push('--watch');
	}

	if (options.coverage) {
		args.push('--coverage');
	}

	if (options.shard !== undefined) {
		args.push('--shard', options.shard);
	}

	if (options.ui) {
		args.push('--ui');
	}

	if (options.pattern) {
		args.push(options.pattern);
	}

	// Run vitest with combined environment and credentials preload
	const vitestProcess = spawn('npx', ['vitest', ...args], {
		cwd,
		stdio: 'inherit',
		env: {
			...process.env,
			...finalCredentials,
			...(manifestPath ? { [TEST_MANIFEST_ENV]: manifestPath } : {}),
			[TEST_READY_ENV]: readyPath,
			NODE_ENV: 'test',
			NODE_OPTIONS: nodeOptions,
		},
	});

	// Wait for vitest to complete
	return new Promise((resolve, reject) => {
		vitestProcess.on('close', (code) => {
			if (code === 0) {
				resolve();
			} else {
				reject(new Error(`Tests failed with exit code ${code}`));
			}
		});

		vitestProcess.on('error', (error) => {
			reject(error);
		});
	});
}

/**
 * What every run starts from: the local stage's secrets, generated when CI has
 * none, and the `.env` files loaded.
 */
export async function prepareStage(
	cwd: string,
	stage: string,
	options: Pick<TestOptions, 'autoSetup' | 'profile'>,
): Promise<void> {
	// Auto-setup (CI): regenerate a fresh stage from the workspace config when
	//    none exists, so tests run without committed secrets or a shared key.
	const autoSetup = options.autoSetup || Boolean(process.env.GKM_AUTO_SETUP);
	if (autoSetup) {
		const { ensureStageSecrets } = await import('../setup/index.js');
		const generated = await ensureStageSecrets(
			stage,
			cwd,
			options.profile ? { profile: options.profile } : {},
		);
		if (generated) {
			console.log(`  🔐 Generated fresh ${stage} secrets (auto-setup)`);
		}
	}

	const defaultEnv = loadEnvFiles('.env');
	if (defaultEnv.loaded.length > 0) {
		console.log(`  📦 Loaded env: ${defaultEnv.loaded.join(', ')}`);
	}
}

/** The manifest and the harness generated from it, written into every app. */
export async function writeProjectHarness(
	workspace: NormalizedWorkspace,
	{
		stage,
		env,
		sites,
	}: {
		stage: TestStage;
		env: Record<string, string>;
		sites: readonly ServedSite[];
	},
): Promise<string> {
	// The declared stages as types, so a suite — and the typecheck that runs
	// after `--prepare` — sees stage names checked against gkm.config.ts.
	await writeStageTypes(workspace.root, workspace.stages);
	return writeTestHarness({
		root: workspace.root,
		targets: [
			workspace.root,
			...Object.values(workspace.apps).map((app) =>
				isAbsolute(app.path) ? app.path : join(workspace.root, app.path),
			),
		],
		patterns: constructGlobs(workspace),
		providers: stageProviders(workspace, stage),
		cacheBackend: backendsOf(workspace).cache,
		eventsBackend: backendsOf(workspace).events,
		stage,
		env,
		factories: join(
			workspace.root,
			workspace.test.factories ?? DEFAULT_FACTORIES_DIR,
		),
		sites: join(workspace.root, DEFAULT_SITES_DIR),
		// As the build writes them, telemetry and servers included.
		writeSiteClient: async (surfaceId, endpoints, manifest) => {
			const serving = workspace.apps[appKey(surfaceId)];
			await generateOpenApi(endpoints, {
				...(serving?.openapi === undefined ? {} : { openapi: serving.openapi }),
				root: workspace.root,
				silent: true,
				...(workspace.domains ? { domains: workspace.domains } : {}),
				...clientTelemetry({
					manifest,
					surfaceId,
					telemetry: workspace.deploy?.telemetry,
					localStage: workspace.stages.local,
				}),
			});
		},
		siteApps: Object.fromEntries(sites.map(({ id, dir }) => [dir, id])),
	});
}

/** Drop what the last setup of `stage` created — see `dropTestDatabases`. */
export async function teardown(
	cwd: string,
	stage: string = TEST_STAGE,
): Promise<void> {
	const workspace = await loadWorkspaceConfig(cwd)
		.then((loaded) => loaded.workspace)
		.catch(() => undefined);
	// No workspace, or no logins yet: nothing was ever reconciled to drop.
	const credentials = workspace ? await readLocalCredentials(workspace) : null;
	if (!workspace || !credentials) return;
	const dropped = await dropTestDatabases(
		cwd,
		workspace.root,
		(port) => pgClient(port, credentials.postgres),
		stage,
	);
	if (dropped.length > 0) {
		console.log(`  🧹 Dropped ${dropped.join(', ')}`);
	}
}

/**
 * The test stage's Postgres databases, to drop when the suite ends — those
 * the plan provisions, on the port the shared container answers.
 */
export function testDatabases(
	reconciled: ReconcileResult | undefined,
): Pick<TestReady, 'databases'> {
	const port = reconciled?.ports[primaryPortKey('postgres')];
	const names = reconciled ? postgresDatabaseNames(reconciled.plan) : [];
	return port !== undefined && names.length > 0
		? { databases: { port, names } }
		: {};
}

/**
 * Migrate the test stage just reconciled, then seed it: a test run never
 * starts without the reference data the app needs.
 */
async function migrateTestStage(
	workspace: NonNullable<
		Awaited<ReturnType<typeof loadWorkspaceConfig>>['workspace']
	>,
	env: Readonly<Record<string, string>>,
): Promise<void> {
	const { migrateAndSeed } = await import('../migrate/index.js');
	const { discover } = await import('../reconcile/discover.js');

	const sources = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		sources,
		providers: stageProviders(workspace, TEST_STAGE),
	});

	const { migrations, seeds } = await migrateAndSeed({
		root: workspace.root,
		manifest,
		sources,
		env,
		stage: TEST_STAGE,
		backends: backendsOf(workspace),
	});

	for (const { target, applied } of migrations) {
		if (applied.length > 0) {
			console.log(`  🗄️  ${target.migrations}: applied ${applied.join(', ')}`);
		}
	}
	for (const { target, seeded } of seeds) {
		if (seeded.length > 0) {
			console.log(`  🌱 ${target.seeds}: ran ${seeded.join(', ')}`);
		}
	}
}

/** `gkm test` outside a project that declares stages, with none named. */
export class NoStageToTest extends GkmError {
	constructor() {
		super(
			'No stage to test with: add `stages` to gkm.config.ts, or pass --stage.',
		);
		this.name = 'NoStageToTest';
	}
}

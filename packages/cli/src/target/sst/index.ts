/**
 * The built-in `sst` target: `gkm build` writes the manifest, `sst deploy`
 * provisions it, and the surfaces SST reports are health-checked.
 *
 * `@geekmidas/cloud` is unchanged by it: `sst.config.ts` still reads
 * `.gkm/manifest/aws.ts` and `fromManifest` still makes every resource. What
 * the target adds is the run around the two commands — the lock, the events,
 * verification, and credentials kept where they belong.
 *
 * Both commands run in the sandbox: the build executes the project's code,
 * and so does `sst deploy`, which evaluates `sst.config.ts`. Only the second
 * needs AWS, so the AWS credential goes into that one command's environment
 * and nowhere else — not the build's, not the process the deploy runs in.
 * What `sst deploy` needs beyond them, the sandbox already passes: `PATH`
 * for node and the package manager, and `HOME`, under which SST keeps its
 * toolchain (`~/.config/sst`: bun, pulumi and its plugins) and the AWS SDK
 * finds `~/.aws` for a profile. Its state — the Pulumi backend and the
 * passphrase — is in the stage's own account, reached with that credential.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
	type ConstructManifest,
	isCustomDeclaration,
	plannedSiteUrlKey,
	problemDocsSites,
	providedKeyFor,
} from '@geekmidas/manifest';
import { deployedInboxEnv } from '../../compose/stack';
import {
	type AwsCredential,
	MissingCredential,
} from '../../deploy/credentials';
import { hasNextSite, NEXT_DEPLOYMENT_ID_KEY } from '../../deploy/nextRelease';
import type { DeployResult } from '../../deploy/types';
import { GkmError } from '../../errors';
import { detectPackageManager, type PackageManager } from '../../init/utils';
import { deployedProblemDocsUrl } from '../../problemDocsStage';
import { CommandFailed } from '../../run';
import { LocalSandbox } from '../../sandbox/local';
import { activeSandbox, type Sandbox } from '../../sandbox/sandbox';
import { appKey } from '../../workspace/derive';
import { defineTarget } from '../define';
import { NoDomainForStage } from '../dokploy/domain';
import type { DeployPhaseContext, DeployTarget } from '../types';
import { checkHealth, healthUrl, SurfacesUnhealthy } from './health';
import { clearOutputs, readOutputs, surfaceUrls } from './outputs';

export { SurfacesUnhealthy } from './health';
export { SST_OUTPUTS_FILE, SstOutputsUnreadable } from './outputs';

/** A cold build of every handler and site. */
const BUILD_TIMEOUT_MS = 30 * 60_000;
/**
 * A first deploy creates CloudFront distributions and, with a database, a
 * VPC and an RDS instance — each of which alone can take a quarter of an hour.
 */
const DEPLOY_TIMEOUT_MS = 90 * 60_000;

/** The workspace has no `sst.config.ts` for `sst deploy` to run. */
export class SstConfigNotFound extends GkmError {
	constructor(readonly cwd: string) {
		super(
			`No sst.config.ts in ${cwd}. The sst target runs \`sst deploy\` at the workspace root: scaffold one with \`gkm init --deploy sst\` and copy its sst.config.ts, or deploy through another target with --target.`,
		);
		this.name = 'SstConfigNotFound';
	}
}

/** What the phases hand on. */
export interface SstRun {
	sandbox: Sandbox;
	pm: PackageManager;
	aws: AwsCredential;
	/** The apps SST deploys this run: `ctx.apps` without the skipped. */
	apps: string[];
	/** Each app's URL, from the deploy's outputs. */
	urls: Record<string, string>;
}

export interface SstTargetOptions {
	/** How often, and how patiently, `verify` asks each surface. */
	health?: { attempts?: number; delayMs?: number; timeoutMs?: number };
}

/**
 * The project's own copy of `bin`, through its package manager — never one
 * `npx` would download, which would be code nobody installed.
 */
export function projectCommand(
	pm: PackageManager,
	bin: string,
	args: readonly string[],
): [command: string, args: string[]] {
	switch (pm) {
		case 'pnpm':
			return ['pnpm', ['exec', bin, ...args]];
		case 'yarn':
			return ['yarn', [bin, ...args]];
		case 'bun':
			return ['bunx', [bin, ...args]];
		case 'npm':
			return ['npx', ['--no-install', bin, ...args]];
	}
}

/**
 * The variables `credential` is to the AWS SDK and to SST.
 *
 * A profile is passed alone: given keys too, every SDK would take the keys.
 */
export function awsEnv(credential: AwsCredential): Record<string, string> {
	const region: Record<string, string> = credential.region
		? { AWS_REGION: credential.region, AWS_DEFAULT_REGION: credential.region }
		: {};
	if ('profile' in credential) {
		return { AWS_PROFILE: credential.profile, ...region };
	}
	return {
		AWS_ACCESS_KEY_ID: credential.accessKeyId,
		AWS_SECRET_ACCESS_KEY: credential.secretAccessKey,
		...(credential.sessionToken
			? { AWS_SESSION_TOKEN: credential.sessionToken }
			: {}),
		...region,
	};
}

/**
 * `env` without any `AWS_*`, so a host sandbox that passes some cannot put
 * a second account beside the one the credential names.
 */
export function withoutAws<T extends string | undefined>(
	env: Readonly<Record<string, T>>,
): Record<string, T> {
	return Object.fromEntries(
		Object.entries(env).filter(([name]) => !name.startsWith('AWS_')),
	);
}

/** Each app's kind in the manifest, by app key: `rest-api` or `site`. */
function kindsOf(manifest: ConstructManifest): Map<string, string> {
	return new Map(
		Object.entries(manifest).map(([id, declaration]) => [
			appKey(id),
			declaration.kind,
		]),
	);
}

async function exec(
	ctx: DeployPhaseContext<unknown>,
	run: SstRun,
	[command, args]: [string, string[]],
	options: { env: Record<string, string>; timeoutMs: number },
): Promise<void> {
	const result = await run.sandbox.exec(command, args, {
		cwd: ctx.cwd,
		env: options.env,
		timeoutMs: options.timeoutMs,
		output: ctx.childOutput,
		signal: ctx.signal,
	});
	if (result.exitCode !== 0) {
		throw new CommandFailed(
			command,
			args,
			result.exitCode,
			result.signal as NodeJS.Signals | null,
		);
	}
}

/**
 * What SST reads for each inbox, by key: the stage's domain, and what the
 * inbox's provider made — its bucket's URL and its topic's string — from the
 * stage's secrets, read by the same rule as on compose. SST provisions none
 * of it; `fromManifest` references the topic and links the inbox's values.
 */
export async function inboxEnv(
	ctx: DeployPhaseContext<unknown>,
): Promise<Record<string, string>> {
	if (!Object.values(ctx.manifest).some((d) => d.kind === 'inbox')) return {};
	const stored = await ctx.secrets.read();
	const domain = ctx.workspace.domains?.[ctx.stage];
	const env = deployedInboxEnv(ctx.manifest, {
		reader: 'sst deploy',
		stage: ctx.stage,
		domain,
		secrets: stored?.custom ?? {},
	});
	// The URLs carry the provider's access key; each domain is public.
	const domains = new Set(
		Object.values(ctx.manifest)
			.filter((d) => d.kind === 'inbox')
			.map((d) => providedKeyFor(d.id, 'inbox', 'domain')),
	);
	for (const [key, value] of Object.entries(env)) {
		if (!domains.has(key)) ctx.secrets.mask(value);
	}
	return env;
}

/**
 * What SST reads for each construct of a package's own kind, by key: what its
 * provider made, from the stage's secrets. `fromManifest` links it to whatever
 * depends on the construct. A key with no value has already been refused
 * (`CustomKeysMissing`), before anything was built.
 */
export async function customEnv(
	ctx: DeployPhaseContext<unknown>,
): Promise<Record<string, string>> {
	const keys = Object.values(ctx.manifest).flatMap((declaration) =>
		isCustomDeclaration(declaration) ? (declaration.provides ?? []) : [],
	);
	if (keys.length === 0) return {};
	const stored = (await ctx.secrets.read())?.custom ?? {};
	const env: Record<string, string> = {};
	for (const key of keys) {
		const value = stored[key];
		if (value === undefined) continue;
		ctx.secrets.mask(value);
		env[key] = value;
	}
	return env;
}

/**
 * What `sst deploy` hands each Next site's build, which SST runs with its
 * own environment: the deploy's tag as `NEXT_DEPLOYMENT_ID`. A site on AWS is
 * Next's static export — no server, so no server actions and no key — whose
 * assets are tagged with the release it was built for. Nothing where the
 * stage has no Next site.
 */
export function nextReleaseEnv(
	ctx: Pick<DeployPhaseContext<unknown>, 'manifest' | 'tag'>,
): Record<string, string> {
	return hasNextSite(ctx.manifest) ? { [NEXT_DEPLOYMENT_ID_KEY]: ctx.tag } : {};
}

/** The workspace's planned addresses, which SST can use to set site domains. */
export function problemDocsSiteEnv(
	ctx: Pick<DeployPhaseContext<unknown>, 'manifest' | 'stage' | 'workspace'>,
): Record<string, string> {
	const { manifest, stage, workspace } = ctx;
	const environment: Record<string, string> = {};
	for (const site of problemDocsSites(manifest)) {
		try {
			environment[plannedSiteUrlKey(site)] = deployedProblemDocsUrl(
				workspace,
				manifest,
				stage,
				site,
			);
		} catch (error) {
			// SST can also get the address from its own site's domain override.
			if (!(error instanceof NoDomainForStage)) throw error;
		}
	}
	return environment;
}

/** The `sst` target, with its health checks tuned — for tests and hosts. */
export function createSstTarget(
	options: SstTargetOptions = {},
): DeployTarget<undefined, SstRun> {
	const health = {
		attempts: options.health?.attempts ?? 6,
		delayMs: options.health?.delayMs ?? 5_000,
		timeoutMs: options.health?.timeoutMs ?? 10_000,
	};

	return defineTarget<undefined, SstRun>({
		name: 'sst',
		runtime: 'aws',
		// SST keeps no previous release to return to; migrations run in the
		// stack, as `fromManifest` provisions the database; and nothing here
		// builds an image.
		capabilities: { rollback: false, migrations: 'target', images: false },
		credentials: ['aws'],

		async validate(ctx) {
			if (!existsSync(join(ctx.cwd, 'sst.config.ts'))) {
				throw new SstConfigNotFound(ctx.cwd);
			}

			const aws = await ctx.credentials.get(
				{ kind: 'aws', stage: ctx.stage },
				{ signal: ctx.signal },
			);
			if (!aws) throw new MissingCredential('aws', ctx.stage);
			if (!('profile' in aws)) {
				ctx.secrets.mask(aws.secretAccessKey);
				if (aws.sessionToken) ctx.secrets.mask(aws.sessionToken);
			}

			// A mobile app ships through its own store's toolchain.
			for (const app of ctx.apps) {
				if (ctx.workspace.apps[app]?.type === 'mobile') {
					ctx.skip(app, 'mobile apps deploy through their own toolchain');
				}
			}
			const skipped = new Set(ctx.skipped.map(({ app }) => app));
			const apps = ctx.apps.filter((app) => !skipped.has(app));

			ctx.logger.info(
				`\n🚀 Deploying "${ctx.workspace.name}" to the "${ctx.stage}" stage with SST`,
			);
			ctx.logger.info(
				`   AWS: ${'profile' in aws ? `profile "${aws.profile}"` : 'access keys'}`,
			);
			// `sst deploy` takes the whole stack: there is no deploying one app.
			const deployable = Object.values(ctx.workspace.apps).filter(
				(app) => app.type !== 'mobile',
			).length;
			if (apps.length < deployable) {
				ctx.logger.warn(
					`   sst deploy deploys every construct of the stage, not only ${apps.join(', ')}.`,
				);
			}

			return {
				sandbox: activeSandbox() ?? new LocalSandbox({ root: ctx.cwd }),
				pm: detectPackageManager(ctx.cwd),
				aws,
				apps,
				urls: {},
			};
		},

		async plan(ctx, run) {
			const kinds = kindsOf(ctx.manifest);
			for (const app of run.apps) {
				ctx.emit({
					type: 'resource.planned',
					key: `application:${app}`,
					resourceType: kinds.get(app) ?? 'application',
					action: 'ensure',
				});
			}
			const [build, buildArgs] = buildCommand(ctx, run);
			const [deploy, deployArgs] = deployCommand(ctx, run);
			ctx.logger.info(`   Would run: ${[build, ...buildArgs].join(' ')}`);
			ctx.logger.info(`   Would run: ${[deploy, ...deployArgs].join(' ')}`);
		},

		async build(ctx, run) {
			ctx.logger.info('\n📦 Building the manifest SST deploys');
			// No credential: the build runs the project's code. A profile reaches
			// it as a name on the command line, which the build reads the stage's
			// secrets with; keys never do.
			await exec(ctx, run, buildCommand(ctx, run), {
				env: { ...run.sandbox.env },
				timeoutMs: BUILD_TIMEOUT_MS,
			});
		},

		async release(ctx, run) {
			ctx.logger.info(`\n☁️  sst deploy --stage ${ctx.stage}`);
			await clearOutputs(ctx.cwd);
			await exec(ctx, run, deployCommand(ctx, run), {
				env: {
					...withoutAws(run.sandbox.env),
					...(await inboxEnv(ctx)),
					...(await customEnv(ctx)),
					...nextReleaseEnv(ctx),
					...problemDocsSiteEnv(ctx),
					...awsEnv(run.aws),
				},
				timeoutMs: DEPLOY_TIMEOUT_MS,
			});

			run.urls = surfaceUrls(await readOutputs(ctx.cwd), run.apps);
			for (const app of run.apps) {
				ctx.emit({
					type: 'app.deployed',
					app,
					applicationId: ctx.name(app),
					// SST builds no image a registry holds.
					imageRef: '',
					url: run.urls[app] ?? '',
				});
			}
		},

		async verify(ctx, run) {
			const unhealthy: SurfacesUnhealthy['surfaces'][number][] = [];
			const kinds = kindsOf(ctx.manifest);

			for (const app of run.apps) {
				const path = healthPath(kinds.get(app), ctx.workspace.apps[app]?.type);
				if (!path) {
					ctx.logger.info(
						`   ${app}: API Gateway holds its sockets and has no HTTP path to ask, so it was not checked.`,
					);
					continue;
				}
				const base = run.urls[app];
				if (!base) {
					ctx.logger.warn(
						`   ⚠ No URL for ${app} in SST's outputs, so it was not checked. Return it from run() in sst.config.ts — { ${app}: <its url> } — to have it checked.`,
					);
					continue;
				}
				const url = healthUrl(base, path);
				const answer = await checkHealth(app, url, {
					...health,
					signal: ctx.signal,
					emit: ctx.emit,
				});
				if (answer.healthy) {
					ctx.logger.info(`   ✓ ${app}: ${url}`);
				} else {
					unhealthy.push({
						app,
						url,
						...(answer.status !== undefined ? { status: answer.status } : {}),
						...(answer.error ? { error: answer.error } : {}),
					});
				}
			}

			if (unhealthy.length > 0) {
				throw new SurfacesUnhealthy(ctx.stage, unhealthy);
			}
		},

		result(ctx, run): DeployResult {
			return {
				apps: run.apps.map((appName) => ({
					appName,
					type: ctx.workspace.apps[appName]?.type ?? 'backend',
					success: true,
					...(run.urls[appName] ? { url: run.urls[appName] } : {}),
				})),
				projectId: '',
				environmentId: '',
				successCount: ctx.dryRun ? 0 : run.apps.length,
				failedCount: 0,
				stage: ctx.stage,
				identity: ctx.identity.key,
				tag: ctx.tag,
				dryRun: ctx.dryRun,
				skipped: [...ctx.skipped],
				urls: { ...run.urls },
				changes: [],
			};
		},
	});
}

/**
 * `gkm build` for the stage. It reads the stage's secrets store, so a profile
 * credential is passed on as `--profile` — a name, not keys: the sandbox
 * hands the project's code no `AWS_*`, and keys stay out of it.
 */
function buildCommand(
	ctx: DeployPhaseContext<unknown>,
	run: SstRun,
): [string, string[]] {
	return projectCommand(run.pm, 'gkm', [
		'build',
		'--provider',
		'aws',
		'--stage',
		ctx.stage,
		...('profile' in run.aws ? ['--profile', run.aws.profile] : []),
	]);
}

function deployCommand(
	ctx: DeployPhaseContext<unknown>,
	run: SstRun,
): [string, string[]] {
	return projectCommand(run.pm, 'sst', ['deploy', '--stage', ctx.stage]);
}

/**
 * The path a released app is asked on: a backend's `/health`, a site's `/`.
 * A WebSocket surface has none on AWS — API Gateway answers its handshake,
 * and its routes are Lambdas behind it — so it is not asked.
 */
export function healthPath(
	kind: string | undefined,
	appType: string | undefined,
): string | undefined {
	if (kind === 'websocket-api') return undefined;
	// A surface — a `rest-api` — is the backend app it derives.
	return appType === 'backend' ? '/health' : '/';
}

export const sstTarget = createSstTarget();

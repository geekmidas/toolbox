/**
 * The apps, as services beside the containers their constructs derive.
 *
 * `gkm docker` used to write these by hand: every backend got
 * `DATABASE_URL=postgresql://…@postgres:5432/app` and `REDIS_URL=redis://redis`,
 * which was right only for a project whose single database happened to be
 * called `Database` — an `Orders` database publishes `ORDERS_URL`, a schema
 * tenant has a URL of its own, and buckets and mail were not wired at all.
 *
 * Now an app's environment is exactly what reconcile hands `gkm dev`: every key
 * the declared constructs provide, from the same derivation. The only
 * difference is where the addresses point — at the containers by service name
 * on the compose network, rather than at `localhost` on the ports published for
 * the host.
 *
 * Always from the *local* stage's plan, whichever stage is being reconciled:
 * `gkm test` rewrites the same file, and running the tests must not quietly
 * point these apps at the test databases.
 */

import {
	type ConstructManifest,
	EDGE_TOKEN_KEY,
	type Environment,
	type EnvironmentVariable,
	environmentReads,
	imageOrigins,
	imageOriginsFor,
	isPublicDeclaration,
	mapsCredentialValue,
	mapsRoleOf,
	mergeEnvironmentReads,
	PUBLIC_PREFIX,
	provisionOrder,
	publicEnvFor,
	publicEnvironmentReads,
	publicStageKey,
} from '@geekmidas/manifest';
import {
	ProcessorsHaveNoApp,
	processorUnits,
	WorkerHasNoApp,
	WorkerNameTaken,
	workerUnits,
} from '../build/workers.js';
import { publicBuildValues } from '../compose/siteBuild.js';
import { composeBuildPaths } from '../docker/layout.js';
import { findBuildRoot } from '../docker/templates.js';
import { environmentOf } from '../environment/index.js';
import { appTelemetry, scopeTelemetryEnv } from '../telemetry/edges.js';
import { appKey } from '../workspace/derive.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import type { ComposeService } from './compose.js';
import { portKeys, portsOf } from './containers.js';
import { type EnvOptions, envFor, LOCAL_CA_KEY, stageEnv } from './env.js';
import type { LocalCredentials } from './localCredentials.js';
import { type Plan, type PlanOptions, planFor } from './plan.js';
import { backendsOf, surfaceAddresses } from './workspace.js';

/** The profile app services carry, so `gkm dev` starts only the containers. */
export const APPS_PROFILE = 'apps';

/**
 * Where an app's image is built from.
 *
 * An app at the project root is a single-app project, whose `gkm docker`
 * writes `.gkm/docker/Dockerfile`; a workspace writes one per app.
 */
export function dockerfileOf(appName: string, path: string): string {
	return path === '.'
		? '.gkm/docker/Dockerfile'
		: `.gkm/docker/Dockerfile.${appName}`;
}

/**
 * Every construct key, addressed across the compose network.
 *
 * `envFor` is asked with a placeholder port for every port key, so each
 * `localhost:<placeholder>` in its answer names exactly one container port —
 * two containers listening on the same port inside cannot be confused — and is
 * rewritten to `<container>:<inside>`.
 */
export function inNetworkEnv(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	/** The workspace's local logins — see `localCredentials.ts`. */
	credentials: LocalCredentials,
	/**
	 * External APIs' fakes. An image fake is a container on the network like
	 * any other; a module fake is served by `gkm dev` on the host, which an app
	 * container does not reach, so its URL is left as the host sees it.
	 */
	fakes: PlanOptions['fakes'] = {},
): Record<string, string> {
	return networkEnv(localPlan(workspace, manifest, fakes), {
		project: workspace.name,
		credentials,
		seed: credentials.seed,
		addresses: surfaceAddresses(
			workspace,
			manifest,
			(app, port) => `http://${app}:${port}`,
		),
	});
}

/**
 * The local stage's plan, which the app services are always written from.
 *
 * Without the edge: these apps reach each other by service name and a browser
 * reaches them on the ports this file publishes. Behind the edge every
 * surface resolved to its `*.localhost` host on the edge's port, which the
 * rewrite to the compose network then turned into an address nothing answers.
 */
function localPlan(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	fakes: PlanOptions['fakes'] = {},
	credentialFakes: PlanOptions['credentialFakes'] = {},
): Plan {
	return planFor(manifest, workspace.stages.local, provisionOrder(manifest), {
		localStage: workspace.stages.local,
		...backendsOf(workspace),
		...(workspace.protectedSubdomains
			? { protectedSubdomains: workspace.protectedSubdomains }
			: {}),
		fakes,
		credentialFakes,
		edge: false,
	});
}

/**
 * The values a site's bundler inlines, by the name it inlines them under —
 * `{ VITE_API_URL: 'http://localhost:3000' }`.
 *
 * Build arguments, not environment: a static bundle is finished when it is
 * built, so a value handed to its container at runtime reaches nothing. And
 * addresses a *browser* can open, since that is where the bundle runs — the
 * host's port for each app, never a name on the compose network.
 */
export function sitePublicArgs(
	manifest: ConstructManifest,
	appName: string,
	/** Every key the stage resolves, with surfaces at their public addresses. */
	env: Readonly<Record<string, string>>,
	stage: string,
): Record<string, string> {
	const declaration = Object.entries(manifest).find(
		([id, d]) => d.kind === 'site' && appKey(id) === appName,
	)?.[1];
	if (declaration?.kind !== 'site') return {};

	// This file is generated during setup, before any build or secret lookup.
	return publicBuildValues(declaration, manifest, (key) => env[key], {
		stage,
		deferRequiredValues: true,
	});
}

/**
 * Every key a plan resolves, with each container addressed by its service
 * name on the compose network — `postgres:5432` rather than the port
 * published for the host.
 *
 * The addresses of surfaces and sites are the caller's: `gkm compose` hands
 * every process the public ones, which one app calls another on through the
 * edge; `gkm docker`'s apps profile, which runs no edge, the compose
 * network's.
 */
export function networkEnv(
	plan: Plan,
	options: Omit<EnvOptions, 'ports'>,
	/**
	 * The name a container is reached by, where it is not its service name —
	 * a stack behind a shared edge reaches its public services by an alias
	 * unique on the network the edge shares.
	 */
	hostOf: (container: string) => string = (container) => container,
): Record<string, string> {
	const placeholders: Record<string, number> = {};
	const targets = new Map<number, string>();
	let next = 49_152;
	for (const container of [...plan.containers].sort()) {
		for (const port of portsOf(container, plan.fakes)) {
			placeholders[port.key] = next;
			targets.set(next, `${hostOf(container)}:${port.inside}`);
			next += 1;
		}
	}
	// Every key allocation would have assigned, so envFor finds each one.
	for (const key of portKeys(plan.containers, plan.fakes)) {
		placeholders[key] ??= next++;
	}

	const env = envFor(plan, { ...options, ports: placeholders });

	const rewrite = (value: string) =>
		value.replace(/(?:localhost|127\.0\.0\.1):(\d+)/g, (match, port) => {
			return targets.get(Number(port)) ?? match;
		});

	return Object.fromEntries(
		Object.entries(env).map(([key, value]) => [key, rewrite(value)]),
	);
}

/** The stored server and client keys advertised by a surface. */
export function appEnvKeys(
	manifest: ConstructManifest,
	appName: string,
): Set<string> | undefined {
	const id = appCaller(manifest, appName);
	const declaration = id === undefined ? undefined : manifest[id];
	if (!declaration) return undefined;

	const keys = new Set(Object.keys(declaration.environment?.server ?? {}));
	if (isPublicDeclaration(declaration)) {
		for (const [alias, name] of Object.entries(
			publicEnvFor(declaration, manifest),
		)) {
			keys.add(alias);
			keys.add(name);
		}
		const images = imageOriginsFor(declaration, manifest);
		if (images) keys.add(images.key);
		keys.add(publicStageKey(declaration));
	}
	return keys;
}

export function workerEnvKeys(
	manifest: ConstructManifest,
	id: string,
): Set<string> | undefined {
	const declaration = manifest[id];
	if (declaration?.kind !== 'worker') return undefined;
	return new Set(Object.keys(declaration.environment?.server ?? {}));
}

export function processorEnvKeys(
	manifest: ConstructManifest,
	id: string,
): Set<string> | undefined {
	const declaration = manifest[id];
	if (declaration?.kind !== 'file-server' || !declaration.processors?.length)
		return undefined;
	return new Set(Object.keys(declaration.environment?.server ?? {}));
}

/**
 * What one process runs: an app's surface or site, and the workers and file
 * servers' processors whose work it carries.
 *
 * The same app is a different process on different commands — under `gkm
 * dev` an API's own process runs the crons of the workers it hosts, while a
 * stack runs each worker in a container of its own — so a command names what
 * its process runs, and the keys follow from that alone.
 */
export interface ProcessUnits {
	/** The app's name, `api` or `web`. */
	app?: string;
	/** Worker ids, `Jobs`. */
	workers?: readonly string[];
	/** File servers' ids whose processors it runs, `AssetsServer`. */
	processors?: readonly string[];
}

/** The server requirements for the units hosted by one process. */
export function processServerEnvironment(
	manifest: ConstructManifest,
	units: ProcessUnits,
): Environment {
	const shared = [EDGE_TOKEN_KEY, LOCAL_CA_KEY];
	return mergeEnvironmentReads(
		...processCallers(manifest, units).map(
			(caller) => manifest[caller]?.environment?.server ?? {},
		),
		environmentReads(shared, shared),
	);
}

/** Resolve the server and any frontend build sharing this local process. */
export function processEnv(
	manifest: ConstructManifest,
	units: ProcessUnits,
	stored: Readonly<Record<string, string>>,
	resolved: Readonly<Record<string, string>>,
): Record<string, string> {
	const env = stageEnv(stored, resolved);
	const server = processServerEnvironment(manifest, units);
	const callers = processCallers(manifest, units);
	const app =
		units.app === undefined ? undefined : appCaller(manifest, units.app);
	const declaration = app === undefined ? undefined : manifest[app];
	const credential = (variable: EnvironmentVariable): string | undefined => {
		if (variable.source !== 'provisioned' || !variable.from) return undefined;
		const { construct } = variable.from;
		if (manifest[construct]?.kind !== 'maps') return undefined;
		const role = mapsRoleOf(construct, variable.name);
		return (
			role &&
			mapsCredentialValue(construct, role, variable.holder.construct, stored)
		);
	};
	const own = environmentOf(
		manifest,
		{ construct: app ?? callers[0] ?? '', side: 'server', relation: 'self' },
		(variable) =>
			credential(variable) ??
			(Object.hasOwn(env, variable.name) ? env[variable.name] : undefined),
		server,
	);
	if (declaration && isPublicDeclaration(declaration)) {
		const prefix = PUBLIC_PREFIX[declaration.variant];
		Object.assign(
			own,
			environmentOf(
				manifest,
				{ construct: declaration.id, side: 'client', relation: 'self' },
				// The pre-resolved address can be specific to a phone's network.
				(variable) =>
					credential(variable) ??
					resolved[`${prefix}${variable.name}`] ??
					(Object.hasOwn(env, variable.name) ? env[variable.name] : undefined),
				publicEnvironmentReads(declaration),
			),
		);
		const images = imageOriginsFor(declaration, manifest);
		if (images) {
			const origins = imageOrigins(
				images.sources,
				(name) => own[`${prefix}${name}`],
			);
			if (origins) own[images.key] = origins;
		}
	}
	return own;
}

/** The construct an app of the workspace is, by its name: `api` → `Api`. */
export function appCaller(
	manifest: ConstructManifest,
	appName: string,
): string | undefined {
	return Object.entries(manifest).find(
		([id, declaration]) =>
			(declaration.kind === 'rest-api' ||
				declaration.kind === 'websocket-api' ||
				declaration.kind === 'site' ||
				declaration.kind === 'mobile-app') &&
			appKey(id) === appName,
	)?.[0];
}

/** The constructs whose code one process runs: its app's, then the rest. */
function processCallers(
	manifest: ConstructManifest,
	units: ProcessUnits,
): string[] {
	const app =
		units.app === undefined ? undefined : appCaller(manifest, units.app);
	return [
		...(app === undefined ? [] : [app]),
		...(units.workers ?? []),
		...(units.processors ?? []),
	];
}

/**
 * What an app's own process runs locally: its surface or site, and the
 * workers and processors whose code it holds — the same choice `gkm build`
 * makes (`workerUnits`, `processorUnits`).
 *
 * A worker no app can build is left out here: `gkm build` says so, and a
 * dev loop has nothing to run it in.
 */
export function appProcess(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	background: Readonly<Record<string, readonly string[]>>,
	appName: string,
): ProcessUnits {
	const hosted = <T extends { id: string; app: string }>(units: () => T[]) => {
		try {
			return units()
				.filter((unit) => unit.app === appName)
				.map((unit) => unit.id);
		} catch (error) {
			if (
				error instanceof WorkerHasNoApp ||
				error instanceof WorkerNameTaken ||
				error instanceof ProcessorsHaveNoApp
			) {
				return [];
			}
			throw error;
		}
	};
	return {
		app: appName,
		workers: hosted(() => workerUnits(workspace, manifest, background)),
		processors: hosted(() => processorUnits(workspace, manifest)),
	};
}

/** One compose service per app the workspace runs, behind the apps profile. */
export function appServices(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	containers: readonly string[],
	/** The workspace's local logins — see `localCredentials.ts`. */
	credentials: LocalCredentials,
	fakes: PlanOptions['fakes'] = {},
	/**
	 * Each credential's fake value, under `gkm dev --fake` — handed to the
	 * apps that read the credential, as an external API's fake is.
	 */
	credentialFakes: PlanOptions['credentialFakes'] = {},
): Record<string, ComposeService> {
	const plan = localPlan(workspace, manifest, fakes, credentialFakes);
	const derivation = {
		project: workspace.name,
		credentials,
		seed: credentials.seed,
	};
	const env = networkEnv(plan, {
		...derivation,
		addresses: surfaceAddresses(
			workspace,
			manifest,
			(app, port) => `http://${app}:${port}`,
		),
	});
	// What a browser is handed: each app on the port this file publishes it on.
	const browser = networkEnv(plan, {
		...derivation,
		addresses: surfaceAddresses(workspace, manifest),
	});
	const services: Record<string, ComposeService> = {};
	const buildRoot = findBuildRoot(workspace.root);

	for (const [name, app] of Object.entries(workspace.apps)) {
		// A mobile app ships through its own toolchain; nothing here runs it.
		if (app.type === 'mobile' || !app.port) continue;

		const key = appKey(name);
		const health = app.type === 'web' ? '/' : '/health';
		// Built from the build root — the package manager's, which is above the
		// workspace when it is nested in a monorepo — by the Dockerfile `gkm
		// docker` writes under the workspace.
		const build = composeBuildPaths({
			composeDir: workspace.root,
			buildRoot,
			workspaceRoot: workspace.root,
			dockerfile: dockerfileOf(name, app.path),
		});
		const ports = [`${app.port}:${app.port}`];

		// A site is a bundle: its public URLs are inlined when it is built, so
		// they are build arguments, and it reads nothing at runtime — no server
		// env, and nothing to wait for but its own server.
		if (app.type === 'web') {
			const args = sitePublicArgs(manifest, name, browser, plan.stage);
			services[key] = {
				image: `${key}:\${TAG:-latest}`,
				build: {
					...build,
					...(Object.keys(args).length ? { args } : {}),
				},
				profiles: [APPS_PROFILE],
				ports,
				healthcheck: healthcheck(app.port, health),
			};
			continue;
		}

		const allowed = appEnvKeys(manifest, name);
		// The local stage's telemetry, named for this app, where it has the
		// edge — and none of it where it has not.
		const own = scopeTelemetryEnv(
			Object.fromEntries(
				Object.entries(env).filter(([envKey]) => allowed?.has(envKey)),
			),
			{
				uses: appTelemetry(manifest, name) !== undefined,
				serviceName: name,
				telemetry: env,
			},
		);

		services[key] = {
			image: `${key}:\${TAG:-latest}`,
			build,
			profiles: [APPS_PROFILE],
			ports,
			environment: {
				NODE_ENV: 'production',
				PORT: String(app.port),
				...own,
			},
			// The edge fronts the host's browser; apps talk to each other directly.
			...(containers.some((c) => c !== 'caddy')
				? { depends_on: containers.filter((c) => c !== 'caddy') }
				: {}),
			healthcheck: healthcheck(app.port, health),
		};
	}

	return services;
}

/** An app's health check: its own server answering on `path`. */
export function healthcheck(
	port: number,
	path: string,
): NonNullable<ComposeService['healthcheck']> {
	return {
		test: ['CMD', 'wget', '-q', '--spider', `http://localhost:${port}${path}`],
		interval: '10s',
		timeout: '5s',
		retries: 5,
	};
}

/**
 * Workspace config → reconcile.
 *
 * Nothing here is read from a `services:` block — there is none. Which
 * containers exist comes from the manifest; which backend a cache or a broker
 * resolves to comes from the deploy target; and an image pin is the project's
 * own `docker-compose.yml`, merged over the generated file.
 *
 * Shared by `gkm setup`, `gkm dev`, and `gkm test` so all three converge on the
 * same state, differing only in the stage they pass.
 */

import { type ConstructManifest, provisionOrder } from '@geekmidas/manifest';
import {
	processorUnits,
	WorkerHasNoApp,
	type WorkerUnit,
	workerUnits,
} from '../build/workers.js';
import { edgePorts } from '../compose/edge.js';
import { proxyFor } from '../compose/proxy.js';
import { composeProject } from '../compose/stack.js';
import { loadPortState, savePortState } from '../credentials/index.js';
import { deployIdentity } from '../deploy/identity.js';
import { objectsRoute } from '../generators/subscriberRoute.js';
import { stageProviders } from '../providers/resolution.js';
import {
	cacheBackendFor,
	eventsBackendFor,
	providerOf,
} from '../workspace/backends.js';
import { appKey } from '../workspace/derive.js';
import { allConstructGlobs } from '../workspace/index.js';
import { isSuiteStage } from '../workspace/stages.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import { appServices } from './apps.js';
import { type BoundSubscriber, discover } from './discover.js';
import { readCredentialFakes, readFakes, readProviderFakes } from './fakes.js';
import {
	inboxRelayToken,
	inboxRelayWorker,
	inboxWebhookUrl,
} from './inboxRelay';
import { type ReconcileResult, reconcile } from './index.js';
import {
	loadLocalCredentials,
	saveLocalCredentials,
} from './localCredentials.js';
import {
	HOST_GATEWAY,
	type ObjectWebhook,
	objectsWebhookToken,
	watchedBuckets,
} from './objectEvents.js';
import { type LocalEdge, planFor } from './plan.js';

/**
 * Every constructs glob in the workspace, resolved against its app.
 *
 * Absolute because discovery globs from a single cwd while apps live in
 * different directories.
 */
export function constructGlobs(workspace: NormalizedWorkspace): string[] {
	return allConstructGlobs(workspace);
}

/**
 * The edge in front of a stage's surfaces, sites and file servers under
 * `gkm dev` and `gkm test`: the local stage's proxy, as `proxyFor` decides it
 * for `gkm compose` — one edge on this machine for every stage reconcile
 * runs, `test` included. Behind Traefik, the stage registers with the shared
 * edge under its compose project, as `gkm compose --stage <stage>` does.
 */
export function localEdgeFor(
	workspace: NormalizedWorkspace,
	stage: string,
	env: NodeJS.ProcessEnv = process.env,
): LocalEdge {
	if (proxyFor(workspace.deploy?.compose, workspace.stages.local) === 'caddy') {
		return { proxy: 'caddy' };
	}
	const { https, http } = edgePorts(env);
	return {
		proxy: 'traefik',
		ports: { https, http },
		project: composeProject(deployIdentity(workspace, stage)),
	};
}

/** The backends a workspace's target implies, as the plan takes them. */
export function backendsOf(workspace: NormalizedWorkspace) {
	const on = providerOf(workspace);
	return { events: eventsBackendFor(on), cache: cacheBackendFor(on) };
}

/**
 * The containers a workspace's declarations imply, without reconciling.
 *
 * The same derivation `reconcileWorkspace` makes, available to callers that
 * need to know *what would run* without starting anything or writing ports —
 * `gkm setup` deciding which credentials to generate, `gkm docker` writing a
 * compose file. Those used to each read a boolean per service out of config,
 * which is how a container could exist because config asked for one rather than
 * because something declared it.
 */
export async function derivedContainers(
	workspace: NormalizedWorkspace,
	stage: string,
	manifest?: ConstructManifest,
): Promise<readonly string[]> {
	const found =
		manifest ??
		(await discover({
			patterns: constructGlobs(workspace),
			cwd: workspace.root,
			providers: stageProviders(workspace, stage),
		}));

	// No fakes: they run only for `gkm test` and `gkm dev --fake`, and the
	// commands asking this — `setup`, `secrets:*`, `docker` — are neither.
	return planFor(found, stage, provisionOrder(found), {
		localStage: workspace.stages.local,
		...backendsOf(workspace),
		edge: localEdgeFor(workspace, stage),
	}).containers;
}

export interface WorkspaceReconcileOptions {
	stage: string;
	/** Start containers and wait for health. */
	start?: boolean;
	/** Tags gkm docker builds for the apps profile. */
	appImages?: Readonly<Record<string, string>>;
	/** A manifest already in hand — the dev watcher has one; setup does not. */
	manifest?: ConstructManifest;
	/**
	 * Point every external API at its fake (`test/fakes/<id>.ts`) instead of
	 * the provider, and hand every credential with a fake its fake's value —
	 * `gkm dev --fake`. Always so for the test stage; otherwise an external
	 * API is the real one, at its URL for this stage, and a credential the
	 * stage's own.
	 */
	fake?: boolean;
	/** Told each slow step as it starts — see `ReconcileOptions.progress`. */
	progress?: (message: string) => void;
}

/**
 * Set by `gkm dev --fake` for the apps it starts. Each app's own `gkm dev`
 * reconciles too, and must answer the way the workspace did.
 */
export const FAKE_ENV = 'GKM_FAKE';

/** Set for apps launched by the workspace process that serves the fakes. */
export const WORKSPACE_FAKES_ENV = 'GKM_WORKSPACE_FAKES';

/**
 * Whether third parties are faked — external APIs, and credentials with a
 * fake: always for `gkm test`, with `--e2e` or without, and for `gkm dev`
 * only when asked — by `--fake`, or by the workspace that started this app
 * with it. Never for anything acting on a deployed stage.
 */
export function fakesApply(
	stage: string,
	fake?: boolean,
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	return fake === true || isSuiteStage(stage) || env[FAKE_ENV] === '1';
}

/** One stage of a workspace, reconciled, with what discovery said of it. */
export type WorkspaceReconciled = ReconcileResult & {
	manifest: ConstructManifest;
	/** Each worker's background files, which say which app runs its work. */
	background: Record<string, string[]>;
};

/**
 * Reconcile a workspace for one stage.
 *
 * Ports are loaded and saved around the call rather than inside it, so the loop
 * stays a pure-ish function of its inputs and the store keeps its single owner.
 */
export async function reconcileWorkspace(
	workspace: NormalizedWorkspace,
	options: WorkspaceReconcileOptions,
): Promise<WorkspaceReconciled> {
	// Discovered here even when a manifest was handed in: where each worker's
	// background work and each bucket's subscribers are is only discovery's.
	const background: Record<string, string[]> = {};
	const subscribers: Record<string, BoundSubscriber[]> = {};
	const discovered = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		background,
		subscribers,
		providers: stageProviders(workspace, options.stage),
	});
	const manifest = options.manifest ?? discovered;
	const faked = fakesApply(options.stage, options.fake);
	const fakes = {
		...(faked ? await readFakes(workspace.root, manifest) : {}),
		...(await readProviderFakes(workspace.root, manifest)),
	};
	const credentialFakes = faked
		? await readCredentialFakes(workspace.root, manifest)
		: {};

	// Generated the first time anything needs them, and read back after: one
	// set per machine and workspace, shared by the local stage and `test`,
	// which run on the same containers.
	const { credentials } = await loadLocalCredentials(workspace);

	const objectWebhooks = localObjectWebhooks(workspace, manifest, {
		background,
		subscribers,
		seed: credentials.seed,
	});

	const inboxRelay = localInboxWebhook(workspace, manifest, {
		background,
		subscribers,
		seed: credentials.seed,
	});

	const result = await reconcile({
		credentials,
		root: workspace.root,
		project: workspace.name,
		manifest,
		stage: options.stage,
		localStage: workspace.stages.local,
		...backendsOf(workspace),
		edge: localEdgeFor(workspace, options.stage),
		...(workspace.protectedSubdomains
			? { protectedSubdomains: workspace.protectedSubdomains }
			: {}),
		saved: await loadPortState(workspace.root),
		addresses: surfaceAddresses(workspace, manifest),
		processorAddresses: processorAddresses(workspace, manifest),
		metroPorts: metroPorts(workspace, manifest),
		fakes,
		workspaceServesFakes: process.env[WORKSPACE_FAKES_ENV] === '1',
		credentialFakes,
		...(objectWebhooks.length > 0 ? { objectWebhooks } : {}),
		...(inboxRelay ? { inboxRelay } : {}),
		apps: (containers) =>
			appServices(
				workspace,
				manifest,
				containers,
				credentials,
				fakes,
				credentialFakes,
				options.appImages,
			),
		...(options.start === undefined ? {} : { start: options.start }),
		...(options.progress ? { progress: options.progress } : {}),
	});

	await savePortState(workspace.root, { ...result.ports });
	for (const { key, from, to } of result.moved) {
		console.log(
			`⚠️  Port ${from} (${key}) is held by another process; moved to ${to}.`,
		);
	}

	// A container that could not be moved to its generated login keeps the
	// one it takes, and that is what later runs use.
	if (result.credentials !== credentials) {
		await saveLocalCredentials(workspace, result.credentials);
	}
	for (const outcome of result.logins) {
		if (outcome.notice) console.log(outcome.notice);
	}

	// With the manifest, so `gkm dev` can say what the workspace declares
	// without discovering it a second time.
	return { ...result, manifest, background };
}

/**
 * Where MinIO posts each watched bucket's events under `gkm dev`: the dev
 * server of the app that builds the worker running the bucket's subscribers,
 * on the host, on that app's port — the process that relays them onto the
 * broker.
 *
 * None where the broker is SNS: there a bucket's events come from a topic, and
 * nothing relays them. None for a worker no app can build — `gkm build` says
 * so; a dev loop has nothing to post to.
 */
export function localObjectWebhooks(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	options: {
		background: Readonly<Record<string, readonly string[]>>;
		subscribers: Readonly<Record<string, readonly BoundSubscriber[]>>;
		/** The local logins' seed, which derives each bucket's token. */
		seed?: string;
	},
): ObjectWebhook[] {
	if (backendsOf(workspace).events === 'sns') return [];

	const watched = watchedBuckets(manifest, options.subscribers);
	if (watched.size === 0) return [];

	let units: WorkerUnit[];
	try {
		units = workerUnits(workspace, manifest, options.background);
	} catch (error) {
		if (error instanceof WorkerHasNoApp) return [];
		throw error;
	}

	const hooks: ObjectWebhook[] = [];
	for (const [bucket, worker] of watched) {
		const app = units.find((unit) => unit.id === worker)?.app;
		const port = app ? workspace.apps[app]?.port : undefined;
		if (!port) continue;
		hooks.push({
			bucket,
			endpoint: `http://${HOST_GATEWAY}:${port}${objectsRoute(bucket)}`,
			token: objectsWebhookToken(workspace.name, bucket, options.seed),
		});
	}
	return hooks;
}

/**
 * Where Mailpit posts each message it receives, locally: the relay route on
 * the dev server of the app that builds the worker running the inbox
 * subscribers, through the host's gateway — as MinIO reaches a bucket's
 * subscribers. `undefined` with no inbox subscriber, or none an app builds.
 */
export function localInboxWebhook(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	options: {
		background: Readonly<Record<string, readonly string[]>>;
		subscribers: Readonly<Record<string, readonly BoundSubscriber[]>>;
		seed?: string;
	},
): string | undefined {
	const worker = inboxRelayWorker(manifest, options.subscribers);
	if (!worker) return undefined;

	let units: WorkerUnit[];
	try {
		units = workerUnits(workspace, manifest, options.background);
	} catch (error) {
		if (error instanceof WorkerHasNoApp) return undefined;
		throw error;
	}
	const app = units.find((unit) => unit.id === worker)?.app;
	const port = app ? workspace.apps[app]?.port : undefined;
	if (!port) return undefined;
	return inboxWebhookUrl(
		`http://${HOST_GATEWAY}:${port}`,
		inboxRelayToken(workspace.name, options.seed),
	);
}

/**
 * Where each mobile app's Metro runs: its app's port, which `gkm exec` hands
 * Expo as `RCT_METRO_PORT`. Kept apart from the surfaces' addresses — a phone
 * reaches Metro by `exp://`, not through the edge.
 */
export function metroPorts(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
): Record<string, number> {
	const ports: Record<string, number> = {};
	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration.kind !== 'mobile-app') continue;
		const port = workspace.apps[appKey(id)]?.port;
		if (port) ports[id] = port;
	}
	return ports;
}

/**
 * Where each file server's processors answer locally: the dev server of the
 * app holding them, which `gkm dev` mounts them on — the same app whose build
 * writes their unit deployed.
 */
export function processorAddresses(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
): Record<string, string> {
	const addresses: Record<string, string> = {};
	for (const unit of processorUnits(workspace, manifest)) {
		const port = workspace.apps[unit.app]?.port;
		if (port) addresses[unit.id] = localAddress(port);
	}
	return addresses;
}

/**
 * Where each declared surface and site answers locally.
 *
 * The addresses come from the ports the workspace already assigns; which
 * construct sits at which one comes from the manifest. That split is the point:
 * this used to answer "who may call whom" by listing every app the workspace
 * runs, which is a different question that happened to give the same answer in
 * a single-repo workspace and no answer at all deployed. Now it answers only
 * "where does this construct answer", and the graph answers the rest.
 *
 * A site is matched to its app by `path`, because that is the one thing a site
 * declaration and a workspace app both name. Surfaces are matched to the
 * backend app: every `rest-api` in a process answers on that process's port, so
 * an app serving both its own API and an auth server publishes one address
 * twice — which is exactly what it does at runtime.
 */
export function surfaceAddresses(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	/**
	 * How an app is addressed: on the host by default, or — for the compose
	 * apps — by service name on the compose network.
	 */
	at: (app: string, port: number) => string = (_app, port) =>
		localAddress(port),
): Record<string, string> {
	const addresses: Record<string, string> = {};

	for (const [id, declaration] of Object.entries(manifest)) {
		if (
			declaration.kind !== 'rest-api' &&
			declaration.kind !== 'websocket-api' &&
			declaration.kind !== 'site'
		)
			continue;

		// Every site and every surface is its own app, keyed by its id the way
		// the derivation keyed it.
		const host = appKey(id);
		const port = workspace.apps[host]?.port;

		if (port) addresses[id] = at(host, port);
	}

	return addresses;
}

/** Where a local process answers, given the port the workspace gave it. */
function localAddress(port: number): string {
	return `http://localhost:${port}`;
}

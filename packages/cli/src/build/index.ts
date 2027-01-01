import { existsSync, readFileSync } from 'node:fs';
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import type { Cron } from '@geekmidas/constructs/crons';
import type { Endpoint } from '@geekmidas/constructs/endpoints';
import type { Function } from '@geekmidas/constructs/functions';
import type { Processor } from '@geekmidas/constructs/processors';
import type { Queue } from '@geekmidas/constructs/queue';
import type { Subscriber } from '@geekmidas/constructs/subscribers';
import type { Topic } from '@geekmidas/constructs/topic';
import type { WebSocketRouteInfo } from '@geekmidas/manifest';
import { type ConstructManifest, providedKeyFor } from '@geekmidas/manifest';
import {
	loadAppConfig,
	loadConfig,
	loadWorkspaceConfig,
	NotABackendApp,
} from '../config';
import {
	normalizeHooksConfig,
	normalizeProductionConfig,
	normalizeTelescopeConfig,
} from '../dev';
import { GkmError } from '../errors';
import {
	CronGenerator,
	cacheBackendsIn,
	driversFor,
	EndpointGenerator,
	eventsBackendsIn,
	FunctionGenerator,
	type GeneratedConstruct,
	opensKmsKeys,
	publishesToApiGateway,
	QueueGenerator,
	SubscriberGenerator,
	TopicGenerator,
	WorkerGenerator,
	workerBundleName,
	workerEntryDir,
} from '../generators';
import type { ClientTelemetryDefault } from '../generators/clientTelemetry.js';
import {
	ProcessorGenerator,
	processorBundleName,
	processorEntryDir,
	processorInfo,
} from '../generators/ProcessorGenerator';
import {
	routeTelemetry,
	type TelemetryContext,
	telemetryFor,
	writeTelemetryModule,
} from '../generators/telemetry';
import { generateOpenApi } from '../openapi.js';
import { stageProviders } from '../providers/resolution.js';
import {
	type ConstructSource,
	type DiscoverOptions,
	discover,
} from '../reconcile/discover.js';
import {
	type Backends,
	manifestModule,
	withHandlers,
} from '../reconcile/emit.js';
import { CommandFailed, DEFAULT_TIMEOUT_MS } from '../run';
import { LocalSandbox } from '../sandbox/local';
import { keyFingerprint } from '../secrets/encryption';
import { stageSampleRate } from '../telemetry/config.js';
import { surfaceClientTraced, telemetryOf } from '../telemetry/edges.js';
import type {
	BuildOptions,
	BuildResult,
	CacheBackend,
	CronInfo,
	EventsBackend,
	FunctionInfo,
	GkmConfig,
	MainProvider,
	ProcessorInfo,
	QueueInfo,
	RouteInfo,
	Routes,
	SubscriberInfo,
} from '../types';
import { DEFAULT_EMAIL } from '../types.js';
import {
	cacheBackendFor,
	eventsBackendFor,
	providerOf,
} from '../workspace/backends.js';
import {
	allConstructGlobs,
	getAppBuildOrder,
	getAppGkmConfig,
	type NormalizedAppConfig,
	type NormalizedWorkspace,
} from '../workspace/index.js';
import { writeStageTypes } from '../workspace/stageTypes.js';
import { protectedSubdomains, wildcardSite } from '../workspace/subdomains.js';
import type { StageTelemetryConfig } from '../workspace/types.js';
import { appOutputDir, sharedDirectoryTree } from './outputDir';
import {
	handlerDriversFor,
	ownersContext,
	reachedBy,
	servedBy,
} from './owners';
import {
	selfServingSurface,
	writeSurfaceEntry,
	writeSurfaceServer,
} from './surfaceEntry';
import type {
	BuildContext,
	NormalizedHooksConfig,
	NormalizedProductionConfig,
	NormalizedTelescopeConfig,
} from './types';
import { writeWebSocketLambdas } from './websocketLambdas';
import {
	isUnder,
	processorUnits,
	type WorkerUnit,
	workerUnits,
} from './workers';

const logger = console;

/**
 * Where `gkm build --stage` leaves the key its bundle's secrets were encrypted
 * with, beside the bundle in `.gkm/server/` and readable by its owner alone.
 */
export const MASTER_KEY_FILE = 'master.key';

/**
 * What a build run at the workspace root reads.
 *
 * One backend app there, and it is that app's config, so its own `openapi`
 * and `telescope` settings still apply. Otherwise it is the workspace's: every
 * construct glob, and the backends they resolve to.
 */
function rootGkmConfig(workspace: NormalizedWorkspace): GkmConfig {
	const backends = Object.entries(workspace.apps).filter(
		([, app]) => app.type === 'backend',
	);
	const only = backends.length === 1 ? backends[0] : undefined;
	const own = only ? getAppGkmConfig(workspace, only[0]) : undefined;

	return (
		own ?? {
			stages: workspace.stages,
			...(workspace.deploy ? { deploy: workspace.deploy } : {}),
			constructs: allConstructGlobs(workspace),
		}
	);
}

/** Directories under `.gkm/` that the removed per-provider builds wrote. */
const SUPERSEDED_OUTPUT = [
	'aws-apigatewayv1',
	'aws-apigatewayv2',
	'aws-lambda',
];

/** Whether `--provider` named something a build can target. */
export function isMainProvider(value: string): value is MainProvider {
	return value === 'aws' || value === 'server';
}

export class UnknownBuildProvider extends GkmError {
	constructor(readonly provider: string) {
		super(
			`'${provider}' is not a build target. Pass --provider aws or --provider server, or leave it out to build for where gkm.config.ts deploys.`,
		);
		this.name = 'UnknownBuildProvider';
	}
}

/** `--cache` named something that is not a cache backend. */
export class UnknownCacheBackend extends GkmError {
	constructor(readonly backend: string) {
		super(
			`'${backend}' is not a cache backend. Pass --cache upstash, elasticache, db or redis, or leave it out to register the deploy target's.`,
		);
		this.name = 'UnknownCacheBackend';
	}
}

export async function buildCommand(
	options: BuildOptions,
): Promise<BuildResult> {
	// Load config with workspace detection
	const loadedConfig = await loadWorkspaceConfig();
	// The declared stages as types, beside the clients the build writes.
	await writeStageTypes(
		loadedConfig.workspace.root,
		loadedConfig.workspace.stages,
	);

	// Route to workspace build mode for multi-app workspaces
	// BUT only if we're at the workspace root (prevents recursive builds when
	// Turbo runs gkm build in each app subdirectory)
	if (loadedConfig.type === 'workspace') {
		const cwd = resolve(process.cwd());
		const workspaceRoot = resolve(loadedConfig.workspace.root);
		const isAtWorkspaceRoot = cwd === workspaceRoot;

		// Turbo only when there is a subdirectory for it to descend into. With
		// every app at the root — or no apps at all — routing through it
		// re-enters this same directory: turbo runs the root package's `build`,
		// which is `gkm build`, which arrives here again.
		const someAppIsElsewhere = Object.values(loadedConfig.workspace.apps).some(
			(app) => resolve(workspaceRoot, app.path) !== workspaceRoot,
		);

		// `--app` names one app to build, wherever the command runs — an image
		// builds one app, and its directory may hold another.
		if (isAtWorkspaceRoot && someAppIsElsewhere && !options.app) {
			logger.log('📦 Detected workspace configuration');
			return workspaceBuildCommand(loadedConfig.workspace, options);
		}
	}

	// At the root there is no app to pick: the build reads every construct the
	// globs find and writes one manifest and a spec per surface. Asking
	// package.json which app this is was a question only a subdirectory has.
	//
	// In a subdirectory the app is the one whose path holds it — unless
	// `--app` says which, because two apps can share one directory.
	const { config, appName, appRoot } =
		loadedConfig.type !== 'workspace'
			? { config: await loadConfig(), appRoot: process.cwd() }
			: options.app
				? namedApp(loadedConfig.workspace, options.app)
				: resolve(process.cwd()) === resolve(loadedConfig.workspace.root)
					? {
							config: rootGkmConfig(loadedConfig.workspace),
							appRoot: process.cwd(),
						}
					: await appHere();

	// Where it deploys decides what it builds: one Lambda per construct for
	// AWS, one process for a server. `--provider` overrides it for a Dockerfile,
	// which builds a server whatever the project deploys to.
	const target = options.provider ?? providerOf(loadedConfig.workspace);
	const workspaceRoot = loadedConfig.workspace.root;

	const output = await buildOneApp({
		config,
		options,
		workspace: loadedConfig.workspace,
		appRoot,
		...(appName ? { appName } : {}),
		target,
	});

	// Inside an app, its handlers are all there is to write: the manifest is
	// the application's, and only the root has all of it.
	if (resolve(appRoot) === resolve(workspaceRoot)) {
		await writeManifest({
			workspaceRoot,
			target,
			builds: output.built ? [output.built] : [],
			constructs: await declaredIn(
				config,
				workspaceRoot,
				stageOf(loadedConfig.workspace, options.stage, options.profile),
			),
			backends: backendsOf(loadedConfig.workspace),
			...(loadedConfig.workspace.protectedSubdomains
				? { protectedSubdomains: loadedConfig.workspace.protectedSubdomains }
				: {}),
		});
	}

	return output;
}

/** The app this directory is part of, by its path. */
async function appHere(): Promise<{
	config: GkmConfig;
	appName: string;
	appRoot: string;
}> {
	const { gkmConfig, appName } = await loadAppConfig();
	return { config: gkmConfig, appName, appRoot: process.cwd() };
}

/** The app `--app` names, built from its own directory. */
function namedApp(
	workspace: NormalizedWorkspace,
	appName: string,
): { config: GkmConfig; appName: string; appRoot: string } {
	const app = workspace.apps[appName];
	if (!app) throw new UnknownBuildApp(appName, Object.keys(workspace.apps));
	const config = getAppGkmConfig(workspace, appName);
	if (!config) throw new NotABackendApp(appName);
	return { config, appName, appRoot: join(workspace.root, app.path) };
}

/** `--app` named no app in the workspace. */
export class UnknownBuildApp extends GkmError {
	constructor(
		readonly app: string,
		readonly apps: readonly string[],
	) {
		super(
			`'${app}' is not an app in this workspace. Pass --app with one of: ${apps.join(', ')}.`,
		);
		this.name = 'UnknownBuildApp';
	}
}

/** What the workspace declares, read through a config's globs. */
async function declaredIn(
	config: GkmConfig,
	cwd: string,
	asked: Partial<Pick<DiscoverOptions, 'providers'>>,
): Promise<ConstructManifest> {
	return discover({ patterns: config.constructs, cwd, ...asked });
}

/** The stage a build's constructs are asked for: `--stage`, if it was given. */
function stageOf(
	workspace: NormalizedWorkspace | undefined,
	stage: string | undefined,
	profile: string | undefined,
): Partial<Pick<DiscoverOptions, 'providers'>> {
	return workspace && stage
		? {
				providers: stageProviders(workspace, stage, {
					...(profile ? { profile } : {}),
				}),
			}
		: {};
}

/**
 * The backend choices the manifest records — answered by the deploy target,
 * the same place reconcile and the build's drivers read them.
 */
function backendsOf(workspace: { deploy?: { default?: string } }): {
	cache: CacheBackend;
	email: typeof DEFAULT_EMAIL;
} {
	return {
		cache: cacheBackendFor(providerOf(workspace)),
		email: DEFAULT_EMAIL,
	};
}

/** One app's build, from its config and the command's options. */
async function buildOneApp(input: {
	config: GkmConfig;
	options: BuildOptions;
	workspace: NormalizedWorkspace;
	appRoot: string;
	/** The workspace app being built, when it is known. */
	appName?: string;
	target: MainProvider;
}): Promise<AppBuildOutput> {
	const { config, options, workspace, appRoot, appName, target } = input;

	// One answer for which backends this app uses, read once — from the
	// deploy target, which is the same place reconcile reads it. The build
	// registers drivers for it and records it in the manifest, so a deploy
	// cannot pick differently and hand the running code a URL it has no driver
	// for.
	//
	// `--cache` is the one exception: the stack `gkm compose` runs has its own
	// Redis whatever the target, and its Dockerfiles say so.
	const cacheBackend = options.cache ?? cacheBackendFor(providerOf(workspace));
	const eventsBackend = eventsBackendFor(providerOf(workspace));

	const production = normalizeProductionConfig(options.production ?? false);
	if (production) {
		logger.log(`🏭 Building for PRODUCTION`);
	}

	logger.log(`Building for ${target}`);
	logger.log(`Loading constructs from: ${formatRoutes(config.constructs)}`);

	// Normalize telescope configuration (disabled in production)
	const telescope = production
		? undefined
		: normalizeTelescopeConfig(config.telescope);
	if (telescope) {
		logger.log(`🔭 Telescope enabled at ${telescope.path}`);
	}

	const hooks = normalizeHooksConfig(config.hooks, appRoot);
	if (hooks) {
		logger.log(`🪝 Server hooks enabled`);
	}

	return buildApp({
		config,
		workspaceRoot: workspace.root,
		appRoot,
		...(appName ? { app: appName } : {}),
		target,
		enableOpenApi: options.enableOpenApi ?? false,
		cacheBackend,
		eventsBackend,
		production,
		telescope,
		hooks,
		skipBundle: options.skipBundle ?? false,
		stage: options.stage,
		...(options.profile ? { profile: options.profile } : {}),
		workspaceName: workspace.name,
		workspace,
	});
}

/** What one app's build needs, once its config has been read. */
export interface BuildAppInput {
	config: GkmConfig;
	workspaceRoot: string;
	/** The app being built — the directory a surface's `path` names. */
	appRoot: string;
	/**
	 * The workspace app being built, `webhooks`. Its directory alone does not
	 * say: two surfaces can name one folder, and each is an app with its own
	 * endpoints. Without it, the first app whose path is `appRoot`.
	 */
	app?: string;
	/** Where the build deploys: one Lambda per construct, or one process. */
	target: MainProvider;
	enableOpenApi: boolean;
	cacheBackend: CacheBackend;
	/**
	 * The broker the target puts topics and queues on. Its driver is registered
	 * only when the app declares one — see `eventsBackendsIn`.
	 */
	eventsBackend: EventsBackend;
	production?: NormalizedProductionConfig;
	telescope?: NormalizedTelescopeConfig;
	/**
	 * Serve the declared database's read-only JSON API at `/__gkm/db`. Only
	 * `gkm dev` asks: it hands every row to whoever can reach the port.
	 */
	databaseApi?: boolean;
	hooks?: NormalizedHooksConfig;
	skipBundle?: boolean;
	stage?: string;
	profile?: string;
	/** Re-import changed modules — `gkm dev` rebuilding after an edit. */
	bustCache?: boolean;
	/** The workspace's name — telemetry's `service.namespace`. */
	workspaceName?: string;
	/**
	 * The workspace the app is in: which workers this app hosts — runs under
	 * `gkm dev`, carries the entries of in an image — is read off it. See
	 * `workerUnits`.
	 */
	workspace: NormalizedWorkspace;
	/**
	 * Generate a server even when the globs find nothing.
	 *
	 * A build with nothing in it has nothing to deploy. A dev server with
	 * nothing in it is how a project starts: it runs, and the first endpoint
	 * written appears on the next rebuild.
	 */
	serveEmpty?: boolean;
}

export interface AppBuildOutput extends BuildResult {
	/**
	 * Where its server's entry is written — `.gkm/server`, or a tree of its own
	 * under it when its directory holds another surface. See `appOutputDir`.
	 */
	serverDir?: string;
	/**
	 * The surface the entry starts, when the app's surface serves itself — its
	 * `app.ts` exports the construct's own `app`, with no `createApp` to call.
	 */
	selfServing?: string;
	/** Where the generated server serves the database's JSON API, if it does. */
	databaseApi?: string;
	/**
	 * The workers whose crons, consumers and subscribers this process runs —
	 * under `gkm dev`, those this app hosts.
	 */
	workers?: string[];
	/** What it generated, for the application's manifest. */
	built?: AppBuild;
}

/** One app's generated handlers, as the application's manifest records them. */
export interface AppBuild {
	/** The surface its endpoints are served on. */
	surface?: string;
	routes: RouteInfo[];
	functions: FunctionInfo[];
	crons: CronInfo[];
	subscribers: SubscriberInfo[];
	queues: QueueInfo[];
	/** The file servers' processors whose unit this app builds. */
	processors?: ProcessorInfo[];
	/** A WebSocket surface's routes, each a Lambda on AWS. */
	websocketRoutes?: WebSocketRouteInfo[];
}

/**
 * Write the application's manifest: every declared construct, with what each
 * app generated folded into it.
 *
 * The manifest belongs to the whole application, so only the root writes it —
 * once, after every app has built, from the constructs the workspace declares.
 * An app's own build generates its handlers and nothing else.
 */
export async function writeManifest(input: {
	workspaceRoot: string;
	target: MainProvider;
	builds: readonly AppBuild[];
	constructs: ConstructManifest;
	backends: Backends;
	/** The workspace's `protectedSubdomains`, for a wildcard site's. */
	protectedSubdomains?: readonly string[];
}): Promise<void> {
	const { workspaceRoot, target, builds, constructs } = input;
	// A wildcard site's protected labels are read off the whole workspace,
	// which a deploy config never sees: they are written beside the backends.
	const backends: Backends = wildcardSite(constructs)
		? {
				...input.backends,
				protectedSubdomains: protectedSubdomains(
					constructs,
					input.protectedSubdomains,
				),
			}
		: input.backends;
	const manifestDir = join(workspaceRoot, '.gkm', 'manifest');
	await mkdir(manifestDir, { recursive: true });

	// One manifest, for the target this build is for. The other target's,
	// left by an earlier build, would describe an application that is not
	// being deployed.
	const other = target === 'aws' ? 'server' : 'aws';
	await rm(join(manifestDir, `${other}.ts`), { force: true });

	// Discovery nested every handler; the build says where it wrote each one.
	const folded = withHandlers(constructs, {
		routes: builds.flatMap((build) =>
			build.routes.map((route) =>
				build.surface ? { ...route, surface: build.surface } : route,
			),
		),
		functions: builds.flatMap((build) => build.functions),
		crons: builds.flatMap((build) => build.crons),
		queues: builds.flatMap((build) => build.queues),
		subscribers: builds.flatMap((build) => build.subscribers),
		processors: builds.flatMap((build) => build.processors ?? []),
		websocketRoutes: builds.flatMap((build) => build.websocketRoutes ?? []),
	});

	const path = join(manifestDir, `${target}.ts`);
	await writeFile(path, manifestModule(folded, backends));
	logger.log(`Manifest: ${relative(process.cwd(), path)}`);
}

/**
 * Turn one app's constructs into its generated entry.
 *
 * `gkm build` and `gkm dev` both run this. They used to be two copies of it,
 * and every time the build learned something about constructs — that the
 * entry takes its logger from the surface, that an auth server serves itself —
 * dev did not, and failed on exactly the apps the build had learned to handle.
 */
export async function buildApp(input: BuildAppInput): Promise<AppBuildOutput> {
	const {
		config,
		workspaceRoot,
		appRoot,
		target,
		enableOpenApi,
		cacheBackend,
		eventsBackend,
		production,
		telescope,
		databaseApi,
		hooks,
		bustCache = false,
	} = input;

	const constructGlobs = config.constructs;

	// Which app this is: the caller's name for it, since its directory may
	// hold another.
	const appName = appNameOf(input);

	// Discovery imports application code, so it runs once here and everything
	// downstream reads what it wrote — a deploy config calling it would evaluate
	// the whole runtime graph inside its own toolchain. It runs before the build
	// context rather than after the generators because the entry point's drivers
	// are decided from it.
	// With a stage, each construct says what backs it there — so one nothing
	// creates on it stops the build, not the deploy.
	const asked = stageOf(input.workspace, input.stage, input.profile);
	const constructSources: Record<string, ConstructSource> = {};
	const background: Record<string, string[]> = {};
	const served: Record<string, string[]> = {};
	const declared = constructGlobs
		? await discover({
				patterns: constructGlobs,
				cwd: appRoot,
				bustCache,
				sources: constructSources,
				background,
				served,
				...asked,
			})
		: {};

	// Where its output goes — a tree of its own when another surface shares
	// its directory.
	const tree = sharedDirectoryTree(declared, workspaceRoot, appRoot, appName);
	const outputOf = (target: MainProvider) =>
		appOutputDir(appRoot, target, tree);
	const serverDir = outputOf('server');

	// A surface that serves itself is started, not generated for: its routes
	// are the construct's, and the entry only has to call it.
	const selfServing = selfServingSurface({
		declared,
		sources: constructSources,
		workspaceRoot,
		appRoot,
		app: appName,
	});

	if (selfServing) {
		await writeSurfaceEntry(
			serverDir,
			selfServing.source,
			served[selfServing.id] ?? [],
		);
		// Its entry starts telemetry the way a generated one does, from the
		// surface's own edge.
		const telemetry = telemetryFor({
			node: telemetryOf(declared, selfServing.id),
			appRoot,
			app: appName,
			cwd: workspaceRoot,
			serviceName: selfServing.id,
			...(input.workspaceName && { workspaceName: input.workspaceName }),
		});
		await writeTelemetryModule(serverDir, telemetry);
		logger.log(
			`Generated a server for ${selfServing.id} from its own declaration`,
		);

		// An image needs a process that listens, which the dev entry is not.
		if (production?.bundle && !input.skipBundle) {
			const outputDir = serverDir;
			const entryPoint = await writeSurfaceServer(outputDir, {
				...production,
				...(telemetry ? { telemetry } : {}),
				trustedOriginsKey: providedKeyFor(
					selfServing.id,
					'rest-api',
					'trustedOrigins',
				),
			});
			const { bundleServer } = await import('./bundler');
			await bundleServer({
				entryPoint,
				outputDir: join(outputDir, 'dist'),
				minify: production.minify,
				sourcemap: false,
				external: production.external,
				...(input.stage ? { stage: input.stage } : {}),
				...(input.profile ? { profile: input.profile } : {}),
			});
			logger.log(
				`✅ Bundle complete: ${relative(appRoot, join(outputDir, 'dist', 'server.mjs'))}`,
			);
		}

		// On AWS a WebSocket surface is API Gateway's: a Lambda per route,
		// each folded into the manifest as its route's handler.
		const surface = declared[selfServing.id];
		if (target === 'aws' && surface?.kind === 'websocket-api') {
			const websocketRoutes = await writeWebSocketLambdas({
				outputDir: outputOf('aws'),
				appRoot,
				workspaceRoot,
				surface: selfServing.source,
				declaration: surface,
			});
			logger.log(
				`Generated ${websocketRoutes.length} API Gateway handlers for ${selfServing.id}`,
			);
			return {
				selfServing: selfServing.id,
				serverDir,
				built: {
					surface: selfServing.id,
					routes: [],
					functions: [],
					crons: [],
					subscribers: [],
					queues: [],
					websocketRoutes,
				},
			};
		}

		return { selfServing: selfServing.id, serverDir };
	}

	const derived = ownersContext({
		declared,
		sources: constructSources,
		workspaceRoot,
		appRoot,
		app: appName,
		databaseApi,
	});

	const buildContext: BuildContext = {
		...derived,
		telescope,
		hooks,
		production,
		constructGlobs,
		cacheBackend,
		// Mail is SMTP everywhere; the provider is whatever the stage's URL
		// names, so there is no choice to read here.
		emailBackend: DEFAULT_EMAIL,
		...(input.workspace?.domains ? { domains: input.workspace.domains } : {}),
	};

	// Initialize generators
	const endpointGenerator = new EndpointGenerator();
	const functionGenerator = new FunctionGenerator();
	const cronGenerator = new CronGenerator();
	const subscriberGenerator = new SubscriberGenerator();
	const queueGenerator = new QueueGenerator();
	const topicGenerator = new TopicGenerator();

	// One glob, every kind.
	//
	// Six globs was six things to keep in step, and a handler in the wrong
	// directory simply never loaded. It was never necessary: each generator
	// already filters what it loads by a type predicate — `Endpoint.isEndpoint`,
	// `Cron.isCron` — so which *kind* a module exports comes from the value, and
	// the glob only ever had to say where to look. It says it once.
	const code = constructGlobs;

	const [
		loadedEndpoints,
		allFunctions,
		allCrons,
		allSubscribers,
		allQueues,
		allTopics,
	] = await Promise.all([
		endpointGenerator.load(code, appRoot, bustCache),
		functionGenerator.load(code, appRoot, bustCache),
		cronGenerator.load(code, appRoot, bustCache),
		subscriberGenerator.load(code, appRoot, bustCache),
		queueGenerator.load(code, appRoot, bustCache),
		topicGenerator.load(code, appRoot, bustCache),
	]);

	const allEndpoints = servedBy(loadedEndpoints, derived.surface);

	// The workers this app hosts: `gkm dev` runs their crons, consumers and
	// subscribers in this app's process, and an image build writes their
	// entries beside its server's. Every app's glob finds every worker's work;
	// only the one host runs it, so a second surface never does.
	const hosted = workerUnits(input.workspace, declared, background).filter(
		(unit) => unit.app === appName,
	);
	const hostedIds = new Set(hosted.map((unit) => unit.id));
	const appRootAbs = resolve(appRoot);
	const hostedHere = <
		T extends { construct: { owner?: string }; path: { absolute: string } },
	>(
		list: T[],
	) =>
		list.filter(({ construct, path }) =>
			construct.owner !== undefined
				? hostedIds.has(construct.owner)
				: // Built from no worker: the app whose directory holds it.
					isUnder(path.absolute, appRootAbs),
		);
	// The processors whose unit this app builds: a file server's are all
	// built by one app, the one holding the most of their files.
	const processorGenerator = new ProcessorGenerator();
	const loadedProcessors = await processorGenerator.load(
		code,
		appRoot,
		bustCache,
	);
	const hostedUnits = input.workspace
		? processorUnits(input.workspace, declared).filter(
				(unit) => unit.app === appName,
			)
		: [];
	const hostedProcessors = input.workspace
		? loadedProcessors.filter(({ construct }) =>
				hostedUnits.some((unit) => unit.id === construct.surfaceId),
			)
		: loadedProcessors;

	const hostedCrons = hostedHere(allCrons);
	const hostedQueues = hostedHere(allQueues);
	const hostedSubscribers = hostedHere(allSubscribers);

	// A RestApi's production image answers HTTP and nothing else: its
	// workers' work runs in each worker's own image. Under `gkm dev` — and for
	// a project with no surface — the host's process runs it.
	const servesOnly = Boolean(production?.enabled && derived.surface);
	const inProcess = servesOnly
		? { crons: [], queues: [], subscribers: [] }
		: {
				crons: hostedCrons,
				queues: hostedQueues,
				subscribers: hostedSubscribers,
			};

	// The drivers its entry registers, for what this process reaches and
	// nothing another one does — a surface that reaches no cache never
	// resolves a cache client.
	const reach = derived.surface
		? reachedBy(
				declared,
				[
					derived.surface.id,
					...(servesOnly ? [] : hosted.map((unit) => unit.id)),
					// Under `gkm dev` the processors run here too, and read their
					// file server's bucket.
					...(production?.enabled
						? []
						: hostedUnits.flatMap((unit) => {
								const server = declared[unit.id];
								return server?.kind === 'file-server'
									? [unit.id, server.of]
									: [unit.id];
							})),
				],
				[
					...allEndpoints,
					...allFunctions,
					...inProcess.crons,
					...inProcess.queues,
					...inProcess.subscribers,
					...(production?.enabled ? [] : hostedProcessors),
				],
			)
		: declared;
	Object.assign(
		buildContext,
		runtimeDrivers({ appRoot, reach, cacheBackend, eventsBackend, target }),
	);
	// On AWS each construct is a Lambda of its own, so each handler registers
	// what its construct reaches rather than what the whole app does.
	if (target === 'aws') {
		buildContext.handlerDrivers = handlerDriversFor({
			declared,
			appRoot,
			cacheBackend,
			eventsBackend,
		});
	}

	// Decided by the process's edge to a `Telemetry` node, never by which
	// packages happen to be installed: with the edge, the server's entry
	// starts the SDK — and the build fails without what it needs; without it,
	// the entry loads nothing. The `gkm dev` entry starts it the same way.
	if (target === 'server') {
		buildContext.telemetry = telemetryFor({
			node: processTelemetry(
				declared,
				derived.surface?.id,
				servesOnly ? [] : hosted.map((unit) => unit.id),
			),
			appRoot,
			app: appName,
			cwd: workspaceRoot,
			serviceName: derived.surface?.id ?? basename(appRoot),
			...(input.workspaceName && { workspaceName: input.workspaceName }),
			routes: routeTelemetry(allEndpoints.map(({ construct }) => construct)),
		});
	}

	logger.log(`Found ${allEndpoints.length} endpoints`);
	logger.log(`Found ${allFunctions.length} functions`);
	logger.log(`Found ${allCrons.length} crons`);
	logger.log(`Found ${allSubscribers.length} subscribers`);
	logger.log(`Found ${allQueues.length} queues`);
	logger.log(`Found ${allTopics.length} topics`);

	if (
		!input.serveEmpty &&
		allEndpoints.length === 0 &&
		allFunctions.length === 0 &&
		allCrons.length === 0 &&
		allSubscribers.length === 0 &&
		allQueues.length === 0 &&
		allTopics.length === 0
	) {
		logger.log(
			'No endpoints, functions, crons, subscribers, queues, or topics found to process',
		);
		return { serverDir };
	}

	if (servesOnly && production) {
		buildContext.production = { ...production, subscribers: 'exclude' };
	}

	// `gkm dev` serves the processors this app holds in its own process, under
	// a route the local edge rewrites each pattern onto.
	if (target === 'server' && !production?.enabled && hostedProcessors.length) {
		await processorGenerator.buildDev(serverDir, hostedProcessors);
		buildContext.devProcessors = true;
	}

	const result = await buildForTarget(
		target,
		buildContext,
		appRoot,
		outputOf(target),
		workspaceRoot,
		endpointGenerator,
		functionGenerator,
		cronGenerator,
		subscriberGenerator,
		queueGenerator,
		topicGenerator,
		allEndpoints,
		allFunctions,
		inProcess.crons,
		inProcess.subscribers,
		inProcess.queues,
		allTopics,
		enableOpenApi,
		input.skipBundle ?? false,
		input.stage,
		input.profile,
	);

	// Each Worker this app carries: its own entry, and — bundling — its own
	// bundle beside the server's, which the worker's image copies out.
	if (target === 'server' && production?.enabled) {
		await buildWorkers({
			// Its own drivers, for what the worker reaches.
			context: (workerId, work) => ({
				...buildContext,
				...runtimeDrivers({
					appRoot,
					reach: reachedBy(declared, [workerId], work),
					cacheBackend,
					eventsBackend,
					target,
				}),
			}),
			telemetry: (workerId) =>
				telemetryFor({
					node: telemetryOf(declared, workerId),
					appRoot,
					app: appName,
					cwd: workspaceRoot,
					serviceName: workerId,
					...(input.workspaceName && {
						workspaceName: input.workspaceName,
					}),
				}),
			workers: hosted,
			serverDir,
			crons: hostedCrons,
			queues: hostedQueues,
			subscribers: hostedSubscribers,
			bundle: Boolean(production.bundle && !input.skipBundle),
			...(input.stage ? { stage: input.stage } : {}),
			...(input.profile ? { profile: input.profile } : {}),
		});
	}

	// Each processor, for the manifest: a Lambda each on AWS; on a server, the
	// entry of its file server's unit — written, and bundled, for an image.
	let processors: ProcessorInfo[] = [];
	if (target === 'aws') {
		processors = await processorGenerator.build(
			buildContext,
			hostedProcessors,
			outputOf(target),
			{ target, root: workspaceRoot },
		);
	} else if (production?.enabled) {
		processors = await buildProcessors({
			// The unit reaches its bucket and what its processors depend on, all
			// in the declarations: the app's drivers cover it.
			context: buildContext,
			units: hostedUnits.map((unit) => unit.id),
			serverDir,
			processors: hostedProcessors,
			// The file server's own edge decides, as a worker's does.
			telemetry: (fileServerId) =>
				telemetryFor({
					node: telemetryOf(declared, fileServerId),
					appRoot,
					app: appName,
					cwd: workspaceRoot,
					serviceName: fileServerId,
					...(input.workspaceName && {
						workspaceName: input.workspaceName,
					}),
				}),
			workspaceRoot,
			bundle: Boolean(production.bundle && !input.skipBundle),
			...(input.stage ? { stage: input.stage } : {}),
			...(input.profile ? { profile: input.profile } : {}),
		});
	}
	if (processors.length > 0 && result.built) {
		result.built = { ...result.built, processors };
	}

	// One spec per surface, from the endpoints the build already loaded rather
	// than from a second discovery pass over the same files.
	await generateOpenApi(
		allEndpoints.map(({ construct }) => construct),
		{
			openapi: config.openapi,
			root: workspaceRoot,
			...(input.workspace?.domains ? { domains: input.workspace.domains } : {}),
			...(derived.surface
				? clientTelemetry({
						manifest: declared,
						surfaceId: derived.surface.id,
						telemetry: input.workspace?.deploy?.telemetry,
						stage: input.stage,
						localStage: input.workspace?.stages.local ?? config.stages?.local,
					})
				: {}),
		},
	);

	return {
		...result,
		serverDir,
		...(buildContext.databaseApi
			? { databaseApi: buildContext.databaseApi.path }
			: {}),
		...(!servesOnly && hosted.length > 0
			? { workers: hosted.map((unit) => unit.id) }
			: {}),
	};
}

/**
 * The `Telemetry` node a process emits through: its surface's, or — where it
 * runs a worker's work, under `gkm dev` — that worker's.
 */
function processTelemetry(
	declared: ConstructManifest,
	surfaceId: string | undefined,
	workers: readonly string[],
): ReturnType<typeof telemetryOf> {
	for (const id of [...(surfaceId ? [surfaceId] : []), ...workers]) {
		const node = telemetryOf(declared, id);
		if (node) return node;
	}
	return undefined;
}

/**
 * The drivers a process's entry registers, from the declarations it reaches:
 * the cache's — the declaration for one that named its database, the deploy
 * target's default for one that named nowhere — and the broker's, only when
 * it reaches a topic or a queue (see `eventsBackendsIn`) — and, built for
 * AWS, the KMS cipher when it reaches an `Encryption` and the API Gateway
 * sink when it reaches a `WebSocketApi`.
 */
function runtimeDrivers(options: {
	appRoot: string;
	reach: ConstructManifest;
	cacheBackend: CacheBackend;
	eventsBackend: EventsBackend;
	target: MainProvider;
}): Pick<BuildContext, 'storageDrivers' | 'eventsBackends'> {
	const eventsBackends = eventsBackendsIn(options.reach, options.eventsBackend);
	return {
		storageDrivers: driversFor({
			appRoot: options.appRoot,
			cache: cacheBackendsIn(options.reach, options.cacheBackend),
			events: eventsBackends,
			kms: opensKmsKeys(options.reach, options.target),
			apiGatewayWebSockets: publishesToApiGateway(
				options.reach,
				options.target,
			),
		}),
		eventsBackends,
	};
}

/**
 * Write each worker's entry — and, for an image, bundle it — from the
 * runnables built from that worker, and nothing built from another.
 */
async function buildWorkers(input: {
	/** The build context for one worker's entry, given the work it runs. */
	context: (
		workerId: string,
		work: readonly GeneratedConstruct<any>[],
	) => BuildContext;
	/** What each worker's process starts OpenTelemetry with, by its id. */
	telemetry: (workerId: string) => TelemetryContext | undefined;
	workers: readonly WorkerUnit[];
	serverDir: string;
	crons: GeneratedConstruct<Cron<any, any, any, any>>[];
	queues: GeneratedConstruct<Queue<any, any, any, any, any, any>>[];
	subscribers: GeneratedConstruct<
		Subscriber<any, any, any, any, any, any, any>
	>[];
	bundle: boolean;
	stage?: string;
	profile?: string;
}): Promise<void> {
	const generator = new WorkerGenerator();
	for (const worker of input.workers) {
		const owned = <T extends { construct: { owner?: string } }>(list: T[]) =>
			list.filter(({ construct }) => construct.owner === worker.id);
		const crons = owned(input.crons);
		const queues = owned(input.queues);
		const subscribers = owned(input.subscribers);

		const telemetry = input.telemetry(worker.id);
		const context = input.context(worker.id, [
			...crons,
			...queues,
			...subscribers,
		]);
		const entryPoint = await generator.build({
			context,
			workerId: worker.id,
			...(telemetry ? { telemetry } : {}),
			outputDir: workerEntryDir(input.serverDir, worker.id),
			crons,
			queues,
			subscribers,
		});
		logger.log(
			`Generated worker ${worker.id}: ${crons.length} crons, ${queues.length} queues, ${subscribers.length} subscribers`,
		);

		if (!input.bundle) continue;
		const { bundleServer } = await import('./bundler');
		const outfile = workerBundleName(worker.id);
		await bundleServer({
			entryPoint,
			outputDir: join(input.serverDir, 'dist'),
			outfile,
			minify: context.production?.minify ?? false,
			sourcemap: false,
			external: context.production?.external ?? [],
			...(input.stage ? { stage: input.stage } : {}),
			...(input.profile ? { profile: input.profile } : {}),
			constructs: [...crons, ...queues, ...subscribers].map((c) => c.construct),
		});
		logger.log(
			`✅ Bundle complete: ${relative(process.cwd(), join(input.serverDir, 'dist', outfile))}`,
		);
	}
}

/**
 * Write each processor unit's entry — and, for an image, bundle it — from the
 * processors of its file server and no other.
 */
async function buildProcessors(input: {
	context: BuildContext;
	units: readonly string[];
	serverDir: string;
	processors: GeneratedConstruct<Processor<string, any, any, any>>[];
	/** What each unit starts OpenTelemetry with, by its file server's id. */
	telemetry: (fileServerId: string) => TelemetryContext | undefined;
	workspaceRoot: string;
	bundle: boolean;
	stage?: string;
	profile?: string;
}): Promise<ProcessorInfo[]> {
	const generator = new ProcessorGenerator();
	const infos: ProcessorInfo[] = [];
	for (const fileServerId of input.units) {
		const processors = input.processors.filter(
			({ construct }) => construct.surfaceId === fileServerId,
		);
		if (processors.length === 0) continue;

		const { context } = input;
		const telemetry = input.telemetry(fileServerId);
		const entryPoint = await generator.buildEntry({
			context,
			fileServerId,
			...(telemetry ? { telemetry } : {}),
			outputDir: processorEntryDir(input.serverDir, fileServerId),
			processors,
		});
		const handler = relative(input.workspaceRoot, entryPoint);
		for (const { key, construct } of processors) {
			infos.push(await processorInfo(key, construct, handler));
		}
		logger.log(
			`Generated processors for ${fileServerId}: ${processors.map(({ key }) => key).join(', ')}`,
		);

		if (!input.bundle) continue;
		const { bundleServer } = await import('./bundler');
		const outfile = processorBundleName(fileServerId);
		await bundleServer({
			entryPoint,
			outputDir: join(input.serverDir, 'dist'),
			outfile,
			minify: context.production?.minify ?? false,
			sourcemap: false,
			// Native packages are installed beside the bundle, for the image's
			// platform — never inlined.
			external: [
				...(context.production?.external ?? []),
				...new Set(processors.flatMap(({ construct }) => construct.native)),
			],
			...(input.stage ? { stage: input.stage } : {}),
			...(input.profile ? { profile: input.profile } : {}),
			constructs: processors.map((p) => p.construct),
		});
		logger.log(
			`✅ Bundle complete: ${relative(process.cwd(), join(input.serverDir, 'dist', outfile))}`,
		);
	}
	return infos;
}

/**
 * Whether the surface's generated client propagates trace context, and at
 * what rate: on when a site that calls it has an edge to a `Telemetry`
 * construct, at the stage's sample rate — every trace locally, and on a build
 * for no stage. Off for a stage that sends no telemetry.
 */
export function clientTelemetry(options: {
	manifest: ConstructManifest;
	surfaceId: string;
	telemetry?: Readonly<Record<string, StageTelemetryConfig>>;
	stage?: string;
	localStage?: string;
}): { telemetry?: ClientTelemetryDefault } {
	if (!surfaceClientTraced(options.manifest, options.surfaceId)) return {};
	const local = !options.stage || options.stage === options.localStage;
	const sampleRate = stageSampleRate(
		options.telemetry,
		options.stage ?? '',
		local,
	);
	return sampleRate === undefined ? {} : { telemetry: { sampleRate } };
}

/**
 * The app being built: the one the caller named, else the workspace app
 * whose path is the directory, else the directory's own name.
 */
function appNameOf(input: BuildAppInput): string {
	if (input.app) return input.app;
	const named = input.workspace
		? Object.entries(input.workspace.apps).find(
				([, app]) =>
					resolve(input.workspace!.root, app.path) === resolve(input.appRoot),
			)?.[0]
		: undefined;
	return named ?? basename(input.appRoot);
}

async function buildForTarget(
	target: MainProvider,
	context: BuildContext,
	appRoot: string,
	/**
	 * Where this app's handlers go — see `appOutputDir`. They live beside the
	 * app they import. What they are goes into the application's manifest,
	 * which the root writes, so every path is measured from there.
	 */
	outputDir: string,
	workspaceRoot: string,
	endpointGenerator: EndpointGenerator,
	functionGenerator: FunctionGenerator,
	cronGenerator: CronGenerator,
	subscriberGenerator: SubscriberGenerator,
	queueGenerator: QueueGenerator,
	topicGenerator: TopicGenerator,
	endpoints: GeneratedConstruct<Endpoint<any, any, any, any, any, any>>[],
	functions: GeneratedConstruct<Function<any, any, any, any>>[],
	crons: GeneratedConstruct<Cron<any, any, any, any>>[],
	subscribers: GeneratedConstruct<
		Subscriber<any, any, any, any, any, any, any>
	>[],
	queues: GeneratedConstruct<Queue<any, any, any, any, any, any>>[],
	topics: GeneratedConstruct<Topic<any, any>>[],
	enableOpenApi: boolean,
	skipBundle: boolean,
	stage?: string,
	profile?: string,
): Promise<AppBuildOutput> {
	// What an older build wrote and nothing writes now — the per-provider trees
	// and an app-level manifest — would otherwise sit beside the real output
	// forever, read by whoever opens `.gkm/` first.
	await Promise.all(
		[
			...SUPERSEDED_OUTPUT.map((dir) => join(appRoot, '.gkm', dir)),
			...(appRoot === workspaceRoot ? [] : [join(appRoot, '.gkm', 'manifest')]),
		].map((dir) => rm(dir, { recursive: true, force: true })),
	);

	// A fresh tree for AWS, so a deleted endpoint's handler goes with it. Not
	// for the server: `gkm dev` rebuilds into it while its process runs.
	if (target === 'aws') await rm(outputDir, { recursive: true, force: true });
	await mkdir(outputDir, { recursive: true });

	logger.log(`\nGenerating handlers for ${target}`);
	const options = { target, root: workspaceRoot };

	// Build all constructs in parallel.
	const [
		routes,
		functionInfos,
		cronInfos,
		subscriberInfos,
		queueInfos,
		topicInfos,
	] = await Promise.all([
		endpointGenerator.build(context, endpoints, outputDir, {
			...options,
			enableOpenApi,
		}),
		functionGenerator.build(context, functions, outputDir, options),
		cronGenerator.build(context, crons, outputDir, options),
		subscriberGenerator.build(context, subscribers, outputDir, options),
		queueGenerator.build(context, queues, outputDir, options),
		topicGenerator.build(context, topics, outputDir, options),
	]);

	logger.log(
		`Generated ${routes.length} routes, ${functionInfos.length} functions, ${cronInfos.length} crons, ${subscriberInfos.length} subscribers, ${queueInfos.length} queues, ${topicInfos.length} topics for ${target}`,
	);

	// What the manifest folds into the declarations they belong to.
	const fields = {
		...(context.surface ? { surface: context.surface.id } : {}),
		functions: functionInfos,
		crons: cronInfos,
		queues: queueInfos,
		subscribers: subscriberInfos,
	};

	if (target === 'server') {
		// Every endpoint, as on AWS — its method, path, edges and authorizer —
		// served by the one process: the app's entry is each one's handler.
		const handler = relative(workspaceRoot, join(outputDir, 'app.ts'));
		const built: AppBuild = {
			...fields,
			routes: await Promise.all(
				endpoints.map(async ({ construct }) => ({
					path: construct._path,
					method: construct.method,
					handler,
					environment: await construct.getEnvironment(),
					dependencies: construct.constructs,
					authorizer: construct.authorizer?.name ?? 'none',
				})),
			),
		};

		// Bundle for production if enabled
		let masterKey: string | undefined;
		if (context.production?.bundle && !skipBundle) {
			logger.log(`\n📦 Bundling production server...`);
			const { bundleServer } = await import('./bundler');

			// Collect all constructs for environment variable validation
			const allConstructs = [
				...endpoints.map((e) => e.construct),
				...functions.map((f) => f.construct),
				...crons.map((c) => c.construct),
				...subscribers.map((s) => s.construct),
				...queues.map((q) => q.construct),
			];

			const bundleResult = await bundleServer({
				entryPoint: join(outputDir, 'server.ts'),
				outputDir: join(outputDir, 'dist'),
				minify: context.production.minify,
				sourcemap: false,
				external: context.production.external,
				stage,
				...(profile ? { profile } : {}),
				constructs: allConstructs,
			});
			masterKey = bundleResult.masterKey;
			logger.log(
				`✅ Bundle complete: ${relative(appRoot, join(outputDir, 'dist', 'server.mjs'))}`,
			);

			// The key is written, not printed: it decrypts every secret of the
			// stage, and build output lands in CI logs and scrollback. The
			// fingerprint is enough to tell which key a build used.
			if (masterKey) {
				const keyPath = join(outputDir, MASTER_KEY_FILE);
				await writeFile(keyPath, `${masterKey}\n`, { mode: 0o600 });
				await chmod(keyPath, 0o600);
				logger.log(`\n🔐 Secrets encrypted for deployment`);
				logger.log(
					`   Run with GKM_MASTER_KEY set to the key in ${relative(appRoot, keyPath)} (fingerprint ${keyFingerprint(masterKey)})`,
				);
			}
		}

		return { masterKey, built };
	}

	return {
		built: { ...fields, routes },
	};
}

/**
 * Result of building a single app in a workspace.
 */
export interface AppBuildResult {
	appName: string;
	type: 'backend' | 'web' | 'mobile';
	success: boolean;
	outputPath?: string;
	error?: string;
}

/**
 * Result of workspace build command.
 */
export interface WorkspaceBuildResult extends BuildResult {
	apps: AppBuildResult[];
}

/**
 * The package manager a workspace uses, by the lockfile at its root.
 * @internal Exported for testing
 */
export function detectPackageManager(
	root: string = process.cwd(),
): 'pnpm' | 'npm' | 'yarn' {
	if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm';
	if (existsSync(join(root, 'yarn.lock'))) return 'yarn';
	return 'npm';
}

/**
 * The program and argv that run a turbo task — `build` unless another is
 * named — through the workspace's own package manager.
 *
 * `filters` names the packages to build. Passing none lets turbo infer its own
 * scope from the working directory, which for a workspace root means the
 * workspace package itself — and since that package's `build` script is
 * `gkm build`, inferring is how you get a build that runs itself forever.
 * `workspaceBuildCommand` always names the apps.
 *
 * An array, not a command string: the filters are package names read from the
 * workspace, and each must reach turbo as one argument whatever it holds. Each
 * is `--filter=<name>`, so even a name starting with `-` stays a filter value.
 *
 * @internal Exported for testing
 */
export function getTurboArgs(
	pm: 'pnpm' | 'npm' | 'yarn',
	filters: string | readonly string[] = [],
	{
		only = false,
		task = 'build',
	}: {
		/** Run only the named packages, not what they depend on. */
		only?: boolean;
		/** The turbo task: `build` for `gkm build`, `dev` for `gkm dev`. */
		task?: string;
	} = {},
): [bin: string, args: string[]] {
	const list = typeof filters === 'string' ? [filters] : filters;
	const turbo = [
		'turbo',
		'run',
		task,
		...list.map((f) => `--filter=${f}`),
		...(only ? ['--only'] : []),
		// Strict, turbo keeps from each app what `gkm dev` tells it: the stage it
		// runs as, that fakes are on, where the config is.
		...(task === 'dev' ? ['--env-mode=loose'] : []),
	];
	switch (pm) {
		case 'pnpm':
			return ['pnpm', ['exec', ...turbo]];
		case 'yarn':
			return ['yarn', turbo];
		case 'npm':
			return ['npx', turbo];
	}
}

/**
 * The package names turbo should build: one per app in the workspace.
 *
 * Read from each app's own `package.json`, because that is the name turbo
 * knows it by — and the name `loadAppConfig` reads back when turbo runs
 * `gkm build` inside the app, which is what routes that invocation to the
 * single-app path instead of back here.
 *
 * An app without a `package.json` is not a package turbo can run, so it is
 * reported rather than silently skipped.
 *
 * @internal Exported for testing
 */
export function turboFilters(
	workspace: NormalizedWorkspace,
	{ exclude }: { exclude?: NormalizedAppConfig['type'] } = {},
): {
	filters: string[];
	unpackaged: string[];
} {
	const filters: string[] = [];
	const unpackaged: string[] = [];

	for (const [appName, app] of Object.entries(workspace.apps)) {
		if (app.type === exclude) continue;
		const name = appPackageName(workspace, appName);
		if (name) filters.push(name);
		else unpackaged.push(appName);
	}

	return { filters, unpackaged };
}

/**
 * The package name turbo knows an app by, from its own `package.json`.
 *
 * Not the app's key: `api` in the workspace is `@shop/api` to turbo, and a
 * filter naming the key matches nothing.
 */
export function appPackageName(
	workspace: NormalizedWorkspace,
	appName: string,
): string | undefined {
	const app = workspace.apps[appName];
	if (!app) return undefined;

	const pkgPath = join(workspace.root, app.path, 'package.json');
	if (!existsSync(pkgPath)) return undefined;

	const name = JSON.parse(readFileSync(pkgPath, 'utf8')).name;
	return typeof name === 'string' && name.length > 0 ? name : undefined;
}

/**
 * Build all apps in a workspace using Turbo for dependency-ordered parallel builds.
 * @internal Exported for testing
 */
export async function workspaceBuildCommand(
	workspace: NormalizedWorkspace,
	options: BuildOptions,
): Promise<WorkspaceBuildResult> {
	const results: AppBuildResult[] = [];
	const apps = Object.entries(workspace.apps);
	const backendApps = apps.filter(([, app]) => app.type === 'backend');
	const frontendApps = apps.filter(([, app]) => app.type === 'web');

	logger.log(`\n🏗️  Building workspace: ${workspace.name}`);
	logger.log(
		`   Backend apps: ${backendApps.map(([name]) => name).join(', ') || 'none'}`,
	);
	logger.log(
		`   Frontend apps: ${frontendApps.map(([name]) => name).join(', ') || 'none'}`,
	);

	if (options.production) {
		logger.log(`   🏭 Production mode enabled`);
	}

	// Get build order (topologically sorted by dependencies)
	const buildOrder = getAppBuildOrder(workspace);
	logger.log(`   Build order: ${buildOrder.join(' → ')}`);

	try {
		// The backends here, in this process, because the manifest is the
		// application's: the root builds each one, then writes it once from
		// everything they generated and everything the workspace declares.
		const target = options.provider ?? providerOf(workspace);
		const builds: AppBuild[] = [];
		for (const appName of buildOrder) {
			const app = workspace.apps[appName];
			const config = getAppGkmConfig(workspace, appName);
			if (!app || app.type !== 'backend' || !config) continue;

			logger.log(`\n⚙️  ${appName}`);
			const output = await buildOneApp({
				config,
				options,
				workspace,
				appRoot: join(workspace.root, app.path),
				appName,
				target,
			});
			if (output.built) builds.push(output.built);
		}

		await writeManifest({
			workspaceRoot: workspace.root,
			target,
			builds,
			constructs: await discover({
				patterns: allConstructGlobs(workspace),
				cwd: workspace.root,
				...stageOf(workspace, options.stage, options.profile),
			}),
			backends: backendsOf(workspace),
			...(workspace.protectedSubdomains
				? { protectedSubdomains: workspace.protectedSubdomains }
				: {}),
		});

		// Everything else is its own toolchain's — Vite, Next — through turbo.
		const { filters, unpackaged } = turboFilters(workspace, {
			exclude: 'backend',
		});
		if (unpackaged.length > 0) {
			throw new Error(
				`No package.json for workspace app(s): ${unpackaged.join(', ')}. ` +
					`Each app needs one — turbo builds packages, and gkm reads the ` +
					`name back to know which app it is building.`,
			);
		}
		const pm = detectPackageManager();
		const [turboBin, turboArgs] = getTurboArgs(pm, filters, { only: true });

		if (filters.length > 0) {
			logger.log(`\n📦 Using ${pm} with Turbo for the other apps...\n`);
			logger.log(`Running: ${[turboBin, ...turboArgs].join(' ')}`);

			// In the sandbox: the apps' build scripts are the project's code,
			// and see the sandbox's environment rather than this process's —
			// no deploy credential, no registry login. A remote cache's token
			// is passed on only by the default sandbox, for a project the host
			// already trusts.
			const sandbox =
				options.sandbox ??
				new LocalSandbox({ root: workspace.root, passEnv: ['TURBO_TOKEN'] });
			const built = await sandbox.exec(turboBin, turboArgs, {
				cwd: workspace.root,
				env: {
					...sandbox.env,
					// Pass production flag to builds
					NODE_ENV: options.production ? 'production' : 'development',
				},
				timeoutMs: DEFAULT_TIMEOUT_MS,
				output: 'inherit',
			});
			if (built.exitCode !== 0) {
				throw new CommandFailed(
					turboBin,
					turboArgs,
					built.exitCode,
					built.signal as NodeJS.Signals | null,
				);
			}
		}

		// Mark all apps as successful
		for (const [appName, app] of apps) {
			const outputPath = getAppOutputPath(workspace, appName, app);
			results.push({
				appName,
				type: app.type,
				success: true,
				outputPath,
			});
		}

		logger.log(`\n✅ Workspace build complete!`);

		// No OpenAPI pass here. Each backend's build above wrote its surfaces'
		// clients to the root's `.gkm/client/<surface>.ts` before turbo built
		// the sites that import them as `@<name>/client/<surface>`.

		// Summary
		logger.log(`\n📋 Build Summary:`);
		for (const result of results) {
			const icon =
				result.type === 'backend'
					? '⚙️'
					: result.type === 'mobile'
						? '📱'
						: '🌐';
			logger.log(
				`   ${icon} ${result.appName}: ${result.outputPath || 'built'}`,
			);
		}
	} catch (error) {
		const errorMessage =
			error instanceof Error ? error.message : 'Build failed';
		logger.log(`\n❌ Build failed: ${errorMessage}`);

		// Mark all apps as failed
		for (const [appName, app] of apps) {
			results.push({
				appName,
				type: app.type,
				success: false,
				error: errorMessage,
			});
		}

		throw error;
	}

	return { apps: results };
}

/**
 * Get the output path for a built app.
 */
function getAppOutputPath(
	workspace: NormalizedWorkspace,
	_appName: string,
	app: NormalizedAppConfig,
): string {
	const appPath = join(workspace.root, app.path);

	if (app.type === 'mobile') {
		// Mobile builds are produced by the framework's own toolchain
		// (e.g. EAS Build) — no local output path.
		return '';
	}
	if (app.type === 'web') {
		switch (app.framework) {
			case 'vite':
			case 'tanstack-start':
				return join(appPath, 'dist');
			case 'remix':
				return join(appPath, 'build');
			default:
				return join(appPath, '.next');
		}
	}
	// Backend .gkm output
	return join(appPath, '.gkm');
}

/** Format routes for logging. */
function formatRoutes(routes: Routes): string {
	return Array.isArray(routes) ? routes.join(', ') : routes;
}

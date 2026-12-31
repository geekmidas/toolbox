/**
 * Discovery — one glob, one structural test.
 *
 * A glob per kind is the same specialness the construct model removes, and
 * resources have no kind to be listed under: a declared `ObjectStorage` would
 * never be found by `routes:` or `crons:`. So there is one `constructs` glob,
 * every export of every matching module is inspected, and one question is asked
 * of it: `isConstruct`, from `@geekmidas/constructs`. It reads a mark and a
 * shape, never `instanceof`, so a construct from a second copy of that package —
 * a linked workspace, a package that defines its own — is found like any other.
 */

import { relative } from 'node:path';
import {
	isConstruct,
	isMarkedConstruct,
	looksLikeConstruct,
} from '@geekmidas/constructs/construct';
import { Cron } from '@geekmidas/constructs/crons';
import { Endpoint } from '@geekmidas/constructs/endpoints';
import { Function } from '@geekmidas/constructs/functions';
import { Processor } from '@geekmidas/constructs/processors';
import { Queue } from '@geekmidas/constructs/queue';
import { Subscriber } from '@geekmidas/constructs/subscribers';
import { Topic } from '@geekmidas/constructs/topic';
import { WebSocketRoute } from '@geekmidas/constructs/websocket-api';
import {
	assertDerivations,
	bindEnvironment,
	type ConstructManifest,
	canonicalId,
	type Declaration,
	type Dependency,
	dependenciesOf,
	dependentsOf,
	type Environment,
	environmentReads,
	fileServersOf,
	frontendProvidersOf,
	frontendReader,
	IMAGE_ORIGINS_KEY,
	imageOriginSources,
	isPublicDeclaration,
	mergeEnvironmentReads,
	type ProcessorDeclaration,
	PUBLIC_PREFIX,
	problemDocsReferences,
	problemTypeBaseKey,
	providedKeyFor,
	type Reader,
	UngivenEnvironmentVariable,
} from '@geekmidas/manifest';
import fg from 'fast-glob';
import { z } from 'zod';
import { constructFileOptions } from '../constructFiles.js';
import { sniffEntryFile } from '../deploy/sniffer';
import { NonPublicEnvironmentVariable } from '../environment/index';
import { GkmError } from '../errors';
import { clearZodGlobalRegistry } from '../generators/Generator';
import { output } from '../output';
import { providerKindOf } from '../providers/choice.js';
import {
	activeStageProviders,
	chooseProviders,
	learn,
	type ProviderQuestions,
	ProviderValuesNeeded,
	type StageProviders,
	settledKinds,
	withRunProviders,
} from '../providers/resolution.js';
import { activeSandbox, type Sandbox } from '../sandbox/sandbox';
import { runWorker } from '../sandbox/worker';
import {
	eventsEdgeBucket,
	subscriberConnectionKey,
	workerEdges,
} from './edges';

/** `console`, or the deploy run discovering the manifest. */
const logger = output;

/** Answers a reader's environment, as a construct does. */
type Answer = (reader: Reader) => Environment;

/**
 * An export with a construct's id and `declare`, that is not one: it lacks the
 * mark, or cannot say what it gives the processes depending on it. Skipping it
 * would leave out of the deploy something somebody wrote to be in it.
 */
export class ConstructIncomplete extends GkmError {
	constructor(
		readonly id: string,
		readonly file: string,
		readonly exportName: string,
		readonly missing: 'mark' | 'environment',
	) {
		super(
			`'${id}' (${exportName} in ${file}) ` +
				(missing === 'environment'
					? 'must implement environment(reader): what it gives each process that depends on it.'
					: `looks like a construct and is not marked as one. Build it with ` +
						`defineConstruct(…), or pass it to markConstruct(…), from ` +
						`@geekmidas/constructs.`),
		);
		this.name = 'ConstructIncomplete';
	}
}

export interface DiscoverOptions {
	/** The glob(s) to search. One pattern, not one per kind. */
	patterns: string | readonly string[];
	cwd?: string;
	/**
	 * Re-import changed modules, for the dev watcher.
	 *
	 * A single glob makes discovery more central, not less: a new construct file
	 * has to be picked up on `add`, not only on `change`.
	 */
	bustCache?: boolean;
	/**
	 * Filled in with where each construct was found, when provided.
	 *
	 * Discovery is the only thing that knows: it globbed the files and imported
	 * them. Everything downstream that needs to *write* an import — the build,
	 * generating a server entry that reads a surface's logger — would otherwise
	 * have to be told the path in config, which is the string this removes.
	 *
	 * An out-parameter rather than a second return value so that every existing
	 * caller, which wants the manifest and nothing else, is unchanged.
	 */
	sources?: Record<string, ConstructSource>;
	/**
	 * Filled in, when provided, with the files each worker's background work is
	 * declared in — its crons, queue consumers and topic subscribers — keyed by
	 * the worker.
	 *
	 * What says which app's build carries a worker's entry: the one whose
	 * directory holds its work. A worker declares no path of its own.
	 */
	background?: Record<string, string[]>;
	/**
	 * Filled in, when provided, with the files that export something built
	 * from each surface — an endpoint, a WebSocket route — keyed by the
	 * surface. What a surface that serves itself imports its routes from.
	 */
	served?: Record<string, string[]>;
	/**
	 * Filled in, when provided, with each worker's subscribers — by the export
	 * a push route is named after, and the key its deliveries come from: its
	 * topic's, or its bucket's events — keyed by the worker.
	 *
	 * What says which worker SNS pushes to, and on which paths: a build bound
	 * for a server records no subscriber in the manifest, because none has a
	 * handler of its own there.
	 */
	subscribers?: Record<string, BoundSubscriber[]>;
	/**
	 * Import the construct modules in this sandbox rather than in this
	 * process. Defaults to the run's own (`withSandbox`), so a deploy's every
	 * discovery — the engine's included — happens there; with neither, they
	 * are imported here, as before.
	 */
	sandbox?: Sandbox;
	/**
	 * The stage each construct is asked what backs it on (`stageProviders`).
	 * Defaults to the run's own (`withStageProviders`). With neither, a
	 * construct that chooses by stage is left undecided: see
	 * `Node.provider`.
	 */
	providers?: StageProviders;
	/** In a sandbox's worker: the question, and the values the host gave. */
	questions?: ProviderQuestions;
}

/** A worker's subscriber — to a topic or to a bucket — as discovery found it. */
export interface BoundSubscriber {
	/** Its export — what its push route is named after. */
	name: string;
	/**
	 * The env key its deliveries come from: its topic's publisher connection
	 * string, or its bucket's events connection string. An `sns://` value is
	 * what makes SNS push to it.
	 */
	connectionKey: string;
	/**
	 * The event types a topic subscriber names — its SNS subscription's filter
	 * on the `type` attribute the topic's publisher sets. Absent for a
	 * bucket's subscriber: S3 sets no such attribute, and the subscriber's own
	 * filter decides.
	 */
	events?: readonly string[];
}

/** What the discovery worker answers. Checked: the worker ran project code. */
const DiscoverAnswer = z.discriminatedUnion('reason', [
	z.object({
		reason: z.literal('discovered'),
		manifest: z.record(
			z.string(),
			z.object({ id: z.string(), kind: z.string() }).loose(),
		),
		background: z.record(z.string(), z.array(z.string())).optional(),
		subscribers: z
			.record(
				z.string(),
				z.array(
					z.object({
						name: z.string(),
						connectionKey: z.string(),
						events: z.array(z.string()).optional(),
					}),
				),
			)
			.optional(),
	}),
	z.object({ reason: z.literal('live'), paths: z.array(z.string()) }),
	// A construct chooses its provider by a value of the stage's, and the
	// worker holds none: the host looks each up and asks again.
	z.object({
		reason: z.literal('needs'),
		needs: z.array(z.object({ id: z.string(), key: z.string() })).min(1),
	}),
	z.object({
		reason: z.literal('failed'),
		error: z
			.object({
				name: z.string(),
				message: z.string(),
				id: z.string().optional(),
				sources: z.array(z.string()).optional(),
				reader: z
					.object({
						construct: z.string(),
						side: z.enum(['server', 'client']),
						relation: z.enum(['self', 'caller', 'callee', 'bound']),
					})
					.optional(),
				variable: z.unknown().optional(),
				providers: z.array(z.string()).optional(),
			})
			.loose(),
	}),
]);

/**
 * The manifest, discovered in `sandbox` and handed back as JSON — or
 * `undefined` when it holds something JSON cannot carry and the sandbox is
 * not isolating, for the caller to discover here as before.
 */
async function discoverInSandbox(
	sandbox: Sandbox,
	options: DiscoverOptions,
	run: StageProviders | undefined,
): Promise<ConstructManifest | undefined> {
	const manifest = await askInSandbox(sandbox, options, undefined);
	if (!run || !manifest) return manifest;
	// Asked for a stage only where a construct chooses by it: what is declared
	// is the same on every one, and a run already has that answer.
	const settled = settledKinds(run);
	const undecided = Object.values(manifest).some((declaration) => {
		const kind = providerKindOf(declaration);
		return (
			declaration.provider === 'unresolved' && kind && !settled.includes(kind)
		);
	});
	return undecided ? askInSandbox(sandbox, options, run) : manifest;
}

async function askInSandbox(
	sandbox: Sandbox,
	options: DiscoverOptions,
	run: StageProviders | undefined,
): Promise<ConstructManifest | undefined> {
	const cwd = options.cwd ?? sandbox.root;
	const patterns =
		typeof options.patterns === 'string'
			? [options.patterns]
			: [...options.patterns];

	const { value, stderr } = await runWorker(sandbox, 'construct discovery', {
		name: 'discover-worker',
		args: [
			JSON.stringify({
				patterns,
				cwd,
				...(run ? { stage: run.stage, overridden: settledKinds(run) } : {}),
			}),
		],
		cwd,
		timeoutMs: DISCOVER_TIMEOUT_MS,
		schema: DiscoverAnswer,
		// Only what a construct's function asked for, and as files.
		...(run && Object.keys(run.known).length > 0 ? { secrets: run.known } : {}),
	});

	// Discovery's own warnings — a glob that matched nothing — are the
	// run's, as they would be had it discovered in-process: as written, one
	// message, less the newline the worker's `console.warn` ended it with.
	if (stderr.trim()) logger.warn(stderr.replace(/\n$/, ''));

	switch (value.reason) {
		case 'discovered':
			if (options.background) {
				for (const [owner, files] of Object.entries(value.background ?? {})) {
					options.background[owner] = files;
				}
			}
			if (options.subscribers) {
				for (const [owner, bound] of Object.entries(value.subscribers ?? {})) {
					options.subscribers[owner] = bound;
				}
			}
			return value.manifest as unknown as ConstructManifest;
		case 'needs': {
			if (!run) throw new ProviderValuesNeeded(value.needs);
			const asked = value.needs.filter(
				({ key }) => !Object.hasOwn(run.known, key),
			);
			// Asked again for what it was handed: it would ask forever.
			if (asked.length === 0) throw new ProviderValuesNeeded(value.needs);
			for (const { id, key } of asked) await learn(run, id, key);
			return askInSandbox(sandbox, options, run);
		}
		case 'failed':
			if (value.error.name === 'DuplicateConstruct' && value.error.id) {
				throw new DuplicateConstruct(value.error.id, value.error.sources ?? []);
			}
			if (
				value.error.name === 'UngivenEnvironmentVariable' &&
				value.error.reader &&
				typeof value.error.variable === 'string'
			) {
				throw new UngivenEnvironmentVariable(
					value.error.reader,
					value.error.variable,
					value.error.providers ?? [],
				);
			}
			throw new ConstructDiscoveryFailed(value.error.name, value.error.message);
		case 'live':
			if (sandbox.isolating) throw new ConstructsNotSerializable(value.paths);
			return undefined;
	}
}

/**
 * A caller asked for the construct objects (`sources`) or a watcher's
 * re-import under an isolating sandbox, where only data comes back.
 */
export class LiveConstructsUnavailable extends Error {
	constructor() {
		super(
			'Discovery was asked for the construct objects themselves under an ' +
				'isolating sandbox, which hands back only data. Run this step ' +
				'without one, or ask only for the manifest.',
		);
		this.name = 'LiveConstructsUnavailable';
	}
}

/** How long discovering a project's constructs may take in a sandbox. */
const DISCOVER_TIMEOUT_MS = 60_000;

/** Importing a construct module, or declaring one, threw in the sandbox. */
export class ConstructDiscoveryFailed extends Error {
	constructor(
		readonly errorName: string,
		readonly detail: string,
	) {
		super(`Discovering constructs failed (${errorName}): ${detail}`);
		this.name = 'ConstructDiscoveryFailed';
	}
}

/**
 * The constructs' declarations hold something that is not data, and the
 * sandbox they were discovered in hands the deploy nothing but data.
 */
export class ConstructsNotSerializable extends Error {
	constructor(readonly paths: readonly string[]) {
		super(
			`The construct manifest holds values that are not plain data at: ` +
				`${paths.join(', ')}. Under an isolating sandbox the deploy only ` +
				'receives what JSON can carry; deploy with a sandbox that is not ' +
				'isolating if the host trusts this project.',
		);
		this.name = 'ConstructsNotSerializable';
	}
}

/** Where a construct was declared, and under what name. */
export interface ConstructSource {
	/** Absolute path to the module that exported it. */
	file: string;
	/** The name it was exported as — what an import statement has to say. */
	exportName: string;
	/**
	 * The exported construct itself.
	 *
	 * What a declaration cannot say — whether it serves itself — the object can
	 * be asked, and discovery already imported it.
	 */
	construct: unknown;
}

/**
 * Build the construct manifest for a project.
 *
 * Runs the manifest's own validation before returning, so an app is wrong here
 * — where the error names a file — rather than at deploy.
 *
 * @throws {DuplicateConstruct} when two exports claim one id.
 */
export async function discover(
	options: DiscoverOptions,
): Promise<ConstructManifest> {
	const run = options.providers ?? activeStageProviders();
	const manifest = await discoverConstructs(options, run);
	return run ? withRunProviders(manifest, run) : manifest;
}

async function discoverConstructs(
	options: DiscoverOptions,
	run: StageProviders | undefined,
): Promise<ConstructManifest> {
	const sandbox = options.sandbox ?? activeSandbox();
	if (sandbox) {
		if (!options.sources && !options.bustCache) {
			const sandboxed = await discoverInSandbox(sandbox, options, run);
			if (sandboxed) return sandboxed;
		} else if (sandbox.isolating) {
			// The construct objects themselves, or a re-import for the watcher:
			// neither can cross a sandbox that hands back only data.
			throw new LiveConstructsUnavailable();
		}
	}

	const {
		patterns,
		cwd = process.cwd(),
		bustCache = false,
		sources: out,
	} = options;

	// Re-importing user modules re-executes them, and Zod v4 throws on a
	// re-registered `.meta({ id })`. Same reason the generators clear it.
	if (bustCache) clearZodGlobalRegistry();

	const manifest: Record<string, Declaration> = {};
	/** Which file declared each id, for the error when two of them do. */
	const sources: Record<string, string> = {};
	const providers = new Map<string, Answer>();
	/** What each construct says backs it, by the id of its own node. */
	const chosen = new Map<string, unknown>();
	/**
	 * Constructs already seen, by identity.
	 *
	 * A re-export is the *same object* reached through a second file — ESM
	 * bindings are live, so `export * from './database.js'` hands back the
	 * binding rather than a copy. Without this, a barrel file made every
	 * construct in it appear declared twice, and `constructs/index.ts` is the
	 * first thing anyone writes in a shared folder.
	 *
	 * Identity rather than file is also the more honest rule: what may not
	 * happen twice is two *different* constructs claiming one id, and that is
	 * still an error below.
	 */
	const seen = new WeakSet<object>();

	const globs = Array.isArray(patterns) ? [...patterns] : [patterns as string];
	const files = fg.stream(globs, {
		...constructFileOptions,
		cwd,
		absolute: true,
	});

	/** Matched files, for the diagnostic below. */
	let matched = 0;

	/** Each processor, once, by the export that first reached it. */
	const processors = new Map<
		object,
		{ exportName: string; file: string; processor: Processor<string> }
	>();
	/** Each runnable, once, under the export most likely to define it. */
	const runnables = new Map<object, Found>();

	for await (const found of files) {
		matched++;
		const file = found.toString();
		const module = await import(bustCache ? `${file}?t=${Date.now()}` : file);

		for (const [exportName, exported] of Object.entries(module)) {
			if (options.background)
				recordBackground(options.background, exported, file);
			if (options.served) recordServed(options.served, exported, file);
			if (options.subscribers)
				recordSubscriber(options.subscribers, exported, exportName);
			if (Processor.isProcessor(exported)) {
				const seenAt = processors.get(exported);
				if (!seenAt || definedIn(file, seenAt.file)) {
					processors.set(exported, { exportName, file, processor: exported });
				}
			}
			if (isRunnable(exported)) {
				const seenAt = runnables.get(exported);
				if (!seenAt || definedIn(file, seenAt.file)) {
					runnables.set(exported, { exportName, file, construct: exported });
				}
			}
			if (!isConstruct(exported)) {
				const missing = incompleteness(exported);
				if (missing) {
					throw new ConstructIncomplete(
						(exported as { id: string }).id,
						relative(cwd, file),
						exportName,
						missing,
					);
				}
				continue;
			}

			// The same construct, reached again through a re-export. Skipped
			// rather than re-declared: it has already claimed its id, from the
			// file that defined it.
			if (seen.has(exported as object)) continue;
			seen.add(exported as object);
			if (exported.provider !== undefined) {
				chosen.set(canonicalId(exported.id), exported.provider);
			}

			for (const declaration of exported.declare()) {
				// Canonicalise here too: a construct built by hand rather than through
				// a constructor is still subject to the same identity rule.
				const id = canonicalId(declaration.id);
				const source = relative(cwd, file);

				const claimed = sources[id];
				if (claimed !== undefined && claimed !== source) {
					throw new DuplicateConstruct(id, [claimed, source]);
				}

				manifest[id] = { ...declaration, id };
				sources[id] = source;
				// An inbox declares its topic alongside itself. The topic
				// answers for its own connection when a worker binds to it.
				const topic = (exported as { topic?: unknown }).topic;
				const environment =
					declaration.kind === 'topic' &&
					Topic.isTopic(topic) &&
					topic.id === id
						? topic.environment.bind(topic)
						: exported.environment.bind(exported);
				providers.set(id, environment);
				if (out) out[id] = { file, exportName, construct: exported };
			}
		}
	}

	await chooseProviders(
		manifest,
		chosen,
		options.questions ??
			(run && {
				stage: run.stage,
				known: run.known,
				overridden: settledKinds(run),
				value: run.value,
			}),
	);

	nestProcessors(manifest, [...processors.values()], cwd);
	nestRunnables(manifest, [...runnables.values()], cwd);

	recordEnvironmentAnswers(manifest, providers);
	await bindHandlerEnvironment(
		manifest,
		runnables.values(),
		processors.values(),
	);

	await bindFrontendEnvironment(manifest, cwd);

	// Reference integrity before anyone reads it — a schema tenant naming a
	// database that was deleted is a manifest error, not a reconcile failure.
	assertDerivations(manifest);

	warnIfNothingFound(globs, matched, Object.keys(manifest).length);

	return manifest;
}

/** What an export that is meant as a construct lacks, if it is one of those. */
function incompleteness(value: unknown): 'mark' | 'environment' | undefined {
	if (looksLikeConstruct(value)) return 'mark';
	const candidate = value as { id?: unknown; declare?: unknown } | null;
	return isMarkedConstruct(value) &&
		typeof candidate?.id === 'string' &&
		typeof candidate.declare === 'function' &&
		typeof (value as { environment?: unknown }).environment !== 'function'
		? 'environment'
		: undefined;
}

function recordEnvironmentAnswers(
	manifest: Record<string, Declaration>,
	providers: ReadonlyMap<string, Answer>,
): void {
	const answer = (provider: string, reader: Reader) =>
		providers.get(provider)?.(reader);
	const problemDocs = problemDocsReferences(manifest);

	for (const [id, declaration] of Object.entries(manifest)) {
		if (
			(declaration.kind === 'cron' || declaration.kind === 'function') &&
			declaration.owner
		)
			continue;
		const server: Environment = {};
		const ask = (provider: string, relation: Reader['relation']) => {
			const reader: Reader = { construct: id, side: 'server', relation };
			Object.assign(server, answer(provider, reader));
			if (relation === 'caller' && manifest[provider]?.kind === 'objects') {
				for (const fileServer of fileServersOf(manifest, provider)) {
					Object.assign(server, answer(fileServer, reader));
				}
			}
		};
		ask(id, 'self');
		const documentation = problemDocs.get(id);
		if (documentation) {
			ask(documentation.site, 'caller');
			const name = problemTypeBaseKey(id);
			server[name] = { name, required: true, public: false, source: 'derived' };
		}
		for (const edge of dependenciesOf(declaration)) {
			if (!isPublicDeclaration(declaration) || edge.server) {
				ask(edge.target, 'caller');
			}
		}
		if (
			declaration.kind === 'rest-api' ||
			declaration.kind === 'websocket-api'
		) {
			for (const caller of dependentsOf(manifest, id)) ask(caller, 'callee');
		}
		if (declaration.kind === 'worker') {
			for (const edge of workerEdges(manifest, id)) {
				const bucket = eventsEdgeBucket(edge);
				if (bucket) ask(bucket, 'bound');
				else ask(edge, 'caller');
			}
		}
		if (declaration.kind === 'file-server' && declaration.processors?.length) {
			ask(declaration.of, 'caller');
			for (const processor of declaration.processors) {
				for (const edge of dependenciesOf(processor))
					ask(edge.target, 'caller');
			}
		}

		let client: Environment | undefined;
		if (isPublicDeclaration(declaration)) {
			const reader = frontendReader(declaration);
			client = {};
			const offer = (values: Environment | undefined) => {
				for (const variable of Object.values(values ?? {})) {
					if (!variable.public)
						throw new NonPublicEnvironmentVariable(reader, variable);
					client![variable.name] = variable;
				}
			};
			offer(answer(id, { ...reader, relation: 'self' }));
			for (const provider of frontendProvidersOf(declaration, manifest)) {
				offer(answer(provider, reader));
			}
		}
		manifest[id] = {
			...declaration,
			environment: {
				...declaration.environment,
				server,
				...(client ? { client } : {}),
			},
		};
	}
}

/** Record the requirements of handlers in the process that hosts them. */
async function bindHandlerEnvironment(
	manifest: Record<string, Declaration>,
	runnables: Iterable<Found>,
	processors: Iterable<{ processor: Processor<string> }>,
): Promise<void> {
	const reads = new Map<string, Environment[]>();
	const collect = (id: string, environment: Environment) => {
		const previous = reads.get(id) ?? [];
		previous.push(environment);
		reads.set(id, previous);
	};

	for (const { construct, exportName } of runnables) {
		if (Endpoint.isEndpoint(construct) && construct.surface) {
			collect(
				canonicalId(construct.surface.id),
				await construct.getEnvironment(),
			);
		} else if (Cron.isCron(construct) || Function.isFunction(construct)) {
			const owner = construct.owner ? canonicalId(construct.owner) : exportName;
			collect(owner, await construct.getEnvironment());
		} else if (
			(Queue.isQueue(construct) || Subscriber.isSubscriber(construct)) &&
			construct.owner
		) {
			const connectionKey = Queue.isQueue(construct)
				? providedKeyFor(construct.id, 'queue', 'publisherConnectionString')
				: subscriberConnectionKey(construct);
			collect(
				canonicalId(construct.owner),
				mergeEnvironmentReads(
					await construct.getEnvironment(),
					environmentReads(connectionKey ? [connectionKey] : []),
				),
			);
		}
	}
	for (const { processor } of processors) {
		collect(processor.surfaceId, await processor.getEnvironment());
	}

	const candidates = Object.keys(manifest).sort();
	for (const [id, environments] of reads) {
		const declaration = manifest[id];
		if (!declaration) continue;
		const server = bindEnvironment(
			{ construct: id, side: 'server', relation: 'self' },
			declaration.environment?.server ?? {},
			mergeEnvironmentReads(...environments),
			candidates,
		);
		manifest[id] = {
			...declaration,
			environment: { ...declaration.environment, server },
		};
	}
}

/** Read each frontend config in the same sandbox used by application sniffing. */
async function bindFrontendEnvironment(
	manifest: Record<string, Declaration>,
	cwd: string,
): Promise<void> {
	const candidates = Object.keys(manifest).sort();
	for (const declaration of Object.values(manifest)) {
		if (!isPublicDeclaration(declaration) || !declaration.app.config) continue;
		const environment = { ...declaration.environment };
		for (const side of ['client', 'server'] as const) {
			const path = declaration.app.config[side];
			if (!path) continue;
			const result = await sniffEntryFile(path, declaration.app.path, cwd);
			const given = { ...environment[side] };
			const prefix =
				side === 'client' ? PUBLIC_PREFIX[declaration.variant] : '';
			const reads = Object.fromEntries(
				Object.values(result.environment).map((read) => {
					const name =
						prefix && read.name.startsWith(prefix)
							? read.name.slice(prefix.length)
							: read.name;
					return [name, { ...read, name }];
				}),
			);
			const runtimeKeys =
				side === 'server'
					? ['PORT', 'NODE_ENV', 'STAGE']
					: [
							'STAGE',
							...(imageOriginSources(declaration, manifest).length
								? [IMAGE_ORIGINS_KEY]
								: []),
						];
			for (const name of runtimeKeys) {
				given[name] ??= {
					name,
					source: 'derived',
					public: side === 'client',
					required: false,
				};
			}
			const bound = bindEnvironment(
				{ construct: declaration.id, side, relation: 'self' },
				given,
				reads,
				candidates,
			);
			for (const name of runtimeKeys) {
				const value = bound[name];
				if (value) bound[name] = { ...value, required: false };
			}
			environment[side] = bound;
		}
		manifest[declaration.id] = { ...declaration, environment };
	}
}

/**
 * Record where a worker's background work is declared: a cron, a queue
 * consumer or a topic subscriber, under the worker that owns it.
 */
function recordBackground(
	background: Record<string, string[]>,
	exported: unknown,
	file: string,
): void {
	if (
		!Cron.isCron(exported) &&
		!Queue.isQueue(exported) &&
		!Subscriber.isSubscriber(exported)
	) {
		return;
	}
	const owner = (exported as { owner?: unknown }).owner;
	if (typeof owner !== 'string') return;

	const key = canonicalId(owner);
	const files = background[key] ?? [];
	background[key] = files;
	if (!files.includes(file)) files.push(file);
}

/** Record the file of anything built from a surface, under that surface. */
function recordServed(
	served: Record<string, string[]>,
	exported: unknown,
	file: string,
): void {
	if (typeof exported !== 'object' || exported === null) return;
	const surface = (exported as { surface?: { id?: unknown } }).surface?.id;
	if (typeof surface !== 'string') return;

	const key = canonicalId(surface);
	const files = served[key] ?? [];
	served[key] = files;
	if (!files.includes(file)) files.push(file);
}

/** A processor built from a file server the discovery never found. */
export class ProcessorServerUnknown extends GkmError {
	constructor(
		readonly processor: string,
		readonly server: string,
	) {
		super(
			`The processor '${processor}' answers on '${server}', which no ` +
				`discovered file declares. Export the FileServer from a file the ` +
				`workspace's constructs glob matches.`,
		);
		this.name = 'ProcessorServerUnknown';
	}
}

/**
 * Whether `file` is the likelier home of an export also reached from
 * `other`: not a barrel (`index.*`) where the other is, and otherwise the
 * first by path — so the answer never depends on the order the glob
 * streamed them in.
 */
function definedIn(file: string, other: string): boolean {
	const barrel = (path: string) => /(^|[/\\])index\.[cm]?[jt]s$/.test(path);
	if (barrel(file) !== barrel(other)) return barrel(other);
	return file < other;
}

/**
 * Nest each processor in the file server it answers on.
 *
 * A processor is positional, as a subscriber is: it answers on its server's
 * domain and nothing else. It is nested here, not only by the build, because
 * every deploy path — the compose stack, the CDN in front of the bucket, the
 * SST stack — reads the discovered manifest. Its handler is its source until a
 * build replaces it with the generated one.
 */
function nestProcessors(
	manifest: Record<string, Declaration>,
	processors: readonly {
		exportName: string;
		file: string;
		processor: Processor<string>;
	}[],
	cwd: string,
): void {
	for (const { exportName, file, processor } of processors) {
		const server = manifest[processor.surfaceId];
		if (server?.kind !== 'file-server') {
			throw new ProcessorServerUnknown(exportName, processor.surfaceId);
		}
		const declaration: ProcessorDeclaration = {
			id: exportName,
			handler: `${relative(cwd, file)}#${exportName}`,
			path: processor.pattern,
			prefix: processor.prefix,
			...(processor.native.length ? { native: [...processor.native] } : {}),
			...(processor.timeout !== undefined
				? { timeout: processor.timeout }
				: {}),
			...(processor.memorySize !== undefined
				? { memorySize: processor.memorySize }
				: {}),
			dependencies: processor.constructs.flatMap((id) => {
				const target = manifest[canonicalId(id)];
				return target ? [{ target: target.id, kind: target.kind }] : [];
			}),
		};
		manifest[server.id] = {
			...server,
			processors: [
				...(server.processors ?? []).filter((p) => p.id !== exportName),
				declaration,
			].sort((a, b) => a.id.localeCompare(b.id)),
		};
	}
}

/** A runnable export, under the name and file it was found by. */
interface Found {
	exportName: string;
	file: string;
	construct: unknown;
}

/**
 * Whether an export is something a process runs: an endpoint or a WebSocket
 * route its surface serves, or a cron, function, queue consumer or subscriber
 * a worker does.
 */
function isRunnable(value: unknown): value is object {
	return (
		Endpoint.isEndpoint(value) ||
		WebSocketRoute.isRoute(value) ||
		Cron.isCron(value) ||
		Function.isFunction(value) ||
		Queue.isQueue(value) ||
		Subscriber.isSubscriber(value)
	);
}

/**
 * Nest each runnable where it runs: an endpoint in its surface, a route in
 * its WebSocket surface, a consumer in its queue, a subscriber in its topic or
 * bucket; a cron or function as a node of its own.
 *
 * Here and not in the build, so the manifest is the whole application in every
 * command: `gkm dev` reads the same edges `gkm build` writes and a deploy
 * grants. Each handler is its source, `<file>#<export>`, until a build that
 * generates one per function replaces it with the generated entry.
 */
function nestRunnables(
	manifest: Record<string, Declaration>,
	found: readonly Found[],
	cwd: string,
): void {
	// An id that names nothing is dropped: a handler can depend on a lifted
	// `Service`, which declares no node of its own.
	const edges = (ids: readonly string[] = []): Dependency[] =>
		[...new Set(ids.map(canonicalId))].flatMap((id) => {
			const target = manifest[id];
			return target ? [{ target: target.id, kind: target.kind }] : [];
		});
	const ownerOf = (construct: { owner?: unknown }) =>
		typeof construct.owner === 'string'
			? { owner: canonicalId(construct.owner) }
			: {};
	const byId = <T extends { id: string }>(list: readonly T[], next: T) =>
		[...list.filter((item) => item.id !== next.id), next].sort((a, b) =>
			a.id.localeCompare(b.id),
		);

	const sorted = [...found].sort((a, b) =>
		a.exportName.localeCompare(b.exportName),
	);
	for (const { exportName, file, construct } of sorted) {
		const handler = `${relative(cwd, file)}#${exportName}`;

		if (Endpoint.isEndpoint(construct)) {
			const surfaceId = construct.surface?.id;
			const surface = surfaceId ? manifest[canonicalId(surfaceId)] : undefined;
			if (surface?.kind !== 'rest-api') continue;
			manifest[surface.id] = {
				...surface,
				endpoints: byId(surface.endpoints, {
					id: `${surface.id}${construct.method}${construct._path}`,
					handler,
					method: construct.method,
					path: construct._path,
					dependencies: edges(construct.constructs),
					authorizer: construct.authorizer?.name ?? 'none',
				}),
			};
			continue;
		}

		if (WebSocketRoute.isRoute(construct)) {
			const surface = manifest[canonicalId(construct.surface.id)];
			if (surface?.kind !== 'websocket-api') continue;
			manifest[surface.id] = {
				...surface,
				routes: byId(surface.routes ?? [], {
					id: `${surface.id}${construct.action}`,
					handler,
					action: construct.action,
					dependencies: edges(construct.constructs),
				}),
			};
			continue;
		}

		if (Cron.isCron(construct)) {
			manifest[exportName] = {
				kind: 'cron',
				id: exportName,
				handler,
				schedule: construct.schedule || 'rate(1 hour)',
				dependencies: edges(construct.constructs),
				...ownerOf(construct),
			};
			continue;
		}

		if (Function.isFunction(construct)) {
			manifest[exportName] = {
				kind: 'function',
				id: exportName,
				handler,
				dependencies: edges(construct.constructs),
				provides: [providedKeyFor(exportName, 'function', 'url')],
				...ownerOf(construct),
			};
			continue;
		}

		// A queue declared itself; its consumer is what the worker runs.
		if (Queue.isQueue(construct)) {
			const queue = manifest[construct.id];
			if (queue?.kind !== 'queue') continue;
			manifest[queue.id] = {
				...queue,
				worker: {
					...queue.worker,
					handler,
					dependencies: edges(construct.constructs),
					...ownerOf(construct),
				},
			};
			continue;
		}

		if (Subscriber.isSubscriber(construct)) {
			const subscriber = {
				id: exportName,
				handler,
				events: [...(construct.subscribedEvents ?? [])],
				dependencies: edges(construct.constructs),
				...ownerOf(construct),
			};
			if (construct.bucketName) {
				const bucket = manifest[canonicalId(construct.bucketName)];
				if (bucket?.kind !== 'objects') continue;
				manifest[bucket.id] = {
					...bucket,
					subscribers: byId(bucket.subscribers ?? [], {
						...subscriber,
						...construct.objectFilter,
					}),
				};
				continue;
			}
			const topic = construct.topicName
				? manifest[canonicalId(construct.topicName)]
				: undefined;
			if (topic?.kind !== 'topic') continue;
			manifest[topic.id] = {
				...topic,
				subscribers: byId(topic.subscribers, subscriber),
			};
		}
	}
}

/**
 * Record a subscriber — to a topic or to a bucket — under the worker that
 * runs it, by its export. Once per name: a file reached twice through a
 * re-export finds it again.
 */
function recordSubscriber(
	subscribers: Record<string, BoundSubscriber[]>,
	exported: unknown,
	exportName: string,
): void {
	if (!Subscriber.isSubscriber(exported)) return;
	const owner = (exported as { owner?: unknown }).owner;
	const connectionKey = subscriberConnectionKey(exported);
	if (typeof owner !== 'string' || !connectionKey) return;

	const key = canonicalId(owner);
	const bound = subscribers[key] ?? [];
	subscribers[key] = bound;
	if (
		!bound.some(
			(s) => s.connectionKey === connectionKey && s.name === exportName,
		)
	) {
		// An inbox's topic is published to by the provider, bare, with no
		// `type` attribute a filter could match: its subscriber takes it all and
		// keeps what its inbox receives at.
		const events =
			exported.topicName && !exported.inboxName
				? exported.subscribedEvents
				: undefined;
		bound.push({
			name: exportName,
			connectionKey,
			...(events ? { events: [...events] } : {}),
		});
	}
}

/**
 * What a runnable consumes, by id: a queue's consumer drains that queue, a
 * subscriber its topic. Nothing for anything else.
 */
export function consumedBy(runnable: unknown): string[] {
	if (Queue.isQueue(runnable)) return [runnable.id];
	if (Subscriber.isSubscriber(runnable) && runnable.topicName) {
		return [canonicalId(runnable.topicName)];
	}
	if (Subscriber.isSubscriber(runnable) && runnable.bucketName) {
		return [canonicalId(runnable.bucketName)];
	}
	return [];
}

/**
 * Say so when a glob was configured and found nothing.
 *
 * The glob is not a filter over declarations already known — it is *how they
 * are found*, by importing what it matches. So a file it misses is a
 * declaration that does not exist, and every symptom of that appears somewhere
 * other than the cause: no container starts, no env key is written, and the
 * application fails on first use against a resource it can see in its own
 * source.
 *
 * Nothing reported it before, because an unmatched file is indistinguishable
 * from a file nobody wrote. These two cases are the ones that are *not*
 * ambiguous — a glob was configured, so something was expected.
 *
 * Silent when no glob is configured at all: that is a project which has not
 * adopted constructs, and has nothing to be missing.
 */
function warnIfNothingFound(
	globs: readonly string[],
	matched: number,
	declared: number,
): void {
	if (globs.length === 0) return;

	if (matched === 0) {
		logger.warn(
			`\n⚠️  The constructs glob matched no files, so nothing was declared.\n` +
				`   Patterns: ${globs.join(', ')}\n` +
				`   Nothing will be provisioned — no containers, no env keys, no ` +
				`resources.\n` +
				`   A common cause is depth: '*.ts' matches one level, '**/*.ts' ` +
				`matches any.`,
		);
		return;
	}

	if (declared === 0) {
		logger.warn(
			`\n⚠️  The constructs glob matched ${matched} file(s) but none declared ` +
				`anything.\n` +
				`   Patterns: ${globs.join(', ')}\n` +
				`   Discovery keeps exports with an 'id' that can 'declare()'. A ` +
				`construct that is\n` +
				`   built but never exported is invisible to it.`,
		);
	}
}

/** Two constructs claiming one id. */
export class DuplicateConstruct extends GkmError {
	/** The id claimed twice. */
	readonly id: string;
	/** The files that claimed it. */
	readonly sources: readonly string[];

	constructor(id: string, sources: readonly string[]) {
		super('Two constructs declare the same id');
		this.name = 'DuplicateConstruct';
		this.id = id;
		this.sources = sources;
	}
}

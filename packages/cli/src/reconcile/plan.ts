/**
 * The reconcile plan — what a manifest wants to exist, for one stage.
 *
 * Pure. Turning the plan into running containers and provisioned resources is
 * the applier's job; deciding *what* should exist is this, so the decisions can
 * be asserted as data rather than by starting Docker.
 *
 * One plan serves every stage. `gkm dev` reconciles `development` and `gkm test`
 * reconciles `test`; they differ only in what the resources are called, never in
 * what infrastructure exists. Roles are cluster-scoped in Postgres while grants
 * are per-object, so one container and one role pair serve both.
 */

import {
	bucketExpiry,
	type ConstructManifest,
	type Declaration,
	type DeclarationKind,
	dependentsOf,
	type EmailDeclaration,
	hostLabels,
	imageOriginsFor,
	isCustomDeclaration,
	isHostedDeclaration,
	isPublicDeclaration,
	isWildcardSite,
	type PostgresVersion,
	type ProblemDocsReference,
	problemDocsReferences,
	providedKeyFor,
	publicEnvFor,
	publicStageKey,
	type SecretFormat,
	type SiteHosts,
	WILDCARD_SUBDOMAIN,
} from '@geekmidas/manifest';
import { GkmError } from '../errors';
import {
	DECLARATION_KINDS,
	LOCAL_PROVIDER_RULES,
	PROVIDER_KINDS,
} from '../providers/types.js';
import { usesTelemetry } from '../telemetry/edges.js';
import {
	type CacheBackend,
	DEFAULT_CACHE,
	type EventsBackend,
	holdsEveryCache,
} from '../types';
import { appKey } from '../workspace/derive.js';
import { rootSite } from '../workspace/rootSite.js';
import { protectedSubdomains } from '../workspace/subdomains.js';
import { fakeKey, type PlannedFake } from './containers';
import type { LocalFake } from './fakes';
import { EDGE_KINDS } from './routes';

/** The container each provider kind with a local stand-in runs as. */
function localStandIns(): Partial<Record<DeclarationKind, string>> {
	const containers: Partial<Record<DeclarationKind, string>> = {};
	for (const kind of PROVIDER_KINDS) {
		const rule = LOCAL_PROVIDER_RULES[kind];
		if (rule.mode === 'stand-in') {
			containers[DECLARATION_KINDS[kind]] = rule.container;
		}
	}
	return containers;
}

/**
 * Which container serves a kind.
 *
 * Derived kinds map to the same container as their parent — a schema tenant
 * lives in its parent's Postgres — so the set is deduplicated rather than
 * counted.
 */
const CONTAINERS: Partial<Record<DeclarationKind, string>> = {
	database: 'postgres',
	'database-reader': 'postgres',
	'database-schema': 'postgres',
	// A bucket's and mail's containers are their local stand-ins, declared
	// once in `LOCAL_PROVIDER_RULES` beside the rule that a local stage
	// names no provider for them. Every mail backend speaks SMTP, so locally
	// there is one answer whichever is selected, and an inbox receives the
	// way mail is sent: into Mailpit, whose webhook hands `gkm dev` each one.
	...localStandIns(),
	// The server is not the bucket. Its own container is the local edge, which
	// is what lets it answer on a *host* rather than on a path under MinIO —
	// the shape it has deployed, and the one MinIO's virtual-host mode cannot
	// produce because that mode reads the leading label as the bucket name.
	//
	// MinIO still runs: it is implied by the bucket this server is declared
	// over, which is a parent it always has.
	'file-server': 'caddy',
	// A WebSocket surface answers on its app's port like a REST one, but its
	// publisher is Redis pub/sub: an endpoint in another process reaches a
	// socket through it, so it runs wherever the surface is declared.
	'websocket-api': 'redis',
};

/**
 * The container a cache backend needs locally.
 *
 * Each one matches the protocol its deployed form speaks, which is the property
 * worth having: a cache that behaves differently in the two places is worse than
 * a slower one.
 *
 * `db` is deliberately absent, the same way `pgboss` is absent from
 * `EVENT_CONTAINERS`: the cache is a table in a database the manifest already
 * declares, so mapping it here would start a container for a project that needs
 * none.
 */
const CACHE_CONTAINERS: Partial<Record<CacheBackend, string>> = {
	// The proxy, not the Redis behind it: the client speaks HTTP with a token
	// wherever it runs, which is what makes dev and prod the same client.
	upstash: 'redis-http',
	// The wire protocol, which is what ElastiCache offers — so dev speaks it too.
	elasticache: 'redis',
	// The stack's own Redis: the same container, on the stack's network.
	redis: 'redis',
};

/**
 * Kinds that resolve a value without anything running.
 *
 * A secret is the case: it has no address, so there is nothing to start and
 * nothing to connect to — but it still appears in the plan, because the target
 * still has to resolve it.
 */
const CONTAINERLESS: Partial<Record<DeclarationKind, true>> = {
	secret: true,
	// A credential has no address either — and unlike a secret it has no value
	// this target can derive, because it was issued by somebody else.
	credential: true,
	// An encryption key is a value too: a keyring the target derives, the way
	// it derives a secret.
	encryption: true,
	// A surface answers on the app's own port. It is the first kind whose
	// address belongs to something gkm starts rather than something Docker does.
	'rest-api': true,
	// A site is the second: it is served by its own framework's dev server, and
	// what the target resolves for it is only where that server answers.
	site: true,
	// A mobile app resolves its scheme, which nothing has to be running for.
	'mobile-app': true,
	// An external API is answered by its fake. A module fake runs in no
	// container — gkm serves it — and an image's container is added per API,
	// since no kind-wide table can name it.
	'external-api': true,
	// Maps is called with keys a Google project issues, set by hand locally:
	// there is nothing to run and nothing to derive.
	maps: true,
	// Telemetry is collected by OpenObserve, which runs only where a process
	// uses the node — see `planFor`.
	telemetry: true,
};

/** The container that collects telemetry locally, and serves its UI. */
export const TELEMETRY_CONTAINER = 'openobserve';

/**
 * Containers that cannot run alone.
 *
 * The one case is the cache: `serverless-redis-http` is a proxy and needs the
 * Redis it proxies. Kept here rather than in the compose definition so the plan
 * -- which is what decides what must be running -- still names everything.
 */
const REQUIRES: Readonly<Record<string, readonly string[]>> = {
	'redis-http': ['redis'],
};

/**
 * The role each kind's one key plays, where it is not a URL.
 *
 * The twin of `ProvidesByKind` in `@geekmidas/manifest`: that is what a
 * construct declares, this is what the local target resolves, and both derive
 * the key from the same `providedKeyFor` so they cannot disagree.
 */
const ROLES: Partial<Record<DeclarationKind, string>> = {
	queue: 'publisherConnectionString',
	topic: 'publisherConnectionString',
	credential: 'credentials',
	'mobile-app': 'scheme',
	objects: 'connectionString',
};

/** The kinds whose container is the events backend's rather than their own. */
const EVENT_KINDS: Partial<Record<DeclarationKind, true>> = {
	queue: true,
	topic: true,
};

/**
 * Which kinds provision something *inside* their container.
 *
 * A database creates a database, a bucket creates a bucket; mail creates
 * nothing — Mailpit accepts whatever is sent to it and has no per-stage object
 * to name. Both still appear in the plan, because both still resolve a URL; the
 * flag is the difference between "must be running" and "must be created".
 */
const PROVISIONS: Partial<Record<DeclarationKind, true>> = {
	database: true,
	'database-reader': true,
	'database-schema': true,
	objects: true,
	// Only a cache that lives in a database creates anything — its table. The
	// other backends have nothing to create inside the container they use.
	cache: true,
	// The open patterns become a bucket policy on the origin — real
	// enforcement locally, from the same declaration the CDN behaviour comes
	// from deployed.
	'file-server': true,
};
// Queues and topics are absent deliberately: pg-boss creates its own schema and
// tables on first connect, and a RabbitMQ exchange is declared by the client
// that binds to it. Both still appear in the plan, because both still resolve a
// connection string.

/**
 * The container each events backend needs, where it needs one of its own.
 *
 * `pgboss` is deliberately absent rather than mapped to `postgres`: it is a
 * schema tenant in a database the manifest already declares, so mapping it here
 * would start a Postgres for a project that declared no database at all.
 *
 * This one comes from config rather than from a declaration because there are
 * no `topic` or `queue` kinds yet. When they land the mapping moves to
 * {@link CONTAINERS} keyed by kind, and this constant goes with them.
 */
const EVENT_CONTAINERS: Partial<Record<EventsBackend, string>> = {
	sns: 'localstack',
	rabbitmq: 'rabbitmq',
};

/** The backend a project gets when it declares queues or topics and says nothing. */
export const DEFAULT_EVENTS: EventsBackend = 'pgboss';

/**
 * How a resource of each kind separates its stage suffix.
 *
 * Postgres identifiers are snake_case and a hyphen would need quoting
 * everywhere; buckets and queues are kebab and disallow underscores in some
 * providers. The suffix is the same word either way.
 */
const SEPARATORS: Partial<Record<DeclarationKind, string>> = {
	database: '_',
	'database-reader': '_',
	'database-schema': '_',
	objects: '-',
};

/** One thing that must exist, and what it is called in this stage. */
export interface PlannedResource {
	/** The construct's canonical id, e.g. `Orders`. */
	id: string;
	kind: DeclarationKind;
	/** The container that serves it, e.g. `postgres`. Absent for a secret. */
	container?: string;
	/** The stage-scoped name, e.g. `orders_test`. */
	name: string;
	/**
	 * An inbox's addressing and the topic it declared — what the receiver
	 * routes a message by, and where it announces it.
	 */
	inbox?: {
		addresses: readonly string[];
		subdomains: boolean;
		/** A fixed label it receives under: `in` — `in.<domain>`. */
		subdomain?: string;
		topic: string;
	};
	/**
	 * What mail is sent as: its declaration's `from` (the local part) and
	 * `subdomain` (the label of the stage's domain), joined by
	 * `senderAddress`.
	 */
	email?: Pick<EmailDeclaration, 'from' | 'subdomain'>;
	/** The env key it resolves onto anything depending on it. */
	envKey: string;
	/** A site's documentation directory for this surface, independent of build order. */
	problemDocs?: ProblemDocsReference;
	/** The parent it derives from, for kinds that provision nothing themselves. */
	of?: string;
	/**
	 * Whether anything has to be created inside the container for this.
	 *
	 * False for mail: Mailpit takes whatever is sent to it. The applier skips
	 * these; the env writer still resolves their URL.
	 */
	provisions: boolean;
	/**
	 * The site the base domain points at, by the rule a deploy uses
	 * (`rootSite`) — so locally it answers on the project's bare host, the
	 * shape production serves, rather than a subdomain of it.
	 */
	root?: true;
	/**
	 * The label a surface or site answers on, its declaration's `subdomain` —
	 * the same one a deploy puts under the stage's domain.
	 */
	subdomain?: string;
	/** More labels it answers on, from `hostLabels` — the same a deploy adds. */
	aliases?: string[];
	/** Labels that redirect to its host, from `hostLabels`. A site's only. */
	redirects?: string[];
	/** The schema a tenant pins on its roles' `search_path`. */
	schema?: string;
	/** For a secret: the format it is derived in, as a deploy generates it. */
	format?: SecretFormat;
	/** A secret is looked up in the stage store when explicitly declared stored. */
	storedSecret?: boolean;
	/** For a cache in a database: the table entries are kept in. */
	table?: string;
	/**
	 * Whether to provision the owner/runtime role split.
	 *
	 * `false` is the documented downgrade — both URLs fall back to the cluster's
	 * master credential — and it is a choice someone made rather than a default
	 * they got, which is why it is carried through rather than inferred.
	 */
	roles?: boolean;
	/**
	 * For a database: the engine major version to run.
	 *
	 * Carried like `schema` and `roles` — read off the declaration so the
	 * container tag and the deployed engine come from one statement. They used
	 * to come from two, and had drifted a major apart with nothing recording it.
	 */
	version?: PostgresVersion;
	/** For a database: the image it named in place of `postgres:<version>`. */
	image?: string;
	/**
	 * For a database: the extensions to create in it, as the master, before
	 * any migration. In this database alone.
	 */
	extensions?: readonly string[];
	/**
	 * For a file server: the paths it serves without a signature.
	 *
	 * Carried into the plan because the local target enforces them for real — a
	 * bucket policy with prefix resources, from the same declaration the CDN
	 * behaviour comes from deployed. An open path that is open locally and shut
	 * in production is the bug this avoids.
	 */
	open?: readonly string[];
	/**
	 * For a file server: the literal prefixes its processors answer — `/i/` —
	 * which the local edge sends to the dev server holding them.
	 */
	processors?: readonly string[];
	/**
	 * For a bucket: days kept under each prefix before it deletes them.
	 *
	 * Carried for the same reason as `open`: the local MinIO expires them too,
	 * so a prefix that empties itself in production empties itself here.
	 */
	expire?: Readonly<Record<string, number>>;
	/**
	 * For an external API: the port key its fake answers on, and the
	 * credentials it accepts — what a local stage is handed in place of the
	 * provider and the stage's own.
	 */
	fake?: {
		key: string;
		credentials: string;
		/** For a package's construct: see `LocalFake.provides`. */
		provides?: Readonly<Record<string, string | null>>;
	};
	/**
	 * For a credential: its fake's value, as `<ID>_CREDENTIALS` holds it — what
	 * a plan made with fakes hands the stage in place of its own.
	 */
	fakeCredentials?: string;
	/**
	 * For an external API with no fake in this plan: the URL it is called at,
	 * as declared — one string, or one per stage name.
	 */
	url?: string | Readonly<Record<string, string>>;
	/**
	 * For a site: the keys its bundle needs, mapped to the key each value comes
	 * from — `{ VITE_API_URL: 'API_URL' }`.
	 *
	 * One neutral name from the construct and one serialisation per framework.
	 * The prefix is the whole of what varies, which is why the mapping is a
	 * rename rather than a second derivation: `API_URL` is resolved once, by the
	 * same code that resolves it for the server, and a site simply reads it
	 * under the name its bundler will inline.
	 */
	publicEnv?: Record<string, string>;
	/**
	 * A site's or app's list of the origins its pages load files from: the
	 * key it is inlined under, and the keys whose values make it up
	 * (`imageOriginSources`).
	 */
	imageOrigins?: { key: string; sources: string[] };
	/**
	 * A site's or app's key for the stage its bundle is built for
	 * (`publicStageKey`): `NEXT_PUBLIC_STAGE`, resolved to the plan's stage.
	 */
	stageKey?: string;
	/** For a mobile app: the scheme it gave, when not the project's name. */
	scheme?: string;
	/**
	 * The ids that depend on this one — the graph read backwards.
	 *
	 * Carried on surfaces, where it is the whole answer to "who may call this":
	 * CORS origins, trusted origins, and the cookie domain are three readings of
	 * this one list. And on buckets, where it says whether a surface a mobile
	 * app calls hands out their links. Resolved to addresses by the target, because the manifest
	 * knows which constructs call which and only the target knows where any of
	 * them answer.
	 */
	callers?: string[];
	/**
	 * For a wildcard site: the labels no tenant may take — every app's own
	 * and the workspace's `protectedSubdomains` — which it resolves as
	 * `<ID>_PROTECTED_SUBDOMAINS`, and which an edge never sends to it.
	 */
	protectedSubdomains?: string[];
	/**
	 * For a wildcard site: the route its edge asks before serving a host,
	 * `GET <path>?domain=<host>` on `surface` — the declaration's `hosts`.
	 */
	hosts?: SiteHosts;
}

export interface Plan {
	stage: string;
	/**
	 * The events backend this plan was built for.
	 *
	 * Carried on the plan rather than passed alongside it, because everything
	 * downstream that composes a connection string needs it and reading it off
	 * the plan is what keeps the two from disagreeing.
	 */
	events: EventsBackend;
	/** Where the cache lives, for everything downstream that composes its URL. */
	cache: CacheBackend;
	/**
	 * A worker is declared and the broker is pg-boss, so the broker is needed
	 * whether or not a queue or topic is.
	 *
	 * On a server a worker's crons are scheduled through the events broker —
	 * the app's one pg-boss. Crons are not in the manifest (a worker does not
	 * list them), so the worker is the signal. pg-boss is a schema in the
	 * declared database, so this starts nothing and provisions nothing; it only
	 * means the broker's connection strings are resolved.
	 */
	workerBroker?: true;
	/**
	 * The edge in front of the stage's surfaces, sites and file servers, when
	 * one serves anything: whose address each of them resolves to.
	 */
	edge?: LocalEdge;
	/** Containers to start, deduplicated. */
	containers: string[];
	/**
	 * Each external API's fake, by its port key — `<id>-fake`. An image fake's
	 * key is also in `containers`; a module fake's is a port gkm serves on.
	 */
	fakes?: Record<string, PlannedFake>;
	/**
	 * Everything the stage resolves a URL for, parents before children.
	 *
	 * Not all of it is provisioned — see `PlannedResource.provisions`.
	 */
	resources: PlannedResource[];
}

/**
 * The proxy in front of the local stage's surfaces, sites and file servers —
 * the local stage's `deploy.compose.proxy`, as `proxyFor` decides it for
 * `gkm compose` too.
 */
export type LocalEdge =
	/** A Caddy of this project's, on the port it was assigned. */
	| { proxy: 'caddy' }
	/**
	 * This machine's shared Traefik edge — the one `gkm compose` registers the
	 * local stage with — on its ports, the stage's routes registered under
	 * `project`: the stage's compose project, as `gkm compose` names it.
	 */
	| {
			proxy: 'traefik';
			ports: { https: number; http: number };
			project: string;
	  };

/** What the plan needs that the manifest cannot tell it. */
export interface PlanOptions {
	/**
	 * The project's local stage (`stages.local`), whose resources carry no
	 * suffix. Absent, every stage is suffixed — which is right for a deploy,
	 * since a deployed stage is never the local one.
	 */
	localStage?: string;
	/**
	 * The local edge that fronts the addresses this plan resolves, or `false`
	 * for none.
	 *
	 * On by default, because deployed every surface, site and file server has a
	 * real hostname and a certificate, and the point of the local target is to
	 * be the same shape rather than a near-enough one. Off falls back to
	 * `http://localhost:<port>`. Caddy unless the local stage's proxy is
	 * Traefik — see {@link LocalEdge}.
	 *
	 * Config rather than declaration for the same reason `cache` is: the
	 * application reads whichever address was injected and composes none, so it
	 * cannot tell the difference.
	 */
	edge?: false | LocalEdge;
	/**
	 * Where a declared cache lives, which decides both the container it needs
	 * locally and the protocol its URL speaks.
	 *
	 * Config rather than declaration, because the same application code caches
	 * into any of them — the same reason `events` is config.
	 */
	cache?: CacheBackend;
	/**
	 * The events backend, which selects a container of its own for everything
	 * except pg-boss.
	 *
	 * Config rather than declaration only until `topic` and `queue` are kinds —
	 * see {@link EVENT_CONTAINERS}.
	 */
	events?: EventsBackend;
	/**
	 * Containers no construct implies — the escape hatch, and the whole of what
	 * the workspace `services:` block becomes.
	 *
	 * A list of exceptions rather than a list you maintain: everything a
	 * construct implies is already in the plan before this is read.
	 */
	extraContainers?: readonly string[];
	/**
	 * Each external API's fake, by id — read from `test/fakes` by `readFakes`,
	 * since the declaration never names one. An external API without one
	 * resolves no URL.
	 */
	fakes?: Readonly<Record<string, LocalFake>>;
	/**
	 * Each credential's fake value, by id — read from `test/fakes` by
	 * `readCredentialFakes`, for a plan made with fakes (`gkm test`,
	 * `gkm dev --fake`). A credential without one is the stage's own.
	 */
	credentialFakes?: Readonly<Record<string, string>>;
	/**
	 * The workspace's `protectedSubdomains`: the names, beyond every app's
	 * own, that a wildcard site's tenants may never take.
	 */
	protectedSubdomains?: readonly string[];
}

/**
 * The stage-scoped name for a resource.
 *
 * The local stage carries no suffix, so `gkm dev` keeps using `orders` and a
 * developer's psql history, saved connections, and muscle memory survive a
 * change of stage name. Every other stage is suffixed.
 */
export function resourceName(
	id: string,
	kind: DeclarationKind,
	stage: string,
	/** The project's local stage, whose names are unsuffixed. */
	localStage?: string,
): string {
	const base = id.toLowerCase();
	if (stage === localStage) return base;

	return `${base}${SEPARATORS[kind] ?? '-'}${stage}`;
}

/**
 * The container a kind needs, or `undefined` if it needs none.
 *
 * Queues and topics have no container of their own — they live in whichever
 * broker the project selected, which is why the backend is an argument here
 * rather than a second pass that adds containers after the fact.
 */
export function containerFor(
	kind: DeclarationKind,
	events: EventsBackend = DEFAULT_EVENTS,
	// The target-aware choice is made upstream, in `reconcile/workspace.ts`,
	// where the workspace knows where it deploys. This fires only for a caller
	// that passed nothing at all.
	cache: CacheBackend = DEFAULT_CACHE.aws,
	/** Whether the declaration named a parent — see the `cache` branch. */
	derived = false,
	/** Whether a Caddy of this project's is the edge — see `file-server`. */
	caddy = true,
): string | undefined {
	if (EVENT_KINDS[kind]) {
		// pg-boss is deliberately absent from EVENT_CONTAINERS: it is a schema
		// tenant in a database the manifest already declares, so its container is
		// that database's.
		return EVENT_CONTAINERS[events] ?? CONTAINERS.database;
	}

	// A file server answers on the edge, which is what gives it a host of its
	// own. With the edge off it falls back to the object store that holds its
	// objects — a path under MinIO, which works and is not the deployed shape.
	// Behind the shared Traefik edge, which is no container of this project's,
	// its container is the object store too: the edge reaches MinIO there.
	if (kind === 'file-server') return caddy ? 'caddy' : CONTAINERS.objects;

	// The same shape: a cache in the database lives in the database's container.
	if (kind === 'cache') {
		// A cache that *named* a database is in it whatever the backend config
		// says — the declaration is the stronger statement, and config choosing
		// otherwise would move a cache the app said lives here — except where
		// the backend holds every cache (the stack's own Redis).
		if (derived && !holdsEveryCache(cache)) return CONTAINERS.database;

		return CACHE_CONTAINERS[cache] ?? CONTAINERS.database;
	}

	return CONTAINERS[kind];
}

/**
 * Build the plan for a manifest and stage.
 *
 * `order` is the caller's provisioning order — parents before children — which
 * `provisionOrder` produces from the manifest. Passing it in keeps this
 * function free of the traversal and makes the ordering assertable on its own.
 */
export function planFor(
	manifest: ConstructManifest,
	stage: string,
	order: readonly string[],
	options: PlanOptions = {},
): Plan {
	const containers = new Set<string>();
	const resources: PlannedResource[] = [];
	const fakes: Record<string, PlannedFake> = {};
	const problemDocs = problemDocsReferences(manifest);

	const events = options.events ?? DEFAULT_EVENTS;
	const cache = options.cache ?? DEFAULT_CACHE.aws;
	const edge: LocalEdge | undefined =
		options.edge === false ? undefined : (options.edge ?? { proxy: 'caddy' });

	for (const id of order) {
		const declaration: Declaration | undefined = manifest[id];
		if (!declaration) continue;

		const local =
			declaration.kind === 'external-api' || isCustomDeclaration(declaration)
				? options.fakes?.[id]
				: undefined;
		const fake = local && { key: fakeKey(id), ...local };
		if (fake && !fake.unserved) {
			fakes[fake.key] = {
				id,
				...(fake.image ? { image: fake.image, port: fake.port } : {}),
			};
		}

		// A cache whose backend holds every cache is detached from the database
		// it was declared from: it has no `of` and no table, so nothing
		// downstream composes a database URL for it or creates its table.
		const detached = declaration.kind === 'cache' && holdsEveryCache(cache);

		const container = fake?.image
			? fake.key
			: declaration.kind === 'telemetry'
				? usesTelemetry(manifest)
					? TELEMETRY_CONTAINER
					: undefined
				: containerFor(
						declaration.kind,
						events,
						cache,
						'of' in declaration && typeof declaration.of === 'string',
						edge?.proxy === 'caddy',
					);
		// A package's construct is the plan's only where a fake answers for it:
		// what a provider made is the stage's own, in its secrets.
		if (!container && !fake && !CONTAINERLESS[declaration.kind]) continue;

		if (container) {
			containers.add(container);
			for (const required of REQUIRES[container] ?? [])
				containers.add(required);
		}

		const images = isPublicDeclaration(declaration)
			? imageOriginsFor(declaration, manifest)
			: undefined;
		const documentation = problemDocs.get(id);
		resources.push({
			id,
			...(documentation ? { problemDocs: documentation } : {}),
			kind: declaration.kind,
			...(container ? { container } : {}),
			name: resourceName(id, declaration.kind, stage, options.localStage),
			// Through the shared derivation: a secret's name *is* its key, and
			// this target and the deploy target must not answer that separately.
			envKey: providedKeyFor(
				id,
				declaration.kind,
				ROLES[declaration.kind] ?? 'url',
			),
			provisions: PROVISIONS[declaration.kind] === true,
			// For surfaces and buckets. A surface's callers are who may call it;
			// a bucket's say whether its links can end up on a phone (`envFor`).
			// Every other kind is reached by a URL that says nothing about who
			// holds it, so a caller list would be a fact with no reader.
			...(declaration.kind === 'rest-api' ||
			declaration.kind === 'websocket-api' ||
			declaration.kind === 'objects' ||
			declaration.kind === 'file-server'
				? { callers: dependentsOf(manifest, id) }
				: {}),
			...(declaration.kind === 'site'
				? { publicEnv: publicEnvFor(declaration, manifest) }
				: {}),
			...(images ? { imageOrigins: images } : {}),
			...(isPublicDeclaration(declaration)
				? { stageKey: publicStageKey(declaration) }
				: {}),
			...(declaration.kind === 'mobile-app'
				? {
						publicEnv: publicEnvFor(declaration, manifest),
						...(declaration.scheme ? { scheme: declaration.scheme } : {}),
					}
				: {}),
			...(declaration.kind === 'file-server' && declaration.open?.length
				? { open: declaration.open }
				: {}),
			...(declaration.kind === 'file-server' && declaration.processors?.length
				? {
						processors: [
							...new Set(declaration.processors.map((p) => p.prefix)),
						].sort(),
					}
				: {}),
			...(declaration.kind === 'email' &&
			(declaration.from || declaration.subdomain)
				? {
						email: {
							...(declaration.from ? { from: declaration.from } : {}),
							...(declaration.subdomain
								? { subdomain: declaration.subdomain }
								: {}),
						},
					}
				: {}),
			...(declaration.kind === 'inbox'
				? {
						inbox: {
							addresses: declaration.addresses,
							subdomains: declaration.subdomains === true,
							...(declaration.subdomain
								? { subdomain: declaration.subdomain }
								: {}),
							topic: declaration.topic,
						},
					}
				: {}),
			...(declaration.kind === 'objects' && bucketExpiry(manifest, id)
				? { expire: bucketExpiry(manifest, id) }
				: {}),
			...((declaration.kind === 'rest-api' ||
				declaration.kind === 'websocket-api' ||
				declaration.kind === 'site') &&
			declaration.subdomain
				? { subdomain: declaration.subdomain }
				: {}),
			...(isHostedDeclaration(declaration) &&
			hostLabels(declaration).aliases.length
				? { aliases: [...hostLabels(declaration).aliases] }
				: {}),
			...(isHostedDeclaration(declaration) &&
			hostLabels(declaration).redirects.length
				? { redirects: [...hostLabels(declaration).redirects] }
				: {}),
			...(isWildcardSite(declaration)
				? {
						protectedSubdomains: protectedSubdomains(
							manifest,
							options.protectedSubdomains,
						),
						...(declaration.hosts ? { hosts: declaration.hosts } : {}),
					}
				: {}),
			...(fake
				? {
						fake: {
							key: fake.key,
							credentials: fake.credentials,
							...(fake.provides ? { provides: fake.provides } : {}),
						},
					}
				: {}),
			...(declaration.kind === 'external-api' && !fake
				? { url: declaration.url }
				: {}),
			...(declaration.kind === 'credential' &&
			options.credentialFakes?.[id] !== undefined
				? { fakeCredentials: options.credentialFakes[id] }
				: {}),
			...(declaration.kind === 'secret' && declaration.source === 'stored'
				? { storedSecret: true }
				: {}),
			...(declaration.kind === 'secret' &&
			(declaration.length !== undefined || declaration.symbols !== undefined)
				? {
						format: {
							...(declaration.length !== undefined
								? { length: declaration.length }
								: {}),
							...(declaration.symbols !== undefined
								? { symbols: declaration.symbols }
								: {}),
						},
					}
				: {}),
			...('of' in declaration && !detached ? { of: declaration.of } : {}),
			...('schema' in declaration && declaration.schema
				? { schema: declaration.schema }
				: {}),
			...('version' in declaration && declaration.version
				? { version: declaration.version }
				: {}),
			...('image' in declaration && declaration.image
				? { image: declaration.image }
				: {}),
			...('extensions' in declaration && declaration.extensions?.length
				? { extensions: declaration.extensions }
				: {}),
			...('roles' in declaration && declaration.roles === false
				? { roles: false }
				: {}),
			...('table' in declaration && declaration.table && !detached
				? { table: declaration.table }
				: {}),
		});
	}

	// The edge serves anything that owns a public address — a surface and a site
	// as much as a file server. Added here rather than in `containerFor` because
	// those two are containerless in every other sense: nothing runs them in
	// Docker, and what the edge does is put a hostname and a certificate in
	// front of a process on the host.
	//
	// `edge: false` opts out, and then every local address is
	// `http://localhost:<port>` as before. The application cannot tell: it reads
	// whichever address was injected and composes none.
	//
	// Only Caddy is a container of this project's. The shared Traefik edge is
	// this machine's, started and registered with as `gkm compose` does.
	const served =
		edge !== undefined && resources.some((r) => EDGE_KINDS[r.kind] === true);
	if (served && edge.proxy === 'caddy') containers.add('caddy');

	for (const extra of options.extraContainers ?? []) containers.add(extra);

	// pg-boss lives in a declared database. Without one there is nothing for it
	// to live in, and starting a Postgres to hold only a queue would be the
	// container this design refuses to invent.
	if (
		events === 'pgboss' &&
		resources.some((r) => EVENT_KINDS[r.kind]) &&
		!resources.some((r) => r.kind === 'database')
	) {
		throw new PgBossNeedsDatabase(
			resources.filter((r) => EVENT_KINDS[r.kind]).map((r) => r.id),
		);
	}

	// A cache the deploy target placed in a database becomes an *edge*, here,
	// once.
	//
	// A server target's `'db'` cache names something that exists in this graph, which
	// makes it different in kind from `upstash` or `elasticache`: those name a
	// backend nothing declares, while this one names a database sitting right
	// there. So it is resolved to `of` — the same field `database.cache()` sets
	// — and every reader downstream follows an edge instead of re-deriving the
	// answer from a string.
	//
	// It also turns a silent guess into an error. "The declared database" is
	// unambiguous with one and arbitrary with two, and picking whichever came
	// first would put the cache in a database nobody chose.
	//
	// A cache that named its parent is untouched: the declaration is the
	// stronger statement, and its parent is checked by `assertDerivations`,
	// which names the database that is missing rather than reporting that some
	// database is.
	if (cache === 'db') {
		const placeless = resources.filter((r) => r.kind === 'cache' && !r.of);

		if (placeless.length > 0) {
			const databases = resources.filter((r) => r.kind === 'database');
			const [only] = databases;

			// Starting a Postgres to hold only a cache would be the container this
			// design refuses to invent.
			if (!only) {
				throw new CacheNeedsDatabase(
					resources.filter((r) => r.kind === 'cache').map((r) => r.id),
				);
			}

			if (databases.length > 1) {
				throw new CacheIsAmbiguous(
					placeless.map((r) => r.id),
					databases.map((r) => r.id),
				);
			}

			for (const resource of placeless) resource.of = only.id;
		}
	}

	// The site the base domain points at: the same answer a deploy gives, so the
	// local edge serves it on the bare host.
	// Never a wildcard site, which answers on every subdomain instead.
	const sites = resources.filter(
		(r) => r.kind === 'site' && r.subdomain !== WILDCARD_SUBDOMAIN,
	);
	const root = rootSite(
		sites.map((r) => {
			const declared = manifest[r.id];
			return {
				name: appKey(r.id),
				...(declared?.kind === 'site' && declared.root ? { root: true } : {}),
			};
		}),
	);
	for (const site of sites) {
		if (appKey(site.id) === root) site.root = true;
	}

	const workerBroker =
		events === 'pgboss' &&
		Object.values(manifest).some((d) => d?.kind === 'worker') &&
		resources.some((r) => r.kind === 'database');

	return {
		stage,
		events,
		cache,
		containers: [...containers],
		resources,
		...(Object.keys(fakes).length ? { fakes } : {}),
		...(workerBroker ? { workerBroker: true as const } : {}),
		...(served ? { edge } : {}),
	};
}

/**
 * Queues or topics were declared with pg-boss and no database to hold them.
 *
 * Not a reconcile failure but a manifest one: the fix is a line of application
 * code either way — declare a database, or select a backend that brings its own
 * broker.
 */
export class CacheNeedsDatabase extends GkmError {
	constructor(readonly ids: readonly string[]) {
		super(
			`A cache backed by the database needs a declared database, and none ` +
				`was declared, and on this deploy target that is where a cache lives. ` +
				`Declare one. Caches affected: ${ids.join(', ')}.`,
		);
		this.name = 'CacheNeedsDatabase';
	}
}

/**
 * A `'db'` cache — a server target's default — in an app that declares more
 * than one database.
 *
 * The target says *a* database and the graph offers several, so there is no
 * answer to give — and the wrong kind of failure would be to pick one, since a
 * cache silently landing in the wrong database is a bug that surfaces as
 * missing rows much later. The fix is a stronger statement in application code:
 * `orders.cache('Sessions')` names the database, which is a fact about the
 * application rather than a deployment choice.
 */
export class CacheIsAmbiguous extends GkmError {
	constructor(
		readonly ids: readonly string[],
		readonly databases: readonly string[],
	) {
		super(
			`A cache backed by the database needs to know which one, and this app ` +
				`declares ${databases.length}: ${databases.join(', ')}. Declare the ` +
				`cache from its database — e.g. ${databases[0]}.cache('Sessions') — ` +
				`rather than as a bare new Cache(). Caches affected: ${ids.join(', ')}.`,
		);
		this.name = 'CacheIsAmbiguous';
	}
}

export class PgBossNeedsDatabase extends GkmError {
	constructor(readonly ids: readonly string[]) {
		super(
			`pg-boss keeps its queues in a declared database, and none was declared. ` +
				`Declare one: on this deploy target, events are carried by pg-boss. ` +
				`Queues and topics affected: ${ids.join(', ')}.`,
		);
		this.name = 'PgBossNeedsDatabase';
	}
}

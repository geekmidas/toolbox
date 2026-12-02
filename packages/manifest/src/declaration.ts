import type { Environment, Reader } from './environment';
import type { SecretFormat } from './secret';

/**
 * The construct manifest — the contract between what an application declares
 * and what a target adapter provisions.
 *
 * Kinds are added here as each one lands, not up front: a declaration for a
 * construct nobody has built yet is a guess that the implementation will
 * contradict. See `docs/design/constructs-paradigm.md`.
 */

/**
 * A construct's canonical id — PascalCase, unique within the manifest.
 *
 * Inputs canonicalise, so `uploads`, `Uploads`, `user_uploads`, and
 * `user-uploads` are the *same* id rather than four that collide. Everything
 * else derives from it: the service key is its `Uncapitalize`, the env prefix
 * its SCREAMING_SNAKE form, the cloud name its kebab form scoped by stage and
 * app.
 */
export type ConstructId = string;

type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

/**
 * Constrains a construct name at the point it is written.
 *
 * Resolves to the name itself when valid, and otherwise to a string explaining
 * why — so the compiler reports *"not assignable to type 'a construct name
 * cannot start with a digit'"* rather than the unhelpful `never`.
 *
 * Only the cases a template-literal type can see are caught here; `canonicalId`
 * enforces the rest at runtime, which is also what covers JavaScript callers.
 *
 * @example new ObjectStorage('Uploads')  // ok
 * @example new ObjectStorage('2fa')      // a construct name cannot start with a digit
 */
export type ConstructName<S extends string> = S extends ''
	? 'a construct name cannot be empty'
	: S extends `${Digit}${string}`
		? 'a construct name cannot start with a digit'
		: S;

/** Shared by every declaration. */
export interface Node {
	id: ConstructId;
	/** Environment answers, keyed by the side of the construct receiving them. */
	environment?: Partial<Record<Reader['side'], Environment>>;
	/**
	 * Env keys this construct resolves onto anything that depends on it.
	 * Names only — the values are composed by the adapter from the provisioned
	 * resource's own attributes.
	 */
	provides?: readonly string[];
	/**
	 * Env keys this construct needs. Derivable from `dependencies`, so it is an
	 * assertion rather than an input: the adapter composes env from the edges and
	 * checks the result against this, which catches app/infra drift at synth.
	 */
	requires?: readonly string[];
}

/**
 * A dependency edge. Records only *what* is depended on — never permissions.
 * From one edge the framework derives env and the runtime binding; a target
 * adapter separately derives cloud access.
 */
export interface Dependency<TTarget extends ConstructId = ConstructId> {
	/**
	 * The {@link ConstructId} of the consumed construct. Left open here because a
	 * declaration is written before the manifest that contains it; once assembled,
	 * `IdsOf` narrows it and the build's reference-integrity check enforces it.
	 */
	target: TTarget;
	kind: DeclarationKind;
	/**
	 * A frontend's edge to a construct's server half — `documents.server`,
	 * `assets.server` — rather than its plain one.
	 *
	 * A site's or a mobile app's plain edge to a bucket hands it where the
	 * bucket's links are signed and nothing that writes to it; this edge hands
	 * its server half the connection and the key pair too
	 * (`reachesServerHalf`). Meaningless on a server process's edge, whose
	 * plain edge is already the full one.
	 */
	server?: true;
}

/** Anything with a handler. */
export interface Fn extends Node {
	/**
	 * Where it is defined, as `<file>#<export>` relative to the workspace —
	 * until a build that generates one handler per function replaces it with
	 * the generated entry.
	 */
	handler: string;
	dependencies: readonly Dependency[];
	/**
	 * The `Worker` whose process runs it — for a cron, a function, a queue's
	 * consumer or a subscriber built from one. What a worker's process
	 * reaches is the edges of everything it owns.
	 *
	 * Absent where position already says it: an endpoint runs in its surface's
	 * process, a processor in its file server's.
	 */
	owner?: ConstructId;
}

// ---------------------------------------------------------------------------
// Kinds
// ---------------------------------------------------------------------------

/** Blob storage. `--target=aws` provisions a bucket. */
export interface ObjectsDeclaration extends Node {
	kind: 'objects';
	versioned?: boolean;
	/**
	 * The handlers bound to its objects changing, each with the events it
	 * wants and the keys it watches.
	 *
	 * Nested as a topic's subscribers are, because position is the trigger:
	 * a bucket is a topic whose publisher is the storage itself. Filled by the
	 * build from what it found — a bucket names nobody who watches it.
	 *
	 * `prefix` and `suffix` are structural: *which* objects a handler reacts
	 * to is a fact about the application, and a target can filter on them at
	 * the source.
	 */
	subscribers?: readonly ObjectSubscriberDeclaration[];
	/**
	 * Days the objects under each prefix are kept before the bucket deletes
	 * them, prefix → days. Structural: which generated files are ephemeral is
	 * a fact about the application, not a stage's choice.
	 */
	expire?: Readonly<Record<string, number>>;
}

/** A handler bound to a bucket, as {@link ObjectsDeclaration} nests it. */
export type ObjectSubscriberDeclaration = Fn & {
	/** `object.created`, `object.deleted`. */
	events: readonly string[];
	prefix?: string;
	suffix?: string;
};

/**
 * A domain that serves a bucket's objects.
 *
 * Its own construct rather than a flag on the bucket, because three things it
 * has to express are not properties of a bucket: a surface can front several
 * origins, a bucket can have several surfaces over it, and issuing a
 * certificate and writing a DNS record is a domain lifecycle that has no
 * business living inside an `objects` provisioner. It shares its infrastructure
 * with a static site rather than with storage — a site is the same
 * distribution over a build output instead of over live contents.
 *
 * It derives from the bucket by `of`, which costs the one thing the flag gave
 * for free: the bucket alone no longer says whether it is served, and finding
 * out means finding whoever points at it. That is answered the way every other
 * derivation is — the reference check at manifest build, so an unresolvable
 * origin is a build failure and `gkm` can name, for any bucket, the surfaces
 * over it.
 *
 * Private by default. `open` is an exception list, because a bucket where
 * forgetting a flag publishes user uploads is the wrong default — and paths
 * rather than per-object flags, because a path pattern is what the
 * infrastructure actually enforces and a per-object ACL is a thing nobody
 * audits.
 *
 * "Open" never means the bucket is world-readable. It means the server serves
 * that path without a signature; the bucket is private in both cases.
 */
export interface FileServerDeclaration extends Node {
	kind: 'file-server';
	/** The bucket whose objects it serves. */
	of: ConstructId;
	/**
	 * Paths served without a signature — everything else requires one.
	 *
	 * Globs, matched most-literally by the infrastructure: a CDN keys its
	 * behaviours off path patterns, and a bucket policy names prefixes.
	 */
	open?: readonly string[];
	/**
	 * Open paths whose objects never change once written, so the edge tells
	 * every client to keep them forever (`Cache-Control: public,
	 * max-age=31536000, immutable`, over whatever the object was stored with).
	 *
	 * A subset of `open`: a signed object is never served by the edge.
	 */
	immutable?: readonly string[];
	/**
	 * The handlers behind its path patterns — each makes a derivative of an
	 * open object on read: `/i/:width/*` a thumbnail.
	 *
	 * Nested for the reason a topic's subscribers are: position is the trigger.
	 * A processor answers requests on this server's domain and nothing else.
	 */
	processors?: readonly ProcessorDeclaration[];
	/**
	 * Days its processors' derivatives are kept in the bucket before it deletes
	 * them (`DEFAULT_DERIVED_DAYS` when absent) — they are remade on demand.
	 */
	derivedDays?: number;
	/** The `Telemetry` node its processor unit emits through, by id. */
	telemetry?: ConstructId;
}

/** A processor on a file server — see {@link FileServerDeclaration.processors}. */
export interface ProcessorDeclaration extends Fn {
	/** Its pattern, as written: `/i/:width/*`. */
	path: string;
	/** The literal path the edge routes to it: `/i/`. */
	prefix: string;
	/** Packages with native code, installed for the target rather than bundled. */
	native?: readonly string[];
	timeout?: number;
	memorySize?: number;
}

/**
 * Outbound email.
 *
 * Provides one `smtp://` URL and nothing else, because email is delivered over
 * SMTP whatever the provider — Mailpit locally, SES through its SMTP interface,
 * Resend and Postmark through theirs. There is no `provider` field here for the
 * same reason there is no `ses://` scheme: which service delivers the mail
 * differs between dev and prod, so by this design's own test it is stage-varying
 * config rather than a structural fact about the app.
 *
 * What *is* structural is only that the app sends mail at all. The sending
 * domain is not: it is `myapp.test` locally and `example.com` deployed, so it
 * fails the same test the provider does and resolves at deploy alongside every
 * other address.
 */
export interface EmailDeclaration extends Node {
	kind: 'email';
	/**
	 * The local part mail is sent from — `info` — the same on every stage.
	 * The domain is the stage's; `senderAddress` joins them. Absent, it is
	 * `noreply`.
	 */
	from?: string;
	/**
	 * The label of the stage's domain mail is sent from — `mail` sends as
	 * `<from>@mail.<domain>`. Absent, mail is sent from the domain itself.
	 */
	subdomain?: string;
}

/**
 * Mail received at addresses on the stage's domain, each message handled in
 * a worker.
 *
 * The local parts are structural — *that* the app receives at `requests` is a
 * fact about it — and the domain is the stage's (`domains`), never the
 * construct's. Receiving is a construct of its own rather than a half of
 * {@link EmailDeclaration}: it owns addresses, a bucket of raw messages and a
 * channel they are announced on, and an app that only sends gets none of it.
 *
 * It provides where its raw messages are read from — the bucket SES stores
 * them in deployed, which the provider creates for it, and Mailpit's API
 * locally — and its domain, which the decoder in front of a handler takes a
 * recipient apart against (`inboxRecipient`).
 */
export interface InboxDeclaration extends Node {
	kind: 'inbox';
	/** The local parts it receives at: `requests` takes `requests+<tag>@` too. */
	addresses: readonly string[];
	/** At `<address>@<label>.<domain>` — one label, a tenant's — rather than `<domain>`. */
	subdomains?: boolean;
	/**
	 * At `<address>@<subdomain>.<domain>` — one fixed label, `in` — rather than
	 * `<domain>`, whose MX may already be the team's own mail.
	 */
	subdomain?: string;
	/** The topic each received message is announced on, declared by the inbox. */
	topic: ConstructId;
}

/**
 * Webhooks — the signed requests a service sends to the URLs its users
 * register, one per event of `topic` they subscribed to.
 *
 * A node of its own so its tables can be migrated (`gkm migration <id>`) and
 * the graph says which API owns it. It provisions nothing and provides no
 * keys: what it reaches is its tenant and its encryption key, and a runnable
 * that depends on it gets edges to those two instead.
 */
export interface WebhooksDeclaration extends Node {
	kind: 'webhooks';
	/** The API whose document lists these webhooks — the one it was built from. */
	owner: ConstructId;
	/** The topic whose events are delivered. */
	topic: ConstructId;
	/** The topic's events that are delivered. */
	events: readonly string[];
	/** The schema tenant its subscriptions and deliveries are stored in. */
	database: ConstructId;
	/** The key its signing secrets are encrypted with. */
	encryption: ConstructId;
}

/**
 * The Maps APIs a `Maps` construct calls: `maps` is the map itself, in a page
 * or a phone; the others are its web services.
 */
export type MapsApi =
	| 'maps'
	| 'static-maps'
	| 'places'
	| 'geocoding'
	| 'routes';

/**
 * Maps — tiles, places, geocoding, routes — called with API keys.
 *
 * The APIs are structural: which ones the app calls is a fact about its code.
 * Who holds a key is read off the graph, never written down: each caller
 * gets a key of its own, restricted to these APIs and to it alone — a server
 * process a server key, a site one restricted to its host, a mobile app one
 * per platform restricted to its package and bundle id (`mapsEnvironment`).
 * Every caller reads it under the role's name; the stage keeps each caller's
 * apart (`mapsKeyOf`).
 */
export interface MapsDeclaration extends Node {
	kind: 'maps';
	apis: readonly MapsApi[];
}

/**
 * A logical database, its schema, and the roles that reach it.
 *
 * Provides one key — the *runtime* role's URL. The owner URL exists but is
 * deliberately absent from `provides`: it is wired by the adapter straight into
 * the migrator and seeder this construct declares, so no edge in any manifest
 * can name it and nothing else can be granted it by mistake.
 */
/**
 * The Postgres major versions this toolbox provisions.
 *
 * A union rather than a string, because the two targets that read it are not
 * equally forgiving: locally it becomes a container tag, where a typo yields a
 * confusing pull failure, and on AWS it becomes an engine version, where a
 * wrong value fails partway through a deploy. Both are better as a compile
 * error.
 *
 * The union is what this toolbox knows how to name, not a promise that every
 * target offers every one of them. A deployed stage is limited by the engine
 * catalogue in its region, so check before pinning an unusual version:
 *
 * ```
 * aws rds describe-db-engine-versions --engine postgres \
 *   --query 'DBEngineVersions[].EngineVersion' --output text
 * ```
 *
 * RDS offered 11 through 18 in `eu-west-1` when this was written. 11 and 12 are
 * left out because they are past upstream end-of-life: still provisionable, but
 * not something to make easy to reach for.
 */
export type PostgresVersion = 13 | 14 | 15 | 16 | 17 | 18;

/**
 * The version used when a database names none.
 *
 * The point is not which number this is but that there is only one of them.
 * Local ran 18 while Aurora provisioned its own default of 17.7, and nothing in
 * any declaration recorded the difference — a stage could behave differently
 * from a developer's machine for a reason neither could see. Both now read
 * this.
 */
export const DEFAULT_POSTGRES_VERSION: PostgresVersion = 18;

/**
 * A database runs a declared major on the stock image, or an image the project
 * names — never both, since the image's tag already says its major.
 */
export type DatabaseDeclaration = DatabaseDeclarationBase &
	(
		| {
				/**
				 * The engine's major version, read by every target that provisions
				 * one.
				 *
				 * Declared rather than configured per target, because a version set
				 * in a compose file and a version set in a deploy config are two
				 * statements of one fact — and they had already drifted apart,
				 * silently, by a major.
				 *
				 * Defaults to {@link DEFAULT_POSTGRES_VERSION}.
				 */
				version?: PostgresVersion;
				image?: never;
		  }
		| {
				/**
				 * The container image to run in place of `postgres:<version>`, where
				 * the target runs one (local, Dokploy). AWS runs RDS, ignores it, and
				 * provisions {@link DEFAULT_POSTGRES_VERSION}.
				 *
				 * The project's choice, used as written: it should ship every
				 * extension in `extensions`.
				 */
				image: string;
				version?: never;
		  }
	);

interface DatabaseDeclarationBase extends Node {
	kind: 'database';
	engine?: 'postgres';
	/**
	 * Extensions to create in this database, as the cluster master, before any
	 * migration — for the ones its owner may not create (PostGIS is untrusted).
	 *
	 * Only attempted: the image has to ship them. Where it does not, Postgres
	 * says so (`extension "postgis" is not available`).
	 */
	extensions?: readonly string[];
	/**
	 * The schema, pinned on both roles' `search_path`. Names the role the schema
	 * plays rather than restating the database's own name, so `app` reads
	 * correctly beside `auth` and `pgboss`.
	 */
	schema?: string;
	/**
	 * Whether to provision the owner/runtime role split. Off falls back to the
	 * cluster's master credential in both URLs — a deliberate downgrade, not a
	 * default. See `roles: false` in the design doc.
	 */
	roles?: boolean;
}

/**
 * A read-only endpoint on an existing database or schema.
 *
 * Provisions no cluster of its own — `of` names the parent it reads from.
 * Read-only is enforced by the role's grants rather than by which endpoint it
 * resolves to, so falling back to the writer where no replica exists stays safe.
 */
export interface DatabaseReaderDeclaration extends Node {
	kind: 'database-reader';
	of: ConstructId;
}

/**
 * A second schema inside an existing database, with its own role(s) and URL.
 *
 * The mechanism behind tenancy: the parent's role holds no grant on these
 * tables at all. pg-boss is an instance of this rather than a special case.
 */
export interface DatabaseSchemaDeclaration extends Node {
	kind: 'database-schema';
	of: ConstructId;
	schema: string;
}

/**
 * A generated secret — a signing key, a token, anything with no address.
 *
 * It provides a value rather than a URL, which is why it is a node of its own
 * instead of a field on whatever needs it: the thing that generates it, the
 * thing that stores it, and the thing that reads it are three different systems
 * deployed, and one derived string locally.
 */
export interface SecretDeclaration extends Node, SecretFormat {
	kind: 'secret';
	/** Stored secrets are supplied by the stage. Other secrets are generated. */
	source?: 'stored';
}

/**
 * A third-party credential with a shape.
 *
 * Distinct from {@link SecretDeclaration} by *lifecycle*, which is the only
 * distinction worth having two kinds for. A secret is generated and rotated by
 * the platform — `gkm secrets`, `sst secret set` — and is one opaque string
 * whose name is its key. A credential is issued by someone else, arrives with
 * several fields, and is validated on the way in: a Stripe key pair, an OAuth
 * client, a webhook signing secret.
 *
 * It provides one key holding a JSON object, rather than one key per field.
 * That is what a secret manager actually stores, and it is also the only shape
 * that works with an arbitrary StandardSchema — the spec has no introspection
 * API, so enumerating a schema's fields means reaching into one library's
 * internals and being wrong for every other.
 */
export interface CredentialDeclaration extends Node {
	kind: 'credential';
}

/**
 * A key that encrypts what the application stores.
 *
 * It provides one URL, and the scheme picks the cipher the way a queue's
 * connection string picks its broker: a keyring the process holds
 * (`aes256gcm://`) locally and on a server, a KMS key (`kms://`) on AWS. The
 * value is the platform's to generate and the app never names a cipher.
 *
 * A node rather than a field on whatever encrypts, for the reason a secret is:
 * what holds the key, what grants access to it, and what uses it are three
 * systems deployed — and an edge to it is what grants a function the key.
 */
export interface EncryptionDeclaration extends Node {
	kind: 'encryption';
}

/**
 * An HTTP API somebody else runs — Polar, Stripe, a payment gateway.
 *
 * Provisions nothing, like {@link OidcDeclaration}: the API already exists. What
 * makes it a node rather than a URL somebody writes into `.env` is that its
 * address changes by stage — the real one deployed, a fake locally and in
 * tests — and switching it is the target's job, not each app's.
 *
 * The fake is not here, and that is deliberate: it lives in `test/fakes/<id>.ts`,
 * which only gkm reads, so nothing in a deployed bundle can reach it. Its
 * credentials are a second key holding JSON, issued per stage the way a
 * {@link CredentialDeclaration}'s are.
 */
export interface ExternalApiDeclaration extends Node {
	kind: 'external-api';
	/**
	 * Where it answers deployed: one URL for every stage, or one per stage name,
	 * with `default` for any stage not listed. A local or test stage never reads
	 * this — it is handed the fake.
	 */
	url: string | Readonly<Record<string, string>>;
}

/**
 * An identity provider somebody else runs.
 *
 * Provisions nothing — the issuer already exists — so a target's whole job is
 * to hand the process an issuer and an audience, and the verifier discovers the
 * rest at runtime.
 *
 * It is a node rather than a field on whatever authenticates through it because
 * two surfaces can name the same provider, and because *which* population a
 * surface admits is a fact worth reading off the graph: an admin console
 * authenticated by the customer auth server is a finding, and it is only
 * visible if both are declarations.
 */
export interface OidcDeclaration extends Node {
	kind: 'oidc';
	/**
	 * The issuer, when it does not vary by deployment.
	 *
	 * Absent means it arrives in the environment instead — a staging tenant, a
	 * per-customer directory. The audience is never here: it identifies one
	 * deployment to the provider.
	 */
	issuer?: string;
}

/**
 * A key/value cache.
 *
 * Provides one URL. What is *in* that URL is the backend's business — Upstash's
 * REST API, a Redis endpoint, or a table in a database — and the scheme is what
 * picks the client, exactly as it does for object storage.
 *
 * Two ways to declare one, and the difference is a real statement rather than a
 * spelling. `new Cache('Sessions')` says *this app caches*, leaving where to the
 * deployment; `orders.cache('Sessions')` says *this app caches in that
 * database*, which is a fact about the application and belongs in its code. The
 * second is the same strengthening `orders.schema('AuthDb')` is over declaring a
 * second database.
 */
export interface CacheDeclaration extends Node {
	kind: 'cache';
	/**
	 * The database this cache lives in, when it lives in one.
	 *
	 * Present only for a cache derived from a database. It removes a guess the
	 * backend selection otherwise has to make — "the declared database" is
	 * unambiguous with one and arbitrary with two — and it means the table's
	 * schema and the role that reaches it come from the parent rather than from
	 * a second convention.
	 */
	of?: ConstructId;
	/**
	 * The table entries are kept in, resolved against the connection's
	 * `search_path`. Defaults to `cache`.
	 */
	table?: string;
}

/**
 * An HTTP surface and the handlers mounted on it.
 *
 * The first kind that is not a resource in the ordinary sense: it owns an
 * address, and the functions it triggers are *nested inside it* rather than
 * listed beside it, because position carries the trigger — a handler here is
 * reached by its method and path and by nothing else.
 *
 * `authorizers` are names. A bare string is resolved by the target (`iam`), while
 * a {@link ConstructId} names a construct that carries its own implementation,
 * its database dependency, and its session typing.
 */
export interface RestApiDeclaration extends Node {
	kind: 'rest-api';
	/**
	 * The label it answers on under a stage's domain — `api` for
	 * `api.myapp.com`, from `domains` — and under the project locally,
	 * `api.myapp.localhost`. Absent, its id kebab-cased.
	 */
	subdomain?: string;
	/**
	 * More labels it answers on, exactly as on its own — `['rest']` for
	 * `rest.myapp.com` beside `api.myapp.com`. Its own label stays the one it
	 * is called by (`<ID>_URL`); read through `hostLabels`.
	 */
	aliases?: readonly string[];
	/**
	 * The app that serves this surface, relative to the workspace root.
	 *
	 * Required, and the only thing about its process a surface says: its code
	 * is found through the workspace's `constructs` glob, and ports are
	 * assigned in a stable order. Nothing infers it from the id.
	 */
	path: string;
	/** Whether this surface streams into a Telescope. */
	telescope?: true;
	/**
	 * The construct that authenticates this surface.
	 *
	 * An edge like any other — so the auth server learns this surface's origin,
	 * and the two share a cookie domain — but a *named* one, because "who
	 * authenticates me" is a different fact from "who I happen to call", and
	 * only one of them decides what a request is allowed to be.
	 *
	 * It is the edge rather than the client: what every endpoint consumes is
	 * `verify(request) → Session | null`, and that is the one thing every
	 * provider shares. A surface names its authenticator; the target decides
	 * what verifying means.
	 */
	auth?: Dependency;
	/**
	 * CORS tunables for this surface.
	 *
	 * *Who* may call it is never here — that is derived from the constructs
	 * declaring an edge to this surface, and arrives as `<ID>_TRUSTED_ORIGINS`.
	 * A hand-written origin list is the thing this model removes; these are the
	 * knobs that genuinely cannot be derived from a graph.
	 *
	 * Omitted entirely, a surface still gets CORS — with the derived origins and
	 * sensible defaults. There is nothing to opt into.
	 */
	cors?: {
		/** Preflight cache lifetime in seconds. Default 86400. */
		maxAge?: number;
		/** Whether the browser may send credentials. Default true. */
		credentials?: boolean;
		/** Extra request headers to allow, beyond content-type and authorization. */
		allowHeaders?: readonly string[];
		/** Response headers the browser may read. */
		exposeHeaders?: readonly string[];
	};
	authorizers?: readonly string[];
	/** The authorizer applied where an endpoint names none. */
	defaultAuthorizer?: string;
	/**
	 * Every route on this surface.
	 *
	 * Complete, always — a manifest that says "the routes are over there, run
	 * this glob to find them" is not a manifest, it is a pointer to one. An
	 * earlier version carried a `routes` glob for an application's own API and
	 * left this empty, which meant the document *claimed no routes* while five
	 * existed. Being incomplete is a gap; being wrong is worse.
	 *
	 * So a surface takes its endpoints as a list and reads method, path and
	 * handler off them. That also removes a duplicate: the glob was written once
	 * in `gkm.config.ts` and again on the construct, two strings that could
	 * disagree about the same thing.
	 */
	endpoints: readonly RestApiEndpoint[];
	/**
	 * The construct is its own server — an auth server mounting one wildcard
	 * route — so no build generates one for it: its app's entry only starts it.
	 */
	servesItself?: true;
	/**
	 * The `Telemetry` node this surface's process emits through, by id — an
	 * edge, read by `dependenciesOf` like any other.
	 */
	telemetry?: ConstructId;
}

/**
 * A WebSocket surface: one long-lived connection per client, and the routes a
 * frame is dispatched to by its `action`.
 *
 * A process of its own, like a `rest-api` — it owns an address and a container.
 * Its routes are listed for their edges: a frame is reached by its action, and
 * nothing outside the process routes on it, but what each route depends on is
 * what its process reaches.
 *
 * Anything else reaches a socket through its publisher: a `redis://` string on
 * a stack, over which whichever replica holds the socket delivers.
 */
export interface WebSocketApiDeclaration extends Node {
	kind: 'websocket-api';
	/** The label it answers on, as a `rest-api`'s. Absent, its id kebab-cased. */
	subdomain?: string;
	/** More labels it answers on, as a `rest-api`'s. */
	aliases?: readonly string[];
	/** The app that serves this surface, relative to the workspace root. */
	path: string;
	/** The construct that authenticates a connection, as a `rest-api`'s. */
	auth?: Dependency;
	/** Every route on this surface, as a `rest-api`'s endpoints. */
	routes?: readonly WebSocketRouteDeclaration[];
	/**
	 * The key a frame names its action under, where it is not `action` — the
	 * surface's `frame.discriminator`. What API Gateway selects a route on:
	 * `$request.body.<key>`.
	 */
	discriminator?: string;
	/** The `Telemetry` node its process emits through. */
	telemetry?: ConstructId;
	/**
	 * How many processes serve it on one machine. Node runs one thread, and
	 * each process behind the edge has its own budget of connections.
	 * Absent, one.
	 */
	replicas?: number;
	/**
	 * What one client address may ask of it, which the stack's edge enforces
	 * ahead of the surface's own count. Absent, the edge limits nothing.
	 */
	limits?: WebSocketEdgeLimits;
}

/** A surface's per-address limits, as the edge in front of it renders them. */
export interface WebSocketEdgeLimits {
	/** Handshakes one address may start in a minute; past it, 429. */
	handshakesPerMinute?: number;
	/** Sockets one address may hold open at once; past it, 429. */
	connectionsPerIp?: number;
}

/** One glob, or several. Mirrors the CLI's `Routes` without depending on it. */
export type Glob = string | readonly string[];

/**
 * How the process serving a declaration is built and run.
 *
 * The half of an application that a graph genuinely cannot derive. *What*
 * exists — a surface, a site, the edges between them — is declared and read
 * back from the manifest. *Where its source lives and which globs find its
 * code* is not derivable from anything: it is a fact about a directory.
 *
 * It lives on the declaration rather than in a config `apps` block because the
 * two were the same list written twice, and the copy in config was the one that
 * could disagree. A site declared `path: 'apps/web'` and an app entry declared
 * `path: 'apps/web'`, and nothing checked them against each other; a surface
 * that config had no entry for simply never deployed.
 *
 * Only the declaration that *is* an app carries one. Two surfaces in one
 * process means one of them has the spec and the other collapses onto it —
 * which is the same rule that decides deploy units, now stated once.
 */
export interface AppSpec {
	/** Where its source lives, relative to the workspace root. */
	path: string;
	/**
	 * The port it answers on locally.
	 *
	 * Optional, and normally omitted: ports are assigned in a stable order so
	 * that adding a site does not renumber the others.
	 */
	port?: number;
	telescope?: string | boolean | Record<string, unknown>;
	studio?: string | boolean | Record<string, unknown>;
	openapi?: boolean | Record<string, unknown>;
	runtime?: 'node' | 'bun';
	/** Env files to load, in order. */
	env?: Glob;
	/** Entry module for an app the build does not generate. */
	entry?: string;
	/** Modules to import when sniffing which env vars a frontend reads. */
	config?: { client?: string; server?: string };
}

/**
 * What is built into a bundle anyone can read: a site, or a mobile app.
 *
 * The one shape every question about a frontend is asked of — what its edges
 * reach publicly (`publicValues`), the names its bundler inlines them under
 * (`PUBLIC_PREFIX[variant]`), the origins it loads files from — so they are
 * answered once, for both kinds, rather than for a union spelled out at each
 * call.
 */
export interface PublicDeclaration extends Node {
	kind: 'site' | 'mobile-app';
	/** The framework, which decides how values are delivered (`VITE_`, …). */
	variant: 'static' | 'next' | 'tanstack' | 'expo';
	/** How it is built and run, `path` included. */
	app: AppSpec;
	/** What it calls, and so what its bundle is built with. */
	dependencies: readonly Dependency[];
}

/** Whether a declaration is built into a public bundle — a site or an app. */
export function isPublicDeclaration(
	declaration: Declaration,
): declaration is SiteDeclaration | MobileAppDeclaration {
	return declaration.kind === 'site' || declaration.kind === 'mobile-app';
}

/**
 * A frontend — a construct like any other, which is what removes the last
 * mechanism that ran in parallel to the graph.
 *
 * Its edges are what make it worth declaring. A site depending on an API is the
 * single fact behind four things that are hand-maintained otherwise: the site's
 * build-time `VITE_API_URL`, the API's CORS origins, the auth server's trusted
 * origins, and which generated client lands in which app. None of those are
 * declared anywhere here, because all four are the *same* edge read from one
 * end or the other.
 *
 * `variant` is the framework, because the framework changes the code you write:
 * it selects how the values are delivered (`VITE_`, `NEXT_PUBLIC_`, a
 * `config.json`), never which values there are.
 */
export interface SiteDeclaration extends PublicDeclaration {
	kind: 'site';
	variant: 'static' | 'next' | 'tanstack';
	/**
	 * The label it answers on under a stage's domain — `api` for
	 * `api.myapp.com`, from `domains` — and under the project locally,
	 * `api.myapp.localhost`. Absent, its id kebab-cased.
	 *
	 * `'*'` ({@link WILDCARD_SUBDOMAIN}) is every label nothing else answers
	 * on: one host per tenant, `acme.myapp.com`. Such a site never holds the
	 * base domain, may name a {@link SiteDeclaration.hosts} check, and is the
	 * only one of its kind in a project.
	 */
	subdomain?: string;
	/**
	 * More labels it answers on, exactly as on its own: each its own origin,
	 * trusted by every surface the site depends on. Never on a wildcard site.
	 */
	aliases?: readonly string[];
	/**
	 * Labels that answer with a permanent redirect to its own host, path and
	 * query kept — `['www']` sends `www.myapp.com` to `myapp.com`. The
	 * browser only ever runs on the one host, so these join no origin list.
	 * Never on a wildcard site.
	 */
	redirects?: readonly string[];
	/**
	 * Which hosts a wildcard site serves: the route the edge asks,
	 * `GET <path>?domain=<host>`, before it serves a host — `200` for a
	 * tenant, `404` for anything else.
	 *
	 * A route on a surface rather than a list, because tenants are created by
	 * the running app and not by a deploy. Only on a site whose `subdomain` is
	 * `'*'`, and needed only where its edge gets a certificate per host on
	 * demand, which must ask before issuing one. Behind a wildcard
	 * certificate the app answers an unknown tenant itself.
	 */
	hosts?: SiteHosts;
	/**
	 * How it is built and run, `path` included.
	 *
	 * Required: a site is always its own app, and says where it lives.
	 */
	app: AppSpec;
	/**
	 * Whether this is the site the base domain points at.
	 *
	 * Structural rather than config: *which* site is primary does not vary by
	 * stage, even though its hostname does — that is what `app.domain` is for.
	 *
	 * Only meaningful when a project has more than one site, and then only when
	 * none of them is named `web`. The convention still holds first, because it
	 * is a convention people already rely on.
	 */
	root?: boolean;
	/**
	 * What it calls. On a node rather than on a handler because a site has no
	 * single entrypoint — the whole app is the consumer.
	 */
	dependencies: readonly Dependency[];
	/**
	 * The `Telemetry` node it emits through, by id. A site is handed none of
	 * the node's keys: they are a server's, and `PUBLIC.telemetry` is empty, so
	 * nothing of it can reach a bundle.
	 */
	telemetry?: ConstructId;
	/**
	 * The `RandomPassword` the site is served behind on some deployed stages,
	 * so a staging build is not public while it is tried.
	 *
	 * Not an edge: the site's bundle and process are handed none of it. Only
	 * the edge in front of the site reads it, and asks for it before a request
	 * reaches the site.
	 */
	password?: SitePassword;
	/**
	 * `'stage'`: the site's build fetches from the APIs it depends on and
	 * bakes what they answer into its files (vite-ssg and similar), so it is
	 * built only once those APIs are up and healthy on the stage, against
	 * their live addresses. Absent, it is built offline, before the stack it
	 * belongs to runs, as every site is.
	 *
	 * Only a `static` site takes it. Its image then holds that stage's data,
	 * so one commit builds a different image per stage.
	 */
	prerender?: 'stage';
}

/** The login a site is served behind — see {@link SiteDeclaration.password}. */
export interface SitePassword {
	/** The `RandomPassword`'s id. */
	secret: ConstructId;
	/** The deployed stages that ask for it. */
	stages: readonly string[];
}

/** A site's subdomain that means every subdomain — see `SiteDeclaration`. */
export const WILDCARD_SUBDOMAIN = '*';

/** Where a wildcard site's hosts are checked: one `GET` route on a surface. */
export interface SiteHosts {
	/** The surface serving it, by id. */
	surface: ConstructId;
	/** Its path on that surface — `/tenants/hosts`. */
	path: string;
}

/**
 * Whether a declaration is a site answering on every subdomain.
 */
export function isWildcardSite(
	declaration: Declaration | PublicDeclaration | undefined,
): declaration is SiteDeclaration {
	return (
		declaration?.kind === 'site' &&
		'subdomain' in declaration &&
		declaration.subdomain === WILDCARD_SUBDOMAIN
	);
}

/**
 * A mobile app — Expo — declared like a site, for the same reason: its edges
 * are what make it worth declaring.
 *
 * It differs from a site in one way that matters. A browser is reached at an
 * origin; an app is reached through its URL *scheme*. So what a surface trusts
 * for it is `shop://`, not an address, and what it provides is that scheme —
 * the same on every stage.
 *
 * It ships through its own toolchain (EAS, the stores), so the targets derive
 * for it and never run it. What the deploy does make is its store side — a
 * stage's `deploy.mobile` provider, from `android` and `eas` below.
 * A `Maps` it calls restricts its keys to `android` and `ios`.
 */
export interface MobileAppDeclaration extends PublicDeclaration {
	kind: 'mobile-app';
	/** Which toolchain builds it. Expo is the one that ships. */
	variant: 'expo';
	/** Where it lives — `path` included. */
	app: AppSpec;
	/**
	 * Its URL scheme: `shop`.
	 *
	 * Normally omitted, and then it is the project's name. The same on every
	 * stage.
	 */
	scheme?: string;
	/**
	 * How each deployed stage ships it, where that differs from the defaults
	 * — see {@link MobileAppStage}. Keyed by stage name.
	 */
	stages?: Readonly<Record<string, MobileAppStage>>;
	/**
	 * How Play knows it: its Android package — `com.acme.shop`. What a
	 * stage's `deploy.mobile` provider sets it up on Google Play by.
	 */
	android?: { package: string };
	/**
	 * How the App Store knows it: its bundle identifier — `com.acme.shop`.
	 * What a `Maps` it calls restricts its iOS key to.
	 */
	ios?: { bundleIdentifier: string };
	/**
	 * Its EAS project — what `eas init` linked it to. Where the store
	 * credentials EAS Submit uses are kept.
	 */
	eas?: { projectId: string };
	/** What it calls — the surfaces whose URLs it is built with. */
	dependencies: readonly Dependency[];
}

/** A Play track an Android build is submitted to. */
export type PlayTrack = 'internal' | 'alpha' | 'beta' | 'production';

/**
 * What a submitted Android release does on its track: `draft` waits for
 * someone to release it in Play Console; `completed` goes out at once.
 */
export type PlayReleaseStatus = 'draft' | 'completed';

/**
 * How one deployed stage ships a mobile app. Every field is optional: the
 * protected stage defaults to EAS's `production` environment and Play's
 * `production` track, every other deployed stage to `preview` and
 * `internal`, and every release to `draft`.
 */
export interface MobileAppStage {
	/**
	 * The EAS environment its builds read their variables from —
	 * `production`, `preview` or `development` (others need a paid plan).
	 */
	environment?: string;
	android?: {
		track?: PlayTrack;
		releaseStatus?: PlayReleaseStatus;
	};
}

/**
 * A process with no port.
 *
 * The sibling of `RestApiDeclaration`, and the answer to a question the model
 * could not previously state: *what runs this cron?* A cron, a subscriber and a
 * queue consumer all have to run somewhere, and until now the only thing that
 * said where was the directory the file happened to sit in — so a background
 * job was owned by a glob, and a project that was nothing but background jobs
 * had to declare an HTTP surface with no routes on it to be deployable at all.
 *
 * It takes no authorizer. A `RestApi` needs one because an HTTP surface can
 * ship open by omission; nothing calls a worker from outside, so there is no
 * default to get wrong. That difference is the reason these are two constructs
 * rather than one with a flag.
 */
export interface WorkerDeclaration extends Node {
	kind: 'worker';
	/**
	 * A worker declares no app, because it is not one.
	 *
	 * It names the process that runs a cron, a subscriber or a queue consumer.
	 * On a server target that process is a container of its own, built from the
	 * app whose directory holds the work — so the worker needs no path to say
	 * where its code is.
	 */
	/** Surfaces and resources it calls, which is what grants it access. */
	dependencies?: readonly Dependency[];
	/** The `Telemetry` node its process emits through, by id. */
	telemetry?: ConstructId;
}

/** One route on a WebSocket surface: the `action` a frame names. */
export interface WebSocketRouteDeclaration extends Fn {
	/** The action it answers; `$connect` and `$disconnect` for the lifecycle. */
	action: string;
}

/** One route on a surface. */
export interface RestApiEndpoint extends Fn {
	method: string;
	path: string;
	authorizer?: string;
}

/**
 * A point-to-point queue and the single consumer that drains it.
 *
 * Provides one key, the producer's connection string. The protocol in it picks
 * the transport — `pgboss://` locally, `sqs://` deployed — so a producer names
 * no broker, exactly as a database consumer names no cloud.
 *
 * The consumer side provides nothing: a worker is reached *through* its queue,
 * so there is no second key and nothing can depend on a handler.
 */
export interface QueueDeclaration extends Node {
	kind: 'queue';
	/** FIFO ordering, where the transport offers it. */
	fifo?: boolean;
	/**
	 * The single consumer that drains it.
	 *
	 * Nested rather than listed beside the queue, because **position carries the
	 * trigger**: a handler here is reached by messages arriving on this queue and
	 * by nothing else, so there is no `trigger` field to keep in step with it.
	 */
	worker: Fn;
}

/**
 * A topic — pub/sub fan-out, one publisher and any number of subscribers.
 *
 * Like a queue it provides only the producer's string; a subscriber is bound to
 * the topic rather than depending on it, so the binding is an edge the deploy
 * target reads, not an env key. Locally both sides meet on the same pg-boss
 * connection, which is why the subscriber needs no key of its own.
 */
export interface TopicDeclaration extends Node {
	kind: 'topic';
	/** The event type names this topic carries. */
	events: readonly string[];
	/**
	 * The handlers bound to it, each with the events it wants.
	 *
	 * Nested for the same reason a queue's worker is: position is the trigger. A
	 * subscriber is *bound* to a topic rather than depending on it, which is why
	 * it holds no key of its own and cannot be reached except through the topic.
	 */
	subscribers: readonly (Fn & { events: readonly string[] })[];
}

/**
 * A function invoked directly, with no surface in front of it.
 *
 * An `Fn` rather than a `Node`, because a function *is* a handler — there is no
 * resource beside it to declare. It provides its own address, so something else
 * can depend on it and be given a way to call it.
 */
export interface FunctionDeclaration extends Fn {
	kind: 'function';
}

/**
 * A function on a schedule.
 *
 * The schedule is the trigger and it is structural: *that* something runs
 * nightly is a fact about the application, while which timezone a stage
 * interprets it in is not.
 */
export interface CronDeclaration extends Fn {
	kind: 'cron';
	/** A rate or cron expression, e.g. `rate(1 day)`. */
	schedule: string;
}

/**
 * Every declaration. A discriminated union, so `kind` gives exhaustiveness *and*
 * per-kind fields — there is no separate enum to keep in step, and no shape
 * carrying fields that belong to a different kind.
 */
/**
 * What an application emits — traces and logs over OTLP — and never where it
 * goes: the deploy picks the provider and the sample rate, per stage.
 *
 * A node like any other, so each process that uses it is an edge from its
 * surface, worker or site, and the keys it provides reach exactly those
 * processes. The keys are OpenTelemetry's own, not the node's id: an SDK reads
 * `OTEL_EXPORTER_OTLP_ENDPOINT` and nothing else.
 */
export interface TelemetryDeclaration extends Node {
	kind: 'telemetry';
	/** Request paths no span is recorded for — `/health`. A trailing `*` matches a prefix. */
	ignorePaths?: readonly string[];
	/** Resource attributes every span and log carries — `service.namespace`. */
	attributes?: Readonly<Record<string, string>>;
	/**
	 * The label its log UI answers on under the stage's domain, where a stage
	 * serves it publicly. Absent, its id kebab-cased (`hostLabels`).
	 */
	subdomain?: string;
	/** The image the self-hosted provider runs, in place of the pinned one. */
	image?: string;
}

/**
 * What a `Telemetry` node provides to each process with an edge to it.
 *
 * `OTEL_SERVICE_NAME` is resolved per process — the app's name — so it is
 * listed here but composed by whichever target hands it over.
 */
export const TELEMETRY_KEYS = [
	'OTEL_EXPORTER_OTLP_ENDPOINT',
	'OTEL_EXPORTER_OTLP_HEADERS',
	'OTEL_SERVICE_NAME',
	'OTEL_TRACES_SAMPLER',
	'OTEL_TRACES_SAMPLER_ARG',
] as const;

export type TelemetryKey = (typeof TELEMETRY_KEYS)[number];

export type Declaration =
	| ObjectsDeclaration
	| FileServerDeclaration
	| EmailDeclaration
	| InboxDeclaration
	| DatabaseDeclaration
	| DatabaseReaderDeclaration
	| DatabaseSchemaDeclaration
	| CacheDeclaration
	| SecretDeclaration
	| CredentialDeclaration
	| EncryptionDeclaration
	| RestApiDeclaration
	| WebSocketApiDeclaration
	| SiteDeclaration
	| MobileAppDeclaration
	| WorkerDeclaration
	| OidcDeclaration
	| ExternalApiDeclaration
	| QueueDeclaration
	| TopicDeclaration
	| FunctionDeclaration
	| CronDeclaration
	| TelemetryDeclaration
	| MapsDeclaration
	| WebhooksDeclaration;

/** A declaration that provisions nothing of its own and names a parent. */
/**
 * A declaration that names a parent.
 *
 * A union rather than an `Extract`, because one kind is *optionally* derived: a
 * cache lives in a database when it was declared from one and stands alone
 * otherwise, so `of` is optional on it and an `Extract<…, { of: ConstructId }>`
 * would not select it. {@link isDerived} tests the value rather than the kind
 * for exactly that reason.
 */
export type DerivedDeclaration =
	| Extract<Declaration, { of: ConstructId }>
	| CacheDeclaration;

export type DerivedKind = DerivedDeclaration['kind'];

/**
 * What each kind may derive from.
 *
 * Small enough to state exhaustively, and stating it makes cycles impossible
 * without a graph walk: readers are terminal, so no chain can return to its
 * start. There is no `writer` — the database *is* the writer, which is what
 * keeps a replica from being reached by accident.
 */
export const DERIVES_FROM: Readonly<Record<DerivedKind, readonly string[]>> = {
	'database-reader': ['database', 'database-schema'],
	'database-schema': ['database'],
	// A file server derives from what it serves. Unlike the database pair it
	// shares the parent's *contents* rather than its credentials, which is why
	// it is a construct of its own and only its node is derived.
	'file-server': ['objects'],
	// A cache in a database is a table in it, reached by the same role — so it
	// derives from either a database or a tenant of one, and a tenant's cache
	// lands in the tenant's schema without naming it.
	cache: ['database', 'database-schema'],
};

export type DeclarationKind = Declaration['kind'];

/**
 * The manifest: every construct keyed by its id.
 *
 * Flat rather than grouped, because `Dependency.target` resolves as
 * `m[target]` — a lookup that stays O(1) and identical whether the edge points
 * at a resource, a surface, or another function.
 *
 * Use it as a **constraint, not an annotation**. `gkm build` emits
 * `as const satisfies ConstructManifest`, which checks the shape while keeping
 * every id, kind, and provided key a literal — annotating with this type
 * instead would widen them all to `string` and consumers could no longer select
 * anything:
 *
 * ```ts
 * export const constructs = {
 *   Uploads: { kind: 'objects', id: 'Uploads', provides: ['UPLOADS_CONNECTION_STRING'] },
 * } as const satisfies ConstructManifest;
 *
 * type Ids = IdsOf<typeof constructs>;                     // 'Uploads'
 * type Env = ProvidedKeys<typeof constructs, 'Uploads'>;   // 'UPLOADS_CONNECTION_STRING'
 * ```
 */
export type ConstructManifest = Readonly<Record<ConstructId, Declaration>>;

// ---------------------------------------------------------------------------
// Selecting from a concrete manifest
// ---------------------------------------------------------------------------

/** Every id in a manifest. */
export type IdsOf<M extends ConstructManifest> = Extract<keyof M, string>;

/** The declaration for one id. */
export type DeclarationOf<
	M extends ConstructManifest,
	K extends IdsOf<M>,
> = M[K];

/** Every id of a given kind — what an adapter iterates when provisioning. */
export type IdsOfKind<
	M extends ConstructManifest,
	K extends DeclarationKind,
> = {
	[Id in IdsOf<M>]: M[Id]['kind'] extends K ? Id : never;
}[IdsOf<M>];

/** The env keys one construct provides. */
export type ProvidedKeys<
	M extends ConstructManifest,
	K extends IdsOf<M>,
> = M[K] extends { provides: readonly (infer P)[] } ? P : never;

/** Every env key any construct in the manifest provides. */
export type AllProvidedKeys<M extends ConstructManifest> = {
	[Id in IdsOf<M>]: ProvidedKeys<M, Id>;
}[IdsOf<M>];

// ---------------------------------------------------------------------------
// The app ↔ infra contract
// ---------------------------------------------------------------------------

/**
 * What each kind provides, by role rather than by provider syntax.
 *
 * This is the contract between the construct that declares a key and the cloud
 * component that supplies its value — an interface rather than shared code,
 * because a shared codec would have to contain `bucket` and `region`, and
 * provider words in the neutral layer is the problem this design exists to fix.
 *
 * How a value is composed and parsed stays private to each provider pair, so
 * `s3://` and `gs://` never appear here.
 */
export interface ProvidesByKind {
	/**
	 * The bucket, and — read only by the handlers bound to it — where its
	 * object events are delivered from: an `sns://` topic the storage
	 * publishes to, or the broker they are relayed onto. Never declared as
	 * provided: a handler is bound to the bucket rather than depending on it,
	 * so the key reaches exactly the process that runs one.
	 *
	 * `eventsToken` is the relay's half: what a local object store presents
	 * when it posts an event to that process, so the route it posts to takes
	 * nothing from anyone else.
	 */
	objects: {
		/**
		 * `s3://<bucket>?region=…&endpoint=…`: what a server presigns and
		 * uploads through. A connection, not an address anyone opens — which
		 * is why it is not `url`: on a bucket behind a file server, `<ID>_URL`
		 * is the file server's public address.
		 */
		connectionString: string;
		/**
		 * The scheme and host its presigned links are on —
		 * `https://<bucket>.s3.<region>.amazonaws.com`, an S3-compatible
		 * endpoint's host, MinIO's address locally. Derived from the
		 * connection wherever it is resolved, never stored: a page that
		 * shows private objects through signed links allows this host.
		 */
		signedOrigin?: string;
		eventsConnectionString?: string;
		eventsToken?: string;
	};
	/**
	 * Where the served objects answer. Public: a browser is the point of it.
	 *
	 * Keyed by the construct's name rather than the surface node's id —
	 * `new FileServer('Assets')` provides `ASSETS_URL`, as it answers on
	 * `assets.<domain>` (see `providedKeyFor`).
	 *
	 * `cdnDistributionId` is the CDN distribution in front of it, where a
	 * deploy put one — what `FileServerClient.purge()` invalidates. Never
	 * declared as provided: no local stage has a CDN, so nothing but a
	 * provider that made one writes it, and each server process with an edge
	 * to the bucket is handed it beside the bucket's settings.
	 */
	'file-server': { url: string; cdnDistributionId?: string };
	/**
	 * An `smtp://` URL, credentials included — never shippable — and the
	 * identity mail is sent from.
	 *
	 * The sending address is the one thing about mail that genuinely differs per
	 * stage (`myapp.test` locally, a verified domain deployed), so it travels
	 * beside the URL rather than being written into the construct.
	 */
	email: {
		url: string;
		from: string;
		/**
		 * Where the mail it sent can be read — Mailpit's web inbox. Local
		 * stages only: deployed mail has no inbox, so nothing deployed supplies
		 * it, and an app that reads it falls back to the phone's own mail app.
		 */
		inboxUrl?: string;
	};
	/**
	 * Where its raw messages are read from — its own bucket deployed, Mailpit's
	 * API locally — and the stage's domain it receives on: `fixwell.example`.
	 */
	/** Nothing: a runnable that depends on webhooks reaches its tenant and key. */
	webhooks: Record<never, never>;
	inbox: {
		url: string;
		domain: string;
		/**
		 * Where mail is delivered to it — Mailpit's SMTP. Local stages only: a
		 * deployed inbox is reached through its domain's MX records.
		 */
		smtpUrl?: string;
	};
	/**
	 * One key, the runtime role's. The owner URL is not here by design — see
	 * {@link DatabaseDeclaration}.
	 */
	database: { url: string };
	'database-reader': { url: string };
	'database-schema': { url: string };
	/** The endpoint and its token, in one string. */
	cache: { url: string };
	/**
	 * Where the surface answers, who may call it, and the domain its cookies
	 * are scoped to.
	 *
	 * Only `url` is a fact about the surface itself. The other two are read off
	 * its *inbound* edges — every construct that depends on it — which is why a
	 * surface never lists its own callers: nothing enumerates the things that
	 * point at it, the graph already does.
	 *
	 * `trustedOrigins` and `cookieDomain` are one key each rather than a list
	 * and a structure, because both cross a process boundary as environment.
	 */
	'rest-api': {
		url: string;
		/** Comma-separated. Empty when nothing declares an edge to this surface. */
		trustedOrigins: string;
		/**
		 * The parent domain shared by the surface and its callers, leading dot
		 * included — `.example.com`. Absent where there is nothing to share:
		 * one host locally, unrelated hosts deployed.
		 */
		cookieDomain: string;
	};
	/**
	 * Where it answers (`wss://`), the origins a browser may open it from, and
	 * the connection string anything else sends to a socket through.
	 */
	'websocket-api': {
		url: string;
		/** Comma-separated, read off inbound edges as a `rest-api`'s. */
		trustedOrigins: string;
		publisherConnectionString: string;
	};
	/**
	 * The name each caller reads its own key by: a server process's
	 * (`apiKey`), a site's (`browserKey`, by referrer), a mobile app's on
	 * Android and on iOS. Each caller holds a key of its own under its role's
	 * name (`mapsEnvironment`, `mapsKeyOf`).
	 */
	maps: {
		apiKey: string;
		browserKey: string;
		androidKey: string;
		iosKey: string;
	};
	/** The value itself. A secret has no address to hand out instead. */
	secret: { value: string };
	/**
	 * The credential as one JSON object, parsed and validated by the construct
	 * that declared the schema.
	 */
	credential: { credentials: string };
	/** Where the key is: a keyring, or a KMS key and its HMAC key. */
	encryption: { url: string };
	/**
	 * The producer's connection string. One key, not two: the consumer is
	 * reached through the queue rather than by an address of its own.
	 */
	queue: { publisherConnectionString: string };
	topic: { publisherConnectionString: string };
	/** Where to invoke it — what lets something else depend on a function. */
	function: { url: string };
	/** A cron is reached by its schedule and by nothing else, so it provides none. */
	cron: Record<never, never>;
	/**
	 * Where the site is served. Public for the same reason an API's is.
	 *
	 * A wildcard site's address is `https://*.<domain>`, and it provides two
	 * more: the domain its tenants' hosts sit under — what a request's host
	 * has its leading label taken off against — and the comma-separated labels
	 * no tenant may take (every app's own, and the workspace's
	 * `protectedSubdomains`).
	 */
	site: { url: string; domain: string; protectedSubdomains: string };
	/**
	 * The URL scheme it answers on — `shop`, on every stage. What its
	 * `app.config.ts` registers and what the surfaces it calls trust.
	 */
	'mobile-app': { scheme: string };
	/**
	 * Where tokens come from and which audience they must carry.
	 *
	 * Two keys because the halves have different lifetimes: the issuer may be a
	 * fact about the product, the audience is always a fact about one
	 * deployment.
	 */
	oidc: { issuer: string; audience: string };
	/**
	 * Where it answers — the provider, or its fake — and the credentials it
	 * was issued for this stage, as one JSON object.
	 */
	'external-api': { url: string; credentials: string };
	/**
	 * A worker is reached by nothing — it reaches out, to a queue, a schedule,
	 * a topic. So it publishes no address, the way a cron does not.
	 */
	worker: Record<never, never>;
	// Its keys are OpenTelemetry's, not prefixed by the node's id — see
	// `TELEMETRY_KEYS`.
	telemetry: Record<never, never>;
}

export type Provides<K extends keyof ProvidesByKind> = ProvidesByKind[K];

/**
 * Which provided values may be shipped to a browser.
 *
 * Drives client-side prefixing (`VITE_`, `NEXT_PUBLIC_`) and nothing else — it
 * is not a restriction on what may be depended on, since a server-side consumer
 * can legitimately use any of them. A bucket's `url` presigns and stays private.
 */
export const PUBLIC: {
	readonly [K in keyof ProvidesByKind]: readonly (keyof ProvidesByKind[K])[];
} = {
	// Where its signed links point, and nothing else of it: an origin carries
	// no credentials, and a page showing a signed link has to allow its host.
	objects: ['signedOrigin'],
	// The address a browser fetches an image from. The bucket's own URL is not
	// here and must not be: it presigns, and a presigner in a bundle is a
	// credential in a bundle.
	'file-server': ['url'],
	// Not the URL — it carries the SMTP credentials in its userinfo. The inbox
	// is a page a browser opens, and exists only locally: it is how a site or
	// a phone opens the sign-in link the server just sent, without fishing it
	// out of Mailpit by hand.
	email: ['inboxUrl'],
	// Not secret, but read by the decoder in front of a handler and nothing a
	// browser needs.
	inbox: [],
	// Provides nothing: its runnables reach its tenant and key directly.
	webhooks: [],
	// A connection string is never shippable, whichever role it carries.
	database: [],
	'database-reader': [],
	'database-schema': [],
	// Carries its token, and a cache a browser can write is a cache it can
	// poison.
	cache: [],
	maps: [],
	// The whole point of one.
	secret: [],
	// A credential a browser can read is a credential anyone can read. A
	// publishable key belongs in the site's own config, not in this.
	credential: [],
	// A keyring in a bundle is a key anyone can read.
	encryption: [],
	// A URL a browser calls is a URL a browser may hold. The other two are not
	// secret either — they are simply server-side facts, and prefixing a value
	// into a bundle that nothing there reads is how a bundle grows keys nobody
	// can account for.
	'rest-api': ['url'],
	// Where a browser opens it. Not the connection string: whoever holds it can
	// write to every socket.
	'websocket-api': ['url'],
	// Carries broker credentials, and a browser that can publish to a queue can
	// forge any job the worker trusts.
	queue: [],
	topic: [],
	// A browser doing the sign-in flow needs both, and neither is secret: an
	// issuer is a public URL and an audience is a client id, which is the half
	// of an OAuth client that is meant to be seen.
	oidc: ['issuer', 'audience'],
	// Called from the server with credentials a browser must never hold, and
	// the address alone is no use to anyone without them.
	'external-api': [],
	// An invocation address is not a public one: reaching it is IAM's business,
	// not a browser's.
	function: [],
	cron: [],
	// Read by its `app.config.ts` at build time, never shipped as a variable.
	'mobile-app': [],
	// Its own address, which it needs in order to build absolute links to
	// itself — and which an email templating a link to it needs too.
	site: ['url'],
	// Nothing calls a worker, so there is no address to hand anyone. It reaches
	// out — to a queue, a schedule, a topic — and is reached by none of them.
	worker: [],
	// An exporter's endpoint and headers are a server's: the headers are a
	// credential, and a browser exports through its API's ingest route, never
	// to the provider. Nothing of a `Telemetry` node is ever inlined.
	telemetry: [],
};

/**
 * Manifest → SST.
 *
 * Split deliberately into decisions and instantiation. The decisions —
 * which component provisions a kind, whether what it supplies matches what the
 * app declared — are pure functions, so they can be asserted as data. Only
 * {@link fromManifest} touches Pulumi, and it is thin enough that little is
 * hidden behind a runtime nothing can unit-test.
 *
 * Built for AWS. Extending to another provider means adding entries to
 * {@link PROVISIONERS}, not restructuring: the manifest names a *kind*, never a
 * cloud.
 */

import { ownerRole, readerRole } from '@geekmidas/db/pg/roles';
import { resolveEnvKeys } from '@geekmidas/envkit/sst';
import type {
	ConstructManifest,
	Declaration,
	DeclarationKind,
	Dependency,
	EnvironmentVariable,
	SecretDeclaration,
	SecretFormat,
	SiteDeclaration,
} from '@geekmidas/manifest';
import {
	cacheTable,
	cookieDomain,
	DEFAULT_POSTGRES_VERSION,
	dependentsOf,
	environmentOf,
	hostLabels,
	IMAGE_ORIGINS_KEY,
	imageOriginSources,
	imageOrigins,
	isCustomKind,
	isHostedDeclaration,
	isWildcardSite,
	mapsCredentialValue,
	mapsHolderFor,
	mobileOrigins,
	PUBLIC_PREFIX,
	plannedSiteUrlKey,
	problemDocsReferences,
	problemDocsSites,
	problemDocsValues,
	providedKeyFor,
	provisionOrder,
	publicEnvironmentReads,
	publicStageKey,
	SECRET_LENGTH,
	SECRET_SYMBOLS,
	schemeBase,
} from '@geekmidas/manifest';
import { s3Url } from '@geekmidas/storage/aws';
import { RandomPassword } from '@pulumi/random';
import {
	Cache,
	CacheIsAmbiguous,
	CacheNeedsDatabase,
	type CacheProps,
	withCacheTable,
} from './aws/Cache';
import { Credential } from './aws/Credential';
import { Cron, type CronSchedule } from './aws/Cron';
import { Custom } from './aws/Custom';
import { Database, DatabaseNeedsVpc, type DatabaseProps } from './aws/Database';
import { DatabaseBootstrap } from './aws/DatabaseBootstrap';
import { DatabaseReader, DatabaseSchema } from './aws/DerivedDatabase';
import { Email, EmailNeedsSender } from './aws/Email';
import { Encryption, type EncryptionProps } from './aws/Encryption';
import { ExternalApi, type ExternalApiProps } from './aws/ExternalApi';
import { FileServer } from './aws/FileServer';
import { Function } from './aws/Function';
import { Inbox, InboxTopic } from './aws/Inbox';
import { NextSite } from './aws/NextSite';
import { ObjectStorage } from './aws/ObjectStorage';
import { Queue } from './aws/Queue';
import { RestApiSurface } from './aws/RestApiSurface';
import { Secret, type SecretProps } from './aws/Secret';
import { StaticSite } from './aws/StaticSite';
import { Topic } from './aws/Topic';
import { WebSocketApiSurface } from './aws/WebSocketApiSurface';
import {
	HostLabelNeedsCustomDomain,
	ProvidesMismatch,
	UnknownDeclarationKind,
	UnresolvedDependency,
} from './errors';
import type { GkmLinkable } from './Linkable';
import type { ManifestBackends, ManifestOverrides } from './overrides';
import type { StackType } from './Stack';

/**
 * A provisioned construct — the component, which *is* the linkable.
 *
 * `provides()` returns its values keyed by role. They reach the running code by
 * being spread into the link's properties, which SST injects and envkit's
 * resolvers flatten into env; keeping them behind a method is what lets the
 * contract be asserted at synth without a deploy.
 */
export interface Provisioned extends GkmLinkable {
	provides(): Record<string, $util.Input<string>>;
}

/** Everything the manifest declared, keyed by id — the shape edges resolve against. */
export type ProvisionedManifest = Record<string, Provisioned>;

/**
 * What a provisioner can see beyond its own declaration.
 *
 * Two kinds need it, and both are consequences of decisions the design took
 * deliberately. A bucket has to know whether anything serves it, because the
 * file server is a construct of its own rather than a flag — the cost that
 * decision names, paid here by looking rather than by reading a flag. And a
 * derived node needs the component its parent became, since it provisions
 * nothing and resolves an address off that one.
 */
export interface ProvisionContext {
	manifest: ConstructManifest;
	/** Everything already provisioned. Parents are present; siblings may not be. */
	provisioned: ProvisionedManifest;
	/**
	 * The role bootstrap for each cluster, keyed by the cluster's id.
	 *
	 * Populated as tenants are provisioned and run once at the end: Pulumi can
	 * generate a password and store it but cannot run `CREATE ROLE`, so the DDL
	 * is a function invoked after everything it operates on exists.
	 */
	bootstraps: Map<string, DatabaseBootstrap>;
	/**
	 * Where a declared cache lives, and who delivers mail.
	 *
	 * Deployment choices rather than declarations, for the same reason the
	 * event broker is: the same application code caches into any of them and
	 * sends through any of them. They reach the provisioner here because it is
	 * the only place that knows both the choice and the manifest.
	 */
	cache?: 'upstash' | 'elasticache' | 'db';
	email?: 'resend' | 'ses' | 'smtp';
	/** The labels no tenant of a wildcard site may take. */
	protectedSubdomains?: readonly string[];
	stageEnvironment?: ManifestBackends['stageEnvironment'];
	/**
	 * One deferred caller list per surface, resolved once everything exists.
	 *
	 * A surface's origins come from its *inbound* edges, and one of those is
	 * usually a site whose own build needs this surface's address — so the values
	 * are circular even though the resources are not. Deferring the value is
	 * what breaks it; deferring the resource would deadlock.
	 */
	callers?: Map<string, Deferred>;
}

/** A promise and the handle to settle it. */
interface Deferred {
	promise: Promise<{ trustedOrigins: string; cookieDomain?: string }>;
	resolve: (
		value:
			| { trustedOrigins: string; cookieDomain?: string }
			| Promise<{ trustedOrigins: string; cookieDomain?: string }>,
	) => void;
}

type Provisioner = (
	stack: StackType,
	declaration: Declaration,
	props: Record<string, unknown>,
	context: ProvisionContext,
) => Provisioned;

/**
 * Which component provisions which kind.
 *
 * The extension point: a second provider adds entries here, and nothing above
 * this line changes.
 */
const PROVISIONERS: Partial<Record<DeclarationKind, Provisioner>> = {
	objects: (stack, d, props, context) =>
		new ObjectStorage(stack, d.id, {
			// Neutral options the app declared, mapped to this provider's words.
			...(d.kind === 'objects' && d.versioned ? { versioning: true } : {}),
			// A served bucket has to let CloudFront read it, and only the manifest
			// knows whether anything serves it — the cost of making the file
			// server its own construct, paid here rather than by a flag on the
			// bucket that every consumer would then branch on.
			...(isServed(d.id, context.manifest) ? { access: 'cloudfront' } : {}),
			// Overrides win: they are the more specific statement, and the escape
			// hatch is worthless if it cannot override the general case.
			...props,
		}),

	'file-server': (stack, d, props, context) => {
		if (d.kind !== 'file-server') throw new UnknownDeclarationKind(d.kind, []);

		const origin = context.provisioned[d.of];
		if (!origin) {
			throw new UnresolvedDependency(d.of, Object.keys(context.provisioned));
		}

		return new FileServer(stack, d.id, {
			origin: origin as unknown as sst.aws.Bucket,
			...props,
		});
	},

	site: (stack, d, props, context) => {
		if (d.kind !== 'site') throw new UnknownDeclarationKind(d.kind, []);

		const shared = {
			path: d.app.path,
			environment: siteEnvironment(d, context, stack),
			...(isWildcardSite(d)
				? {
						tenants: { protectedSubdomains: context.protectedSubdomains ?? [] },
					}
				: {}),
		};
		if (d.variant !== 'next') {
			return new StaticSite(stack, d.id, {
				...shared,
				variant: d.variant,
				...props,
			});
		}

		const runtimeEnvironment = environmentOf<$util.Input<string>>(
			context.manifest,
			{ construct: d.id, side: 'server', relation: 'self' },
			(variable) => siteValue(d, context, stack, variable),
		);
		const runtimeLink = [
			...new Set(
				Object.values(d.environment?.server ?? {}).flatMap(({ from }) => {
					const component = from && context.provisioned[from.construct];
					return component ? [component] : [];
				}),
			),
		];
		const vpc = vpcFor(runtimeLink);
		return new NextSite(stack, d.id, {
			...shared,
			...(vpc ? { vpc } : {}),
			...props,
			runtimeEnvironment,
			runtimeLink,
		});
	},

	queue: (stack, d, props) =>
		new Queue(stack, d.id, {
			// FIFO is a neutral option — the app legitimately has an opinion about
			// ordering — and `fifo` is also what SST calls it.
			...(d.kind === 'queue' && d.fifo ? { fifo: true } : {}),
			...props,
		}),

	// A topic declares nothing beyond its id: which events it carries is the
	// producer's and subscribers' business, and SNS has no per-event
	// configuration to map it onto.
	topic: (stack, d, props) => new Topic(stack, d.id, props),
	// What receives the mail is its provider's, made before SST runs; the
	// inbox is the values that made, linked. See `aws/Inbox`.
	inbox: (stack, d, props) => {
		if (d.kind !== 'inbox') throw new UnknownDeclarationKind(d.kind, []);
		return new Inbox(stack, d.id, { ...props, topicId: d.topic });
	},

	database: (stack, d, props, context) => {
		if (d.kind !== 'database') throw new UnknownDeclarationKind(d.kind, []);
		// Required rather than defaulted: creating a VPC means creating a NAT
		// gateway, which is a monthly cost in an account whose networking may
		// already be someone else's decision.
		if (!('vpc' in props)) throw new DatabaseNeedsVpc(d.id);

		const cluster = new Database(stack, d.id, {
			...(d.schema ? { schema: d.schema } : {}),
			// The declared major, so the cluster runs what the declaration says
			// rather than whatever Aurora defaults to that month. Local ran 18
			// while this ran 17.7, and neither was written down anywhere.
			version: String(d.version ?? DEFAULT_POSTGRES_VERSION),
			// `DatabaseProps`, not `sst.aws.PostgresArgs`: the database needs the
			// `Vpc` component itself (its bootstrap function runs in the same VPC
			// and needs the security groups too), where RDS would accept bare
			// subnet ids. TS 7 checks the spread; 6 let the wider type through.
			...(props as unknown as Omit<DatabaseProps, 'schema'>),
		});

		// A database needs its own roles, not just its tenants'. Registering only
		// tenants left the *database* connecting as the cluster master and its
		// reader falling back to the same — so the split the local target
		// enforces was absent deployed, which is the worst shape a gap can take:
		// a developer sees it working and production silently does not have it.
		if (d.schema) {
			const bootstrap = bootstrapFor(cluster, d.id, context);
			const runtime = roleNameFor(d, context);

			const credentials = bootstrap?.add({
				id: d.id,
				schema: d.schema,
				runtime,
				owner: ownerRole(runtime),
				ownsDatabase: true,
				// RDS ships PostGIS, so the image is not a question here — only the
				// `CREATE EXTENSION`, which the master can run and the owner cannot.
				...(d.extensions?.length ? { extensions: d.extensions } : {}),
				...(hasReader(d.id, context) ? { reader: readerRole(runtime) } : {}),
			});

			// Registering the role was half of it: its handlers have to connect as
			// it too, or the DDL creates a role nothing uses and every handler
			// linked to the database still holds the master.
			if (credentials) {
				cluster.connectAs({ user: runtime, password: credentials.runtime });
			}
		}

		return cluster;
	},

	'database-reader': (_stack, d, _props, context) =>
		derived(d, context, (id, parent) => {
			// A reader reads through the *parent's* read-only role: read-only is
			// enforced by the grants, which is what makes falling back to the
			// writer's endpoint safe where a cluster has no replica.
			const source = parentOf(d, context);
			const roles = context.bootstraps.get(rootId(source, context));
			const runtime = roleNameFor(source, context);
			const reader = roles?.readerFor(runtime);

			return new DatabaseReader(id, parent, reader);
		}),

	'database-schema': (_stack, d, _props, context) => {
		if (d.kind !== 'database-schema')
			throw new UnknownDeclarationKind(d.kind, []);

		return derived(d, context, (id, parent) => {
			const bootstrap = bootstrapFor(parent, rootId(d, context), context);
			const runtime = roleNameFor(d, context);

			// Registering the tenant is what creates its passwords and its secret;
			// the DDL that uses them runs at the end, from one function.
			const credentials = bootstrap?.add({
				id,
				schema: d.schema,
				runtime,
				owner: ownerRole(runtime),
				...(hasReader(d.id, context) ? { reader: readerRole(runtime) } : {}),
			});

			return new DatabaseSchema(
				id,
				parent,
				d.schema,
				credentials
					? { user: runtime, password: credentials.runtime }
					: undefined,
			);
		});
	},

	cache: (stack, d, props, context) => {
		const backend = context.cache ?? 'upstash';

		// A cache that named a database is in *that* one, whatever the backend
		// config says — the declaration is the stronger statement. Without one,
		// the `db` backend resolves to the declared database, which is an answer
		// only while there is one of them: picking the first of two would put a
		// cache in a database nobody chose, and that surfaces as missing entries
		// long after the deploy reported success.
		const databases =
			d.kind === 'cache' && !d.of && backend === 'db'
				? Object.entries(context.manifest)
						.filter(([, declaration]) => declaration.kind === 'database')
						.map(([id]) => id)
				: [];

		if (databases.length > 1) throw new CacheIsAmbiguous(d.id, databases);

		const parentId = d.kind === 'cache' && d.of ? d.of : databases[0];

		if (parentId) {
			const parent = context.provisioned[parentId];
			if (!parent) throw new CacheNeedsDatabase(d.id);

			// Same address, same role, one more table — which is what makes this
			// backend cost nothing to run. The table travels *in* the URL, because
			// two caches in one database resolve the same connection string and a
			// client built from the URL alone could not tell them apart.
			const table =
				(d.kind === 'cache' && d.table) || cacheTable(d.id as string);

			return new Cache(stack, d.id, {
				url: $util
					.output(parent.provides().url!)
					.apply((url) => withCacheTable(url, table)),
			});
		}

		const supplied = props as {
			url?: $util.Input<string>;
			vpc?: CacheProps['vpc'];
			region?: string;
		};

		// Both remaining backends create something, and both take a URL instead
		// for a cache that already exists.
		return new Cache(stack, d.id, {
			backend,
			...(supplied.url ? { url: supplied.url } : {}),
			...(supplied.vpc ? { vpc: supplied.vpc } : {}),
			...(supplied.region ? { region: supplied.region } : {}),
		});
	},

	email: (stack, d, props, context) => {
		const backend = context.email ?? 'ses';
		const supplied = props as {
			url?: $util.Input<string>;
			region?: $util.Input<string>;
			from?: $util.Input<string>;
		};

		// Not defaultable: every provider rejects an unverified sender, so a
		// guess deploys cleanly and fails at the first send.
		if (!supplied.from) throw new EmailNeedsSender(d.id);

		return new Email(stack, d.id, {
			backend,
			from: supplied.from,
			...(supplied.url ? { url: supplied.url } : {}),
			// SES derives its own credential and needs to know which region's
			// endpoint to derive it for; the others were handed a URL already.
			region: supplied.region ?? $app.providers?.aws?.region ?? 'us-east-1',
		});
	},

	/**
	 * The surface, without its routes yet.
	 *
	 * Its address is what a site inlines as `VITE_API_URL`, what an auth server
	 * puts on its trusted-origin list, and what the cookie domain derives from —
	 * so it is provisioned in order, and its endpoints are mounted by
	 * {@link mountRoutes} once everything they link to exists.
	 */
	'rest-api': (stack, d, props, context) =>
		new RestApiSurface(stack, d.id, {
			...(props as sst.aws.ApiGatewayV2Args),
			callers: context.callers?.get(d.id)?.promise,
		}),

	/**
	 * An API Gateway WebSocket API and its connection table, without its
	 * routes yet — mounted by {@link mountWebSocketRoutes} once everything
	 * they link to exists, as a REST surface's endpoints are.
	 */
	'websocket-api': (stack, d, props, context) =>
		new WebSocketApiSurface(stack, d.id, {
			...(props as sst.aws.ApiGatewayWebSocketArgs),
			callers: context.callers?.get(d.id)?.promise,
			...(d.kind === 'websocket-api' && d.discriminator
				? { discriminator: d.discriminator }
				: {}),
		}),

	// Generated on the first deploy and kept in the stage's state, as a server
	// stage keeps it in its secrets: every later deploy reads the same value
	// back. One set with `sst secret set` wins over it.
	secret: (stack, d, props) =>
		new Secret(stack, d.id, {
			...(d.kind === 'secret' && d.source !== 'stored'
				? { placeholder: generatedSecret(d.id, d satisfies SecretDeclaration) }
				: {}),
			...(props as SecretProps),
		}),

	// The same storage as a secret, under a different role — see the component.
	credential: (stack, d, props) => new Credential(stack, d.id, props),

	// In the stage's region, as mail is: a key in another region is a key
	// every call crosses the world to reach.
	encryption: (stack, d, props) =>
		new Encryption(stack, d.id, {
			...(props as Partial<EncryptionProps>),
			region:
				(props as Partial<EncryptionProps>).region ??
				$app.providers?.aws?.region ??
				'us-east-1',
		}),

	// Nothing to provision: the URL this stage calls, and the credentials kept
	// as a secret.
	'external-api': (stack, d, props) => {
		if (d.kind !== 'external-api') {
			throw new UnknownDeclarationKind(d.kind, []);
		}

		return new ExternalApi(stack, d.id, {
			...(props as Partial<ExternalApiProps>),
			url: d.url,
		});
	},
};

function awsMapsValue(
	holder: NonNullable<ReturnType<typeof mapsHolderFor>>,
	stage: ManifestBackends['stageEnvironment'],
): $util.Input<string> | undefined {
	const value = mapsCredentialValue(
		holder.maps,
		holder.role,
		holder.caller,
		stage ?? {},
	);
	return value === undefined ? undefined : $util.secret(value);
}

/** A provider value for the exact reader and role recorded at discovery. */
function siteValue(
	declaration: SiteDeclaration,
	context: ProvisionContext,
	stack: StackType | undefined,
	variable: EnvironmentVariable,
): $util.Input<string> | undefined {
	const holder = mapsHolderFor(context.manifest, variable);
	if (holder) return awsMapsValue(holder, context.stageEnvironment);
	const { from } = variable;
	if (!from) return variable.name === 'STAGE' ? stack?.stage : undefined;
	const { construct, role } = from;
	if (construct === declaration.id) {
		if (!isWildcardSite(declaration) || !stack?.domain) return undefined;
		if (role === 'domain') return stack.domain;
		if (role === 'protectedSubdomains')
			return (context.protectedSubdomains ?? []).join(',');
		return undefined;
	}

	const component = context.provisioned[construct];
	if (!component) {
		throw new UnresolvedDependency(construct, Object.keys(context.provisioned));
	}
	const supplied = component.provides();
	if (
		supplied[role] === undefined &&
		context.manifest[construct]?.kind === 'objects' &&
		role === 'signedOrigin' &&
		supplied.connectionString !== undefined
	) {
		return $util
			.output(supplied.connectionString)
			.apply((connection) => s3Url.signedOrigin(s3Url.parse(connection)));
	}
	return supplied[role];
}

/**
 * A site's build-time environment: the actual values, under the names its
 * bundler inlines.
 *
 * The names come from the shared derivation, so a site built by `gkm dev` and
 * the same site built here inline the same keys. The *values* can only come
 * from the provisioned components — a static site has no server half to read a
 * link at runtime, so an address it needs has to be an input to its build.
 *
 * @throws {UnresolvedDependency} when an edge names something not provisioned.
 * Silently emitting a smaller environment would produce a frontend that builds
 * and then fails against `http:///`, with nothing to point at.
 */
export function siteEnvironment(
	declaration: SiteDeclaration,
	context: ProvisionContext,
	stack?: StackType,
): Record<string, $util.Input<string>> {
	const prefix = PUBLIC_PREFIX[declaration.variant];
	const environment = environmentOf<$util.Input<string>>(
		context.manifest,
		{ construct: declaration.id, side: 'client', relation: 'self' },
		(variable) => siteValue(declaration, context, stack, variable),
		publicEnvironmentReads(declaration),
	);
	if (stack?.stage) environment[publicStageKey(declaration)] = stack.stage;

	// The origins its pages load files from, as one list: composed from the
	// values just inlined, under the names `imageOriginSources` gives them.
	const inlined = imageOriginSources(declaration, context.manifest).flatMap(
		(source) => {
			const value = environment[`${prefix}${source}`];
			return value === undefined ? [] : [{ source, value }];
		},
	);
	if (inlined.length > 0) {
		environment[`${prefix}${IMAGE_ORIGINS_KEY}`] = $util
			.all(inlined.map(({ value }) => value))
			.apply((values) => {
				const resolved = new Map(
					inlined.map(({ source }, index) => [source, values[index]]),
				);
				return (
					imageOrigins([...resolved.keys()], (source) =>
						resolved.get(source),
					) ?? ''
				);
			});
	}

	return environment;
}

/**
 * Resolve a derived database node against the cluster its parent became.
 *
 * A reader and a schema tenant provision nothing, so the whole of their
 * provisioning is finding the parent — which `provisionOrder` guarantees is
 * already there, and `assertDerivations` guarantees exists at all.
 *
 * @throws {UnresolvedDependency} if neither guarantee held, which would mean the
 * manifest reached here without its own validation having run.
 */
function derived(
	declaration: Declaration,
	context: ProvisionContext,
	build: (id: string, parent: Database) => Provisioned,
): Provisioned {
	if (!('of' in declaration)) {
		throw new UnknownDeclarationKind(declaration.kind, []);
	}

	const parent = context.provisioned[declaration.of];
	if (!parent) {
		throw new UnresolvedDependency(
			declaration.of,
			Object.keys(context.provisioned),
		);
	}

	// A tenant may derive from another tenant, and what both ultimately need is
	// the cluster underneath. `DerivedDatabase` holds its parent, so walking up
	// is following the same chain `provisionOrder` walked to get here.
	return build(declaration.id, rootCluster(parent));
}

/** The declaration a derived node hangs off. */
function parentOf(
	declaration: Declaration,
	context: ProvisionContext,
): Declaration {
	if (!('of' in declaration)) return declaration;

	return context.manifest[declaration.of] ?? declaration;
}

/**
 * The id of the cluster at the bottom of a chain of derived nodes.
 *
 * A tenant may derive from another tenant, and what both ultimately live in is
 * one database — so this follows `of` to the end rather than reading the
 * immediate parent.
 */
function rootId(declaration: Declaration, context: ProvisionContext): string {
	let current = declaration;

	while ('of' in current) {
		const parent = context.manifest[current.of];
		if (!parent) break;
		current = parent;
	}

	return current.id;
}

/**
 * The runtime role a node connects as: its own id, lowercased.
 *
 * The same rule the local target uses, so a role a developer sees in `\du` is
 * the role that exists in production. Roles are cluster-scoped, so two stages
 * sharing a cluster would collide — which is why a deployed stage gets its own.
 */
function roleNameFor(
	declaration: Declaration,
	_context: ProvisionContext,
): string {
	return declaration.id.toLowerCase();
}

/** Whether anything in the manifest reads through this node. */
function hasReader(id: string, context: ProvisionContext): boolean {
	return Object.values(context.manifest).some(
		(declaration) =>
			declaration.kind === 'database-reader' && declaration.of === id,
	);
}

/**
 * The bootstrap for a cluster, created on first use.
 *
 * One per cluster rather than one per tenant: the DDL for every tenant runs on
 * the same connection, as the same master, so a function each would be the same
 * work done N times with N cold starts.
 */
function bootstrapFor(
	cluster: Database,
	clusterId: string,
	context: ProvisionContext,
): DatabaseBootstrap | undefined {
	// `roles: false` is the documented downgrade: no roles, and both URLs fall
	// back to the master. Nothing to bootstrap.
	const declaration = context.manifest[clusterId];
	if (declaration && 'roles' in declaration && declaration.roles === false) {
		return undefined;
	}

	const existing = context.bootstraps.get(clusterId);
	if (existing) return existing;

	const created = new DatabaseBootstrap(clusterId, cluster);
	context.bootstraps.set(clusterId, created);

	return created;
}

/** The `Database` at the bottom of a chain of derived nodes. */
function rootCluster(component: Provisioned): Database {
	const parent = (component as { parent?: Provisioned }).parent;

	return parent ? rootCluster(parent) : (component as unknown as Database);
}

/**
 * Every route and exactly what it depends on, as lines to print.
 *
 * The design's central claim is that a function is linked to the constructs it
 * declared and nothing else — least privilege falling out of the graph rather
 * than out of discipline. That is easy to assert in a test and invisible during
 * a deploy, which is the moment somebody would want to check it. So it is
 * printed: one line per route, naming what it can reach.
 *
 * A surface with no routes says so rather than printing nothing, because "no
 * routes" and "this printed nothing" look identical otherwise.
 *
 * Pure, so what gets printed can be asserted without a deploy.
 */
export function describeRoutes(manifest: ConstructManifest): string[] {
	const lines: string[] = [];

	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration.kind === 'websocket-api') {
			lines.push(`${id}:`);
			for (const route of declaration.routes ?? []) {
				const reaches = route.dependencies
					.map((edge) => `${edge.target} (${edge.kind})`)
					.join(', ');
				lines.push(`  ${route.action} → ${reaches || 'its connections'}`);
			}
			if (declaration.auth) {
				lines.push(`  auth ${declaration.auth.target} ($connect verifies)`);
			}
			continue;
		}
		if (declaration.kind !== 'rest-api') continue;

		lines.push(`${id}:`);

		if (declaration.endpoints.length === 0) {
			// Empty is genuinely empty: discovery nests every route in the
			// surface that serves it, so a surface with none has none.
			lines.push('  (no routes)');
		}

		for (const endpoint of declaration.endpoints) {
			const reaches = endpoint.dependencies
				.map((edge) => `${edge.target} (${edge.kind})`)
				.join(', ');

			lines.push(
				`  ${endpoint.method} ${endpoint.path} → ${reaches || 'nothing'}`,
			);
		}

		// What authenticates it, printed apart from the routes because it grants
		// nothing: the auth server learns this surface's origin.
		if (declaration.auth) {
			lines.push(
				`  auth ${declaration.auth.target} (origin only; grants nothing)`,
			);
		}
	}

	return lines;
}

/**
 * An AWS stage refuses aliases and redirects outright: no surface but a
 * wildcard site has a custom domain there to put them under.
 *
 * @throws {HostLabelNeedsCustomDomain} naming the first construct with either
 */
export function assertNoHostLabels(manifest: ConstructManifest): void {
	for (const [id, declaration] of Object.entries(manifest)) {
		if (!isHostedDeclaration(declaration)) continue;
		const { aliases, redirects } = hostLabels(declaration);
		if (aliases.length || redirects.length) {
			throw new HostLabelNeedsCustomDomain(id, [...aliases, ...redirects]);
		}
	}
}

/** A promise with its settle function, for a value that arrives later. */
function defer(): Deferred {
	let resolve!: Deferred['resolve'];
	const promise = new Promise<{
		trustedOrigins: string;
		cookieDomain?: string;
	}>((settle) => {
		resolve = settle;
	});

	return { promise, resolve };
}

/**
 * Who may call one surface, and the domain they can share a cookie on.
 *
 * The same derivation the local target runs, from the same two functions —
 * `dependentsOf` reads the graph backwards and `cookieDomain` finds the shared
 * parent. What differs is only where an address comes from: a published port
 * there, a provisioned component here.
 *
 * A surface is left off its own origin list: it does not need permission to call
 * itself, and adding it would make every surface trust every other one sharing a
 * host.
 */
async function callersOf(
	id: string,
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
	/** The app's name — a mobile caller's scheme base when it gives none. */
	project: string,
	/** The stack's domain, which a caller's aliases are labels under. */
	domain?: string,
): Promise<{ trustedOrigins: string; cookieDomain?: string }> {
	// Every address here is a Pulumi output, not a string — a CloudFront domain
	// and an API Gateway endpoint are both known only after their resource
	// exists. An earlier version filtered for `typeof url === 'string'` and so
	// filtered out *everything*, which deployed cleanly with an empty
	// trusted-origin list: the failure mode this whole derivation exists to
	// avoid, arrived at by a type guard that looked defensive.
	const urls = await Promise.all(
		dependentsOf(manifest, id).map((caller) =>
			resolved(provisioned[caller]?.provides().url),
		),
	);

	// A caller's aliases are hosts it really answers on, so each is an
	// origin beside its own; its redirects never run a page, so none is.
	const aliases = domain
		? dependentsOf(manifest, id).flatMap((caller) => {
				const declaration = manifest[caller];
				return isHostedDeclaration(declaration)
					? hostLabels(declaration).aliases.map(
							(label) => `https://${label}.${domain}`,
						)
					: [];
			})
		: [];

	const origins = [
		...new Set(
			[...urls, ...aliases]
				.map((url) => (url ? originOf(url) : undefined))
				.filter((origin): origin is string => Boolean(origin)),
		),
	].sort();

	const own = await resolved(provisioned[id]?.provides().url);
	const shared = cookieDomain([...(own ? [own] : []), ...origins]);

	// A mobile caller is reached by its scheme — the bare one, deployed: what
	// the store build registers.
	const schemes = dependentsOf(manifest, id).flatMap((caller) => {
		const app = manifest[caller];
		return app?.kind === 'mobile-app'
			? mobileOrigins(schemeBase(project, app.scheme))
			: [];
	});

	return {
		trustedOrigins: [...origins, ...schemes].join(','),
		...(shared ? { cookieDomain: shared } : {}),
	};
}

/**
 * A Pulumi input as the string it eventually is.
 *
 * `$util.output(…).apply()` is how a value is read, and the promise it returns
 * is what makes the caller list resolvable at all — the whole reason a surface's
 * origins are deferred rather than computed at construction.
 */
function resolved(
	value: $util.Input<string> | undefined,
): Promise<string | undefined> {
	if (value === undefined) return Promise.resolve(undefined);
	if (typeof value === 'string') return Promise.resolve(value);

	return new Promise((settle) => {
		$util.output(value).apply((url) => {
			settle(url);
			return url;
		});
	});
}

/** An address reduced to the origin a browser compares against. */
function originOf(address: string): string | undefined {
	try {
		return new URL(address).origin;
	} catch {
		return undefined;
	}
}

/**
 * Whether anything in the manifest serves this bucket.
 *
 * The question the design's chosen shape makes you ask. Under a `cdn: true`
 * flag you read one declaration; here you find whoever points at it — which is
 * a real regression in auditability, answered by making the lookup one function
 * that every consumer shares rather than something each caller re-derives.
 */
export function isServed(id: string, manifest: ConstructManifest): boolean {
	return Object.values(manifest).some(
		(declaration) =>
			declaration.kind === 'file-server' && declaration.of === id,
	);
}

/**
 * Kinds the in-order pass skips.
 *
 * - `mobile-app` ships through EAS and the stores. It is in the manifest for
 *   what it makes the surfaces trust, which `callersOf` reads off the graph.
 * - `worker` is a process, not a resource: what it runs is provisioned as
 *   what it is — a queue's consumer by {@link subscribeConsumers}.
 * - `cron` and `function` are Lambdas linked to what they depend on, so they
 *   are provisioned once all of it exists, by {@link provisionCompute}.
 * - `telemetry` provisions nothing: where it goes is the stage's
 *   `deploy.telemetry`, a provider somebody else runs.
 */
export const PROVISIONED_ELSEWHERE: ReadonlySet<DeclarationKind> =
	new Set<DeclarationKind>([
		'mobile-app',
		'worker',
		'cron',
		'function',
		'telemetry',
		'maps',
	]);

/**
 * Every function and cron: a Lambda running the handler the build wrote,
 * linked to exactly what it depends on, in the database's network when it
 * reaches one. A cron is that Lambda on its schedule; a function is reached
 * at its URL, which only callers granted IAM access can invoke.
 *
 * After everything else is provisioned, because each links to things
 * `provisionOrder` does not order before it.
 */
export function provisionCompute(
	stack: StackType,
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): Cron[] {
	const crons: Cron[] = [];

	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration?.kind !== 'function' && declaration?.kind !== 'cron') {
			continue;
		}

		const { link } = resolveEdges(declaration.dependencies, provisioned);
		const vpc = vpcFor(link);
		const lambda = new Function(
			stack,
			declaration.kind === 'cron' ? `${id}Function` : id,
			{
				name: stack.logicalPrefixedName(id),
				handler: declaration.handler,
				link,
				...(vpc ? { vpc } : {}),
				...(declaration.kind === 'function'
					? { url: { authorization: 'iam' } }
					: {}),
			},
		);

		if (declaration.kind === 'cron') {
			crons.push(
				new Cron(stack, id, {
					processor: lambda,
					schedule: declaration.schedule as CronSchedule,
				}),
			);
			continue;
		}

		assertProvides(
			id,
			declaration.provides,
			Object.keys(lambda.provides()).map((role) =>
				providedKeyFor(id, declaration.kind, role),
			),
		);
		provisioned[id] = lambda;
	}

	return crons;
}

/**
 * Every file server's processors: each a Lambda behind a function URL with
 * IAM auth, served through the file server's router on its pattern's prefix
 * — so the CDN signs each request (origin access control) and the URL cannot
 * be called around the cache. Linked to the bucket it reads and what it
 * depends on; its native packages installed for the Lambda, not bundled.
 *
 * After everything else, for the reason {@link provisionCompute} is.
 */
export function provisionProcessors(
	stack: StackType,
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): Function[] {
	const lambdas: Function[] = [];

	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration?.kind !== 'file-server') continue;
		const router = provisioned[id];
		if (!router) continue;

		for (const processor of declaration.processors ?? []) {
			const { link } = resolveEdges(processor.dependencies, provisioned);
			const vpc = vpcFor(link);
			const native = processor.native ?? [];
			lambdas.push(
				new Function(stack, `${id}${processor.id}`, {
					name: stack.logicalPrefixedName(`${id}${processor.id}`),
					handler: processor.handler,
					link,
					...(vpc ? { vpc } : {}),
					...(processor.timeout !== undefined
						? {
								timeout:
									`${Math.ceil(processor.timeout / 1000)} seconds` as sst.aws.FunctionArgs['timeout'],
							}
						: {}),
					...(processor.memorySize !== undefined
						? {
								memory:
									`${processor.memorySize} MB` as sst.aws.FunctionArgs['memory'],
							}
						: {}),
					...(native.length ? { nodejs: { install: [...native] } } : {}),
					url: {
						authorization: 'iam',
						router: {
							instance: router as unknown as sst.aws.Router,
							path: processor.prefix.replace(/\/$/, ''),
						},
					},
				}),
			);
		}
	}

	return lambdas;
}

/** A provisioned queue: what {@link subscribeConsumers} subscribes through. */
interface Consumable {
	consume(consumer: {
		handler: string;
		link?: unknown[];
		vpc?: sst.aws.Vpc;
	}): unknown;
}

/**
 * The network a function has to run in to reach what it links to.
 *
 * A database is private to its VPC, so a handler linked to one — or to a
 * schema tenant or reader of one — runs inside it, or its connection times out.
 */
export function vpcFor(link: readonly Provisioned[]): sst.aws.Vpc | undefined {
	for (const component of link) {
		const cluster = rootCluster(component);
		if (cluster instanceof Database) return cluster.vpc;
	}

	return undefined;
}

export class ProblemDocsNeedsDomain extends Error {
	constructor(readonly site: string) {
		super(
			`'${site}' documents problem types. Configure the stage's public domain or give this SST site a concrete domain in fromManifest overrides.`,
		);
		this.name = 'ProblemDocsNeedsDomain';
	}
}

/** Use the domain SST is given before the site builds. */
function planProblemDocsSite(
	site: string,
	props: Record<string, unknown>,
	stageEnvironment?: ManifestBackends['stageEnvironment'],
): { url: string; props: Record<string, unknown> } {
	const override = props.domain;
	const host =
		typeof override === 'string'
			? override
			: override && typeof override === 'object' && 'name' in override
				? override.name
				: undefined;
	if (typeof host === 'string' && host && !host.includes('*')) {
		return { url: `https://${host}`, props };
	}
	const key = plannedSiteUrlKey(site);
	const planned = stageEnvironment?.[key] ?? process.env[key];
	if (override === undefined && planned) {
		const url = new URL(planned);
		if (!url.hostname.includes('*')) {
			return { url: url.origin, props: { ...props, domain: url.hostname } };
		}
	}
	throw new ProblemDocsNeedsDomain(site);
}

/**
 * Mount every surface's endpoints — the handlers the build wrote, each linked
 * to exactly what that endpoint depends on.
 *
 * After every construct is provisioned, for the reason consumers are: an
 * endpoint links to things `provisionOrder` does not order before its surface.
 */
export function mountRoutes(
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
	stageEnvironment?: ManifestBackends['stageEnvironment'],
	docsUrls: Readonly<Record<string, string>> = {},
): void {
	const references = problemDocsReferences(manifest);
	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration?.kind !== 'rest-api') continue;

		const surface = provisioned[id];
		if (!(surface instanceof RestApiSurface)) continue;

		const docs = references.get(id);
		const docsUrl = docs && docsUrls[docs.site];
		if (docs && !docsUrl) throw new ProblemDocsNeedsDomain(docs.site);
		for (const endpoint of declaration.endpoints) {
			const dependencies = new Set(
				endpoint.dependencies.map(({ target }) => target),
			);
			const maps = new Set<string>();
			const reads = Object.fromEntries(
				Object.entries(declaration.environment?.server ?? {}).filter(
					([, variable]) => {
						const holder = mapsHolderFor(manifest, variable);
						if (!holder || !dependencies.has(holder.maps)) return false;
						maps.add(holder.maps);
						return true;
					},
				),
			);
			const environment = environmentOf<$util.Input<string>>(
				manifest,
				{ construct: id, side: 'server', relation: 'self' },
				(variable) => {
					const holder = mapsHolderFor(manifest, variable);
					return holder && awsMapsValue(holder, stageEnvironment);
				},
				reads,
			);
			if (docs && docsUrl) {
				Object.assign(environment, problemDocsValues(id, docs, docsUrl));
			}
			const { link } = resolveEdges(
				endpoint.dependencies.filter(({ target }) => !maps.has(target)),
				provisioned,
			);
			const vpc = vpcFor(link);
			surface.mount({
				method: endpoint.method,
				path: endpoint.path,
				handler: endpoint.handler,
				...(Object.keys(environment).length ? { environment } : {}),
				link,
				...(vpc ? { vpc } : {}),
				...(endpoint.authorizer ? { authorizer: endpoint.authorizer } : {}),
			});
		}
	}
}

/**
 * Mount every WebSocket surface's routes — the Lambdas the build wrote, each
 * linked to what that route depends on and to the surface itself (its
 * connection table and management API). `$connect` is also linked to what
 * authenticates the surface, since it verifies the handshake's session.
 *
 * After every construct is provisioned, for the reason endpoints are.
 */
export function mountWebSocketRoutes(
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): void {
	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration?.kind !== 'websocket-api') continue;

		const surface = provisioned[id];
		if (!(surface instanceof WebSocketApiSurface)) continue;

		for (const route of declaration.routes ?? []) {
			const edges =
				route.action === '$connect' && declaration.auth
					? [...route.dependencies, declaration.auth]
					: route.dependencies;
			const { link } = resolveEdges(edges, provisioned);
			const vpc = vpcFor(link);
			surface.mount({
				action: route.action,
				handler: route.handler,
				link,
				...(vpc ? { vpc } : {}),
			});
		}
	}
}

/**
 * Subscribe every queue's one consumer — the handler the build wrote for it,
 * linked to what that consumer depends on.
 *
 * After every construct is provisioned, because a consumer links to things
 * that `provisionOrder` does not order before the queue.
 */
export function subscribeConsumers(
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): void {
	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration?.kind !== 'queue') continue;

		const queue = provisioned[id] as unknown as Consumable | undefined;
		if (!queue) continue;

		const { link } = resolveEdges(declaration.worker.dependencies, provisioned);
		const vpc = vpcFor(link);
		queue.consume({
			handler: declaration.worker.handler,
			link,
			...(vpc ? { vpc } : {}),
		});
	}
}

/** The topics inboxes declared: their provider's, never SST's to create. */
export function inboxTopicIds(manifest: ConstructManifest): Set<string> {
	return new Set(
		Object.values(manifest).flatMap((declaration) =>
			declaration.kind === 'inbox' ? [declaration.topic] : [],
		),
	);
}

/**
 * Each inbox's topic, as the provider made it — the ARN the inbox read from
 * the deploy — under the topic's own id, so its declaration's contract is
 * checked like any other.
 */
export function referenceInboxTopics(
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): void {
	for (const declaration of Object.values(manifest)) {
		if (declaration.kind !== 'inbox') continue;
		const inbox = provisioned[declaration.id];
		if (!(inbox instanceof Inbox)) continue;

		const topic = new InboxTopic(declaration.topic, inbox);
		const topicDeclaration = manifest[declaration.topic];
		assertProvides(
			declaration.topic,
			topicDeclaration?.provides,
			Object.keys(topic.provides()).map((role) =>
				providedKeyFor(declaration.topic, 'topic', role),
			),
		);
		provisioned[declaration.topic] = topic as unknown as Provisioned;
	}
}

/**
 * Subscribe each inbox subscriber's Lambda to its inbox's topic — the
 * provider's, by ARN — linked to what it depends on, its inbox included.
 *
 * Unfiltered: SES publishes its receipt notification with no `type` attribute
 * to filter on, and every message on an inbox's topic is for its subscribers.
 * The subscriber's adaptor reads the notification as `email.received`.
 */
export function subscribeInboxes(
	manifest: ConstructManifest,
	provisioned: ProvisionedManifest,
): void {
	for (const declaration of Object.values(manifest)) {
		if (declaration.kind !== 'inbox') continue;
		const inbox = provisioned[declaration.id];
		const topic = manifest[declaration.topic];
		if (!(inbox instanceof Inbox) || topic?.kind !== 'topic') continue;

		for (const subscriber of topic.subscribers) {
			const { link } = resolveEdges(subscriber.dependencies, provisioned);
			const vpc = vpcFor(link);
			sst.aws.SnsTopic.subscribe(
				`${subscriber.id}Subscription`,
				inbox.topicArn,
				{
					handler: subscriber.handler,
					link,
					...(vpc ? { vpc } : {}),
				},
			);
		}
	}
}

/** A package's construct: its provider made it, and this links the values. */
const custom: Provisioner = (_stack, d, props) =>
	new Custom(d.id, {
		kind: d.kind,
		provides: d.provides ?? [],
		values: props as Record<string, $util.Input<string>>,
	});

/** The provisioner for a kind. Pure — the lookup is testable without Pulumi. */
export function provisionerFor(kind: DeclarationKind): Provisioner {
	const provisioner =
		PROVISIONERS[kind] ?? (isCustomKind(kind) ? custom : undefined);
	if (!provisioner) {
		throw new UnknownDeclarationKind(kind, Object.keys(PROVISIONERS));
	}
	return provisioner;
}

/**
 * Assert that a link yields exactly the env keys the app declared.
 *
 * `supplied` comes from `resolveEnvKeys`, which derives the keys a resource type
 * produces — the same derivation that runs for real. The app↔infra contract is
 * the one guarantee spanning two packages, two build phases, and two authors,
 * and the one a JavaScript consumer gets no compiler help with, so it is checked
 * at synth rather than trusted.
 */
export function assertProvides(
	id: string,
	declared: readonly string[] = [],
	supplied: readonly string[] = [],
): void {
	const missing = declared.filter((key) => !supplied.includes(key));
	const extra = supplied.filter((key) => !declared.includes(key));

	if (missing.length || extra.length) {
		throw new ProvidesMismatch(id, missing, extra);
	}
}

/**
 * Provision everything the manifest declares.
 *
 * In `provisionOrder`, which puts every parent before its children — a schema
 * tenant, a read replica, and the surface over a bucket all resolve an address
 * off something else, and a pass in map order would find it half the time.
 */
export function fromManifest<
	const M extends ConstructManifest,
	const B extends ManifestBackends = {},
>(
	stack: StackType,
	manifest: M,
	/**
	 * Provider-specific props, per construct id — typed from the manifest, so
	 * only its ids are keys, each takes what its kind's component reads, and
	 * what the synth cannot guess (a database's `vpc`, mail's `from`) is
	 * required. See {@link ManifestOverrides}.
	 *
	 * Neutral options — `versioned`, `fifo` — travel in the declaration,
	 * because the app legitimately has an opinion about them. Anything with S3
	 * in its name does not belong in application code, so it is supplied here.
	 * A third escape hatch needs no API: the components are returned, so
	 * `provisioned.Uploads.nodes.bucket` is reachable for anything else.
	 */
	overrides: ManifestOverrides<M, B>,
	/**
	 * The backend choices that are config rather than declaration.
	 *
	 * Defaulted the same way the local target defaults them, so a stage deployed
	 * without saying gets the same backend a developer ran against. Typed
	 * literally, because the backend decides what is required above: an
	 * ElastiCache cache needs a `vpc`, Resend or SMTP mail a `url`.
	 */
	backends: B = {} as B,
): ProvisionedManifest {
	assertNoHostLabels(manifest);
	const provisioned: ProvisionedManifest = {};

	const docsSites = problemDocsSites(manifest);
	const props = { ...(overrides as Record<string, Record<string, unknown>>) };
	const docsUrls: Record<string, string> = {};
	for (const site of docsSites) {
		const planned = planProblemDocsSite(
			site,
			props[site] ?? {},
			backends.stageEnvironment,
		);
		props[site] = planned.props;
		docsUrls[site] = planned.url;
	}

	// In provisioning order, so a derived node finds the component its parent
	// became. `assertDerivations` has already ruled out a missing parent, so the
	// order is total rather than best-effort.
	//
	// Sites come last, and separately, because `provisionOrder` orders `of` and
	// not `dependencies` — a site needs its edges' *values* at construction
	// time, since a static site has no server half to read a link at runtime.
	// It is a pure consumer of addresses, so building it after everything else
	// is enough; the day a kind needs a site's URL at construction, this needs a
	// real topological sort rather than a second pass.
	const order = provisionOrder(manifest);
	const sites = order.filter((id) => manifest[id]?.kind === 'site');
	const rest = order.filter((id) => manifest[id]?.kind !== 'site');

	// One per surface, created up front so a surface can be handed its own before
	// the things that call it exist.
	const callers = new Map<string, Deferred>();
	for (const [id, declaration] of Object.entries(manifest)) {
		if (
			declaration.kind === 'rest-api' ||
			declaration.kind === 'websocket-api'
		) {
			callers.set(id, defer());
		}
	}

	const context: ProvisionContext = {
		manifest,
		provisioned,
		callers,
		bootstraps: new Map<string, DatabaseBootstrap>(),
		...(backends.stageEnvironment
			? { stageEnvironment: backends.stageEnvironment }
			: {}),
		...(backends.cache ? { cache: backends.cache } : {}),
		...(backends.email ? { email: backends.email } : {}),
		...(backends.protectedSubdomains
			? { protectedSubdomains: backends.protectedSubdomains }
			: {}),
	};

	const inboxTopics = inboxTopicIds(manifest);

	for (const id of [...rest, ...sites]) {
		const declaration = manifest[id];
		if (!declaration) continue;
		if (PROVISIONED_ELSEWHERE.has(declaration.kind)) continue;
		// Its provider made it: referenced once its inbox is, below.
		if (inboxTopics.has(id)) continue;

		const component = provisionerFor(declaration.kind)(
			stack,
			declaration,
			props[id] ?? {},
			context,
		);

		assertProvides(
			id,
			declaration.provides,
			// A role becomes the env key the app declared: `url` → `UPLOADS_URL`.
			// Through the shared derivation, not a local copy of it — a secret's
			// name *is* its key, and a check that derived it differently from the
			// thing being checked would pass on drift instead of catching it.
			Object.keys(component.provides()).map((role) =>
				component instanceof Custom
					? role
					: providedKeyFor(id, declaration.kind, role),
			),
		);

		provisioned[id] = component;
	}

	referenceInboxTopics(manifest, provisioned);

	// The functions and crons, each queue's one consumer and each surface's
	// endpoints, once everything they link to exists.
	provisionCompute(stack, manifest, provisioned);
	subscribeInboxes(manifest, provisioned);
	provisionProcessors(stack, manifest, provisioned);
	subscribeConsumers(manifest, provisioned);
	mountRoutes(manifest, provisioned, context.stageEnvironment, docsUrls);
	mountWebSocketRoutes(manifest, provisioned);

	for (const line of describeRoutes(manifest)) console.log(line);

	// Now everything exists, so every surface's callers can be resolved — the
	// site's address included, which is what the deferral was for.
	for (const [id, deferred] of callers) {
		// Resolved with the promise itself: the addresses it needs are Pulumi
		// outputs, so the answer arrives when they do.
		deferred.resolve(
			callersOf(id, manifest, provisioned, $app.name, stack.domain),
		);
	}

	// Last, and only now: the roles exist as passwords and secrets from the
	// moment each tenant was provisioned, but nothing has run `CREATE ROLE`.
	// Pulumi cannot — so one function per cluster does, inside the VPC, invoked
	// with an input that changes only when the roles or the cluster do.
	for (const [clusterId, bootstrap] of context.bootstraps) {
		const cluster = provisioned[clusterId] as unknown as Database | undefined;
		if (cluster) bootstrap.run(cluster.vpc);
	}

	return provisioned;
}

/**
 * A secret in its declared format — the alphabet `drawSecret` draws from on
 * every other stage, with one symbol guaranteed as it guarantees one.
 *
 * The format is fixed at the first deploy, as a server stage's is: changing it
 * would replace the password, and every later deploy is meant to read back the
 * one it had.
 */
function generatedSecret(id: string, format: SecretFormat) {
	const symbols = [...new Set(format.symbols ?? SECRET_SYMBOLS)].join('');

	return new RandomPassword(
		`${id}Generated`,
		{
			length: format.length ?? SECRET_LENGTH,
			special: symbols.length > 0,
			...(symbols ? { overrideSpecial: symbols, minSpecial: 1 } : {}),
		},
		{
			ignoreChanges: ['length', 'special', 'overrideSpecial', 'minSpecial'],
		},
	).result;
}

/** What one function receives from its edges. */
export interface ResolvedEdges {
	/** The components it may reach. SST turns these into IAM *and* injects their
	 * properties, so this is the whole delivery mechanism. */
	link: Provisioned[];
	/**
	 * The env keys those links yield.
	 *
	 * Not values: the values are injected at runtime by the link, and a map of
	 * key→placeholder would be a lie that ships. Keys are what the adapter needs,
	 * so a function's `requires` can be checked against what its own edges cover.
	 */
	envKeys: string[];
}

/**
 * Resolve one function's dependencies into what it is given.
 *
 * A function is linked to exactly the constructs it declared, never the app's
 * full set — so least privilege falls out of the edges rather than out of
 * discipline. Adding an unrelated construct to the manifest cannot widen what
 * an existing function can reach, which is the property worth testing as an
 * exclusion.
 *
 * Pure: given a provisioned map, this is data in and data out, so the whole
 * filtering rule is assertable without a deploy.
 */
export function resolveEdges(
	dependencies: readonly Dependency[] = [],
	provisioned: ProvisionedManifest,
): ResolvedEdges {
	const link: Provisioned[] = [];
	const envKeys = new Set<string>();

	for (const dependency of dependencies) {
		const component = provisioned[dependency.target];
		if (!component) {
			throw new UnresolvedDependency(
				dependency.target,
				Object.keys(provisioned),
			);
		}

		link.push(component);
		for (const key of resolveEnvKeys({
			[dependency.target]: {
				type: component._type as string,
				...(component instanceof Custom ? { envKeys: component.envKeys } : {}),
			},
		})) {
			envKeys.add(key);
		}
	}

	return { link, envKeys: [...envKeys].sort() };
}

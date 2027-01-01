/**
 * `KyselyDatabase` — a declared Postgres database, typed by its schema.
 *
 * It declares a logical database, a schema, and the roles that reach it, and
 * hands back a Kysely client built from the one URL the adapter supplied. It
 * names no cloud: `--target=aws` fills that URL from RDS, local dev from the
 * Postgres container.
 *
 * Transactions and RLS context are the execution wrapper's job — it opens the
 * transaction and puts it in `ctx.db`. This construct does not resolve
 * connections per request.
 */

import type { Environment, Reader } from '@geekmidas/manifest';
import {
	type ConstructName,
	canonicalId,
	DEFAULT_POSTGRES_VERSION,
	type Declaration,
	type PostgresVersion,
	providedKeyFor,
	serviceKey,
} from '@geekmidas/manifest';
import type { Service, ServiceRegisterOptions } from '@geekmidas/services';
import { Kysely, type KyselyConfig, PostgresDialect } from 'kysely';
import { Cache } from '../cache';
import type { Construct } from '../construct-interface';
import { markConstruct, serverHalfOf } from '../construct-interface';
import { environmentValues, serverCaller } from '../environment';
import { openPool } from './pool';

/** The schema a database uses when it does not say otherwise. */
const DEFAULT_SCHEMA = 'app';

/**
 * Everything Kysely takes, plus what this construct declares.
 *
 * `dialect` is omitted because the construct owns it — it is built from the one
 * URL the adapter supplied, which is the whole point of the construct. The rest
 * of `KyselyConfig` (`plugins`, `log`) is the app's business and passes
 * straight through, so anything Kysely adds later arrives without being
 * tracked here.
 */
interface KyselyDatabaseBaseOptions extends Omit<KyselyConfig, 'dialect'> {
	/**
	 * The schema, pinned on both roles' `search_path`.
	 *
	 * Defaults to `app` — the role the schema plays, rather than a restatement
	 * of the database's own name, which reads correctly beside `auth` and
	 * `pgboss` and keeps the application off `public`.
	 */
	schema?: string;
	/**
	 * Provision the owner/runtime role split. Defaults to on.
	 *
	 * Off falls back to the cluster's master credential in both URLs, giving up
	 * the DDL/DML split and putting credentials that can drop a table into the
	 * function's environment. A deliberate downgrade, not a default.
	 */
	roles?: boolean;
	/**
	 * Extensions to create in this database, as the cluster master, before the
	 * first migration — for the ones the owner role a migration runs as may not
	 * create (PostGIS is not a trusted extension). They are created in
	 * `public`, which joins this database's roles' `search_path`, so their
	 * types resolve unqualified.
	 *
	 * Only attempted: the image has to ship them.
	 */
	extensions?: readonly string[];
	/**
	 * End each query run inside a request with a comment naming what ran it —
	 * `/*operation='POST /orders',request_id='…'*\/` — so `pg_stat_activity`
	 * and the server's logs can tie a query to its endpoint — and, inside a
	 * trace, with the query span's `traceparent='00-…'` (sqlcommenter), so
	 * they can tie it to the trace too. Defaults to on.
	 */
	queryTags?: boolean;
}

/**
 * Which Postgres the database runs: a major on the stock image, or an image
 * the project names. One or the other, never both — an image's tag already
 * says its major, and a second statement of it is one that can disagree.
 */
export type PostgresRuntime =
	| {
			/**
			 * The Postgres major version to provision, on the stock image.
			 *
			 * Declared here so one statement reaches every target. It was
			 * previously set in two unrelated places — a container tag locally,
			 * nothing at all on AWS (so Aurora chose) — which is how local came to
			 * run 18 while deployed ran 17.7 with nothing recording the difference.
			 *
			 * Defaults to {@link DEFAULT_POSTGRES_VERSION}.
			 */
			version?: PostgresVersion;
			image?: never;
	  }
	| {
			/**
			 * The container image to run, wherever a target runs one (local,
			 * Dokploy), in place of `postgres:<version>`.
			 *
			 * Yours to choose and used as written: its tag is the major, and it
			 * should ship every extension in `extensions`. AWS runs RDS, ignores
			 * it, and provisions {@link DEFAULT_POSTGRES_VERSION}.
			 *
			 * ```ts
			 * new KyselyDatabase<GeoDB>('Geo', {
			 *   image: 'postgis/postgis:18-3.6-alpine',
			 *   extensions: ['postgis'],
			 * });
			 * ```
			 */
			image: string;
			version?: never;
	  };

/**
 * Everything Kysely takes, plus what this construct declares — including
 * which Postgres it runs, as a version or an image.
 */
export type KyselyDatabaseOptions = KyselyDatabaseBaseOptions & PostgresRuntime;

/** What makes a construct derived rather than a database in its own right. */
interface DerivedFrom {
	kind: 'database-reader' | 'database-schema';
	of: string;
	schema?: string;
}

/**
 * @typeParam DB - the database's schema.
 * @typeParam TName - the canonical id. TypeScript has no partial
 * type-argument inference, so `new KyselyDatabase<OrdersDB>('orders')` leaves
 * this at its default and the service key widens to `string`. `db` still types
 * through `.database()`, which infers from the service.
 */
export class KyselyDatabase<DB = unknown, TName extends string = string>
	implements Construct<TName, Kysely<DB>>
{
	static {
		markConstruct(KyselyDatabase.prototype);
	}

	readonly id: TName;
	readonly service: Service<Uncapitalize<TName>, Kysely<DB>>;

	/**
	 * Declared once and read by both `declare()` and `connect()`, so the key the
	 * build publishes and the key the client reads cannot drift.
	 */
	private readonly config: { url: string; ownerUrl: string };
	private readonly schemaName: string;
	private readonly roles: boolean;
	private readonly runtime: { version: PostgresVersion } | { image: string };
	private readonly derivedFrom?: DerivedFrom;

	constructor(
		id: ConstructName<TName>,
		private readonly options: KyselyDatabaseOptions = {},
		derivedFrom?: DerivedFrom,
	) {
		// Canonicalises, so `orders` and `Orders` are one construct rather than
		// two that collide. Throws on anything that cannot become a valid id.
		const canonical = canonicalId(id as string);

		this.id = canonical as TName;
		this.config = {
			url: providedKeyFor(canonical, 'database', 'url'),
			ownerUrl: providedKeyFor(canonical, 'database', 'ownerUrl'),
		};
		this.schemaName = options.schema ?? DEFAULT_SCHEMA;
		this.roles = options.roles ?? true;
		this.runtime = options.image
			? { image: options.image }
			: { version: options.version ?? DEFAULT_POSTGRES_VERSION };
		this.derivedFrom = derivedFrom;

		// A field, not a getter: service discovery caches by object identity.
		this.service = {
			serviceName: serviceKey(canonical) as Uncapitalize<TName>,
			// Forwards the whole options object — cherry-picking `envParser` strips
			// `context` and with it the request-scoped logger.
			register: (registerOptions) => this.connect(registerOptions),
		};
	}

	get server() {
		return serverHalfOf(this);
	}

	environment(reader: Reader): Environment {
		if (!serverCaller(reader)) return {};
		return environmentValues(this.id, this.derivedFrom?.kind ?? 'database', [
			'url',
		]);
	}

	declare(): Declaration[] {
		if (this.derivedFrom) {
			const { kind, of, schema } = this.derivedFrom;

			return [
				kind === 'database-schema'
					? {
							kind,
							id: this.id,
							of,
							schema: schema ?? this.schemaName,
							// The runtime key alone — see the note below on the parent.
							provides: [this.config.url],
						}
					: {
							kind,
							id: this.id,
							of,
							// A reader has no owner URL of its own — nothing migrates
							// through a read-only endpoint — so this is the one key.
							provides: [this.config.url],
						},
			];
		}

		return [
			{
				kind: 'database',
				id: this.id,
				engine: 'postgres',
				schema: this.schemaName,
				// A version, or the image whose tag is one — never both.
				...this.runtime,
				...(this.options.extensions?.length
					? { extensions: [...new Set(this.options.extensions)] }
					: {}),
				// One key, the runtime role's. `config` also holds the owner key and
				// it is deliberately absent here: a key in `provides` is a key an
				// edge can name, and nothing should be able to depend on DDL rights.
				provides: [this.config.url],
				...(this.roles ? {} : { roles: false }),
			},
		];
	}

	/**
	 * A read-only endpoint on this database.
	 *
	 * Read-only is enforced by the reader role's grants rather than by which
	 * endpoint it resolves to, so falling back to the writer where no replica
	 * exists is safe rather than a silently writable connection behind a name
	 * that says reader. There is no `writer()`: the database *is* the writer, so
	 * a replica can never be reached by accident.
	 *
	 * The return type is narrower than this class on purpose — see
	 * {@link ReadOnlyDatabase}.
	 */
	reader(): ReadOnlyDatabase<DB, `${TName}Reader`> {
		return new KyselyDatabase<DB, `${TName}Reader`>(
			`${this.id}Reader` as ConstructName<`${TName}Reader`>,
			this.options,
			{ kind: 'database-reader', of: this.id },
		);
	}

	/**
	 * A cache that lives in this database.
	 *
	 * The same strengthening `schema()` is over a second database: `new
	 * Cache('Sessions')` says the app caches and leaves where to the deployment,
	 * while this says it caches *here* — which is a fact about the application
	 * and so belongs in its code.
	 *
	 * What it buys beyond being explicit: the table's schema and the role that
	 * reaches it come from this database rather than from a second convention,
	 * and the backend no longer has to guess which database "the database" meant
	 * when an app declares two.
	 *
	 * A cache is not a `KyselyDatabase`, so this returns a `Cache` — the client
	 * is a key/value store, not a query builder, and typing it as the parent
	 * would be a convenience that lies.
	 */
	cache<TCache extends string = `${TName}Cache`>(
		id: ConstructName<TCache> = `${this.id}Cache` as ConstructName<TCache>,
		options: { table?: string } = {},
	): Cache<TCache> {
		return new Cache<TCache>(id, {
			of: this.id,
			...(options.table ? { table: options.table } : {}),
		});
	}

	/**
	 * A second schema in this database, with its own role(s) and its own URL —
	 * so this database's role holds no grant on those tables at all.
	 *
	 * Typed separately because a tenant has its own tables: the point is that
	 * `auth.selectFrom('sessions')` type-checks and
	 * `orders.selectFrom('sessions')` does not.
	 */
	schema<TenantDB, TTenant extends string>(
		id: ConstructName<TTenant>,
		options: KyselyDatabaseOptions = {},
	): KyselyDatabase<TenantDB, TTenant> {
		return new KyselyDatabase<TenantDB, TTenant>(id, options, {
			kind: 'database-schema',
			of: this.id,
			schema: options.schema ?? (id as string).toLowerCase(),
		});
	}

	/**
	 * A connection as the *owner* role — the one that may create, alter and drop.
	 *
	 * A `Service` rather than part of the construct, and deliberately so: a
	 * construct is what `.dependsOn()` accepts, and nothing should be able to
	 * depend on this. A migrator asks for it by name; a handler cannot ask at
	 * all, which is the security property the role split exists for.
	 *
	 * Falls back to the runtime URL where no owner URL was published — the
	 * `roles: false` downgrade, where there is only one credential and it is the
	 * cluster master's.
	 */
	get owner(): Service<`${Uncapitalize<TName>}Owner`, Kysely<DB>> {
		return {
			serviceName:
				`${serviceKey(this.id)}Owner` as `${Uncapitalize<TName>}Owner`,
			register: (options) => this.connect(options, { owner: true }),
		};
	}

	/**
	 * What this database's clients are built with besides a dialect — the
	 * plugins and logging it was declared with.
	 *
	 * Public so that whatever opens a connection to it outside \`connect()\` —
	 * a test's transaction — builds the same client. A test that dropped the
	 * plugins would write \`createdAt\` where production writes \`created_at\`.
	 */
	get clientConfig(): Omit<KyselyConfig, 'dialect'> {
		// Split what the manifest declared from what Kysely takes, so neither
		// leaks into the other: \`schema\`, \`roles\`, \`version\`, \`image\`
		// and \`extensions\` describe infrastructure and mean nothing to a
		// client.
		const {
			schema: _schema,
			roles: _roles,
			version: _version,
			image: _image,
			extensions: _extensions,
			queryTags: _queryTags,
			...kysely
		} = this.options;
		return kysely;
	}

	private async connect(
		options: ServiceRegisterOptions,
		as: { owner?: boolean } = {},
	): Promise<Kysely<DB>> {
		const { url } = options.envParser
			.create((get) => ({ url: get(this.config.url).string() }))
			.parse();
		const ownerUrl = as.owner
			? options.envParser
					.create((get) => ({
						url: get(this.config.ownerUrl).string().optional(),
					}))
					.parse().url
			: undefined;

		return new Kysely<DB>({
			...this.clientConfig,
			dialect: new PostgresDialect({
				pool: openPool(ownerUrl ?? url, {
					queryTags: this.options.queryTags,
				}),
			}),
		});
	}
}

/**
 * A database you may read through, and derive nothing from.
 *
 * A reader is terminal in the graph, and this is that fact in the type system.
 * `DERIVES_FROM` gives `cache` and `database-schema` no `database-reader`
 * parent, and there is no reader of a reader — so `orders.reader().cache(…)`
 * has always been illegal, but it type-checked and failed later at
 * `assertDerivations`. That is a long way round to learn that a read-only
 * endpoint cannot own a table something writes to.
 *
 * Omitting the three deriving methods rather than making them throw keeps the
 * failure where it costs least: the editor, on the line that wrote it.
 *
 * The result is deliberately not assignable back to `KyselyDatabase` — a
 * reader is not one, and anything that genuinely needs the writer should say
 * so.
 */
export type ReadOnlyDatabase<DB, TName extends string> = Omit<
	KyselyDatabase<DB, TName>,
	'reader' | 'cache' | 'schema'
>;
export { closeDatabasePools } from './pool';

import type {
	AuditableAction,
	AuditStorage,
	ExtractStorageAuditAction,
} from '@geekmidas/audit';
import type { Logger } from '@geekmidas/logger';
import { DEFAULT_LOGGER } from '@geekmidas/logger/console';
import type { Service } from '@geekmidas/services';
import uniqBy from 'lodash.uniqby';
import { cloneWith } from '../clone';
import {
	type Consumable,
	idsOf,
	isConsumable,
	type ServicesOf,
	serviceOf,
	servicesOf,
} from '../construct-interface';
import type { HttpMethod } from '../types';
import {
	type Authorizer,
	type AuthorizerOptions,
	assertAuthorizerAvailable,
	type BuiltInSecuritySchemeId,
	getSecurityScheme,
	type SecurityScheme,
} from './Authorizer';
import {
	type AccessCheck,
	AccessNeedsSession,
	type AccessPolicy,
	assertAccessNames,
	type NamedAuthorization,
	type NamedAuthorizationArgs,
	namedAuthorization,
} from './access';
import type { ActorExtractor } from './audit';
import type {
	AuthorizeContext,
	AuthorizeFn,
	EndpointSurface,
	EndpointTag,
	SessionFn,
} from './Endpoint';
import { withTag } from './Endpoint';
import { EndpointBuilder } from './EndpointBuilder';
import {
	type EndpointErrorOptions,
	type ErrorStatus,
	endpointError,
	withSurfaceError,
} from './problems';
import type { RlsConfig } from './rls';

// Re-export SecurityScheme to make the type portable in declaration files
export type { SecurityScheme } from './Authorizer';

type RequiredSession<T, TRequired extends boolean> = TRequired extends true
	? NonNullable<T>
	: T;

export class EndpointFactory<
	TServices extends Service[] = [],
	TBasePath extends string = '',
	TLogger extends Logger = Logger,
	TSession = unknown,
	TAuthorizers extends readonly string[] = readonly string[],
	TAuditStorage extends AuditStorage<any> | undefined = undefined,
	TAuditStorageServiceName extends string = string,
	TAuditAction extends AuditableAction<
		string,
		unknown
	> = ExtractStorageAuditAction<NonNullable<TAuditStorage>>,
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
	TSecuritySchemes extends Record<string, SecurityScheme> = Record<
		string,
		SecurityScheme
	>,
	TRlsConfig extends
		| RlsConfig<TServices, TSession, TLogger>
		| undefined = undefined,
	TAccess extends string = never,
> {
	private defaultServices: TServices = [] as unknown as TServices;
	/**
	 * The constructs `.dependsOn()` was given, kept alongside the services they
	 * dissolve into.
	 *
	 * `.dependsOn()` collapses straight into `.services()`, which is right for
	 * *running* — a handler wants clients, not ids — and loses the one thing the
	 * manifest needs: which constructs this endpoint reaches. Keeping the ids
	 * here is what lets a route declare its edges, and lets a target derive its
	 * environment from the graph rather than from sniffing what the code touched.
	 */
	private defaultConstructs: string[] = [];
	private basePath: TBasePath = '' as TBasePath;
	private defaultAuthorizeFn?: AuthorizeFn<
		TServices,
		TLogger,
		TSession,
		undefined,
		TDatabase
	>;
	private defaultSessionExtractor?: SessionFn<
		TServices,
		TLogger,
		TSession,
		TDatabase
	>;
	private defaultSessionRequired: boolean;
	private accessPolicy?: AccessPolicy;
	private namedAuthorization?: NamedAuthorization;
	private defaultLogger: TLogger;
	/**
	 * The surface this factory belongs to, stamped onto everything it builds.
	 *
	 * Set only by `RestApi`, which is the only thing that has one. A factory
	 * with no surface produces endpoints that carry none, which is what a
	 * standalone endpoint has always been.
	 */
	private surface: EndpointSurface;
	private availableAuthorizers: Authorizer[];
	private defaultAuthorizerName?: TAuthorizers[number];
	private defaultAuthorizerScopes?: string[];
	private defaultAuditorStorage:
		| Service<TAuditStorageServiceName, TAuditStorage>
		| undefined;
	private defaultDatabaseService:
		| Service<TDatabaseServiceName, TDatabase>
		| undefined;
	private defaultActorExtractor?: ActorExtractor<TServices, TSession, TLogger>;
	private customSecuritySchemes: TSecuritySchemes;
	private defaultRlsConfig?: TRlsConfig;
	/** The tags every endpoint built from it is grouped under, in order. */
	private defaultTags: EndpointTag[];

	constructor({
		basePath,
		defaultAuthorizeFn,
		defaultLogger = DEFAULT_LOGGER as TLogger,
		defaultSessionExtractor,
		defaultSessionRequired = false,
		accessPolicy,
		namedAuthorization,
		// @ts-expect-error
		defaultServices = [] as TServices,
		defaultConstructs = [] as string[],
		availableAuthorizers = [],
		defaultAuthorizerName,
		defaultAuthorizerScopes,
		defaultAuditorStorage,
		defaultDatabaseService,
		defaultActorExtractor,
		customSecuritySchemes = {} as TSecuritySchemes,
		defaultRlsConfig,
		surface,
		defaultTags = [],
	}: EndpointFactoryOptions<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig
	>) {
		// Initialize default services
		this.defaultConstructs = [...new Set(defaultConstructs)];
		this.defaultServices = uniqBy(
			defaultServices,
			(s) => s.serviceName,
		) as TServices;

		this.basePath = basePath || ('' as TBasePath);
		this.defaultAuthorizeFn = defaultAuthorizeFn;
		this.defaultLogger = defaultLogger;
		this.defaultSessionExtractor = defaultSessionExtractor;
		this.defaultSessionRequired = defaultSessionRequired;
		this.accessPolicy = accessPolicy;
		this.namedAuthorization = namedAuthorization;
		this.availableAuthorizers = availableAuthorizers;
		this.defaultAuthorizerName = defaultAuthorizerName;
		this.defaultAuthorizerScopes = defaultAuthorizerScopes;
		this.defaultAuditorStorage = defaultAuditorStorage;
		this.defaultDatabaseService = defaultDatabaseService;
		this.defaultActorExtractor = defaultActorExtractor;
		this.customSecuritySchemes = customSecuritySchemes;
		this.defaultRlsConfig = defaultRlsConfig;
		this.surface = surface;
		this.defaultTags = defaultTags;
	}

	static joinPaths<TBasePath extends string, P extends string>(
		path: P,
		basePath: TBasePath = '' as TBasePath,
	): JoinPaths<TBasePath, P> {
		// Handle empty cases
		if (!basePath && !path) return '/' as JoinPaths<TBasePath, P>;
		if (!basePath)
			return (path.startsWith('/') ? path : `/${path}`) as JoinPaths<
				TBasePath,
				P
			>;
		if (!path)
			return (
				basePath.startsWith('/') ? basePath : `/${basePath}`
			) as JoinPaths<TBasePath, P>;

		const base = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
		const segment = path.startsWith('/') ? path : `/${path}`;

		let result = base + segment;

		// Ensure leading slash
		if (!result.startsWith('/')) {
			result = `/${result}`;
		}

		// Normalize multiple slashes (except in the middle of the path where they might be intentional)
		result = result.replace(/^\/+/g, '/');

		// Remove trailing slash unless it's the root path "/"
		if (result.length > 1 && result.endsWith('/')) {
			result = result.slice(0, -1);
		}

		return result as JoinPaths<TBasePath, P>;
	}

	// Configure available authorizers
	authorizers<const T extends readonly string[]>(
		authorizers: T,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		T,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TAccess
	> {
		const authorizerConfigs = authorizers.map((name) => ({
			name,
			securityScheme: getSecurityScheme(name, this.customSecuritySchemes),
		}));
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			T,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: authorizerConfigs,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Define custom security schemes for this factory.
	 * These extend the built-in schemes (jwt, bearer, apiKey, oauth2, oidc).
	 *
	 * @example
	 * ```typescript
	 * const router = e.securitySchemes({
	 *   awsIamSigV4: {
	 *     type: 'apiKey',
	 *     in: 'header',
	 *     name: 'Authorization',
	 *     'x-amazon-apigateway-authtype': 'awsSigv4',
	 *   },
	 * });
	 * ```
	 */
	securitySchemes<T extends Record<string, SecurityScheme>>(
		schemes: T,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes & T,
		TRlsConfig,
		TAccess
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes & T,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: {
				...this.customSecuritySchemes,
				...schemes,
			} as TSecuritySchemes & T,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Set the default authorizer for all endpoints created from this factory.
	 * Individual endpoints can override this by calling `.authorizer()` on the builder.
	 * Use `'none'` to explicitly disable authorization for all endpoints.
	 *
	 * Accepts:
	 * - Built-in security scheme names: 'jwt', 'bearer', 'apiKey', 'oauth2', 'oidc'
	 * - Custom security scheme names defined via `.securitySchemes()`
	 * - 'none' to disable authorization
	 *
	 * `options.scopes` are the scopes every endpoint built from it requires of
	 * that authorizer, unless the endpoint names its own.
	 */
	authorizer(
		name:
			| BuiltInSecuritySchemeId
			| keyof TSecuritySchemes
			| TAuthorizers[number]
			| 'none',
		options?: AuthorizerOptions,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TAccess
	> {
		// Validate that the authorizer exists in available authorizers (if authorizers() was called)
		if (name !== 'none') {
			assertAuthorizerAvailable(name as string, this.availableAuthorizers);
		}

		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName:
				name === 'none' ? undefined : (name as TAuthorizers[number]),
			defaultAuthorizerScopes:
				name === 'none' || !options?.scopes ? undefined : [...options.scopes],
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	// Create a sub-router with a path prefix
	route<TPath extends string>(
		path: TPath,
	): EndpointFactory<
		TServices,
		JoinPaths<TBasePath, TPath>,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TAccess
	> {
		const newBasePath = EndpointFactory.joinPaths(path, this.basePath);
		return new EndpointFactory<
			TServices,
			JoinPaths<TBasePath, TPath>,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: newBasePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Require access names on every endpoint from this branch, or check a
	 * request with a function. A failed check uses the surface's 403.
	 *
	 * @example
	 * ```ts
	 * const reports = router.authorize('reports.read', 'reports.export');
	 * // A caller with read access only receives an HTTP 403 with
	 * // details: { missing: ['reports.export'] }.
	 * ```
	 */
	authorize(
		...check:
			| [AuthorizeFn<TServices, TLogger, TSession, undefined, TDatabase>]
			| NamedAuthorizationArgs<
					TAccess,
					AuthorizeContext<TServices, TLogger, TSession, undefined, TDatabase>
			  >
	): this {
		if (typeof check[0] === 'function') {
			return cloneWith(this, {
				defaultAuthorizeFn: check[0],
				namedAuthorization: undefined,
			});
		}
		return cloneWith(this, {
			defaultAuthorizeFn: undefined,
			namedAuthorization: namedAuthorization(
				this.accessPolicy,
				check as NamedAuthorizationArgs<
					TAccess,
					AuthorizeContext<TServices, TLogger, TSession, undefined, TDatabase>
				>,
			),
		});
	}

	/**
	 * Give a session branch a typed catalogue and read the caller's grants.
	 * A stand-alone rule may instead check one name on a resource with `may`.
	 *
	 * @example
	 * ```ts
	 * const reports = api.session(readSession, { required: true })
	 *   .access(['reports.read', 'reports.export'] as const, ({ session }) => session.grants);
	 * const assigned = reports.access(['reports.read'] as const, {
	 *   may: ({ session }, name, on) => canAccess(session.userId, name, on),
	 * });
	 * // A caller without a grant gets a 403 with the names in details.missing.
	 * ```
	 */
	access<const TNames extends readonly string[]>(
		catalogue: unknown extends TSession ? never : TNames,
		check: AccessCheck<
			AuthorizeContext<TServices, TLogger, TSession, undefined, TDatabase>,
			TNames[number]
		>,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TNames[number]
	> {
		if (!this.defaultSessionExtractor)
			throw new AccessNeedsSession(this.surface.id);
		const accessPolicy = {
			catalogue: new Set<string>(catalogue),
			check: check as unknown as AccessPolicy['check'],
		};
		if (this.namedAuthorization)
			assertAccessNames(accessPolicy, this.namedAuthorization.names);
		return cloneWith(this, { accessPolicy }) as unknown as EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TNames[number]
		>;
	}

	/**
	 * Depend on constructs — a database, a bucket, a mail sender, a queue, a
	 * topic.
	 *
	 * It records the edge and dissolves each construct's client into the
	 * handler's service record under the construct's own id, so
	 * `.dependsOn([uploads])` is what makes `services.uploads` exist and type.
	 *
	 * Constructs only. A `Service` does not match the shape, which is what keeps
	 * env sniffing confined to `.services()` and the explicit lift.
	 */
	dependsOn<const S extends readonly Consumable[]>(
		constructs: S,
	): EndpointFactory<
		[...ServicesOf<S>, ...TServices],
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		RlsConfig<[...ServicesOf<S>, ...TServices], TSession, TLogger> | undefined,
		TAccess
	> {
		// The services are what a handler *runs* with; the ids are what the
		// manifest needs. Dissolving to services alone is what lost the edges —
		// the same information, one of the two forms discarded.
		const next = this.services(servicesOf(constructs) as unknown as Service[]);
		next.defaultConstructs = [
			...new Set([
				...this.defaultConstructs,
				...constructs.map((construct) => construct.id),
			]),
		];

		return next as unknown as EndpointFactory<
			[...ServicesOf<S>, ...TServices],
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			| RlsConfig<[...ServicesOf<S>, ...TServices], TSession, TLogger>
			| undefined,
			TAccess
		>;
	}

	services<S extends Service[]>(
		services: S,
	): EndpointFactory<
		[...S, ...TServices],
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		RlsConfig<[...S, ...TServices], TSession, TLogger> | undefined,
		TAccess
	> {
		return new EndpointFactory<
			[...S, ...TServices],
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			RlsConfig<[...S, ...TServices], TSession, TLogger> | undefined,
			TAccess
		>({
			defaultServices: [...services, ...this.defaultServices],
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn as unknown as AuthorizeFn<
				[...S, ...TServices],
				TLogger,
				TSession
			>,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor as unknown as
				| SessionFn<[...S, ...TServices], TLogger, TSession, TDatabase>
				| undefined,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor as unknown as
				| ActorExtractor<[...S, ...TServices], TSession, TLogger>
				| undefined,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig as unknown as
				| RlsConfig<[...S, ...TServices], TSession, TLogger>
				| undefined,
		});
	}

	logger<L extends Logger>(
		logger: L,
	): EndpointFactory<
		TServices,
		TBasePath,
		L,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		RlsConfig<TServices, TSession, L> | undefined,
		TAccess
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			L,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			RlsConfig<TServices, TSession, L> | undefined,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn as unknown as AuthorizeFn<
				TServices,
				L,
				TSession
			>,
			defaultLogger: logger,
			defaultSessionExtractor: this
				.defaultSessionExtractor as unknown as SessionFn<
				TServices,
				L,
				TSession
			>,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this
				.defaultActorExtractor as unknown as ActorExtractor<
				TServices,
				TSession,
				L
			>,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig as unknown as
				| RlsConfig<TServices, TSession, L>
				| undefined,
		});
	}

	/**
	 * Read a session before checking access. With `required: true`, a callback
	 * that returns null or undefined sends the surface's first 401 refusal.
	 *
	 * @example
	 * ```ts
	 * const signedIn = api.session(({ auth }) => auth.getSession(), { required: true });
	 * // A request without a session receives 401. The handler's session is non-nullable.
	 * ```
	 */
	session<T, const TRequired extends boolean = false>(
		session: SessionFn<TServices, TLogger, T, TDatabase>,
		options?: { required?: TRequired },
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		RequiredSession<T, TRequired>,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		RlsConfig<TServices, RequiredSession<T, TRequired>, TLogger> | undefined,
		never
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			RequiredSession<T, TRequired>,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			RlsConfig<TServices, RequiredSession<T, TRequired>, TLogger> | undefined,
			never
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn as unknown as AuthorizeFn<
				TServices,
				TLogger,
				RequiredSession<T, TRequired>
			>,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: session as SessionFn<
				TServices,
				TLogger,
				RequiredSession<T, TRequired>,
				TDatabase
			>,
			defaultSessionRequired: options?.required,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this
				.defaultActorExtractor as unknown as ActorExtractor<
				TServices,
				RequiredSession<T, TRequired>,
				TLogger
			>,
			customSecuritySchemes: this.customSecuritySchemes,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig as unknown as
				| RlsConfig<TServices, RequiredSession<T, TRequired>, TLogger>
				| undefined,
		});
	}

	/**
	 * Set the database service for endpoints created from this factory.
	 * The database will be available in handler context as `db`.
	 */
	database<T, TName extends string>(
		source: Consumable<TName, T> | Service<TName, T>,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		T,
		TName,
		TSecuritySchemes,
		TRlsConfig,
		never
	> {
		const service = serviceOf(source);

		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			T,
			TName,
			TSecuritySchemes,
			TRlsConfig,
			never
		>({
			defaultServices: this.defaultServices,
			// The database is an edge like any `.dependsOn()`: without its id here an
			// endpoint built from `api.database(db)` reached a database the
			// manifest never heard of, so nothing composed from the edges — a
			// deploy's grants, an app container's environment — included it.
			defaultConstructs: isConsumable(source)
				? idsOf([source], this.defaultConstructs)
				: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn as unknown as
				| AuthorizeFn<TServices, TLogger, TSession, undefined, T>
				| undefined,
			defaultLogger: this.defaultLogger,
			// Reset session extractor when database changes - user should call .session() after .database()
			// to get proper type inference for the new database type
			defaultSessionExtractor: this.defaultSessionExtractor as unknown as
				| SessionFn<TServices, TLogger, TSession, T>
				| undefined,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: service,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Set the auditor storage service for endpoints created from this factory.
	 * This enables audit functionality and makes `auditor` available in handler context.
	 * The audit action type is automatically inferred from the storage's generic parameter.
	 */
	auditor<T extends AuditStorage<any>, TName extends string>(
		storage: Service<TName, T>,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		T,
		TName,
		ExtractStorageAuditAction<T>,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TAccess
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			T,
			TName,
			ExtractStorageAuditAction<T>,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: storage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this
				.defaultActorExtractor as unknown as ActorExtractor<
				TServices,
				TSession,
				TLogger
			>,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Set the actor extractor function for endpoints created from this factory.
	 * The actor is extracted from the request context and attached to all audits.
	 */
	actor(
		extractor: ActorExtractor<TServices, TSession, TLogger>,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TRlsConfig,
		TAccess
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TRlsConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: extractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: this.defaultRlsConfig,
		});
	}

	/**
	 * Set the RLS (Row-Level Security) configuration for endpoints created from this factory.
	 * This enables automatic PostgreSQL session variable setting for RLS policies.
	 *
	 * @example
	 * ```typescript
	 * const api = new EndpointFactory()
	 *   .database(databaseService)
	 *   .session(extractSession)
	 *   .rls({
	 *     extractor: ({ session }) => ({
	 *       user_id: session.userId,
	 *       tenant_id: session.tenantId,
	 *     }),
	 *     prefix: 'app',
	 *   });
	 * ```
	 */
	rls<TConfig extends RlsConfig<TServices, TSession, TLogger>>(
		config: TConfig,
	): EndpointFactory<
		TServices,
		TBasePath,
		TLogger,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TSecuritySchemes,
		TConfig,
		TAccess
	> {
		return new EndpointFactory<
			TServices,
			TBasePath,
			TLogger,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TSecuritySchemes,
			TConfig,
			TAccess
		>({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuthorizerScopes: this.defaultAuthorizerScopes,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: this.defaultTags,
			defaultRlsConfig: config,
		});
	}

	/**
	 * Group every endpoint built from here under a tag — a section of the API
	 * reference, with the description written once, where the group is.
	 * A branch like `.database()`: it chains, and a second `.tag()` adds a
	 * second tag. Tags are listed in the document in the order first met.
	 *
	 * @example
	 * ```typescript
	 * export const payments = api.tag('payments', 'Taking money');
	 * export const charge = payments.post('/charges').handle(…);
	 * ```
	 */
	tag(name: string, description?: string): this {
		return new EndpointFactory({
			defaultServices: this.defaultServices,
			defaultConstructs: this.defaultConstructs,
			basePath: this.basePath,
			defaultAuthorizeFn: this.defaultAuthorizeFn,
			defaultLogger: this.defaultLogger,
			defaultSessionExtractor: this.defaultSessionExtractor,
			availableAuthorizers: this.availableAuthorizers,
			defaultAuthorizerName: this.defaultAuthorizerName,
			defaultAuditorStorage: this.defaultAuditorStorage,
			defaultDatabaseService: this.defaultDatabaseService,
			defaultActorExtractor: this.defaultActorExtractor,
			customSecuritySchemes: this.customSecuritySchemes,
			defaultSessionRequired: this.defaultSessionRequired,
			accessPolicy: this.accessPolicy,
			namedAuthorization: this.namedAuthorization,
			surface: this.surface,
			defaultTags: withTag(this.defaultTags, { name, description }),
			defaultRlsConfig: this.defaultRlsConfig,
		}) as unknown as this;
	}

	/**
	 * A refusal every endpoint built from this branch can answer — a 401 the
	 * branch's session check sends. A new factory, like every branch; each
	 * endpoint adds its own with `.error()`.
	 *
	 * @example
	 * ```ts
	 * const router = api.error(401, 'signed_out', { message: 'Sign in first.' });
	 * router.get('/profile').handle(async () => {
	 *   throw new UnauthorizedError({ code: 'signed_out' });
	 * });
	 * // { status: 401, code: 'signed_out', message: 'Sign in first.' }
	 * ```
	 */
	error(
		status: ErrorStatus,
		code: string,
		options?: EndpointErrorOptions,
	): this {
		return cloneWith(this, {
			surface: withSurfaceError(
				this.surface,
				endpointError(status, code, options),
			),
		});
	}

	private createBuilder<TMethod extends HttpMethod, TPath extends string>(
		method: TMethod,
		path: TPath,
	): EndpointBuilder<
		JoinPaths<TBasePath, TPath>,
		TMethod,
		{},
		TServices,
		TLogger,
		undefined,
		TSession,
		TAuthorizers,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName,
		TAccess
	> {
		const fullPath = EndpointFactory.joinPaths(path, this.basePath);
		const builder = new EndpointBuilder<
			JoinPaths<TBasePath, TPath>,
			TMethod,
			{},
			TServices,
			TLogger,
			undefined,
			TSession,
			TAuthorizers,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName,
			TAccess
		>(fullPath, method);

		if (this.defaultAuthorizeFn) {
			builder._authorize = this.defaultAuthorizeFn as any;
		}
		if (this.defaultServices.length) {
			// Create a copy to avoid sharing references between builders
			builder._services = [...this.defaultServices] as TServices;
		}
		if (this.defaultConstructs.length) {
			// Alongside the services, not instead of them: one is what the handler
			// runs with, the other is what the manifest records it reaches.
			builder._constructs = [...this.defaultConstructs];
		}

		if (this.defaultLogger) {
			builder._logger = this.defaultLogger as TLogger;
		}

		builder._surface = this.surface;
		builder._sessionRequired = this.defaultSessionRequired;
		builder._accessPolicy = this.accessPolicy;
		builder._namedAuthorization = this.namedAuthorization;
		if (this.defaultTags.length) builder._tagList = [...this.defaultTags];

		if (this.defaultSessionExtractor) {
			builder._getSession = this.defaultSessionExtractor as SessionFn<
				TServices,
				TLogger,
				TSession
			>;
		}

		// Set available authorizers and default
		builder._availableAuthorizers = this.availableAuthorizers;
		if (this.defaultAuthorizerName) {
			builder._authorizerName = this.defaultAuthorizerName;
			if (this.defaultAuthorizerScopes) {
				builder._security = [
					{
						name: this.defaultAuthorizerName as string,
						scopes: this.defaultAuthorizerScopes,
					},
				];
			}
		}

		// Set auditor storage if configured
		if (this.defaultAuditorStorage) {
			builder._setAuditorStorage(this.defaultAuditorStorage as any);
		}

		// Set database service if configured
		if (this.defaultDatabaseService) {
			builder._setDatabaseService(this.defaultDatabaseService as any);
		}

		// Set actor extractor if configured
		if (this.defaultActorExtractor) {
			builder._actorExtractor = this.defaultActorExtractor;
		}

		// Set custom security schemes
		builder._customSecuritySchemes = this.customSecuritySchemes;

		// Set RLS config if configured
		if (this.defaultRlsConfig) {
			builder._rlsConfig = this.defaultRlsConfig as any;
		}

		return builder;
	}

	post<TPath extends string>(path: TPath) {
		return this.createBuilder('POST', path);
	}

	get<TPath extends string>(path: TPath) {
		return this.createBuilder('GET', path);
	}

	put<TPath extends string>(path: TPath) {
		return this.createBuilder('PUT', path);
	}

	delete<TPath extends string>(path: TPath) {
		return this.createBuilder('DELETE', path);
	}

	patch<TPath extends string>(path: TPath) {
		return this.createBuilder('PATCH', path);
	}

	options<TPath extends string>(path: TPath) {
		return this.createBuilder('OPTIONS', path);
	}
}

export type RemoveTrailingSlash<T extends string> = T extends `${infer Rest}/`
	? Rest extends ''
		? T // Keep "/" as is
		: Rest
	: T;

export type JoinPaths<
	TBasePath extends string,
	TPath extends string,
> = RemoveTrailingSlash<
	TBasePath extends ''
		? TPath
		: TPath extends ''
			? TBasePath
			: TBasePath extends '/'
				? TPath extends `/${string}`
					? TPath
					: `/${TPath}`
				: TBasePath extends `${infer Base}/`
					? TPath extends `/${infer Rest}`
						? `${Base}/${Rest}`
						: `${Base}/${TPath}`
					: TPath extends `/${infer Rest}`
						? `${TBasePath}/${Rest}`
						: `${TBasePath}/${TPath}`
>;

export interface EndpointFactoryOptions<
	TServices extends Service[] = [],
	TBasePath extends string = '',
	TLogger extends Logger = Logger,
	TSession = unknown,
	TAuthorizers extends readonly string[] = readonly string[],
	TAuditStorage extends AuditStorage | undefined = undefined,
	TAuditStorageServiceName extends string = string,
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
	TSecuritySchemes extends Record<string, SecurityScheme> = Record<
		string,
		SecurityScheme
	>,
	TRlsConfig extends
		| RlsConfig<TServices, TSession, TLogger>
		| undefined = undefined,
> {
	defaultServices?: TServices;
	/** Construct ids from `.dependsOn()`, carried so a route can declare edges. */
	defaultConstructs?: string[];
	basePath?: TBasePath;
	defaultAuthorizeFn?: AuthorizeFn<
		TServices,
		TLogger,
		TSession,
		undefined,
		TDatabase
	>;
	defaultLogger?: TLogger;
	defaultSessionExtractor?: SessionFn<TServices, TLogger, TSession, TDatabase>;
	defaultSessionRequired?: boolean;
	accessPolicy?: AccessPolicy;
	namedAuthorization?: NamedAuthorization;
	availableAuthorizers?: Authorizer[];
	defaultAuthorizerName?: TAuthorizers[number];
	/** The scopes `defaultAuthorizerName` must grant, from `.authorizer(name, { scopes })`. */
	defaultAuthorizerScopes?: string[];
	defaultAuditorStorage?: Service<TAuditStorageServiceName, TAuditStorage>;
	defaultDatabaseService?: Service<TDatabaseServiceName, TDatabase>;
	defaultActorExtractor?: ActorExtractor<TServices, TSession, TLogger>;
	customSecuritySchemes?: TSecuritySchemes;
	defaultRlsConfig?: TRlsConfig;
	/** Tags from `.tag()`, carried to every endpoint it builds. */
	defaultTags?: EndpointTag[];
	/**
	 * The surface this factory belongs to.
	 *
	 * Required. A factory exists to build endpoints for a surface, and an
	 * endpoint without one has no logger, no env parser and nothing to
	 * attribute its traffic to — which was survivable only while `e` existed.
	 *
	 * Carried through every derived factory, so `api.database(db)`
	 * still produces endpoints that know which API serves them.
	 */
	surface: EndpointSurface;
}

import type { AuditableAction, Auditor, AuditStorage } from '@geekmidas/audit';
import type { EnvironmentParser } from '@geekmidas/envkit';
import { isHttpError } from '@geekmidas/errors';
import type { Logger } from '@geekmidas/logger';
import type { RateLimitConfig } from '@geekmidas/rate-limit';
import type {
	InferComposableStandardSchema,
	InferStandardSchema,
	InferStandardSchemaInput,
} from '@geekmidas/schema';
import {
	convertSchemaWithComponents,
	convertStandardSchemaToJsonSchema,
} from '@geekmidas/schema/conversion';
import {
	buildOpenApiSchema,
	type ComponentCollector,
	type OpenApiSchemaOptions,
} from '@geekmidas/schema/openapi';
import type { Service, ServiceRecord } from '@geekmidas/services';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { OpenAPIV3_1 } from 'openapi-types';
import { ConstructType } from '../Construct';
import type { Authenticator } from '../construct-interface';
import { Function, type FunctionHandler } from '../functions';
import type { TopicEvent } from '../publisher';
import type { EndpointTelemetry } from '../telemetry';
import type { HttpMethod, LowerHttpMethod, RemoveUndefined } from '../types';
import type { Authorizer, SecurityRequirement } from './Authorizer';
import {
	type AccessGrant,
	type AccessPolicy,
	accessDenied,
	authenticationRequired,
	authorizeNamedAccess,
	type NamedAuthorization,
	NamedAuthorizationNeedsAccess,
} from './access';
import type { ActorExtractor, MappedAudit } from './audit';
import { buildOpenApiCallbacks, type EndpointCallback } from './callbacks';
import {
	documentRequestHeaders,
	documentResponseHeaders,
	type ResponseHeaders,
} from './headers';
import {
	addErrorResponses,
	type EndpointError,
	type ErrorFormat,
	type ProblemOptions,
} from './problems';
import { requestBodyFormat } from './requestBodyFormat';
import {
	type DeclaredResponse,
	declaredContentType,
	documentDeclaredResponses,
	findDeclaredResponse,
} from './responses';
import type { RlsConfig } from './rls';
import { type SessionAuth, sessionAuth } from './sessionAuth';
import { envParserFor } from './surfaceEnv';
import { type OwnedWebhooks, withWebhooks } from './webhooks';

/**
 * Represents an HTTP endpoint that can handle requests with type-safe input/output validation,
 * dependency injection, session management, and authorization.
 *
 * @template TRoute - The route path string with parameter placeholders (e.g., '/users/:id')
 * @template TMethod - The HTTP method (GET, POST, PUT, DELETE, PATCH)
 * @template TInput - The input schema definition for body, query, and path parameters
 * @template OutSchema - The output schema for response validation
 * @template TServices - Array of service dependencies to inject
 * @template TLogger - The logger instance type
 * @template TSession - The session data type
 *
 * @extends Function - Base function construct for handler execution
 *
 * @example
 * ```typescript
 * const endpoint = new Endpoint({
 *   route: '/users/:id',
 *   method: 'GET',
 *   input: { params: userIdSchema },
 *   output: userSchema,
 *   fn: async ({ params }) => getUserById(params.id)
 * });
 * ```
 */
export class Endpoint<
	TRoute extends string,
	TMethod extends HttpMethod,
	TInput extends EndpointSchemas = {},
	OutSchema extends StandardSchemaV1 | undefined = undefined,
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TAuditStorage extends AuditStorage | undefined = undefined,
	TAuditStorageServiceName extends string = string,
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
> extends Function<
	TInput,
	TServices,
	TLogger,
	OutSchema,
	TAuditStorage,
	TAuditStorageServiceName,
	TDatabase,
	TDatabaseServiceName,
	TAuditAction,
	FunctionHandler<
		TInput,
		TServices,
		TLogger,
		OutSchema,
		TDatabase,
		TAuditStorage,
		TAuditAction
	>
> {
	operationId?: string;
	/** The route path pattern with parameter placeholders */
	route: TRoute;
	/** The HTTP method for this endpoint */
	method: TMethod;
	/**
	 * The surface that serves it, when it was built from one.
	 *
	 * Carries the env parser the adaptors need, so a generated handler needs no
	 * import written for it — and the surface's id, so the build attributes the
	 * route to the API that serves it rather than inferring it by exclusion.
	 */
	surface: EndpointSurface;
	/** Optional description for OpenAPI documentation */
	description?: string;
	/** Optional tags for OpenAPI documentation */
	tags?: string[];
	/** What each of its tags is, where one was described — `.tag(name, description)` */
	tagDescriptions?: Record<string, string>;
	/** A one-line summary of what it does, for the API reference */
	summary?: string;
	/** Whether callers should stop using it — `deprecated: true` in the document */
	deprecated?: boolean;
	/** Vendor extensions written onto its operation — `x-…` keys only */
	extensions?: OperationExtensions;
	/** The headers its successful response carries — `.responseHeaders()` */
	responseHeaders?: ResponseHeaders;
	/** The HTTP status code to return (default: 200) */
	public readonly status: EndpointStatus;
	/**
	 * Response content type for this endpoint. Defaults to `'application/json'`.
	 * Non-JSON types cause adaptors to emit the body as-is with the declared
	 * Content-Type header instead of JSON-serializing.
	 */
	public readonly responseType: string;
	/**
	 * The responses `.response()` declared beside the default one — each
	 * documented, typed by the client, and checked when the handler answers
	 * its status.
	 */
	public readonly declaredResponses: DeclaredResponse[] = [];

	/**
	 * This route's telemetry — `.telemetry({ ignore, attributes })` — read by
	 * the build, which hands it to the request middleware.
	 */
	public telemetry?: EndpointTelemetry;
	/** The refusals it declared with `.error()`, beside its branch's. */
	public readonly errors: EndpointError[] = [];
	/** Default headers to apply to all responses */
	public readonly defaultHeaders: Record<string, string> = {};
	/** Function to extract session data from the request context */
	public getSession: SessionFn<TServices, TLogger, TSession, TDatabase> = () =>
		({}) as TSession;
	/**
	 * Whether a session callback was given — `.session()` on the factory it was
	 * built from. A generated handler reads the session only when it is, so
	 * an endpoint with a session and no authorizer must say so: it used to be
	 * handed `undefined` in a production build and its session in `gkm dev`.
	 */
	public readonly hasSession: boolean = false;
	/** Function to determine if the request is authorized */
	public authorize: AuthorizeFn<
		TServices,
		TLogger,
		TSession,
		TInput,
		TDatabase
	> = () => true;
	public readonly hasAuthorization: boolean;
	public readonly namedAuthorization?: NamedAuthorization;
	private readonly accessPolicy?: AccessPolicy;

	/** Optional rate limiting configuration */
	public rateLimit?: RateLimitConfig;
	/** Optional authorizer for this endpoint */
	public authorizer?: Authorizer;
	/**
	 * Every way to call it: each authorizer it accepts, with the scopes that
	 * one must grant. Any one is enough. `authorizer` is the first, which is
	 * what a gateway enforces; this is what the document describes.
	 */
	public security: SecurityRequirement[] = [];
	/** Optional actor extractor for audit records */
	public actorExtractor?: ActorExtractor<TServices, TSession, TLogger>;
	/** Declarative audit definitions */
	public audits: MappedAudit<TAuditAction, OutSchema>[] = [];
	/** Database service for this endpoint */
	public declare databaseService?: Service<TDatabaseServiceName, TDatabase>;
	/** RLS configuration for this endpoint */
	public rlsConfig?: RlsConfig<TServices, TSession, TLogger>;
	/** Whether to bypass RLS for this endpoint */
	public rlsBypass?: boolean;
	/** Requests it makes back to its caller — `.callback(name, …)`. */
	public callbacks?: Record<string, EndpointCallback>;
	/** The endpoint handler function */
	private endpointFn!: EndpointHandler<
		TInput,
		TServices,
		TLogger,
		OutSchema,
		TSession,
		TDatabase,
		TAuditStorage,
		TAuditAction
	>;

	/**
	 * Builds a complete OpenAPI 3.1 schema from an array of endpoints.
	 *
	 * @param endpoints - Array of endpoint instances to document
	 * @param options - Optional configuration for OpenAPI generation
	 * @returns OpenAPI 3.1 specification object
	 *
	 * @example
	 * ```typescript
	 * const schema = await Endpoint.buildOpenApiSchema([
	 *   getUserEndpoint,
	 *   createUserEndpoint
	 * ], {
	 *   title: 'User API',
	 *   version: '1.0.0'
	 * });
	 * ```
	 */
	static async buildOpenApiSchema(
		endpoints: Endpoint<any, any, any, any, any, any>[],
		options?: OpenApiSchemaOptions,
		envParser?: EnvironmentParser<{}>,
	) {
		const routes = envParser
			? endpoints.map((endpoint) => ({
					toOpenApi3Route: (collector?: ComponentCollector) =>
						endpoint.toOpenApi3Route(collector, envParser),
				}))
			: endpoints;
		const doc = await buildOpenApiSchema(routes, {
			...Endpoint.surfaceInfo(endpoints),
			tags: Endpoint.documentTags(endpoints),
			...definedOnly(options ?? {}),
		});
		// Webhooks are owned by the surfaces, which the endpoints carry.
		return withWebhooks(doc, endpoints);
	}

	/**
	 * What the endpoints' surface says about the API: titled after it, with
	 * the contact and licence it was given. Nothing when the endpoints come
	 * from several surfaces, which no one document's `info` can describe.
	 */
	static surfaceInfo(
		endpoints: Endpoint<any, any, any, any, any, any>[],
	): OpenApiSchemaOptions {
		const surfaces = new Map(
			endpoints
				.map((endpoint) => endpoint.surface)
				.filter(Boolean)
				.map((surface) => [surface.id, surface] as const),
		);
		if (surfaces.size !== 1) return {};

		const [surface] = surfaces.values();
		return {
			title: surface!.id,
			...(surface!.contact ? { contact: surface!.contact } : {}),
			...(surface!.license ? { license: surface!.license } : {}),
		};
	}

	/**
	 * The document's tags, in the order the endpoints first name them, each
	 * with the description any endpoint gave it.
	 */
	static documentTags(
		endpoints: Endpoint<any, any, any, any, any, any>[],
	): EndpointTag[] {
		let tags: EndpointTag[] = [];
		for (const endpoint of endpoints) {
			for (const name of endpoint.tags ?? []) {
				const description = endpoint.tagDescriptions?.[name];
				tags = withTag(tags, description ? { name, description } : { name });
			}
		}
		return tags;
	}

	/**
	 * Gets the full path including HTTP method and route.
	 * @returns Formatted string like 'GET /users/{id}'
	 */
	get fullPath() {
		return `${this.method} ${this._path}` as const;
	}

	/**
	 * Parses and validates input data for a specific input type (body, query, params).
	 *
	 * @param input - The raw input data to validate
	 * @param key - The input type key ('body', 'query', or 'params')
	 * @returns The validated input data for the specified key
	 * @throws {UnprocessableEntityError} When validation fails
	 */
	async parseInput<K extends keyof TInput>(
		input: unknown,
		key: K,
	): Promise<InferComposableStandardSchema<TInput[K]>> {
		const schema = this.input?.[key];
		return Endpoint.parseSchema(schema as StandardSchemaV1, input) as Promise<
			InferComposableStandardSchema<TInput[K]>
		>;
	}

	/**
	 * Parses and validates the request body against the body schema.
	 *
	 * @param body - The raw request body to validate
	 * @returns The validated body data
	 * @throws {UnprocessableEntityError} When body validation fails
	 */
	async parseBody(body: unknown): Promise<InferStandardSchema<TInput['body']>> {
		return this.parseInput(body, 'body') as Promise<
			InferStandardSchema<TInput['body']>
		>;
	}

	private bodyOptional?: Promise<boolean>;

	/**
	 * Whether the request may leave its body out — the `.body()` schema accepts
	 * `undefined`, as `z.object({…}).optional()` does. Asked of the schema
	 * itself, so an optional body is declared once, the way the handler reads
	 * it, and the document and the adaptors agree with the type.
	 */
	isBodyOptional(): Promise<boolean> {
		const schema = this.input?.body as StandardSchemaV1 | undefined;
		if (!schema) return Promise.resolve(true);
		this.bodyOptional ??= Promise.resolve(
			schema['~standard'].validate(undefined),
		).then(
			(result) => !result.issues,
			() => false,
		);
		return this.bodyOptional;
	}

	/** The response `.response()` declared for `status` (default: `.status()`). */
	responseFor(status?: number): DeclaredResponse | undefined {
		return findDeclaredResponse(this.declaredResponses, status ?? this.status);
	}

	/**
	 * Whether `status` is a declared response other than the default one. Its
	 * body is not `.output()`'s, so what is derived from the output — declared
	 * events and audits — is not sent, as for a redirect.
	 */
	isAlternateStatus(status: number | undefined): boolean {
		return (
			status !== undefined &&
			status !== this.status &&
			this.responseFor(status) !== undefined
		);
	}

	/**
	 * The content type a response with `status` is emitted in: a declared
	 * response's (the one the handler set, or the first it lists), otherwise
	 * `.responseType()`.
	 */
	contentTypeFor(
		status: number | undefined,
		headers: Record<string, string> | undefined,
	): string {
		const declared = this.responseFor(status);
		return declared
			? declaredContentType(declared, headers)
			: this.responseType;
	}

	static isSuccessStatus(status: number): boolean {
		return status >= 200 && status < 300;
	}

	/**
	 * Whether `status` sends the client elsewhere. A redirect has no body, so
	 * its response is not checked against the output schema, and what is
	 * derived from the output — declared events and audits — is not sent.
	 */
	static isRedirectStatus(status: number | undefined): boolean {
		return status !== undefined && status >= 300 && status < 400;
	}

	/**
	 * Creates a case-insensitive header lookup function from a headers object.
	 *
	 * @param headers - Object containing header key-value pairs
	 * @returns Function to retrieve header values by case-insensitive key, or all headers
	 *
	 * @example
	 * ```typescript
	 * const headerFn = Endpoint.createHeaders({ 'Content-Type': 'application/json' });
	 * headerFn('content-type'); // Returns 'application/json'
	 * headerFn(); // Returns { 'content-type': 'application/json' }
	 * ```
	 */
	static createHeaders(headers: Record<string, string>): HeaderFn {
		const headerMap = new Map<string, string>();
		for (const [k, v] of Object.entries(headers)) {
			const key = k.toLowerCase();
			headerMap.set(key, v);
		}

		function get(): Record<string, string>;
		function get(key: string): string | undefined;
		function get(key?: string): string | undefined | Record<string, string> {
			if (key === undefined) {
				// Return all headers as plain object
				return Object.fromEntries(headerMap.entries());
			}
			return headerMap.get(key.toLowerCase());
		}

		return get;
	}

	/**
	 * Parses cookie string and creates a cookie lookup function.
	 *
	 * @param cookieHeader - The Cookie header value
	 * @returns Function to retrieve cookie values by name, or all cookies
	 *
	 * @example
	 * ```typescript
	 * const cookieFn = Endpoint.createCookies('session=abc123; theme=dark');
	 * cookieFn('session'); // Returns 'abc123'
	 * cookieFn(); // Returns { session: 'abc123', theme: 'dark' }
	 * ```
	 */
	static createCookies(cookieHeader: string | undefined): CookieFn {
		const cookieMap = new Map<string, string>();

		if (cookieHeader) {
			// Parse cookie string: "name1=value1; name2=value2"
			const cookies = cookieHeader.split(';');
			for (const cookie of cookies) {
				const [name, ...valueParts] = cookie.trim().split('=');
				if (name) {
					const value = valueParts.join('='); // Handle values with = in them
					cookieMap.set(name, decodeURIComponent(value));
				}
			}
		}

		function get(): Record<string, string>;
		function get(name: string): string | undefined;
		function get(name?: string): string | undefined | Record<string, string> {
			if (name === undefined) {
				// Return all cookies as plain object
				return Object.fromEntries(cookieMap.entries());
			}
			return cookieMap.get(name);
		}

		return get;
	}

	/**
	 * Formats a cookie as a Set-Cookie header string.
	 *
	 * @param name - Cookie name
	 * @param value - Cookie value
	 * @param options - Cookie options (httpOnly, secure, sameSite, etc.)
	 * @returns Formatted Set-Cookie header string
	 *
	 * @example
	 * ```typescript
	 * const header = Endpoint.formatCookieHeader('session', 'abc123', {
	 *   httpOnly: true,
	 *   secure: true,
	 *   sameSite: 'strict',
	 *   maxAge: 3600
	 * });
	 * // Returns: "session=abc123; Max-Age=3600; HttpOnly; Secure; SameSite=Strict"
	 * ```
	 */
	static formatCookieHeader(
		name: string,
		value: string,
		options?: CookieOptions,
	): string {
		let cookie = `${name}=${value}`;

		if (options) {
			if (options.domain) cookie += `; Domain=${options.domain}`;
			if (options.path) cookie += `; Path=${options.path}`;
			if (options.expires)
				cookie += `; Expires=${options.expires.toUTCString()}`;
			if (options.maxAge !== undefined) cookie += `; Max-Age=${options.maxAge}`;
			if (options.httpOnly) cookie += '; HttpOnly';
			if (options.secure) cookie += '; Secure';
			if (options.sameSite) {
				cookie += `; SameSite=${options.sameSite.charAt(0).toUpperCase() + options.sameSite.slice(1)}`;
			}
		}

		return cookie;
	}

	/**
	 * Extracts and refines input data from the endpoint context.
	 *
	 * @param ctx - The endpoint execution context
	 * @returns Object containing only the input data (body, query, params)
	 * @internal
	 */
	refineInput(
		ctx: EndpointContext<TInput, TServices, TLogger, TSession>,
	): InferComposableStandardSchema<TInput> {
		const input: Record<string, unknown> = {};
		for (const key of ['body', 'query', 'params'] as const) {
			if (key in ctx) {
				input[key] = (ctx as Record<string, unknown>)[key];
			}
		}
		// Only when declared: an event's own `headers` are the raw ones.
		if (this.input?.headers && 'headers' in ctx) {
			input.headers = (ctx as Record<string, unknown>).headers;
		}

		return input as InferComposableStandardSchema<TInput>;
	}

	handler = (
		ctx: EndpointContext<
			TInput,
			TServices,
			TLogger,
			TSession,
			TAuditAction,
			TDatabase,
			TAuditStorage
		>,
		response: ResponseBuilder,
	): OutSchema extends StandardSchemaV1
		? // Handler produces the output schema's INPUT type (the schema
			// may coerce it on the way out — see EndpointHandler).
				| InferStandardSchemaInput<OutSchema>
				| ResponseWithMetadata<InferStandardSchemaInput<OutSchema>>
				| Promise<
						| InferStandardSchemaInput<OutSchema>
						| ResponseWithMetadata<InferStandardSchemaInput<OutSchema>>
				  >
		:
				| any
				| ResponseWithMetadata<any>
				| Promise<any>
				| Promise<ResponseWithMetadata<any>> => {
		// Apply default headers to response builder
		for (const [key, value] of Object.entries(this.defaultHeaders)) {
			response.header(key, value);
		}

		// Build context object, conditionally including auditor and db
		const handlerCtx = {
			...this.refineInput(ctx),
			services: ctx.services,
			logger: ctx.logger,
			header: ctx.header,
			cookie: ctx.cookie,
			session: ctx.session,
			...(ctx.access ? { access: ctx.access } : {}),
			// These are conditionally present based on configuration
			...('auditor' in ctx && { auditor: ctx.auditor }),
			...('db' in ctx && { db: ctx.db }),
		} as EndpointContext<
			TInput,
			TServices,
			TLogger,
			TSession,
			TAuditAction,
			TDatabase,
			TAuditStorage
		>;

		return this.endpointFn(handlerCtx, response);
	};

	/**
	 * Type guard to check if an object is an Endpoint instance.
	 *
	 * @param obj - The object to check
	 * @returns True if the object is an Endpoint
	 */
	static isEndpoint(obj: any): obj is Endpoint<any, any, any, any> {
		return Boolean(
			obj &&
				(obj as Function).__IS_FUNCTION__ === true &&
				obj.type === ConstructType.Endpoint,
		);
	}

	/**
	 * Helper to check if response has metadata
	 */
	static hasMetadata<T>(
		response: T | ResponseWithMetadata<T>,
	): response is ResponseWithMetadata<T> {
		return (
			response !== null &&
			typeof response === 'object' &&
			'data' in response &&
			'metadata' in response
		);
	}

	/**
	 * Converts Express-style route params to OpenAPI format.
	 * @returns Route with ':param' converted to '{param}'
	 * @internal
	 */
	get _path() {
		return this.route.replace(/:(\w+)/g, '{$1}') as ConvertRouteParams<TRoute>;
	}

	/**
	 * Generates OpenAPI 3.1 schema for this endpoint.
	 *
	 * @returns OpenAPI route definition with operation details
	 */
	async toOpenApi3Route(
		componentCollector?: ComponentCollector,
		envParser = envParserFor(this.surface),
	): Promise<EndpointOpenApiSchema<TRoute, TMethod>> {
		// The status the handler answers with — `.status(201)` is documented as
		// 201, not as the 200 every endpoint used to claim.
		const status = String(this.status);
		const operation: OpenAPIV3_1.OperationObject = {
			...this.extensions,
			operationId: this.operationId,
			...(this.summary && { summary: this.summary }),
			...(this.description && { description: this.description }),
			...(this.tags && this.tags.length > 0 && { tags: this.tags }),
			...(this.deprecated && { deprecated: true }),
			responses: {
				[status]: {
					description: 'Successful response',
				} as OpenAPIV3_1.ResponseObject,
			},
		};

		// What protects it. Without this every endpoint read as public in the
		// document, including the ones an authorizer guards.
		// Each alternative is its own requirement object, so any one will do,
		// and each carries the scopes that authorizer must grant.
		const security = this.security.filter((s) => s.authorizer.securityScheme);
		if (componentCollector && security.length > 0) {
			for (const { authorizer } of security) {
				componentCollector.addSecurityScheme(
					authorizer.name,
					authorizer.securityScheme as OpenAPIV3_1.SecuritySchemeObject,
				);
			}
			const named = this.namedAuthorization;
			const required =
				named?.match === 'any'
					? named.names.map((name) => [name])
					: [named?.names ?? []];
			operation.security = security.flatMap(({ authorizer, scopes }) =>
				required.map((names) => ({
					[authorizer.name]: [...new Set([...scopes, ...names])],
				})),
			);
		}

		// Every refusal it can answer, beside its success.
		await addErrorResponses(operation, this, componentCollector, envParser);

		// Add response schema
		if (this.outputSchema) {
			const responseSchema = await convertSchemaWithComponents(
				this.outputSchema,
				componentCollector,
			);
			if (responseSchema) {
				(operation.responses![status] as OpenAPIV3_1.ResponseObject).content = {
					[this.responseType]: { schema: responseSchema },
				};
			}
		}
		await documentDeclaredResponses(
			operation,
			this.declaredResponses,
			componentCollector,
		);

		// Separate path and query parameters
		const pathParameters: OpenAPIV3_1.ParameterObject[] = [];
		const queryParameters: OpenAPIV3_1.ParameterObject[] = [];

		// Since the EndpointBuilder doesn't have body/search/params methods yet,
		// and the input is a composite type, we need to check if input exists
		// and has the expected shape
		if (this.input && typeof this.input === 'object') {
			// Add request body for methods that support it
			if (
				['POST', 'PUT', 'PATCH'].includes(this.method) &&
				'body' in this.input &&
				this.input.body
			) {
				const bodySchema = await convertSchemaWithComponents(
					this.input.body as StandardSchemaV1,
					componentCollector,
				);
				if (bodySchema) {
					operation.requestBody = {
						required: !(await this.isBodyOptional()),
						content: {
							[requestBodyFormat(this.input.body as StandardSchemaV1)
								.contentType]: {
								schema: bodySchema,
							},
						},
					};
				}
			}

			// Add path parameters
			if ('params' in this.input && this.input.params) {
				const paramsSchema = await convertStandardSchemaToJsonSchema(
					this.input.params as StandardSchemaV1,
				);
				if (
					paramsSchema &&
					paramsSchema.type === 'object' &&
					paramsSchema.properties
				) {
					for (const [name, schema] of Object.entries(
						paramsSchema.properties,
					)) {
						pathParameters.push({
							name,
							in: 'path',
							required: paramsSchema.required?.includes(name) ?? true,
							schema: schema as any,
						});
					}
				}
			}

			// Add query parameters
			if ('query' in this.input && this.input.query) {
				const querySchema = await convertStandardSchemaToJsonSchema(
					this.input.query,
				);
				if (
					querySchema &&
					querySchema.type === 'object' &&
					querySchema.properties
				) {
					for (const [name, schema] of Object.entries(querySchema.properties)) {
						queryParameters.push({
							name,
							in: 'query',
							required: querySchema.required?.includes(name) ?? false,
							schema: schema as any,
						});
					}
				}
			}
		}

		// Only add query parameters to the operation
		if (queryParameters.length > 0) {
			operation.parameters = queryParameters;
		}

		// The requests it makes back to a URL its caller gave it.
		if (this.callbacks && Object.keys(this.callbacks).length > 0) {
			operation.callbacks = await buildOpenApiCallbacks(
				this.callbacks,
				componentCollector,
			);
		}

		// Request headers — `.headers()` — and the response's — `.responseHeaders()`
		const headerParameters = await documentRequestHeaders(
			this.input?.headers,
			componentCollector,
		);
		if (headerParameters.length > 0) {
			operation.parameters = [
				...(operation.parameters ?? []),
				...headerParameters,
			];
		}
		const responseHeaders = await documentResponseHeaders(
			this.responseHeaders,
			componentCollector,
		);
		if (responseHeaders) {
			(operation.responses![status] as OpenAPIV3_1.ResponseObject).headers =
				responseHeaders;
		}

		// Build the route object with path parameters at the route level
		const routeObject: any = {};
		if (pathParameters.length > 0) {
			routeObject.parameters = pathParameters;
		}
		routeObject[this.method.toLowerCase()] = operation;

		return {
			[this._path]: routeObject,
		} as EndpointOpenApiSchema<TRoute, TMethod>;
	}

	/**
	 * Creates a new Endpoint instance.
	 *
	 * @param options - Configuration options for the endpoint
	 * @param options.fn - The handler function to execute
	 * @param options.method - HTTP method
	 * @param options.route - Route path with parameter placeholders
	 * @param options.description - Optional description for documentation
	 * @param options.input - Input schemas for validation
	 * @param options.logger - Logger instance
	 * @param options.output - Output schema for response validation
	 * @param options.services - Service dependencies
	 * @param options.timeout - Execution timeout in milliseconds
	 * @param options.getSession - Session extraction function
	 * @param options.authorize - Authorization check function
	 * @param options.status - Success HTTP status code (default: 200)
	 * @param options.authorizer - Optional authorizer configuration
	 */
	constructor({
		fn,
		method,
		route,
		description,
		tags,
		summary,
		deprecated,
		extensions,
		input,
		logger,
		output: outputSchema,
		services,
		constructs,
		timeout,
		memorySize,
		getSession,
		authorize,
		sessionRequired,
		accessPolicy,
		namedAuthorization,
		rateLimit,
		status = SuccessStatus.OK,
		events,
		authorizer,
		security,
		surface,
		auditorStorageService,
		actorExtractor,
		audits,
		databaseService,
		rlsConfig,
		rlsBypass,
		responseType,
		telemetry,
		errors,
		responses,
		responseHeaders,
	}: EndpointOptions<
		TRoute,
		TMethod,
		TInput,
		OutSchema,
		TServices,
		TLogger,
		TSession,
		OutSchema,
		TAuditStorage,
		TAuditStorageServiceName,
		TAuditAction,
		TDatabase,
		TDatabaseServiceName
	>) {
		super(
			fn as unknown as FunctionHandler<TInput, TServices, TLogger, OutSchema>,
			timeout,
			ConstructType.Endpoint,
			input,
			outputSchema,
			services,
			logger,
			events,
			memorySize,
			auditorStorageService,
			undefined, // databaseService — assigned below, after the RLS wiring
			constructs,
		);

		this.route = route;
		this.method = method;
		this.description = description;
		if (tags) {
			this.tags = tags.map((tag) => (typeof tag === 'string' ? tag : tag.name));
			const described = tags.filter(
				(tag): tag is EndpointTag & { description: string } =>
					typeof tag !== 'string' && Boolean(tag.description),
			);
			if (described.length) {
				this.tagDescriptions = Object.fromEntries(
					described.map((tag) => [tag.name, tag.description]),
				);
			}
		}
		if (summary) this.summary = summary;
		if (deprecated) this.deprecated = deprecated;
		if (extensions) this.extensions = extensions;
		this.status = status;
		this.responseType = responseType ?? 'application/json';
		this.endpointFn = fn;
		if (telemetry) this.telemetry = telemetry;
		if (errors) this.errors = errors;
		if (responses) this.declaredResponses = responses;
		if (responseHeaders) this.responseHeaders = responseHeaders;

		if (getSession) {
			this.hasSession = true;
			// `auth` is added here, once, rather than by each adaptor: every
			// adaptor calls this, so every one of them hands a session callback
			// the surface's authenticator bound to the request it is handling.
			const read: typeof getSession = (ctx) =>
				getSession({ ...ctx, auth: sessionAuth(surface, ctx.header) });
			this.getSession = sessionRequired
				? async (ctx) => {
						const session = await read(ctx);
						if (session == null)
							throw authenticationRequired(surface?.problems);
						return session;
					}
				: read;
		}

		if (authorize) {
			this.authorize = authorize;
		}
		this.hasAuthorization = Boolean(authorize || namedAuthorization);
		this.accessPolicy = accessPolicy;
		this.namedAuthorization = namedAuthorization;

		if (rateLimit) {
			this.rateLimit = rateLimit;
		}

		if (authorizer) {
			this.authorizer = authorizer;
		}
		// Given just an authorizer, that is the one way to call it.
		this.security =
			security ?? (authorizer ? [{ authorizer, scopes: [] }] : []);

		this.surface = surface;

		if (actorExtractor) {
			this.actorExtractor = actorExtractor;
		}

		if (audits) {
			this.audits = audits;
		}

		if (databaseService) {
			this.databaseService = databaseService;
		}

		if (rlsConfig) {
			this.rlsConfig = rlsConfig;
		}

		if (rlsBypass) {
			this.rlsBypass = rlsBypass;
		}
	}

	/** Run this request's authorization and carry the matched grants to the handler. */
	async authorizeRequest(
		context: AuthorizeContext<TServices, TLogger, TSession, TInput, TDatabase>,
	): Promise<AccessGrant | false | undefined> {
		const problems = this.surface?.problems;
		let authorized: boolean;
		try {
			authorized = await this.authorize(context);
		} catch (error) {
			if (
				problems &&
				isHttpError(error) &&
				error.statusCode === 403 &&
				error.code === undefined
			) {
				throw accessDenied(problems, error.details, error);
			}
			throw error;
		}
		if (!authorized) {
			if (problems) throw accessDenied(problems);
			return false;
		}

		const named = this.namedAuthorization;
		if (!named) return undefined;
		if (!this.accessPolicy)
			throw new NamedAuthorizationNeedsAccess(named.names);

		return authorizeNamedAccess(context, this.accessPolicy, named, problems);
	}
}

/** `options` without the keys it sets to `undefined`, so they do not erase. */
function definedOnly<T extends object>(options: T): Partial<T> {
	return Object.fromEntries(
		Object.entries(options).filter(([, value]) => value !== undefined),
	) as Partial<T>;
}

/**
 * Defines the input schema structure for an endpoint.
 *
 * @template TBody - Schema for request body validation
 * @template TSearch - Schema for query string validation
 * @template TParams - Schema for URL path parameters validation
 *
 * @example
 * ```typescript
 * type UserInput = EndpointInput<
 *   typeof createUserBodySchema,
 *   typeof userQuerySchema,
 *   typeof userParamsSchema
 * >;
 * ```
 */
export type EndpointInput<
	TBody extends StandardSchemaV1 | undefined = undefined,
	TSearch extends StandardSchemaV1 | undefined = undefined,
	TParams extends StandardSchemaV1 | undefined = undefined,
> = RemoveUndefined<{
	body: TBody;
	search: TSearch;
	params: TParams;
}>;

/**
 * The surface an endpoint was built from.
 *
 * An endpoint created with `api.get('/users')` knows which API serves it, and
 * through that, the two things every handler needs and no handler should have
 * to name: the process's logger and its environment parser.
 *
 * This is what makes the generated code smaller than the thing it replaced. A
 * handler used to be wired by an import the build wrote for it —
 * `import { envParser } from '../../config/env'` — which meant the parser had
 * to be named in config as a module path, because a generator can print a
 * specifier and cannot print an object. Built from the surface, the endpoint
 * already carries it, so there is nothing to name and nothing to print.
 *
 * `id` is the surface's construct id, which is how the build attributes a route
 * to the API that serves it rather than guessing by exclusion.
 */
export interface EndpointSurface {
	/** The surface's construct id — `Api`, `Auth`. */
	id: string;
	/**
	 * The environment parser every handler on this surface runs with.
	 *
	 * A value the surface holds, never a place to do work: constructs are
	 * imported by discovery before any URL exists, so a parser that reads a
	 * file or throws on a missing variable would do it at build time.
	 */
	envParser: EnvironmentParser<{}>;
	/**
	 * What authenticates requests to this surface — the construct named in
	 * `RestApi.auth()`, which session callbacks read from as `auth`.
	 */
	auth?: Authenticator;
	/**
	 * The label it answers on under a stage's domain, when it is not its id
	 * kebab-cased — what its document's `servers` are derived from.
	 */
	subdomain?: string;
	/** Who to contact about the API — its document's `info.contact`. */
	contact?: OpenAPIV3_1.ContactObject;
	/** The licence the API is offered under — its document's `info.license`. */
	license?: OpenAPIV3_1.LicenseObject;
	/**
	 * The `Webhooks` constructs this surface owns — `api.webhooks(id, …)` —
	 * which its OpenAPI document lists. One list shared by every endpoint the
	 * surface built, so the document finds it from any of them. Depending on
	 * another surface's `Webhooks` does not put it here.
	 */
	webhooks?: OwnedWebhooks[];
	/**
	 * How a failed request is answered: `'problem'` for RFC 9457 problem
	 * details. Unset, the body it always was.
	 */
	errors?: ErrorFormat;
	problems?: ProblemOptions;
	/** The refusals a branch's `.error()` declared for every endpoint on it. */
	refusals?: readonly EndpointError[];
}

/** A tag an endpoint is grouped under, and what the group is. */
export interface EndpointTag {
	name: string;
	description?: string;
}

/**
 * `tags` with `tag` added — once: naming a tag again keeps its place, and
 * takes a description it did not have.
 */
export function withTag(tags: EndpointTag[], tag: EndpointTag): EndpointTag[] {
	const existing = tags.find((t) => t.name === tag.name);
	if (!existing) {
		return [...tags, tag.description ? tag : { name: tag.name }];
	}
	if (!tag.description || existing.description) return tags;
	return tags.map((t) => (t.name === tag.name ? { ...t, ...tag } : t));
}

/**
 * Configuration options for creating an Endpoint instance.
 *
 * @template TRoute - The route path string
 * @template TMethod - The HTTP method
 * @template TInput - Input schema definitions
 * @template TOutput - Output schema definition
 * @template TServices - Service dependencies array
 * @template TLogger - Logger type
 * @template TSession - Session data type
 */
export interface EndpointOptions<
	TRoute extends string,
	TMethod extends HttpMethod,
	TInput extends EndpointSchemas = {},
	TOutput extends StandardSchemaV1 | undefined = undefined,
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	OutSchema extends StandardSchemaV1 | undefined = undefined,
	TAuditStorage extends AuditStorage | undefined = undefined,
	TAuditStorageServiceName extends string = string,
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
> {
	/** The route path with parameter placeholders */
	route: TRoute;
	/** The HTTP method for this endpoint */
	method: TMethod;
	/** The handler function that implements the endpoint logic */
	fn: EndpointHandler<
		TInput,
		TServices,
		TLogger,
		TOutput,
		TSession,
		TDatabase,
		TAuditStorage,
		TAuditAction
	>;
	/** Optional authorization check function */
	authorize:
		| AuthorizeFn<TServices, TLogger, TSession, TInput, TDatabase>
		| undefined;
	/** Optional description for documentation */
	description: string | undefined;
	/** Its tags — names, or names with what each is */
	tags?: (string | EndpointTag)[];
	/** A one-line summary for the API reference */
	summary?: string;
	/** Whether the endpoint is deprecated */
	deprecated?: boolean;
	/** Vendor extensions on its operation */
	extensions?: OperationExtensions;
	/** Optional execution timeout in milliseconds */
	timeout: number | undefined;
	/** Optional memory size in MB for serverless deployments */
	memorySize: number | undefined;
	/** Input validation schemas */
	input: TInput | undefined;
	/** Output validation schema */
	output: TOutput | undefined;
	/** Service dependencies to inject */
	services: TServices;
	/**
	 * The ids of the constructs `.dependsOn()` named.
	 *
	 * The same edges as `services`, kept in the form the manifest records rather
	 * than the form the handler runs with.
	 */
	constructs?: string[];
	/** Logger instance */
	logger: TLogger;
	/** Optional session extraction function */
	getSession: SessionFn<TServices, TLogger, TSession, TDatabase> | undefined;
	sessionRequired?: boolean;
	accessPolicy?: AccessPolicy;
	namedAuthorization?: NamedAuthorization;
	/** Optional rate limiting configuration */
	rateLimit?: RateLimitConfig;
	/** Success HTTP status code */
	status: EndpointStatus | undefined;
	/** What it publishes once its handler succeeds, each to its own topic. */
	events?: TopicEvent[];
	/** Optional authorizer configuration */
	authorizer?: Authorizer;
	/**
	 * Every authorizer it accepts, with its scopes. Absent, `authorizer` with
	 * no scopes. Its first entry should be `authorizer`.
	 */
	security?: SecurityRequirement[];
	/** The surface this endpoint was built from. Every endpoint has one. */
	surface: EndpointSurface;
	/**
	 * Auditor storage service for persisting audit records from this endpoint
	 */
	auditorStorageService?: Service<TAuditStorageServiceName, TAuditStorage>;
	/** Optional actor extractor function for audit records */
	actorExtractor?: ActorExtractor<TServices, TSession, TLogger>;
	/** Declarative audit definitions */
	audits?: MappedAudit<TAuditAction, OutSchema>[];
	/** Database service for this endpoint */
	databaseService?: Service<TDatabaseServiceName, TDatabase>;
	/** RLS configuration for this endpoint */
	rlsConfig?: RlsConfig<TServices, TSession, TLogger>;
	/** Whether to bypass RLS for this endpoint */
	rlsBypass?: boolean;
	/** The refusals it declared with `.error()`. */
	errors?: EndpointError[];
	/**
	 * Response content type (e.g. `'application/json'`, `'text/html'`).
	 * Defaults to `'application/json'` when omitted.
	 */
	responseType?: string;
	/** This route's telemetry — `.telemetry({ ignore, attributes })`. */
	telemetry?: EndpointTelemetry;
	/** The responses `.response()` declared beside the default one. */
	responses?: DeclaredResponse[];
	/** The headers its successful response carries. */
	responseHeaders?: ResponseHeaders;
}

/**
 * Vendor extensions on an operation — `x-codegen-request-body-name`,
 * `x-internal`, a gateway's own keys. Only `x-` keys: anything else would
 * be a field OpenAPI defines, written from the endpoint already.
 */
export type OperationExtensions = Record<`x-${string}`, unknown>;

/**
 * Defines the possible input schema types for an endpoint.
 * Each property represents a different part of the HTTP request.
 */
export type EndpointSchemas = Partial<{
	/** Schema for URL path parameters (e.g., /users/:id) */
	params: StandardSchemaV1;
	/** Schema for query string parameters */
	query: StandardSchemaV1;
	/** Schema for request body (POST, PUT, PATCH) */
	body: StandardSchemaV1;
	/** Schema for request headers, keyed by lower-case name — `.headers()` */
	headers: StandardSchemaV1;
}>;

export type AuthorizeContext<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TInput extends EndpointSchemas | undefined = undefined,
	TDatabase = undefined,
> = {
	services: ServiceRecord<TServices>;
	logger: TLogger;
	header: HeaderFn;
	cookie: CookieFn;
	session: TSession;
} & InferComposableStandardSchema<TInput> &
	SessionDatabaseContext<TDatabase>;
/**
 * Function type for endpoint authorization checks.
 *
 * @template TServices - Available service dependencies
 * @template TLogger - Logger type
 * @template TSession - Session data type
 *
 * @param ctx - Context containing services, logger, headers, and session
 * @returns Boolean indicating if the request is authorized
 *
 * @example
 * ```typescript
 * const authorize: AuthorizeFn = ({ session }) => {
 *   return session.userId !== undefined;
 * };
 * ```
 */
export type AuthorizeFn<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TInput extends EndpointSchemas | undefined = undefined,
	TDatabase = undefined,
> = (
	ctx: AuthorizeContext<TServices, TLogger, TSession, TInput, TDatabase>,
) => Promise<boolean> | boolean;

/**
 * Base session context without database
 */
type BaseSessionContext<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
> = {
	services: ServiceRecord<TServices>;
	logger: TLogger;
	header: HeaderFn;
	cookie: CookieFn;
	/**
	 * The surface's authenticator — the construct named in `.auth()` — bound to
	 * this request: `await auth.getSession()` is this request's session, or
	 * `null`.
	 */
	auth: SessionAuth;
};

/**
 * Conditional database context for session - only present when database service is configured
 */
type SessionDatabaseContext<TDatabase = undefined> = TDatabase extends undefined
	? {}
	: {
			/**
			 * Database instance for session extraction.
			 * Available when a database service is configured via `.database()`.
			 * Useful for looking up user data from the database based on auth tokens.
			 */
			db: TDatabase;
		};

export type SessionContext<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TDatabase = undefined,
> = BaseSessionContext<TServices, TLogger> & SessionDatabaseContext<TDatabase>;
/**
 * Function type for extracting session data from a request.
 *
 * @template TServices - Available service dependencies
 * @template TLogger - Logger type
 * @template TSession - Session data type to extract
 * @template TDatabase - Database type (when database service is configured)
 *
 * @param ctx - Context containing services, logger, headers, and optionally database
 * @returns The extracted session data
 *
 * @example
 * ```typescript
 * // Without database
 * const getSession: SessionFn<Services, Logger, UserSession> = async ({ header, services }) => {
 *   const token = header('authorization');
 *   return await services.auth.verifyToken(token);
 * };
 *
 * // With database
 * const getSession: SessionFn<Services, Logger, UserSession, Database> = async ({ header, db }) => {
 *   const token = header('authorization');
 *   const user = await db.selectFrom('users').where('token', '=', token).executeTakeFirst();
 *   return { userId: user?.id };
 * };
 * ```
 */
export type SessionFn<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TDatabase = undefined,
> = (
	ctx: SessionContext<TServices, TLogger, TDatabase>,
) => Promise<TSession> | TSession;

/**
 * Utility type that converts Express-style route parameters to OpenAPI format.
 * Transforms ':param' syntax to '{param}' syntax.
 *
 * @template T - The route string to convert
 *
 * @example
 * ```typescript
 * type Route1 = ConvertRouteParams<'/users/:id'>; // '/users/{id}'
 * type Route2 = ConvertRouteParams<'/users/:userId/posts/:postId'>; // '/users/{userId}/posts/{postId}'
 * ```
 */
export type ConvertRouteParams<T extends string> =
	T extends `${infer Start}:${infer Param}/${infer Rest}`
		? `${Start}{${Param}}/${ConvertRouteParams<Rest>}`
		: T extends `${infer Start}:${infer Param}`
			? `${Start}{${Param}}`
			: T;

/**
 * Type representing the OpenAPI schema structure for an endpoint.
 *
 * @template TRoute - The route path
 * @template TMethod - The HTTP method
 *
 * @example
 * ```typescript
 * type Schema = EndpointOpenApiSchema<'/users/:id', 'GET'>;
 * // Results in: { '/users/{id}': { get: OperationObject, parameters?: ParameterObject[] } }
 * ```
 */
export type EndpointOpenApiSchema<
	TRoute extends string,
	TMethod extends HttpMethod,
> = {
	[key in ConvertRouteParams<TRoute>]: {
		[key in LowerHttpMethod<TMethod>]: OpenAPIV3_1.OperationObject<{}>;
	} & {
		parameters?: OpenAPIV3_1.ParameterObject[];
	};
};

export type SingleHeaderFn = (key: string) => string | undefined;
export type MultiHeaderFn = () => EndpointHeaders;
/**
 * Type representing HTTP headers as a Map.
 */
export type EndpointHeaders = Map<string, string>;

/**
 * Function type for retrieving HTTP header values.
 * Supports two calling patterns:
 * - `header(key)` - Get a single header value (case-insensitive)
 * - `header()` - Get all headers as a plain object
 *
 * @example
 * ```typescript
 * // Get single header
 * const contentType = header('content-type');
 *
 * // Get all headers
 * const allHeaders = header();
 * // { 'content-type': 'application/json', 'host': 'example.com', ... }
 * ```
 */
export interface HeaderFn {
	(): Record<string, string>;
	(key: string): string | undefined;
}

/**
 * Function type for retrieving cookie values.
 * Supports two calling patterns:
 * - `cookie(name)` - Get a single cookie value
 * - `cookie()` - Get all cookies as a plain object
 *
 * @example
 * ```typescript
 * // Get single cookie
 * const sessionId = cookie('session');
 *
 * // Get all cookies
 * const allCookies = cookie();
 * // { session: 'abc123', theme: 'dark', ... }
 * ```
 */
export interface CookieFn {
	(): Record<string, string>;
	(name: string): string | undefined;
}

/**
 * Cookie options matching standard Set-Cookie attributes
 */
export interface CookieOptions {
	domain?: string;
	path?: string;
	expires?: Date;
	maxAge?: number;
	httpOnly?: boolean;
	secure?: boolean;
	sameSite?: 'strict' | 'lax' | 'none';
}

/**
 * Response metadata that handlers can set
 */
export interface ResponseMetadata {
	headers?: Record<string, string>;
	cookies?: Map<string, { value: string; options?: CookieOptions }>;
	status?: EndpointStatus;
}

/**
 * Return type for handlers that want to set response metadata
 */
export interface ResponseWithMetadata<T> {
	data: T;
	metadata: ResponseMetadata;
}

/**
 * Response builder for fluent API in handlers
 */
export class ResponseBuilder {
	private metadata: ResponseMetadata = {
		headers: {},
		cookies: new Map(),
	};

	header(key: string, value: string): this {
		this.metadata.headers![key] = value;
		return this;
	}

	cookie(name: string, value: string, options?: CookieOptions): this {
		this.metadata.cookies?.set(name, { value, options });
		return this;
	}

	deleteCookie(
		name: string,
		options?: Pick<CookieOptions, 'domain' | 'path'>,
	): this {
		this.metadata.cookies?.set(name, {
			value: '',
			options: { ...options, maxAge: 0, expires: new Date(0) },
		});
		return this;
	}

	status(code: EndpointStatus): this {
		this.metadata.status = code;
		return this;
	}

	/**
	 * Send the client to `url` — `Location` and a 3xx, with no body. 303 by
	 * default: after a form post, the browser follows it with a GET, so a
	 * reload does not post the form again.
	 *
	 * A redirect is not checked against the endpoint's `.output()` schema, so
	 * an endpoint that renders a page can redirect instead.
	 *
	 * @example
	 * ```typescript
	 * return response.cookie('session', token).redirect('/dashboard');
	 * ```
	 */
	redirect(
		url: string,
		status: RedirectStatus = RedirectStatus.SeeOther,
	): ResponseWithMetadata<never> {
		this.metadata.headers!.location = url;
		this.metadata.status = status;
		return { data: undefined as never, metadata: this.metadata };
	}

	send<T>(data: T): ResponseWithMetadata<T> {
		return { data, metadata: this.metadata };
	}

	getMetadata(): ResponseMetadata {
		return this.metadata;
	}
}

/**
 * Base context properties that are always available
 */
type BaseEndpointContext<
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
> = {
	/** Injected service instances */
	services: ServiceRecord<TServices>;
	/** Logger instance for this request */
	logger: TLogger;
	/** Function to retrieve request headers */
	header: HeaderFn;
	/** Function to retrieve request cookies */
	cookie: CookieFn;
	/** Session data extracted by getSession */
	session: TSession;
	/** Grants that satisfied a named authorization check for this request. */
	access?: AccessGrant;
};

/**
 * Conditional auditor context - only present when audit storage is configured
 */
type AuditorContext<
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
	TAuditStorage = undefined,
> = TAuditStorage extends undefined
	? {}
	: {
			/**
			 * Auditor instance for recording audit events.
			 * Only present when audit storage is configured on the endpoint.
			 * When a transactional database is used for audit storage,
			 * the auditor is pre-configured with the transaction context.
			 */
			auditor: Auditor<TAuditAction>;
		};

/**
 * Conditional database context - only present when database service is configured
 */
type DatabaseContext<TDatabase = undefined> = TDatabase extends undefined
	? {}
	: {
			/**
			 * Database instance for this request.
			 * When audit storage is configured and uses the same database,
			 * this will be the transaction for ACID compliance.
			 * Otherwise, it's the raw database connection.
			 */
			db: TDatabase;
		};

/**
 * The execution context provided to endpoint handlers.
 * Contains all parsed input data, services, logger, headers, cookies, and session.
 *
 * @template Input - The input schemas (body, query, params)
 * @template TServices - Available service dependencies
 * @template TLogger - Logger type
 * @template TSession - Session data type
 * @template TAuditAction - Audit action types (when auditor is configured)
 * @template TDatabase - Database type (when database service is configured)
 * @template TAuditStorage - Audit storage type (determines if auditor is present)
 */
export type EndpointContext<
	Input extends EndpointSchemas | undefined = undefined,
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
	TDatabase = undefined,
	TAuditStorage = undefined,
> = BaseEndpointContext<TServices, TLogger, TSession> &
	InferComposableStandardSchema<Input> &
	AuditorContext<TAuditAction, TAuditStorage> &
	DatabaseContext<TDatabase>;

/**
 * Handler function type for endpoint implementations.
 *
 * @template TInput - Input schemas for validation
 * @template TServices - Available service dependencies
 * @template TLogger - Logger type
 * @template OutSchema - Output schema for response validation
 * @template TSession - Session data type
 *
 * @param ctx - The endpoint execution context
 * @param response - Response builder for setting cookies, headers, and status
 * @returns The response data (validated if OutSchema is provided) or ResponseWithMetadata
 *
 * @example
 * ```typescript
 * // Simple response
 * const handler: EndpointHandler<Input, [UserService], Logger, UserSchema> =
 *   async ({ params, services }) => {
 *     return await services.users.findById(params.id);
 *   };
 *
 * // With response builder
 * const handler: EndpointHandler<Input, [UserService], Logger, UserSchema> =
 *   async ({ params, services }, response) => {
 *     const user = await services.users.findById(params.id);
 *     return response.header('X-User-Id', user.id).send(user);
 *   };
 * ```
 */
export type EndpointHandler<
	TInput extends EndpointSchemas | undefined = undefined,
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	OutSchema extends StandardSchemaV1 | undefined = undefined,
	TSession = unknown,
	TDatabase = undefined,
	TAuditStorage = undefined,
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
> = (
	ctx: EndpointContext<
		TInput,
		TServices,
		TLogger,
		TSession,
		TAuditAction,
		TDatabase,
		TAuditStorage
	>,
	response: ResponseBuilder,
) => OutSchema extends StandardSchemaV1
	? // The handler must produce the schema's INPUT type — the output
		// schema is allowed to coerce it (e.g. a `Date` → ISO `string`),
		// so the handler may return the looser input while consumers
		// (EndpointOutput / the generated client) still see the parsed
		// output type.
		// A handler that sometimes redirects returns either from one
		// promise, so the promise may hold either.
			| InferStandardSchemaInput<OutSchema>
			| ResponseWithMetadata<InferStandardSchemaInput<OutSchema>>
			| Promise<
					| InferStandardSchemaInput<OutSchema>
					| ResponseWithMetadata<InferStandardSchemaInput<OutSchema>>
			  >
	:
			| unknown
			| ResponseWithMetadata<unknown>
			| Promise<unknown>
			| Promise<ResponseWithMetadata<unknown>>;

/**
 * HTTP success status codes that can be returned by endpoints.
 */
export enum SuccessStatus {
	/** Standard response for successful HTTP requests */
	OK = 200,
	/** Request has been fulfilled and resulted in a new resource being created */
	Created = 201,
	/** Request has been accepted for processing, but processing is not complete */
	Accepted = 202,
	/** Server successfully processed the request but is not returning any content */
	NoContent = 204,
	/** Server successfully processed the request and is not returning any content, client should reset the document view */
	ResetContent = 205,
	/** Server is delivering only part of the resource due to a range header */
	PartialContent = 206,
}

/**
 * HTTP redirect status codes an endpoint can answer with —
 * `response.redirect(url, status)`, or `.status()` with a `Location` header.
 */
export enum RedirectStatus {
	/** The resource has moved for good; a POST may become a GET */
	MovedPermanently = 301,
	/** The resource is elsewhere for now; a POST may become a GET */
	Found = 302,
	/** See the resource elsewhere, with a GET — the answer to a form post */
	SeeOther = 303,
	/** The resource is elsewhere for now; the method and body are kept */
	TemporaryRedirect = 307,
	/** The resource has moved for good; the method and body are kept */
	PermanentRedirect = 308,
}

/** A status an endpoint answers with when its handler succeeds. */
export type EndpointStatus = SuccessStatus | RedirectStatus;

export type EndpointOutput<T> =
	T extends Endpoint<any, any, any, infer OutSchema, any, any, any, any>
		? InferStandardSchema<OutSchema>
		: never;

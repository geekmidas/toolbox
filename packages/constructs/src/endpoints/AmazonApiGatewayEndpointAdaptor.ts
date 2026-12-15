import type { AuditableAction, AuditStorage } from '@geekmidas/audit';
import type { EnvironmentParser } from '@geekmidas/envkit';
import type { Logger } from '@geekmidas/logger';
import middy, { type MiddlewareObj } from '@middy/core';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type {
	APIGatewayProxyEvent,
	APIGatewayProxyEventV2,
	Context,
} from 'aws-lambda';
import { loadRls } from '../optionalPeers';
import type { HttpMethod } from '../types';
import type { AccessGrant } from './access';
import { Endpoint, type EndpointSchemas, ResponseBuilder } from './Endpoint';
import { parseRequestHeaders, VALIDATED_HEADERS } from './headers';
import type { Telemetry } from './lambdaTelemetry';
import { answersProblems, asValidationFailed, lambdaProblem } from './problems';
import { enforceRateLimit } from './rateLimit';
import {
	type ReadRequestBodyOptions,
	readRequestBody,
} from './readRequestBody';
import { envParserFor } from './surfaceEnv';

/**
 * Telescope integration for request recording.
 * Uses Middy middleware pattern for compatibility with existing telescope package.
 */
export interface TelescopeIntegration {
	middleware: MiddlewareObj<any, any, Error, Context>;
}

import {
	ForbiddenError,
	UnprocessableEntityError,
	wrapError,
} from '@geekmidas/errors';
import type { EventPublisher } from '@geekmidas/events';
import type {
	InferComposableStandardSchema,
	InferStandardSchema,
} from '@geekmidas/schema';
import {
	currentRequestContext,
	runWithRequestContext,
	type Service,
	ServiceDiscovery,
	type ServiceRecord,
} from '@geekmidas/services';
import { publishConstructEvents } from '../publisher';
import type { MappedAudit } from './audit';
import type { CookieFn, HeaderFn } from './Endpoint';
import {
	createAuditContext,
	executeWithAuditTransaction,
} from './processAudits';
import { requestLogger } from './requestLogger';
import { parseDeclaredResponse, toLambdaBody } from './responses';

// Helper function to publish events

/**
 * Options for Amazon API Gateway endpoint adaptors
 */
export interface AmazonApiGatewayEndpointOptions {
	/**
	 * Telescope integration for request recording and monitoring.
	 *
	 * @example
	 * ```typescript
	 * import { telescopeMiddleware } from '@geekmidas/telescope/lambda';
	 *
	 * const adaptor = new AmazonApiGatewayV2Endpoint(endpoint, {
	 *   telescope: { middleware: telescopeMiddleware(telescope) },
	 * });
	 * ```
	 */
	telescope?: TelescopeIntegration;

	/**
	 * Telemetry integration for distributed tracing.
	 * Works with any OpenTelemetry-compatible backend.
	 *
	 * @example
	 * ```typescript
	 * import { OTelTelemetry } from '@geekmidas/telescope/instrumentation';
	 *
	 * const adaptor = new AmazonApiGatewayV2Endpoint(endpoint, {
	 *   telemetry: new OTelTelemetry(),
	 * });
	 * ```
	 */
	telemetry?: Telemetry;
}

export abstract class AmazonApiGatewayEndpoint<
	THandler extends
		| AmazonApiGatewayV1EndpointHandler
		| AmazonApiGatewayV2EndpointHandler,
	TEvent extends HandlerEvent<THandler>,
	TRoute extends string,
	TMethod extends HttpMethod,
	TInput extends EndpointSchemas = {},
	TOutSchema extends StandardSchemaV1 | undefined = undefined,
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
	TAuditStorage extends AuditStorage | undefined = undefined,
	TAuditStorageServiceName extends string = string,
	TAuditAction extends AuditableAction<string, unknown> = AuditableAction<
		string,
		unknown
	>,
> {
	protected options: AmazonApiGatewayEndpointOptions;

	/**
	 * The parser this adaptor discovers services with.
	 *
	 * Taken from the endpoint's surface rather than handed in. An endpoint built
	 * with `api.get()` carries its API, and the API carries the parser — so a
	 * generated handler is `new AmazonApiGatewayV2Endpoint(endpoint)` with no
	 * import written for it, which is the whole reason the surface is the
	 * factory.
	 */
	protected envParser: EnvironmentParser<{}>;

	constructor(
		protected readonly endpoint: Endpoint<
			TRoute,
			TMethod,
			TInput,
			TOutSchema,
			TServices,
			TLogger,
			TSession,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction
		>,
		options: AmazonApiGatewayEndpointOptions = {},
	) {
		this.options = options;
		this.envParser = envParserFor(endpoint.surface);
	}

	private error(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			onError: (req) => {
				(req.event.logger || this.endpoint.logger).error(
					req.error || {},
					'Error processing request',
				);
				const wrappedError = wrapError(req.error);
				if (answersProblems(this.endpoint)) {
					req.response = lambdaProblem(
						wrappedError,
						this.endpoint.surface?.problems,
						this.envParser,
						this.endpoint,
					);
					return;
				}

				// Set the response with the proper status code from the HttpError,
				// and the headers it says the response carries (a 429's
				// `Retry-After`).
				req.response = {
					statusCode: wrappedError.statusCode,
					body: wrappedError.body,
					...(wrappedError.headers
						? { headers: { ...wrappedError.headers } }
						: {}),
				};
			},
		};
	}
	abstract getInput(e: TEvent): Promise<GetInputResponse>;

	/**
	 * Decodes the raw body from an API Gateway event — base64 when API
	 * Gateway says so — and reads it by its Content-Type, as every adaptor
	 * does (see {@link readRequestBody}): JSON, an HTML form's fields, or text.
	 *
	 * A body with no Content-Type is read as JSON, as it always has been here.
	 */
	static async decodeBody(
		body: string | undefined | null,
		isBase64Encoded: boolean | undefined,
		contentType: string | undefined,
		schema?: ReadRequestBodyOptions['schema'],
	): Promise<unknown> {
		if (!body) return undefined;

		// Bytes, not a string: a multipart file part is binary.
		const bytes = Buffer.from(body, isBase64Encoded ? 'base64' : 'utf-8');
		const request = new Request('http://api-gateway.invalid/', {
			method: 'POST',
			headers: contentType ? { 'content-type': contentType } : {},
			body: bytes,
		});

		return readRequestBody(request, contentType, { untyped: 'json', schema });
	}

	/**
	 * The event's body, read only for an endpoint with a `.body()` schema —
	 * one without is handed no body, and is not refused a content type it
	 * never reads.
	 */
	protected readBody(
		body: string | undefined | null,
		isBase64Encoded: boolean | undefined,
		contentType: string | undefined,
	): Promise<unknown> {
		if (!this.endpoint.input?.body) return Promise.resolve(undefined);
		return AmazonApiGatewayEndpoint.decodeBody(
			body,
			isBase64Encoded,
			contentType,
			this.endpoint.input.body,
		);
	}

	protected getCookies(e: TEvent): CookieFn {
		const headers = e.headers as Record<string, string>;
		return Endpoint.createCookies(headers?.cookie);
	}

	private input(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				try {
					const { body, query, params } = await this.getInput(req.event);
					const headers = req.event.headers as Record<string, string>;
					const header = Endpoint.createHeaders(headers);
					const cookie = this.getCookies(req.event);

					Object.assign(req.event, {
						body: await this.endpoint.parseInput(body, 'body'),
						query: await this.endpoint.parseInput(query, 'query'),
						params: await this.endpoint.parseInput(params, 'params'),
						header,
						cookie,
					});
					// Kept beside the event's own `headers`, which are the raw ones.
					// A refusal is a 400 `RequestHeadersInvalid`.
					if (this.endpoint.input?.headers) {
						(req.event as any)[VALIDATED_HEADERS] = await parseRequestHeaders(
							this.endpoint.input.headers,
							headers,
						);
					}
				} catch (error) {
					// Convert validation errors to 422 Unprocessable Entity
					if (answersProblems(this.endpoint)) {
						throw asValidationFailed(error, this.endpoint.surface?.problems);
					}
					if (error && typeof error === 'object' && Array.isArray(error)) {
						throw new UnprocessableEntityError('Validation failed', error);
					}
					throw error;
				}
			},
		};
	}

	abstract getLoggerContext(data: TEvent, context: Context): LoggerContext;

	/** This request's logger: see {@link requestLogger}. */
	private requestLogger(event: TEvent, context: Context): TLogger {
		return requestLogger<TLogger>(this.endpoint, {
			requestId: context.awsRequestId,
			host: (event as { headers?: Record<string, string | undefined> }).headers
				?.host,
			...this.getLoggerContext(event, context),
		});
	}

	private logger(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: (req) => {
				// The request's own logger, made once in the request context, so
				// the handler and every service log through the same one — with
				// the route, and with the user once the session is verified.
				req.event.logger =
					(currentRequestContext()?.logger as TLogger) ??
					this.requestLogger(req.event, req.context);
			},
		};
	}
	private services(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				const _logger = req.event.logger as TLogger;
				const serviceDiscovery = ServiceDiscovery.getInstance<
					ServiceRecord<TServices>
				>(this.envParser);

				const services = await serviceDiscovery.register(
					this.endpoint.services,
				);

				req.event.services = services;
			},
		};
	}

	private authorize(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				const logger = req.event.logger as TLogger;
				const services = req.event.services;
				const header = req.event.header;
				const cookie = req.event.cookie;
				const session = req.event.session as TSession;

				const access = await this.endpoint.authorizeRequest({
					header,
					cookie,
					services,
					logger,
					session,
					...((req.event as any).db !== undefined && {
						db: (req.event as any).db,
					}),
					body: (req.event as any).body,
					query: (req.event as any).query,
					params: (req.event as any).params,
					...(this.endpoint.input?.headers && {
						headers: (req.event as any)[VALIDATED_HEADERS],
					}),
				} as any);

				if (access === false) {
					logger.warn('Forbidden access attempt');
					throw new ForbiddenError(
						'Forbidden access to the endpoint',
						'You do not have permission to access this resource.',
					);
				}
				req.event.access = access;
			},
		};
	}

	/**
	 * The endpoint's `.rateLimit()`, after authorization as on every adaptor:
	 * over the limit it throws a 429, which `error()` answers with its
	 * headers; under it, the `X-RateLimit-*` headers go on the response.
	 */
	private rateLimit(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				if (!this.endpoint.rateLimit) return;

				(req.event as any).rateLimitHeaders = await enforceRateLimit(
					this.endpoint.rateLimit,
					{
						header: req.event.header,
						services: req.event.services,
						logger: req.event.logger,
						session: req.event.session,
						path: this.requestPath(req.event),
						method: this.endpoint.method,
					},
				);
			},
		};
	}

	/** The path the request was made to, as the limiter keys a client by. */
	private requestPath(event: TEvent): string {
		return (
			(event as APIGatewayProxyEvent).path ??
			(event as APIGatewayProxyEventV2).rawPath ??
			this.endpoint.route
		);
	}

	private database(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				if (!this.endpoint.databaseService) {
					return;
				}

				const _logger = req.event.logger as TLogger;
				const serviceDiscovery = ServiceDiscovery.getInstance<
					ServiceRecord<TServices>
				>(this.envParser);

				const db = await serviceDiscovery
					.register([this.endpoint.databaseService])
					.then(
						(s) =>
							s[this.endpoint.databaseService?.serviceName as keyof typeof s],
					);

				(req.event as any).db = db;
			},
		};
	}

	private session(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			before: async (req) => {
				const logger = req.event.logger as TLogger;
				const services = req.event.services;
				const db = (req.event as any).db;
				req.event.session = (await this.endpoint.getSession({
					logger,
					services,
					header: req.event.header,
					cookie: req.event.cookie,
					...(db !== undefined && { db }),
				} as any)) as TSession;
				// A verified session identified the request: the middlewares and
				// the handler after this log with the logger bound with who it is
				// for.
				req.event.logger =
					(currentRequestContext()?.logger as TLogger) ?? req.event.logger;
			},
		};
	}

	private events(): Middleware<TEvent, TInput, TServices, TLogger> {
		return {
			after: async (req) => {
				const event = req.event;
				const response = (event as any)
					.__response as InferStandardSchema<TOutSchema>;
				const statusCode = req.response?.statusCode ?? this.endpoint.status;

				// Only publish events on successful responses (2xx status codes)
				// Note: Audits are processed inside the handler's transaction
				if (
					Endpoint.isSuccessStatus(statusCode) &&
					!this.endpoint.isAlternateStatus(statusCode)
				) {
					const logger = event.logger as TLogger;
					const serviceDiscovery = ServiceDiscovery.getInstance<
						ServiceRecord<TServices>
					>(this.envParser);

					// Publish events
					await publishConstructEvents(
						this.endpoint,
						response,
						serviceDiscovery,
						logger,
					);
				}
			},
		};
	}

	private async _handler(
		event: Event<TEvent, TInput, TServices, TLogger, TSession>,
	) {
		const input = this.endpoint.refineInput(event);
		const logger = event.logger as TLogger;
		const serviceDiscovery = ServiceDiscovery.getInstance<
			ServiceRecord<TServices>
		>(this.envParser);

		// Create audit context if audit storage is configured
		const auditContext = await createAuditContext(
			this.endpoint,
			serviceDiscovery,
			logger,
			{
				session: event.session,
				header: event.header,
				cookie: event.cookie,
				services: event.services as Record<string, unknown>,
			},
		);

		// Warn if declarative audits are configured but no audit storage
		const audits = this.endpoint.audits as MappedAudit<
			TAuditAction,
			TOutSchema
		>[];
		if (!auditContext && audits?.length) {
			logger.warn('No auditor storage service available');
		}

		// Get pre-resolved database from middleware
		const rawDb = (event as any).db;

		// Extract RLS context if configured and not bypassed
		const rlsActive =
			this.endpoint.rlsConfig &&
			!this.endpoint.rlsBypass &&
			rawDb !== undefined;
		const rlsContext = rlsActive
			? await this.endpoint.rlsConfig?.extractor({
					services: event.services as ServiceRecord<TServices>,
					session: event.session,
					header: event.header,
					cookie: event.cookie,
					logger,
				})
			: undefined;

		// Execute handler with automatic audit transaction support
		const result = await executeWithAuditTransaction(
			auditContext,
			async (auditor) => {
				// Use audit transaction as db only if the storage uses the same database service
				const sameDatabase =
					auditContext?.storage?.databaseServiceName &&
					auditContext.storage.databaseServiceName ===
						this.endpoint.databaseService?.serviceName;
				const baseDb = sameDatabase
					? (auditor?.getTransaction?.() ?? rawDb)
					: rawDb;

				// Helper to execute handler with given db
				const executeHandler = async (db: any) => {
					const responseBuilder = new ResponseBuilder();
					const response = await this.endpoint.handler(
						{
							header: event.header,
							cookie: event.cookie,
							logger: event.logger,
							services: event.services,
							session: event.session,
							access: event.access,
							auditor,
							db,
							...input,
							...(this.endpoint.input?.headers && {
								headers: (event as any)[VALIDATED_HEADERS],
							}),
						} as any,
						responseBuilder,
					);

					// Check if response has metadata
					let data = response;
					let metadata = responseBuilder.getMetadata();

					if (Endpoint.hasMetadata(response)) {
						data = response.data;
						metadata = response.metadata;
					}

					// A redirect has no body to check against the schema.
					const redirect = Endpoint.isRedirectStatus(
						metadata.status ?? this.endpoint.status,
					);
					const declared = this.endpoint.responseFor(metadata.status);
					const output = declared
						? redirect
							? undefined
							: await parseDeclaredResponse(declared, data, metadata.headers)
						: this.endpoint.outputSchema && !redirect
							? await this.endpoint.parseOutput(data)
							: undefined;

					return { output, metadata, responseBuilder, redirect };
				};

				// If RLS is active, wrap handler with RLS context
				if (rlsActive && rlsContext && baseDb) {
					const { withRlsContext } = await loadRls();
					return withRlsContext(
						baseDb,
						rlsContext,
						async (trx: any) => executeHandler(trx),
						{ prefix: this.endpoint.rlsConfig?.prefix },
					);
				}

				return executeHandler(baseDb);
			},
			// Process declarative audits after handler (inside transaction)
			async (result, auditor) => {
				if (!audits?.length || result.redirect) return;
				if (this.endpoint.isAlternateStatus(result.metadata.status)) return;

				for (const audit of audits) {
					if (audit.when && !audit.when(result.output as any)) {
						continue;
					}
					const payload = audit.payload(result.output as any);
					const entityId = audit.entityId?.(result.output as any);
					auditor.audit(audit.type as any, payload as any, {
						table: audit.table,
						entityId,
					});
				}
			},
			// Pass rawDb so storage can reuse existing transactions
			{ db: rawDb },
		);

		const { output, metadata } = result;
		const contentType = this.endpoint.contentTypeFor(
			metadata.status,
			metadata.headers,
		);
		const isJsonResponse = contentType === 'application/json';
		const encoded =
			output === undefined || isJsonResponse
				? undefined
				: await toLambdaBody(output);
		const body =
			output === undefined
				? undefined
				: isJsonResponse
					? JSON.stringify(output)
					: encoded!.body;

		// Store response for middleware access
		(event as any).__response = output;

		// Build response with metadata
		const lambdaResponse: AmazonApiGatewayEndpointHandlerResponse = {
			statusCode: metadata.status ?? this.endpoint.status,
			body,
			...(encoded?.isBase64Encoded && { isBase64Encoded: true }),
		};

		// Compose headers. For non-JSON responseType, emit a default
		// Content-Type header which metadata.headers (r.header()) can override.
		const baseHeaders: Record<string, string> | undefined = isJsonResponse
			? undefined
			: { 'content-type': contentType };
		const rateLimitHeaders: Record<string, string> | undefined = (event as any)
			.rateLimitHeaders;

		if (
			baseHeaders ||
			rateLimitHeaders ||
			(metadata.headers && Object.keys(metadata.headers).length > 0)
		) {
			lambdaResponse.headers = {
				...(baseHeaders ?? {}),
				...(rateLimitHeaders ?? {}),
				...(metadata.headers ?? {}),
			};
		}

		// Format cookies as Set-Cookie headers
		if (metadata.cookies && metadata.cookies.size > 0) {
			const setCookieHeaders: string[] = [];
			for (const [name, { value, options }] of metadata.cookies) {
				setCookieHeaders.push(
					Endpoint.formatCookieHeader(name, value, options),
				);
			}

			if (setCookieHeaders.length > 0) {
				lambdaResponse.multiValueHeaders = {
					...lambdaResponse.multiValueHeaders,
					'Set-Cookie': setCookieHeaders,
				};
			}
		}

		return lambdaResponse;
	}

	/**
	 * Convert Telemetry interface to Middy middleware
	 */
	private telemetry(): Middleware<TEvent, TInput, TServices, TLogger> | null {
		if (!this.options.telemetry) {
			return null;
		}

		const telemetry = this.options.telemetry;
		let ctx: any;

		return {
			before: (request) => {
				ctx = telemetry.onRequestStart({
					event: request.event,
					context: request.context,
				});
			},
			after: (request) => {
				if (ctx) {
					telemetry.onRequestEnd(ctx, {
						statusCode: request.response?.statusCode ?? 200,
						body: request.response?.body,
						headers: request.response?.headers,
					});
				}
			},
			onError: (request) => {
				if (ctx && request.error) {
					telemetry.onRequestError(
						ctx,
						request.error instanceof Error
							? request.error
							: new Error(String(request.error)),
					);
				}
			},
		};
	}

	get handler() {
		const handler = this._handler.bind(this);
		let chain = middy(handler)
			.use(this.logger())
			.use(this.error())
			.use(this.services())
			.use(this.input())
			.use(this.database())
			.use(this.session())
			.use(this.authorize())
			.use(this.rateLimit())
			.use(this.events());

		// Add telemetry middleware if configured (runs early for span creation)
		const telemetryMiddleware = this.telemetry();
		if (telemetryMiddleware) {
			chain = chain.use(telemetryMiddleware);
		}

		// Add Telescope middleware if configured (runs first/last in chain)
		if (this.options.telescope?.middleware) {
			chain = chain.use(this.options.telescope.middleware);
		}

		// Wrap entire Middy chain in request context for service access
		const wrappedHandler = async (event: TEvent, context: Context) => {
			const startTime = Date.now();
			const requestId = context.awsRequestId;
			const logger = this.requestLogger(event, context);

			// Cast event to any since Middy middlewares enrich the event with
			// services, logger, session, etc. during the middleware chain execution
			const operation = `${this.endpoint.method} ${this.endpoint.route}`;
			return runWithRequestContext(
				{ logger, requestId, startTime, operation },
				() => chain(event as unknown as Parameters<typeof chain>[0], context),
			);
		};

		return wrappedHandler as unknown as THandler;
	}
}

export type Event<
	TEvent extends APIGatewayProxyEvent | APIGatewayProxyEventV2,
	TInput extends EndpointSchemas = {},
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
> = {
	services: ServiceRecord<TServices>;
	logger: TLogger;
	header: HeaderFn;
	cookie: CookieFn;
	session: TSession;
	access?: AccessGrant;
} & TEvent &
	InferComposableStandardSchema<TInput>;

type Middleware<
	TEvent extends APIGatewayProxyEvent | APIGatewayProxyEventV2,
	TInput extends EndpointSchemas = {},
	TServices extends Service[] = [],
	TLogger extends Logger = Logger,
	TSession = unknown,
> = MiddlewareObj<Event<TEvent, TInput, TServices, TLogger, TSession>>;

export type AmazonApiGatewayEndpointHandlerResponse = {
	statusCode: number;
	body: string | undefined;
	/** Set when `body` is base64 — a binary response's bytes. */
	isBase64Encoded?: boolean;
	headers?: Record<string, string>;
	multiValueHeaders?: Record<string, string[]>;
};

export type LoggerContext = {
	fn: {
		name: string;
		version: string;
	};
	req: {
		id: string | undefined;
		awsRequestId: string;
		path: string;
		ip: string | undefined;
		userAgent: string | undefined;
	};
};

export type GetInputResponse = {
	body: any;
	query: any;
	params: any;
};

export type AmazonApiGatewayV1EndpointHandler = (
	event: APIGatewayProxyEvent,
	context: Context,
) => Promise<AmazonApiGatewayEndpointHandlerResponse>;

export type AmazonApiGatewayV2EndpointHandler = (
	event: APIGatewayProxyEventV2,
	context: Context,
) => Promise<AmazonApiGatewayEndpointHandlerResponse>;

export type HandlerEvent<T extends Function> = T extends (
	event: infer E,
	context: Context,
) => any
	? E
	: never;

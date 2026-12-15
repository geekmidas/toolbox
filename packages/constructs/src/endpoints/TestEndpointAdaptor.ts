import type {
	AuditActor,
	AuditableAction,
	AuditStorage,
} from '@geekmidas/audit';
import { EnvironmentParser } from '@geekmidas/envkit';
import { ForbiddenError, isHttpError } from '@geekmidas/errors';
import type { EventPublisher } from '@geekmidas/events';
import type { Logger } from '@geekmidas/logger';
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
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { loadAudit } from '../optionalPeers';
import { publishConstructEvents } from '../publisher';
import type { HttpMethod } from '../types';
import type { MappedAudit } from './audit';
import {
	type CookieOptions,
	Endpoint,
	type EndpointSchemas,
	ResponseBuilder,
} from './Endpoint';
import { parseRequestHeaders } from './headers';
import {
	createCookieHeaderAccessor,
	createObjectHeaders,
} from './lazyAccessors';
import { resolveEndpointError } from './problems';
import {
	type AuditExecutionContext,
	executeWithAuditTransaction,
} from './processAudits';
import { enforceRateLimit } from './rateLimit';
import { requestLogger } from './requestLogger';
import { parseDeclaredResponse } from './responses';

export type TestHttpResponse<TBody = any> = {
	body: TBody;
	status: number;
	headers: Record<string, string | string[]>;
};

/**
 * Serializes a cookie into a Set-Cookie header string
 */
function serializeCookie(
	name: string,
	value: string,
	options?: CookieOptions,
): string {
	let cookieString = `${name}=${value}`;

	if (options) {
		if (options.maxAge !== undefined) {
			cookieString += `; Max-Age=${options.maxAge}`;
		}
		if (options.expires) {
			cookieString += `; Expires=${options.expires.toUTCString()}`;
		}
		if (options.domain) {
			cookieString += `; Domain=${options.domain}`;
		}
		if (options.path) {
			cookieString += `; Path=${options.path}`;
		}
		if (options.httpOnly) {
			cookieString += '; HttpOnly';
		}
		if (options.secure) {
			cookieString += '; Secure';
		}
		if (options.sameSite) {
			cookieString += `; SameSite=${options.sameSite}`;
		}
	}

	return cookieString;
}

export class TestEndpointAdaptor<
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
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
> {
	static getDefaultServiceDiscover<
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
		TDatabase = undefined,
		TDatabaseServiceName extends string = string,
	>(
		_endpoint: Endpoint<
			TRoute,
			TMethod,
			TInput,
			TOutSchema,
			TServices,
			TLogger,
			TSession,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName
		>,
	) {
		return ServiceDiscovery.getInstance(new EnvironmentParser({}));
	}
	constructor(
		private readonly endpoint: Endpoint<
			TRoute,
			TMethod,
			TInput,
			TOutSchema,
			TServices,
			TLogger,
			TSession,
			TAuditStorage,
			TAuditStorageServiceName,
			TAuditAction,
			TDatabase,
			TDatabaseServiceName
		>,
		private serviceDiscovery: ServiceDiscovery<any> = TestEndpointAdaptor.getDefaultServiceDiscover(
			endpoint,
		),
	) {}

	async fullRequest(
		ctx: TestRequestAdaptor<
			TInput,
			TServices,
			TAuditStorage,
			TAuditStorageServiceName,
			TDatabase,
			TDatabaseServiceName
		>,
	): Promise<TestHttpResponse<InferStandardSchema<TOutSchema>>> {
		const body = await this.endpoint.parseInput((ctx as any).body, 'body');
		const query = await this.endpoint.parseInput((ctx as any).query, 'query');
		const params = await this.endpoint.parseInput(
			(ctx as any).params,
			'params',
		);
		// The request's headers, as the endpoint's `.headers()` reads them — a
		// refusal throws the 400 `RequestHeadersInvalid` a server answers with.
		const requestHeaders = this.endpoint.input?.headers
			? {
					headers: await parseRequestHeaders(
						this.endpoint.input.headers,
						ctx.headers,
					),
				}
			: {};

		// Lazy accessors - defer parsing until needed
		const header = createObjectHeaders(ctx.headers);
		const cookie = createCookieHeaderAccessor(ctx.headers.cookie);

		// Request context setup
		const startTime = Date.now();
		const requestId =
			(ctx as any).requestId ??
			ctx.headers['x-request-id'] ??
			crypto.randomUUID();

		let logger = requestLogger<TLogger>(this.endpoint, {
			requestId,
			host: ctx.headers.host,
		});

		// Get database from context for session extraction
		const rawDb = (ctx as any).database as TDatabase;

		// Wrap handler execution in request context
		const operation = `${this.endpoint.method} ${this.endpoint.route}`;
		const response = runWithRequestContext(
			{ logger, requestId, startTime, operation },
			async () => {
				const session = await this.endpoint.getSession({
					logger,
					services: ctx.services,
					header,
					cookie,
					...(rawDb !== undefined && { db: rawDb }),
				} as any);

				// A verified session identified the request: from here on its
				// logger is the one bound with who it is for.
				logger = (currentRequestContext()?.logger as TLogger) ?? logger;

				// Check authorization
				const access = await this.endpoint.authorizeRequest({
					header,
					cookie,
					services: ctx.services,
					logger,
					session,
					...(rawDb !== undefined && { db: rawDb }),
					body,
					query,
					params,
					...requestHeaders,
				} as any);

				if (access === false) {
					logger.warn('Forbidden access attempt');
					throw new ForbiddenError(
						'Forbidden access to the endpoint',
						'You do not have permission to access this resource.',
					);
				}

				// The endpoint's `.rateLimit()`, as it is enforced deployed: over
				// the limit, a 429 thrown with its `Retry-After` and
				// `X-RateLimit-*` headers.
				const rateLimitHeaders = this.endpoint.rateLimit
					? await enforceRateLimit(this.endpoint.rateLimit, {
							header,
							services: ctx.services,
							logger,
							session,
							path: this.endpoint.route,
							method: this.endpoint.method,
						})
					: {};

				// Create audit context if audit storage is provided
				// The auditorStorage instance is required when endpoint uses .auditor()
				const auditorStorage = (ctx as any).auditorStorage as TAuditStorage;
				let auditContext: AuditExecutionContext<TAuditAction> | undefined;

				if (auditorStorage) {
					// Extract actor if configured
					let actor: AuditActor = { id: 'system', type: 'system' };
					if (this.endpoint.actorExtractor) {
						try {
							actor = await this.endpoint.actorExtractor({
								services: ctx.services as any,
								session,
								header,
								cookie,
								logger,
							});
						} catch (error) {
							logger.error(
								error as Error,
								'Failed to extract actor for audits',
							);
						}
					}

					const { DefaultAuditor } = await loadAudit();
					const auditor = new DefaultAuditor<TAuditAction>({
						actor,
						storage: auditorStorage as AuditStorage,
						metadata: {
							endpoint: this.endpoint.route,
							method: this.endpoint.method,
						},
					});

					auditContext = { auditor, storage: auditorStorage as AuditStorage };
				}

				// Warn if declarative audits are configured but no audit storage
				const audits = this.endpoint.audits as MappedAudit<
					TAuditAction,
					TOutSchema
				>[];
				if (!auditContext && audits?.length) {
					logger.warn('No auditor storage service available');
				}

				// Execute handler with automatic audit transaction support
				const result = await executeWithAuditTransaction(
					auditContext,
					async (auditor) => {
						// Use audit transaction as db if available (when storage has same database)
						// For testing, the tester controls whether to use transactional auditing
						const trx = auditor?.getTransaction?.();
						const db = trx ?? rawDb;

						const responseBuilder = new ResponseBuilder();
						const response = await this.endpoint.handler(
							{
								body,
								query,
								params,
								...requestHeaders,
								session,
								access,
								services: ctx.services,
								logger,
								header,
								cookie,
								auditor,
								db,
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
						const output = redirect
							? (undefined as never)
							: declared
								? ((await parseDeclaredResponse(
										declared,
										data,
										metadata.headers,
									)) as never)
								: await this.endpoint.parseOutput(data);

						return { output, metadata, responseBuilder, redirect };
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

				const { output, metadata, redirect } = result;

				// A topic the test handed in as a service — a recorder — is published
				// to directly; any other is registered as it is deployed. A redirect
				// has no output to derive an event from, as when deployed.
				if (!redirect && !this.endpoint.isAlternateStatus(metadata.status)) {
					await publishConstructEvents(
						this.endpoint,
						output,
						this.serviceDiscovery,
						this.endpoint.logger,
						ctx.services as Record<string, unknown>,
					);
				}

				// Convert cookies to Set-Cookie headers
				const headers: Record<string, string | string[]> = {
					...rateLimitHeaders,
					...(metadata.headers || {}),
				};

				if (metadata.cookies && metadata.cookies.size > 0) {
					const setCookieValues: string[] = [];
					for (const [name, cookie] of metadata.cookies.entries()) {
						setCookieValues.push(
							serializeCookie(name, cookie.value, cookie.options),
						);
					}
					headers['set-cookie'] = setCookieValues;
				}

				// Return HTTP response format
				return {
					body: output,
					status: metadata.status ?? this.endpoint.status,
					headers,
				};
			},
		);
		return Promise.resolve(response).catch((error: unknown) => {
			if (isHttpError(error)) resolveEndpointError(error, this.endpoint);
			throw error;
		});
	}

	async request(
		ctx: TestRequestAdaptor<
			TInput,
			TServices,
			TAuditStorage,
			TAuditStorageServiceName,
			TDatabase,
			TDatabaseServiceName
		>,
	): Promise<InferStandardSchema<TOutSchema>> {
		const response = await this.fullRequest(ctx);
		return response.body;
	}
}

/**
 * Conditional audit storage requirement - required when TAuditStorage is configured
 */
type AuditStorageRequirement<
	TAuditStorage extends AuditStorage | undefined = undefined,
> = TAuditStorage extends undefined
	? {}
	: {
			/** Audit storage instance - required when endpoint uses .auditor() */
			auditorStorage: TAuditStorage;
		};

/**
 * Conditional database requirement - required when TDatabase is configured
 */
type DatabaseRequirement<TDatabase = undefined> = TDatabase extends undefined
	? {}
	: {
			/** Database instance - required when endpoint uses .database() */
			database: TDatabase;
		};

export type TestRequestAdaptor<
	TInput extends EndpointSchemas = {},
	TServices extends Service[] = [],
	TAuditStorage extends AuditStorage | undefined = undefined,
	_TAuditStorageServiceName extends string = string,
	TDatabase = undefined,
	_TDatabaseServiceName extends string = string,
> = {
	services: ServiceRecord<TServices>;
	/** The request's headers, raw — validated by the endpoint's `.headers()`. */
	headers: Record<string, string>;
} & InferComposableStandardSchema<Omit<TInput, 'headers'>> &
	AuditStorageRequirement<TAuditStorage> &
	DatabaseRequirement<TDatabase>;

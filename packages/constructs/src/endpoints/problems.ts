/**
 * The refusals an endpoint can answer, declared and documented, and the
 * RFC 9457 problem details a surface answers them with.
 *
 * An endpoint's document used to stop at its success response, so a client
 * generated from it knew nothing of the 409 a duplicate email gets or the 422
 * a malformed body gets. `.error(status, code, …)` names each refusal: its
 * status, a `code` that stays stable while the message is reworded, and the
 * shape of its `details`. The document carries each status under `responses`,
 * as `application/problem+json` referring to one shared `Problem` component,
 * with that status's codes as an enum.
 *
 * What goes on the wire is the surface's choice — `new RestApi('Api', {
 * errors: 'problem' })` — so a client written against today's body keeps
 * working until its API opts in.
 */

import type { EnvironmentParser } from '@geekmidas/envkit';
import { HttpError, isHttpError } from '@geekmidas/errors';
import {
	problemTypeBaseUrl,
	providedKeyFor,
	type SiteDeclaration,
} from '@geekmidas/manifest';
import {
	convertSchemaWithComponents,
	hasJsonSchema,
} from '@geekmidas/schema/conversion';
import type { ComponentCollector } from '@geekmidas/schema/openapi';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { OpenAPIV3_1 } from 'openapi-types';
import { edgeTo } from '../construct-interface';
import type { StaticSite } from '../site';
import {
	type AccessEndpoint,
	type AccessRefusal,
	accessRefusals,
} from './access';
import type { EndpointSurface } from './Endpoint';
import { RequestHeadersInvalid } from './headers';

/** The media type of an RFC 9457 problem details body. */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** The component every documented refusal refers to. */
export const PROBLEM_SCHEMA_ID = 'Problem';

/** The `code` of a request its body, query or params schema refused. */
export const VALIDATION_FAILED = 'VALIDATION_FAILED';

/**
 * How a surface answers a failed request.
 *
 * `'problem'` is RFC 9457 problem details, `application/problem+json`. Left
 * unset, a surface answers with the body it always has.
 */
export type ErrorFormat = 'problem';

/** How an API that opts into problem details writes its refusals. */
export interface ProblemOptions {
	/**
	 * Prefix for the problem's `type` URI. Include the trailing slash.
	 * A site directory resolves using that site's address on the current stage.
	 *
	 * @example
	 * ```ts
	 * api.problems({ typeBase: 'https://docs.example.com/errors/' });
	 * // A refusal with code "email_taken" carries:
	 * // { type: 'https://docs.example.com/errors/email_taken', code: 'email_taken' }
	 * ```
	 */
	typeBase?:
		| string
		| {
				site: StaticSite<string, SiteDeclaration['variant']>;
				path: string;
		  };
	/**
	 * Use a message and code in place of the RFC 9457 title and detail.
	 *
	 * @example
	 * ```ts
	 * api.problems({ fields: { message: 'message' } });
	 * // { type: 'about:blank', status: 409, code: 'email_taken',
	 * //   message: 'That email is registered.' }
	 * ```
	 */
	fields?: { message: 'message' };
	/**
	 * The 401 refusals a session callback may throw. A required session that
	 * returns no identity uses the first refusal.
	 *
	 * @example
	 * ```ts
	 * api.problems({ authentication: [{ code: 'signed_out', message: 'Sign in.' }] });
	 * // A request with no required session gets 401 with code "signed_out".
	 * ```
	 */
	authentication?: readonly AccessRefusal[];
	/**
	 * The 403 refusal for a missing grant or a custom rule that declines.
	 *
	 * @example
	 * ```ts
	 * api.problems({ authorization: { code: 'grant_missing', message: 'Request access.' } });
	 * // A missing grant yields 403 with code "grant_missing" and details.missing.
	 * ```
	 */
	authorization?: AccessRefusal;

	/**
	 * Status, code and issue format for input validation failures.
	 *
	 * @example
	 * ```ts
	 * api.problems({ validation: { status: 400, code: 'invalid_input', fields: true } });
	 * // { type: 'about:blank', title: 'Bad Request', status: 400,
	 * //   code: 'invalid_input', detail: 'Validation failed',
	 * //   fields: [{ path: ['email'], message: 'Invalid email address' }] }
	 * ```
	 */
	validation?: {
		/** HTTP status for invalid input. Defaults to 422. */
		status?: ErrorStatus;
		/** Problem code for invalid input. Defaults to `VALIDATION_FAILED`. */
		code?: string;
		/** Write validation issues in `fields` as field paths and messages. */
		fields?: boolean;
	};
}

/** The docs site's URL is a dependency of the whole surface. */
export function problemDocsEdge(options?: ProblemOptions) {
	const base = options?.typeBase;
	return typeof base === 'object' ? edgeTo(base.site) : undefined;
}

function typeBaseOf(
	options?: ProblemOptions,
	envParser?: EnvironmentParser<{}>,
): string | undefined {
	const base = options?.typeBase;
	if (typeof base !== 'object') return base;
	const key = providedKeyFor(base.site.id, 'site', 'url');
	const url = envParser
		?.create((get) => ({ url: get(key).string().optional() }))
		.parse().url;
	return url ? problemTypeBaseUrl(url, base.path) : undefined;
}

/** A status a request can be refused or failed with. */
export type ErrorStatus =
	| 400
	| 401
	| 402
	| 403
	| 404
	| 405
	| 406
	| 408
	| 409
	| 410
	| 411
	| 412
	| 413
	| 414
	| 415
	| 416
	| 417
	| 418
	| 421
	| 422
	| 423
	| 424
	| 425
	| 426
	| 428
	| 429
	| 431
	| 451
	| 500
	| 501
	| 502
	| 503
	| 504
	| 505
	| 507
	| 508
	| 511;

/** What `.error(status, code, options)` says beside the status and code. */
export interface EndpointErrorOptions {
	/** What the refusal means, for the document's response description. */
	description?: string;
	/** The message sent for this code and written into the OpenAPI document. */
	message?: string;
	/** The shape of the problem's `details`. */
	details?: StandardSchemaV1;
	/** Use this refusal in production when a thrown code is invalid for its status. */
	fallback?: true;
}

/** One refusal an endpoint can answer. */
export interface EndpointError extends EndpointErrorOptions {
	status: ErrorStatus;
	/** Stable across rewordings of the message; what a client matches on. */
	code: string;
}

/** An RFC 9457 problem details body, with the toolbox's `code` and `details`. */
export interface Problem<TCode extends string = string, TDetails = unknown> {
	/** `about:blank`: the status says what kind of problem it is. */
	type: string;
	/** The status's reason phrase — `Conflict`. */
	title: string;
	status: number;
	/** What went wrong with this request — the error's message. */
	detail: string;
	code?: TCode;
	details?: TDetails;
}

/** Thrown by `.error()` for a status that is not a 4xx or 5xx. */
export class ErrorStatusNotARefusal extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
	) {
		super(
			`.error(${status}, '${code}') declares a refusal, and a refusal is answered with a 4xx or 5xx status. Declare the success status with .status() instead.`,
		);
		this.name = 'ErrorStatusNotARefusal';
	}
}

/** One declared refusal, checked. */
export function endpointError(
	status: ErrorStatus,
	code: string,
	options: EndpointErrorOptions = {},
): EndpointError {
	if (!Number.isInteger(status) || status < 400 || status > 599) {
		throw new ErrorStatusNotARefusal(status, code);
	}
	return { status, code, ...options };
}

/**
 * The refusals an endpoint answers: its branch's, then its own. A code
 * declared twice under one status is the endpoint's.
 */
export function mergeEndpointErrors(
	...lists: ReadonlyArray<readonly EndpointError[] | undefined>
): EndpointError[] {
	const byKey = new Map<string, EndpointError>();
	for (const list of lists) {
		for (const error of list ?? []) {
			byKey.set(`${error.status} ${error.code}`, error);
		}
	}
	return [...byKey.values()];
}

/**
 * The surface a branch's `.error()` hands its endpoints: the same surface,
 * with one more refusal every endpoint built from the branch declares.
 */
export function withSurfaceError(
	surface: EndpointSurface,
	error: EndpointError,
): EndpointSurface {
	return {
		...surface,
		get problems() {
			return surface.problems;
		},
		refusals: mergeEndpointErrors(surface.refusals, [error]),
	};
}

/** Whether an endpoint's surface answers failures as problem details. */
export function answersProblems(endpoint: {
	surface?: EndpointSurface;
}): boolean {
	return endpoint.surface?.errors === 'problem' || !!endpoint.surface?.problems;
}

interface ProblemField {
	path: (string | number)[];
	message: string;
}

interface MessageProblem extends Pick<Problem, 'type' | 'status' | 'details'> {
	code: string;
	message: string;
	fields?: ProblemField[];
}

interface EndpointRefusals extends AccessEndpoint {
	surface?: EndpointSurface;
	errors?: readonly EndpointError[];
	input?: unknown;
}

interface RefusalEndpoint extends EndpointRefusals {
	method: string;
	route: string;
}

function declaredEndpointErrors(endpoint: EndpointRefusals) {
	return mergeEndpointErrors(
		accessRefusals(endpoint),
		endpoint.surface?.refusals,
		endpoint.errors,
	);
}

/** A code thrown for a status the endpoint does not declare it under. */
export class UndeclaredEndpointError extends Error {
	readonly isUndeclaredEndpointError = true;

	constructor(
		readonly method: string,
		readonly route: string,
		readonly status: number,
		readonly code: string,
		readonly declaredStatuses: readonly number[],
		cause: HttpError,
	) {
		const mismatch = declaredStatuses.length
			? ` It declares that code for ${declaredStatuses.join(', ')}.`
			: ' It does not declare that code.';
		super(
			`${method} ${route} threw refusal '${code}' with status ${status}.${mismatch} Declare it with .error(${status}, '${code}', { message }) or use a code declared for this status.`,
			{ cause },
		);
		this.name = 'UndeclaredEndpointError';
	}
}

/** Recognizes the diagnostic when the endpoint and test use different bundles. */
export function isUndeclaredEndpointError(
	error: unknown,
): error is UndeclaredEndpointError {
	return (
		error instanceof Error &&
		'isUndeclaredEndpointError' in error &&
		error.isUndeclaredEndpointError === true
	);
}

/** Resolve a problem surface's branch and endpoint declarations once for either adaptor. */
export function resolveEndpointError(
	error: HttpError,
	endpoint: RefusalEndpoint,
): Pick<HttpError, 'code' | 'details' | 'message'> {
	if (!answersProblems(endpoint) || error instanceof InputValidationFailure)
		return error;
	const { code, statusCode: status, refusalSource } = error;
	const mode = process.env.NODE_ENV;
	if (code === undefined) {
		if (
			mode === 'development' &&
			refusalSource === 'message' &&
			endpoint.surface?.problems
		) {
			process.emitWarning(
				`${endpoint.method} ${endpoint.route} threw ${error.name} with a message. Declare its code with .error(${status}, code, { message }) and throw it with { code, details }.`,
				'UndeclaredEndpointMessage',
			);
		}
		return error;
	}
	const refusals = declaredEndpointErrors(endpoint);
	const declared = refusals.find(
		(refusal) => refusal.status === status && refusal.code === code,
	);
	if (declared) {
		return {
			code,
			message: declared.message ?? error.message,
			details: error.details,
		};
	}
	if (mode === 'development' || mode === 'test') {
		throw new UndeclaredEndpointError(
			endpoint.method,
			endpoint.route,
			status,
			code,
			refusals
				.filter((refusal) => refusal.code === code)
				.map((refusal) => refusal.status),
			error,
		);
	}
	const fallback = refusals.findLast(
		(refusal) => refusal.status === status && refusal.fallback,
	);
	return {
		code: fallback?.code,
		message: fallback?.message ?? error.statusMessage,
	};
}

export interface ProblemRenderOptions {
	isDev: boolean;
	endpoint?: RefusalEndpoint;
	problems?: ProblemOptions;
	envParser?: EnvironmentParser<{}>;
}

/**
 * The problem details for `error`.
 *
 * A server failure's `details` are what it wrapped — a variable it could not
 * read, a query that failed — so they reach the response only under
 * `gkm dev`, as with the default body; a 4xx's details are the client's.
 */
export function problemOf(error: HttpError, options: ProblemRenderOptions) {
	const { problems } = options;
	const internal = error.statusCode >= 500 && !options.isDev;
	const compact = problems?.fields?.message === 'message';
	const resolved = options.endpoint
		? resolveEndpointError(error, options.endpoint)
		: error;
	const code =
		resolved.code ?? (compact ? String(error.statusCode) : undefined);
	const base = code ? typeBaseOf(problems, options.envParser) : undefined;
	const type = base ? base + code : 'about:blank';
	const fields =
		problems?.validation?.fields && error instanceof InputValidationFailure;
	const details = !internal && !fields ? resolved.details : undefined;
	const extra = {
		...(details !== undefined ? { details } : {}),
		...(fields && !internal
			? {
					fields: error.issues.map(({ path, message }) => ({
						path: (path ?? []).map((segment) => {
							const key = typeof segment === 'object' ? segment.key : segment;
							return typeof key === 'number' ? key : String(key);
						}),
						message,
					})),
				}
			: {}),
	};
	if (compact) {
		return {
			type,
			status: error.statusCode,
			code: code!,
			message: resolved.message,
			...extra,
		} satisfies MessageProblem;
	}
	return {
		type,
		title: error.statusMessage,
		status: error.statusCode,
		detail: resolved.message,
		...(code !== undefined ? { code } : {}),
		...extra,
	} satisfies Problem;
}

function validationRefusal(options?: ProblemOptions): EndpointError {
	return {
		status: options?.validation?.status ?? 422,
		code: options?.validation?.code ?? VALIDATION_FAILED,
		description: 'The request did not match its schema.',
	};
}

class InputValidationFailure extends HttpError {
	constructor(
		readonly issues: readonly StandardSchemaV1.Issue[],
		options?: ProblemOptions,
	) {
		const { status, code } = validationRefusal(options);
		super(status, 'Validation failed', { code, details: issues });
	}
}

/** A request its input schemas refused, in the surface's problem format. */
export function validationFailed(
	issues: readonly StandardSchemaV1.Issue[],
	options?: ProblemOptions,
): HttpError {
	return new InputValidationFailure(issues, options);
}

/**
 * What an input schema's refusal is on a problem surface: the issues — bare,
 * or wrapped in the `UnprocessableEntityError` parsing throws — as a
 * `VALIDATION_FAILED` 422. Anything else is returned as it was.
 */
export function asValidationFailed(
	error: unknown,
	options?: ProblemOptions,
): unknown {
	if (Array.isArray(error)) return validationFailed(error, options);
	if (options && error instanceof RequestHeadersInvalid) {
		return validationFailed(error.issues, options);
	}
	if (
		isHttpError(error) &&
		error.statusCode === 422 &&
		error.code === undefined &&
		Array.isArray(error.details?.validationErrors)
	) {
		return validationFailed(error.details.validationErrors, options);
	}
	return error;
}

/** The problem response an API Gateway Lambda answers `error` with. */
export function lambdaProblem(
	error: HttpError,
	problems?: ProblemOptions,
	envParser?: EnvironmentParser<{}>,
	endpoint?: RefusalEndpoint,
): {
	statusCode: number;
	headers: Record<string, string>;
	body: string;
} {
	return {
		statusCode: error.statusCode,
		headers: {
			...(error.headers ?? {}),
			'Content-Type': PROBLEM_CONTENT_TYPE,
		},
		body: JSON.stringify(
			problemOf(error, {
				isDev: process.env.NODE_ENV === 'development',
				endpoint,
				problems,
				envParser,
			}),
		),
	};
}

/** The `Problem` component: RFC 9457's members, and `code` and `details`. */
export const PROBLEM_SCHEMA: OpenAPIV3_1.SchemaObject = {
	type: 'object',
	description: 'An RFC 9457 problem details object.',
	properties: {
		type: {
			type: 'string',
			description: 'A URI reference that identifies the problem type.',
			default: 'about:blank',
		},
		title: {
			type: 'string',
			description: "The status's reason phrase.",
		},
		status: { type: 'integer', description: 'The HTTP status code.' },
		detail: {
			type: 'string',
			description: 'What went wrong with this request.',
		},
		instance: { type: 'string' },
		code: {
			type: 'string',
			description: 'A stable code for the refusal, to match on.',
		},
		details: {},
	},
	required: ['type', 'title', 'status', 'detail'],
};

const VALIDATION_DETAILS: OpenAPIV3_1.SchemaObject = {
	type: 'array',
	items: {
		type: 'object',
		properties: {
			message: { type: 'string' },
			path: { type: 'array', items: {} },
		},
		required: ['message'],
	},
};

const VALIDATION_FIELDS: OpenAPIV3_1.SchemaObject = {
	type: 'array',
	items: {
		type: 'object',
		properties: {
			message: { type: 'string' },
			path: { type: 'array', items: { type: ['string', 'number'] } },
		},
		required: ['message', 'path'],
	},
};

export function problemSchema(
	options?: ProblemOptions,
	envParser?: EnvironmentParser<{}>,
): OpenAPIV3_1.SchemaObject {
	if (!options) return PROBLEM_SCHEMA;
	const properties = { ...PROBLEM_SCHEMA.properties };
	const required = [...PROBLEM_SCHEMA.required!];
	const base = typeBaseOf(options, envParser);
	if (base) {
		properties.type = {
			type: 'string',
			description: `The refusal's documentation URI under ${base}.`,
		};
	}
	if (options.fields?.message === 'message') {
		delete properties.title;
		delete properties.detail;
		properties.message = PROBLEM_SCHEMA.properties!.detail!;
		required.splice(0, required.length, 'type', 'status', 'code', 'message');
	}
	if (options.validation?.fields) properties.fields = VALIDATION_FIELDS;
	return { ...PROBLEM_SCHEMA, properties, required };
}

/** The properties specific to the refusals documented under one status. */
export async function problemResponseSchema(
	errors: readonly EndpointError[],
	options?: ProblemOptions,
	collector?: ComponentCollector,
): Promise<OpenAPIV3_1.SchemaObject> {
	const validation = validationRefusal(options);
	const messageKey =
		options?.fields?.message === 'message' ? 'message' : 'detail';
	const variants: OpenAPIV3_1.SchemaObject[] = [];
	for (const error of errors) {
		const validates =
			error.status === validation.status && error.code === validation.code;
		const fields = validates && options?.validation?.fields;
		const details = fields
			? undefined
			: error.details
				? hasJsonSchema(error.details)
					? await convertSchemaWithComponents(error.details, collector)
					: {}
				: validates
					? VALIDATION_DETAILS
					: undefined;
		variants.push({
			type: 'object',
			properties: {
				code: { type: 'string', enum: [error.code] },
				...(error.message !== undefined
					? { [messageKey]: { type: 'string', const: error.message } }
					: {}),
				...(details ? { details } : {}),
				...(fields ? { fields: VALIDATION_FIELDS } : {}),
			},
			required: fields && error.status < 500 ? ['code', 'fields'] : ['code'],
		});
	}
	if (variants.length === 1) return variants[0]!;
	return {
		type: 'object',
		properties: {
			code: { type: 'string', enum: errors.map((error) => error.code) },
		},
		required: ['code'],
		oneOf: variants,
	};
}

/** A status's reason phrase, as `HttpError` gives it. */
function reasonPhrase(status: number): string {
	return new HttpError(status).statusMessage;
}

/**
 * The refusals an endpoint documents: each it declared, and on a problem
 * surface, the 422 its input schemas answer with.
 */
export function documentedErrors(endpoint: EndpointRefusals): EndpointError[] {
	const declared = declaredEndpointErrors(endpoint);
	const input = endpoint.input as Record<string, unknown> | undefined;
	const options = endpoint.surface?.problems;
	const validates = !!(
		input?.body ||
		input?.query ||
		input?.params ||
		(options && input?.headers)
	);
	if (!answersProblems(endpoint) || !validates) return declared;
	const validation = validationRefusal(options);
	if (
		declared.some(
			(e) => e.status === validation.status && e.code === validation.code,
		)
	) {
		return declared;
	}
	return [validation, ...declared];
}

/** Declared refusals, grouped by status in ascending order. */
export function errorsByStatus(
	errors: readonly EndpointError[],
): Array<[ErrorStatus, EndpointError[]]> {
	const groups = new Map<ErrorStatus, EndpointError[]>();
	for (const error of errors) {
		groups.set(error.status, [...(groups.get(error.status) ?? []), error]);
	}
	return [...groups.entries()].sort(([a], [b]) => a - b);
}

/**
 * Adds an endpoint's refusals to its operation's `responses`.
 *
 * On a problem surface each status is `application/problem+json`, referring
 * to the shared `Problem` and narrowing its `code` to the codes declared for
 * that status. A surface that answers with the default body documents the
 * statuses and what they mean, and claims no body it does not send.
 */
export async function addErrorResponses(
	operation: OpenAPIV3_1.OperationObject,
	endpoint: EndpointRefusals,
	collector?: ComponentCollector,
	envParser?: EnvironmentParser<{}>,
): Promise<void> {
	const errors = documentedErrors(endpoint);
	if (errors.length === 0) return;

	const problems = answersProblems(endpoint);
	const options = endpoint.surface?.problems;
	const schema = problemSchema(options, envParser);
	// A combined document can include surfaces with different contracts.
	let schemaId = PROBLEM_SCHEMA_ID;
	if (collector && problems) {
		const signature = JSON.stringify(schema);
		const existing = collector.schemas[schemaId];
		if (existing && JSON.stringify(existing) !== signature) {
			schemaId = `${endpoint.surface!.id}${PROBLEM_SCHEMA_ID}`;
		}
		collector.addSchema(schemaId, schema);
	}
	const problem = collector ? collector.getReference(schemaId) : schema;

	operation.responses ??= {};
	for (const [status, group] of errorsByStatus(errors)) {
		const description =
			group
				.map((e) => e.description ?? e.message)
				.filter(Boolean)
				.join(' ') || reasonPhrase(status);
		const response: OpenAPIV3_1.ResponseObject = { description };

		if (problems) {
			const narrowed = await problemResponseSchema(group, options, collector);
			response.content = {
				[PROBLEM_CONTENT_TYPE]: { schema: { allOf: [problem, narrowed] } },
			};
		}

		operation.responses[String(status)] = response;
	}
}

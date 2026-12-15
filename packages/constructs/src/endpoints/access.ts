import type { HttpError } from '@geekmidas/errors';
import { ForbiddenError, UnauthorizedError } from '@geekmidas/errors';
import type {
	StandardJSONSchemaV1,
	StandardSchemaV1,
} from '@standard-schema/spec';
import type { EndpointError, ProblemOptions } from './problems';

/** A resource identifier interpreted by the application's access check. */
export interface AccessResource {
	type: string;
	id: string;
}

/** The names satisfied by a named authorization check. */
export interface AccessGrant {
	granted: readonly string[];
	on?: AccessResource;
}

export interface AccessRefusal {
	code: string;
	message: string;
	details?: StandardSchemaV1;
}

type Awaitable<T> = T | Promise<T>;

/** A request's grants, or a check for each required name on a particular resource. */
export type AccessCheck<TContext, TName extends string> =
	| ((context: TContext) => Awaitable<readonly TName[]>)
	| {
			may: (
				context: TContext,
				name: TName,
				on: AccessResource | undefined,
			) => Awaitable<boolean>;
	  };

interface AnyOf<TName extends string> {
	readonly names: readonly TName[];
}

/**
 * Require at least one of the given names.
 *
 * @example
 * `router.get('/reports').authorize(anyOf('reports.read', 'support'))`
 * returns the surface's 403 with both names in `details.missing` when the
 * caller has neither.
 */
export function anyOf<const TNames extends readonly [string, ...string[]]>(
	...names: TNames
): AnyOf<TNames[number]> {
	return { names };
}

export type NamedAuthorizationArgs<TName extends string, TContext> =
	| [name: TName, ...others: TName[]]
	| [alternatives: AnyOf<TName>]
	| [
			name: TName,
			options: { on: (context: TContext) => Awaitable<AccessResource> },
	  ];

export interface NamedAuthorization {
	names: readonly string[];
	match: 'all' | 'any';
	on?: (context: unknown) => Awaitable<AccessResource>;
}

export interface AccessPolicy {
	catalogue: ReadonlySet<string>;
	check: AccessCheck<unknown, string>;
}

export class AccessNeedsSession extends Error {
	constructor(readonly surface: string) {
		super(
			`Call .session() on '${surface}' before declaring its .access() check.`,
		);
		this.name = 'AccessNeedsSession';
	}
}

export class NamedAuthorizationNeedsAccess extends Error {
	constructor(readonly names: readonly string[]) {
		super(
			`Declare .access() before requiring access names: ${names.join(', ')}.`,
		);
		this.name = 'NamedAuthorizationNeedsAccess';
	}
}

export class UnknownAccessName extends Error {
	constructor(readonly accessName: string) {
		super(
			`Access name '${accessName}' is missing from the branch's .access() catalogue.`,
		);
		this.name = 'UnknownAccessName';
	}
}

export function assertAccessNames(
	policy: AccessPolicy,
	names: readonly string[],
): void {
	const unknown = names.find((name) => !policy.catalogue.has(name));
	if (unknown !== undefined) throw new UnknownAccessName(unknown);
}

export function namedAuthorization<TName extends string, TContext>(
	policy: AccessPolicy | undefined,
	requirement: NamedAuthorizationArgs<TName, TContext>,
): NamedAuthorization {
	const [first, ...rest] = requirement;
	let named: NamedAuthorization;
	if (typeof first === 'string') {
		const second = rest[0];
		named =
			typeof second === 'object'
				? {
						names: [first],
						match: 'all',
						on: (context) => second.on(context as TContext),
					}
				: { names: [...new Set([first, ...(rest as TName[])])], match: 'all' };
	} else {
		named = { names: [...new Set(first.names)], match: 'any' };
	}
	if (!policy) throw new NamedAuthorizationNeedsAccess(named.names);
	assertAccessNames(policy, named.names);
	return named;
}

export async function authorizeNamedAccess(
	context: unknown,
	policy: AccessPolicy,
	requirement: NamedAuthorization,
	options?: ProblemOptions,
): Promise<AccessGrant> {
	const on = await requirement.on?.(context);
	const { names } = requirement;
	const { check } = policy;
	const allowed =
		typeof check === 'function'
			? new Set(await check(context))
			: new Set<string>();
	if (typeof check !== 'function') {
		const decisions = await Promise.all(
			names.map((name) => check.may(context, name, on)),
		);
		for (const [index, name] of names.entries()) {
			if (decisions[index]) allowed.add(name);
		}
	}
	const missing = names.filter((name) => !allowed.has(name));
	if (
		requirement.match === 'all'
			? missing.length
			: missing.length === names.length
	) {
		throw accessDenied(options, { missing, ...(on ? { on } : {}) });
	}
	return {
		granted: names.filter((name) => allowed.has(name)),
		...(on ? { on } : {}),
	};
}

const authenticationDefault: AccessRefusal = {
	code: 'UNAUTHENTICATED',
	message: 'Authentication required.',
};
const authorizationDefault: AccessRefusal = {
	code: 'FORBIDDEN',
	message: 'You do not have permission to access this resource.',
};

export function authenticationRequired(options?: ProblemOptions): HttpError {
	const refusal = options?.authentication?.[0] ?? authenticationDefault;
	return new UnauthorizedError({ code: refusal.code });
}

export function accessDenied(
	options?: ProblemOptions,
	details?: unknown,
	cause?: HttpError,
): HttpError {
	const refusal = options?.authorization ?? authorizationDefault;
	return new ForbiddenError({
		code: refusal.code,
		details,
		headers: cause?.headers,
		cause,
	});
}

const accessDetailsSchema = () => ({
	type: 'object',
	properties: {
		missing: { type: 'array', items: { type: 'string' } },
		on: {
			type: 'object',
			properties: { type: { type: 'string' }, id: { type: 'string' } },
			required: ['type', 'id'],
		},
	},
});

const accessDetails: StandardSchemaV1 & StandardJSONSchemaV1 = {
	'~standard': {
		version: 1,
		vendor: 'geekmidas',
		validate: (value) => ({ value }),
		jsonSchema: { input: accessDetailsSchema, output: accessDetailsSchema },
	},
};

export interface AccessEndpoint {
	surface?: { problems?: ProblemOptions };
	hasSession?: boolean;
	hasAuthorization?: boolean;
	namedAuthorization?: NamedAuthorization;
}

export function accessRefusals(endpoint: AccessEndpoint): EndpointError[] {
	const problems = endpoint.surface?.problems;
	const authentication = problems?.authentication?.length
		? problems.authentication
		: [authenticationDefault];
	const authorization = problems?.authorization ?? authorizationDefault;
	return [
		...(endpoint.hasSession
			? authentication.map((refusal) => ({ status: 401 as const, ...refusal }))
			: []),
		...(endpoint.hasAuthorization && (problems || endpoint.namedAuthorization)
			? [
					{
						status: 403 as const,
						...authorization,
						details:
							authorization.details ??
							(endpoint.namedAuthorization ? accessDetails : undefined),
					},
				]
			: []),
	];
}

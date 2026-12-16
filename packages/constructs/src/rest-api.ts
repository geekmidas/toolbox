/**
 * `RestApi` — the application's own HTTP surface, declared.
 *
 * Everything an app serves already existed; what did not exist was a *node* for
 * it. Without one, three things that are properties of the graph had to be
 * written down somewhere else: which origins the API accepts, which origins the
 * auth server trusts, and which URL a frontend is built against. All three were
 * being derived by walking the workspace config for ports — a second mechanism,
 * running beside the graph and answering the same question worse, since it can
 * only ever describe what this repo happens to run.
 *
 * With the surface declared, all three become one edge read backwards: a
 * consumer depends on the API, and *that* is the CORS entry, the trusted origin,
 * and the build-time URL. Nothing enumerates its own callers.
 *
 * ```ts
 * export const api = new RestApi('Api', {
 *   authorizers: ['session'],
 *   defaultAuthorizer: 'session',
 * });
 * ```
 */

import type { EnvironmentParser } from '@geekmidas/envkit';
import type { Logger } from '@geekmidas/logger';
import { DEFAULT_LOGGER } from '@geekmidas/logger/console';
import type { Environment, Reader } from '@geekmidas/manifest';
import {
	assertHostLabels,
	type ConstructName,
	canonicalId,
	type Declaration,
	providedKeyFor,
	serviceKey,
} from '@geekmidas/manifest';
import { serverHalfOf } from './construct-interface';
import { environmentValues } from './environment';

/** Thrown at construction for an alias or redirect that cannot be a host label. */
export { InvalidHostLabel } from '@geekmidas/manifest';

import type { Service } from '@geekmidas/services';
import type { Telescope } from '@geekmidas/telescope';
import {
	type Authenticator,
	type Construct,
	type Declarable,
	edgeTo,
	publicUrl,
} from './construct-interface';

export type { Authenticator } from './construct-interface';

import {
	type BuiltInSecuritySchemeId,
	getSecurityScheme,
	type SecurityScheme,
} from './endpoints/Authorizer';

export {
	oauth2AuthorizationCode,
	oauth2ClientCredentials,
	type SecurityScheme,
} from './endpoints/Authorizer';

import { EndpointFactory } from './endpoints/EndpointFactory';
import {
	type ErrorFormat,
	type ProblemOptions,
	problemDocsEdge,
} from './endpoints/problems';

/** A header many endpoints read or send, declared once — see `.headers()`. */
export { defineHeader } from './endpoints/headers';

import { envParserFor } from './endpoints/surfaceEnv';
import { type OwnedWebhooks, ownWebhooks } from './endpoints/webhooks';
import type { Telemetry } from './telemetry';
import type { TopicEvents } from './topic/Topic';
import { Webhooks, type WebhooksOptions } from './webhooks/Webhooks';

/** The factory a surface builds its endpoints from. */
type Endpoints = EndpointFactory<[], '', Logger>;

export interface RestApiConfig<
	// `readonly []` rather than `readonly string[]`: a surface that declares no
	// authorizers of its own should narrow `defaultAuthorizer` to the built-ins
	// and `'none'`, not widen it back to any string.
	TAuthorizers extends readonly string[] = readonly [],
> {
	/**
	 * The app that serves this surface, relative to the workspace root —
	 * `'apps/api'`, or `'.'` in a single-app project.
	 *
	 * Required. It was inferred from the id (`apps/<kebab-id>`, or the root
	 * when no such directory existed), which meant a surface's home was
	 * whatever happened to be on disk. It is where the app's `package.json`
	 * and base `tsconfig.json` are, and which build serves this surface. It
	 * does not change discovery: constructs still load from the workspace's
	 * `constructs` glob.
	 */
	path: string;
	/**
	 * The label it answers on under a stage's domain — `api` for
	 * `api.myapp.com`, from `domains` — and under the project locally,
	 * `api.myapp.localhost`. Absent, its id kebab-cased.
	 */
	subdomain?: string;
	/**
	 * More labels it answers on under the stage's domain, exactly as on its
	 * own — `['rest']` serves `rest.myapp.com` beside `api.myapp.com`. Its own
	 * label stays canonical: `<ID>_URL`, clients and OpenAPI are built on it.
	 */
	aliases?: readonly string[];
	/**
	 * CORS tunables. The *origins* are never here — they are read off the
	 * constructs that declared an edge to this surface, which is the whole point
	 * of declaring one. These are the parts a graph cannot answer.
	 */
	cors?: {
		maxAge?: number;
		credentials?: boolean;
		allowHeaders?: readonly string[];
		exposeHeaders?: readonly string[];
	};
	/**
	 * The authorizer names this surface exposes. Names only — what verifies a
	 * request legitimately differs between local and deployed, so the mechanism
	 * belongs to the target and never to portable code.
	 */
	authorizers?: TAuthorizers;
	/**
	 * The OpenAPI security schemes behind names in `authorizers` that are not
	 * built in — an OAuth 2 scheme with its flows and scopes, a session
	 * cookie. Documentation only, like the built-ins:
	 *
	 * ```ts
	 * securitySchemes: {
	 *   partners: oauth2ClientCredentials({ tokenUrl, scopes }),
	 *   session: { type: 'apiKey', in: 'cookie', name: 'session' },
	 * },
	 * authorizers: ['session', 'partners'],
	 * ```
	 */
	securitySchemes?: Record<string, SecurityScheme>;
	/**
	 * The authorizer applied to an endpoint that names none.
	 *
	 * Required, and `'none'` is a valid answer that has to be typed out. The
	 * alternative is an API that ships open because a field was left off, which
	 * is the one default worth refusing to have.
	 *
	 * It was called `default`, which said what it was to the type and nothing
	 * to the reader: next to `authorizers: ['iam']`, a bare `default: 'none'`
	 * could be defaulting the runtime or the target. The manifest has always
	 * called it `defaultAuthorizer` and the factory `defaultAuthorizerName`;
	 * this is the same fact under the same name.
	 *
	 * Typed from `authorizers`, so it can only name one this surface exposes —
	 * plus a built-in scheme, and `'none'`. It was a bare `string`, which let
	 * `defaultAuthorizer: 'jwtt'` compile and every endpoint on the surface
	 * default to an authorizer that does not exist.
	 */
	defaultAuthorizer: TAuthorizers[number] | BuiltInSecuritySchemeId | 'none';
	/**
	 * The logger every endpoint on this surface runs with.
	 *
	 * The actual logger, not a path to one. It used to be named in config as
	 * `logger: './config/logger'`, because the build wrote an import into each
	 * generated handler and a generator can print a specifier but not an object.
	 * Endpoints built from the surface carry it, so there is nothing to print
	 * and nothing to keep in step with a moved file.
	 */
	logger?: Logger;
	/**
	 * The environment parser every endpoint on this surface runs with.
	 *
	 * Same reason as `logger`, and the same field it replaces —
	 * `envParser: './config/env#envParser'`, a module path with an export name
	 * appended, parsed by us, checked by nothing.
	 */
	envParser?: EnvironmentParser<{}>;
	/**
	 * The Telescope instance this surface's entry mounts.
	 *
	 * The actual instance, for the reason `logger` is: it used to be named as
	 * `telescope: './config/telescope#telescope'`, a module path the build
	 * printed an import for. The entry already imports the surface.
	 */
	telescope?: Telescope;
	/**
	 * What this surface's process emits — the `Telemetry` construct, passed
	 * like the logger: a fact about the process, not a grant to a route.
	 *
	 * An edge to the node, so the deploy hands this process the `OTEL_*` keys
	 * its stage resolves, and the build fails without the OpenTelemetry
	 * packages. Where the telemetry goes is never here: it is the deploy's,
	 * per stage.
	 */
	telemetry?: Telemetry;
	/**
	 * Who to contact about this API — its OpenAPI document's `info.contact`,
	 * and the generated client's `apiInfo`.
	 */
	contact?: { name?: string; url?: string; email?: string };
	/**
	 * The licence this API is offered under — `info.license`. An SPDX
	 * `identifier`, or a `url` to the text.
	 */
	license?: { name: string; identifier?: string; url?: string };
	/**
	 * How a failed request is answered. `'problem'` is RFC 9457 problem
	 * details — `application/problem+json`, `{ type, title, status, detail,
	 * code, details }` — which the OpenAPI document describes for each refusal
	 * an endpoint declares with `.error()`. Unset, the body it always was, so
	 * an existing client keeps working until its API opts in.
	 */
	errors?: ErrorFormat;
	/**
	 * Opt into problem details with a custom shape.
	 * @deprecated Declare the shape with `api.problems(options)`.
	 */
	problems?: ProblemOptions;
}

/** A surface already has a problem-details declaration. */
export class SurfaceProblemsDeclaredTwice extends Error {
	constructor(
		readonly surface: string,
		readonly first: string,
		readonly second: string,
	) {
		super(
			`Surface '${surface}' declares problem details twice. First at ${first}, then at ${second}. Keep one .problems() declaration on the surface.`,
		);
		this.name = 'SurfaceProblemsDeclaredTwice';
	}
}

interface ProblemDeclaration {
	options: ProblemOptions;
	location: string;
}

/** The call to the constructor or to .problems(), at the declaration site. */
function problemLocation(stack: string | undefined): string {
	return (
		stack?.split('\n')[2]?.trim().replace(/^at /, '') ?? 'an unknown location'
	);
}

/**
 * What is *not* here, and why.
 *
 * `dependsOn`, `database`, `auditor` and `.event(topic, …)` all inject a capability
 * into a handler. Putting one on the surface hands it to every route the
 * surface serves — a health check gets the database because a report needed it
 * — which is the thing least privilege forbids. They belong to the endpoint, or to a branch —
 * `api.database(db)` — for a group of endpoints that genuinely share them. A
 * branch is a new factory; the surface config stays free of grants.
 *
 * `auth` is not here either: `.auth(construct)` already declares it, and a
 * second way to say the same thing is the duplication this whole model removes.
 *
 * What is left is what the *process* is rather than what a route may reach.
 */

export class RestApi<
	TName extends string = string,
	const TAuthorizers extends readonly string[] = readonly [],
> implements Declarable<TName>, Construct<TName, string>
{
	readonly id: TName;

	/**
	 * Its public address, `https://api.example.com` — what a worker or another
	 * surface's endpoint that `.dependsOn([api])` reads to build a link or a
	 * callback URL. The same `<ID>_URL` on every command and stage.
	 */
	readonly service: Service<Uncapitalize<TName>, string>;

	/**
	 * Declared once and read by both `declare()` and anything that consumes this
	 * surface, so what the target publishes and what a consumer reads cannot
	 * drift.
	 */
	readonly keys: {
		url: string;
		trustedOrigins: string;
		cookieDomain: string;
	};

	/**
	 * The logger every endpoint on this surface runs with.
	 *
	 * Always defined — the surface's own if it was given one, the console
	 * logger otherwise — so nothing downstream has to decide what to do about a
	 * missing one. The generated entry reads it from here.
	 */
	readonly logger: Logger;

	/**
	 * The environment parser every endpoint on this surface runs with.
	 *
	 * Always defined, and normally the default: `process.env` merged with the
	 * credentials `gkm dev`/`gkm exec` injected. That is what every
	 * application's own `config/env.ts` was — boilerplate identical in every
	 * project, and mandatory, which is a poor combination.
	 */
	readonly envParser: EnvironmentParser<{}>;

	/** The Telescope instance, when this surface was given one. */
	readonly telescope?: Telescope;

	/** What this surface's process emits, when it was given a `Telemetry`. */
	readonly telemetry?: Telemetry;

	constructor(
		id: ConstructName<TName>,
		private readonly config: RestApiConfig<TAuthorizers>,
		/** Internal: how `.auth()` carries the authenticator into its copy. */
		private readonly authenticator?: Authenticator,
		/** Internal: how `.auth()` keeps the webhooks its copy owns. */
		webhooks: OwnedWebhooks[] = [],
	) {
		const canonical = canonicalId(id as string);
		this.#webhooks = webhooks;

		this.id = canonical as TName;
		if (config.problems) {
			this.#problem.declaration = {
				options: config.problems,
				location: problemLocation(new Error().stack),
			};
		}
		assertHostLabels({
			id: canonical,
			...(config.subdomain ? { subdomain: config.subdomain } : {}),
			...(config.aliases ? { aliases: config.aliases } : {}),
		});

		this.keys = {
			url: providedKeyFor(canonical, 'rest-api', 'url'),
			trustedOrigins: providedKeyFor(canonical, 'rest-api', 'trustedOrigins'),
			cookieDomain: providedKeyFor(canonical, 'rest-api', 'cookieDomain'),
		};
		// A field, not a getter: consumers cache services by object identity.
		const url = this.keys.url;
		this.service = {
			serviceName: serviceKey(canonical) as Uncapitalize<TName>,
			register: (options) => publicUrl(options, url),
		};

		this.logger = config.logger ?? DEFAULT_LOGGER;
		this.telescope = config.telescope;
		this.telemetry = config.telemetry;
		this.envParser = envParserFor(
			config.envParser
				? { id: canonical, envParser: config.envParser }
				: undefined,
		);

		const api = this;
		this.#endpoints = new EndpointFactory({
			defaultLogger: this.logger,
			...(config.securitySchemes
				? { customSecuritySchemes: config.securitySchemes }
				: {}),
			...(config.authorizers
				? {
						// With the scheme a built-in name stands for, as the factory's own
						// `.authorizers()` resolves it. Bare names reached the OpenAPI
						// document with no scheme, so a guarded endpoint read as public.
						availableAuthorizers: config.authorizers.map((name) => {
							const securityScheme = getSecurityScheme(
								name,
								config.securitySchemes,
							);
							return securityScheme ? { name, securityScheme } : { name };
						}),
					}
				: {}),
			// `'none'` reaches the factory as no default at all, which is what
			// public means to an endpoint that names no authorizer.
			...(config.defaultAuthorizer && config.defaultAuthorizer !== 'none'
				? { defaultAuthorizerName: config.defaultAuthorizer }
				: {}),
			surface: {
				id: this.id,
				envParser: this.envParser,
				...(config.subdomain ? { subdomain: config.subdomain } : {}),
				...(config.contact ? { contact: config.contact } : {}),
				...(config.license ? { license: config.license } : {}),
				...(authenticator ? { auth: authenticator } : {}),
				webhooks: this.#webhooks,
				...(config.errors ? { errors: config.errors } : {}),
				get problems() {
					return api.#problem.declaration?.options;
				},
			},
		});

		const endpoints = this.#endpoints;
		this.get = endpoints.get.bind(endpoints);
		this.post = endpoints.post.bind(endpoints);
		this.put = endpoints.put.bind(endpoints);
		this.patch = endpoints.patch.bind(endpoints);
		this.delete = endpoints.delete.bind(endpoints);
		this.options = endpoints.options.bind(endpoints);
		this.database = endpoints.database.bind(endpoints);
		this.session = endpoints.session.bind(endpoints);
		this.auditor = endpoints.auditor.bind(endpoints);
		this.actor = endpoints.actor.bind(endpoints);
		this.authorizer = endpoints.authorizer.bind(endpoints);
		this.authorize = endpoints.authorize.bind(endpoints);
		this.rls = endpoints.rls.bind(endpoints);
		this.route = endpoints.route.bind(endpoints);
		this.tag = endpoints.tag.bind(endpoints);
		this.error = endpoints.error.bind(endpoints);
	}

	/**
	 * This surface's endpoint factory, which every method below starts from.
	 *
	 * Private: a surface *is* where endpoints are built, so there is no second
	 * object to reach through first. `api.database(db)` said the same
	 * thing as `api.database(db)` with one more word to learn.
	 */
	readonly #endpoints: Endpoints;

	/**
	 * The `Webhooks` this API owns — shared by reference with every endpoint
	 * it builds, and with its `.auth()` copies, so its document lists them.
	 */
	readonly #webhooks: OwnedWebhooks[];

	/** One declaration shared with this surface's authenticated copies. */
	#problem: { declaration?: ProblemDeclaration } = {};

	/**
	 * Choose the problem-details shape served by this API and described in its
	 * OpenAPI document. Every endpoint and router on this surface shares it.
	 * Call this once per surface.
	 *
	 * @example
	 * ```ts
	 * const api = new RestApi('Api', {
	 *   path: 'apps/api',
	 *   defaultAuthorizer: 'none',
	 * }).problems({
	 *   typeBase: 'https://docs.example.com/errors/',
	 *   fields: { message: 'message' },
	 *   validation: { status: 400, code: 'invalid_input', fields: true },
	 * });
	 * // An invalid email field returns a 400 with:
	 * // { type: 'https://docs.example.com/errors/invalid_input', status: 400,
	 * //   code: 'invalid_input', message: 'Validation failed',
	 * //   fields: [{ path: ['email'], message: 'Invalid email address' }] }
	 * ```
	 */
	problems(options: ProblemOptions): this {
		const location = problemLocation(new Error().stack);
		const previous = this.#problem.declaration;
		if (previous) {
			throw new SurfaceProblemsDeclaredTwice(
				this.id,
				previous.location,
				location,
			);
		}
		this.#problem.declaration = { options, location };
		return this;
	}

	/** `api.get('/users')` — one route on this surface. */
	readonly get: Endpoints['get'];
	readonly post: Endpoints['post'];
	readonly put: Endpoints['put'];
	readonly patch: Endpoints['patch'];
	readonly delete: Endpoints['delete'];
	readonly options: Endpoints['options'];

	/**
	 * A branch for a *group* of endpoints that shares what a single route would
	 * otherwise repeat — a database, an auditor, a publisher, a session:
	 *
	 * ```ts
	 * export const router = api.database(database);
	 * export const createUser = router.post('/users').handle(({ db }) => …);
	 * ```
	 *
	 * Each returns a new factory and leaves the surface as it was. That is the
	 * whole difference from putting the same thing in the surface's config: a
	 * group opts in, where the surface would grant it to every route it serves —
	 * a health check handed the database because a profile endpoint needed it.
	 *
	 * `dependsOn` is deliberately not here. It is per endpoint: what the API's
	 * process reaches is the edges of the endpoints it serves.
	 */
	readonly database: Endpoints['database'];
	readonly session: Endpoints['session'];
	readonly auditor: Endpoints['auditor'];
	readonly actor: Endpoints['actor'];
	readonly authorizer: Endpoints['authorizer'];
	readonly authorize: Endpoints['authorize'];
	readonly rls: Endpoints['rls'];
	readonly route: Endpoints['route'];
	readonly tag: Endpoints['tag'];
	/** A refusal every endpoint on the branch can answer — see `.error()`. */
	readonly error: Endpoints['error'];

	/**
	 * What authenticates this surface.
	 *
	 * An edge — the auth server learns this origin, and the two share a cookie
	 * domain — but a named one, because *who authenticates me* is a different
	 * fact from *who an endpoint happens to call*, and only one of them decides
	 * what a request is allowed to be.
	 *
	 * It declares the id, and keeps the construct: a session callback reads from
	 * it as `auth` — `session(async ({ auth }) => auth.getSession())` — which
	 * calls the construct's `verify(headers)`. That is the one thing every
	 * provider shares, whether the server is mounted in this process, deployed
	 * beside it, or an OIDC issuer somebody else runs.
	 */
	auth(construct: Authenticator): RestApi<TName, TAuthorizers> {
		const authenticated = new RestApi<TName, TAuthorizers>(
			this.id as ConstructName<TName>,
			this.config,
			construct,
			this.#webhooks,
		);
		authenticated.#problem = this.#problem;
		return authenticated;
	}

	/**
	 * Webhooks this API owns: the signed requests it sends to the URLs its
	 * users register, for each event of `topic` they subscribed to. Its
	 * document lists them, and refuses a second `Webhooks` delivering an event
	 * type one already does (`WebhookEventDeclaredTwice`); another API can `.dependsOn([hooks])` to manage the
	 * subscriptions without listing them.
	 *
	 * ```ts
	 * export const billingHooks = api.webhooks('BillingHooks', {
	 *   topic: billing,
	 *   events: ['invoice.paid', 'invoice.voided'],
	 *   database: db.schema('Webhooks'),
	 *   encryption: pii,
	 * });
	 * ```
	 */
	webhooks<
		THooks extends string,
		TEvents extends TopicEvents,
		TEvent extends keyof TEvents & string = keyof TEvents & string,
	>(
		id: ConstructName<THooks>,
		options: WebhooksOptions<TEvents, TEvent>,
	): Webhooks<THooks, TEvents, TEvent> {
		const hooks = new Webhooks<THooks, TEvents, TEvent>(id, this.id, options);
		// Recorded on the surface, where its document finds it. Depending on it
		// from another API reaches it without adding it to that API's list.
		ownWebhooks(this.#webhooks, hooks);
		return hooks;
	}

	/**
	 * One surface node, with its endpoints left to discovery.
	 *
	 * The three provided keys are one fact about this surface and two about its
	 * callers. Declaring the caller-derived pair here rather than having the
	 * target invent them is what makes the contract checkable: a target that
	 * resolves no origins is caught against this list instead of being noticed
	 * when a browser is refused in production.
	 */
	get server() {
		return serverHalfOf(this);
	}

	environment(reader: Reader): Environment {
		if (reader.relation === 'caller') {
			return environmentValues(this.id, 'rest-api', ['url'], { public: true });
		}
		if (reader.side === 'server' && reader.relation === 'self') {
			return environmentValues(this.id, 'rest-api', [
				'url',
				'trustedOrigins',
				'cookieDomain',
			]);
		}
		return {};
	}

	declare(): Declaration[] {
		const problemDocs = problemDocsEdge(this.#problem.declaration?.options);
		return [
			{
				kind: 'rest-api',
				id: this.id,
				path: this.config.path,
				...(this.config.subdomain ? { subdomain: this.config.subdomain } : {}),
				...(this.config.aliases?.length
					? { aliases: [...this.config.aliases] }
					: {}),
				...(this.config.telescope ? { telescope: true } : {}),
				...(this.config.cors ? { cors: this.config.cors } : {}),
				...(this.authenticator ? { auth: edgeTo(this.authenticator) } : {}),
				...(problemDocs ? { problemDocs } : {}),
				// Filled by the build, which already generates one handler per
				// endpoint and knows the path it wrote it to. A surface that
				// enumerates its own routes statically — an auth server's single
				// wildcard — puts them here instead.
				endpoints: [],
				...(this.config.telemetry
					? { telemetry: this.config.telemetry.id }
					: {}),
				...(this.config.authorizers?.length
					? { authorizers: this.config.authorizers }
					: {}),
				defaultAuthorizer: this.config.defaultAuthorizer,
				provides: [
					this.keys.url,
					this.keys.trustedOrigins,
					this.keys.cookieDomain,
				],
			},
		];
	}
}

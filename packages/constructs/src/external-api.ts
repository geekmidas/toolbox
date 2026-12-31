/**
 * `ExternalApi` — an HTTP API somebody else runs.
 *
 * Polar, Stripe, a payment gateway: nothing to provision, but an address that
 * changes by stage and credentials the provider issued for each one. Without a
 * construct every integration writes that switching by hand — an optional
 * `POLAR_URL`, a fake started somewhere, a client built in a service — and the
 * target cannot see any of it.
 *
 * ```ts
 * // constructs/polar.ts
 * export const polar = new ExternalApi('Polar', {
 *   url: 'https://www.polaraccesslink.com',
 *   credentials: z.object({ clientId: z.string(), clientSecret: z.string() }),
 *   client: ({ url, credentials }) => new PolarClient(url, credentials),
 * });
 *
 * // test/fakes/polar.ts
 * export default fake.app(new Hono().post('/v3/oauth2/token', …), {
 *   credentials: { clientId: 'fake', clientSecret: 'fake' },
 * });
 *
 * // in a handler — the real API deployed, the fake locally and in tests
 * .dependsOn([polar])
 * .handle(({ services }) => services.polar.exchangeCode(code))
 * ```
 *
 * Deployed, the URL is `url` — one for every stage, or one per stage name with
 * a `default` — and the credentials are the stage's `<ID>_CREDENTIALS`, one
 * JSON value read the way a `Credential`'s is. Locally and in tests both come
 * from the fake.
 *
 * **The construct never names its fake.** It is found by convention, at
 * `test/fakes/<id>.ts`, and read only by gkm and the generated test harness —
 * so a fake, and the recorded responses it answers from, cannot end up in a
 * deployed bundle however the bundler follows imports.
 */

import type { Environment, Reader } from '@geekmidas/manifest';
import {
	type ConstructName,
	canonicalId,
	type Declaration,
	providedKeyFor,
	serviceKey,
} from '@geekmidas/manifest';
import type { Service, ServiceRegisterOptions } from '@geekmidas/services';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { Consumable } from './construct-interface';
import { markConstruct, serverHalfOf } from './construct-interface';
import { readCredentials } from './credential';
import { environmentValues, serverCaller } from './environment';
import type { DeployedStage, LocalStage } from './stages';
import { traceClient } from './tracing';

/** What a credentials schema yields. */
type Value<TSchema extends StandardSchemaV1> =
	StandardSchemaV1.InferOutput<TSchema>;

/**
 * Where an external API answers: one URL for every stage, or one per stage
 * name with `default` for any stage not listed.
 *
 * Keyed by the stages `gkm.config.ts` declares once `.gkm/stages.d.ts` exists,
 * so a key that names no stage — `prodution` — is a type error rather than a
 * URL nothing reads. Without the file any key goes, as before.
 */
export type ExternalApiUrl =
	| string
	| (string extends LocalStage | DeployedStage
			? Readonly<Record<string, string>>
			: { readonly [S in LocalStage | DeployedStage]?: string } & {
					readonly default?: string;
				});

export interface ExternalApiOptions<TSchema extends StandardSchemaV1, TClient> {
	/**
	 * Where it answers deployed: one URL for every stage, or one per stage
	 * name, with `default` for any stage not listed.
	 */
	url: ExternalApiUrl;
	/** What the stage's `<ID>_CREDENTIALS` must look like. */
	credentials: TSchema;
	/** What a handler is handed, built from where it answers and the credentials. */
	client: (connection: {
		url: string;
		credentials: Value<TSchema>;
	}) => TClient | Promise<TClient>;
}

export class ExternalApi<
	TName extends string = string,
	TSchema extends StandardSchemaV1 = StandardSchemaV1,
	TClient = unknown,
> implements Consumable<TName, TClient>
{
	static {
		markConstruct(ExternalApi.prototype);
	}

	// `Consumable` for the reason `Credential` gives: a client generic in
	// `TClient` cannot satisfy `Construct`'s conditional service type.
	readonly id: TName;
	readonly service: Service<Uncapitalize<TName>, TClient>;

	/** Read by both `declare()` and `connect()`, so the two cannot drift. */
	private readonly keys: { url: string; credentials: string };

	/** The promise, so concurrent registrations share one client. */
	private connected?: Promise<TClient>;

	constructor(
		id: ConstructName<TName>,
		private readonly options: ExternalApiOptions<TSchema, TClient>,
	) {
		const canonical = canonicalId(id as string);

		this.id = canonical as TName;
		this.keys = {
			url: providedKeyFor(canonical, 'external-api', 'url'),
			credentials: providedKeyFor(canonical, 'external-api', 'credentials'),
		};

		// A field, not a getter: consumers cache services by object identity.
		this.service = {
			serviceName: serviceKey(canonical) as Uncapitalize<TName>,
			register: (registerOptions) => {
				this.connected ??= this.connect(registerOptions);
				return this.connected;
			},
		};
	}

	/**
	 * What the stage's `<ID>_CREDENTIALS` must look like — the schema the value
	 * is validated against where it is read. Public so a tool setting the value
	 * (`gkm secrets:add`) can check it, and describe its fields, before it is
	 * stored rather than at the first request.
	 */
	get credentialsSchema(): TSchema {
		return this.options.credentials;
	}

	get server() {
		return serverHalfOf(this);
	}

	environment(reader: Reader): Environment {
		if (!serverCaller(reader)) return {};
		return {
			...environmentValues(this.id, 'external-api', ['url']),
			...environmentValues(this.id, 'external-api', ['credentials'], {
				source: 'stored',
			}),
		};
	}

	declare(): Declaration[] {
		return [
			{
				kind: 'external-api',
				id: this.id,
				// The stage-keyed map is a record of URLs to the manifest, which
				// reads it by whatever stage it is resolving.
				url: this.options.url as Readonly<Record<string, string>> | string,
				provides: [this.keys.url, this.keys.credentials],
			},
		];
	}

	private async connect(options: ServiceRegisterOptions): Promise<TClient> {
		const { url } = options.envParser
			.create((get) => ({ url: get(this.keys.url).string() }))
			.parse();
		const credentials = await readCredentials(
			this.id,
			this.keys.credentials,
			this.options.credentials,
			options.envParser,
		);

		const client = await this.options.client({ url, credentials });
		// Each call a span carrying this API's name — the parent of the fetch
		// it makes, which is traced already.
		return traceClient(this.id, client, {
			'server.address': hostOf(url),
		});
	}
}

function hostOf(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

export {
	type Fake,
	type FetchHandler,
	fake,
	isFake,
} from './fake';

/**
 * A construct of a kind gkm does not ship.
 *
 * ```ts
 * export const Newsletter = defineConstruct({
 *   kind: '@acme/newsletter',
 *   options: z.object({
 *     from: z.string(),
 *     provider: providerOption('@acme/newsletter'),
 *   }),
 *   declare: ({ id, env }) => [
 *     { kind: '@acme/newsletter', id, provides: [`${env}_URL`, `${env}_KEY`] },
 *   ],
 *   client: ({ env }) => new NewsletterClient(env.url, env.key),
 * });
 * ```
 *
 * The result is a class like any gkm ships — `new Newsletter('News', …)`,
 * `.dependsOn([news])`, `services.news` — and meets the same contract
 * ({@link Construct}), so nothing downstream asks which of the two it has.
 */

import {
	type ConstructName,
	type CustomDeclaration,
	type CustomKind,
	canonicalId,
	type Declaration,
	type Environment,
	environmentCase,
	isCustomKind,
	type Reader,
	serviceKey,
} from '@geekmidas/manifest';
import type { Service, ServiceRegisterOptions } from '@geekmidas/services';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import {
	type Construct,
	markConstruct,
	type ServerHalf,
	serverHalfOf,
} from './construct-interface';
import { serverCaller } from './environment';
import type { ProviderOption } from './provider';

/** `API_KEY` → `apiKey`. */
type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}`
	? `${Lowercase<Head>}${Capitalize<CamelCase<Tail>>}`
	: Lowercase<S>;

/** What a key is called to the construct that provides it: `NEWS_API_KEY` → `apiKey`. */
export type ProvidedRole<TKey extends string> =
	TKey extends `${string}_${infer Role}` ? CamelCase<Role> : string;

/** The values a construct's client is built from, by role. */
export type ProvidedValues<TKey extends string> = {
	readonly [K in TKey as ProvidedRole<K>]: string;
};

/** What `declare` is given. */
export interface DeclareContext<TOptions> {
	/** The construct's id, as the manifest holds it: `News`. */
	id: string;
	/** What each of its keys starts with: `NEWS`. */
	env: string;
	options: TOptions;
}

/** What `client` is given. */
export interface ClientContext<TKey extends string, TOptions>
	extends ServiceRegisterOptions {
	id: string;
	/** Its keys' values on this stage, by role: `NEWS_URL` is `env.url`. */
	env: ProvidedValues<TKey>;
	options: TOptions;
}

/** The node `declare` answers with for the construct itself. */
export type OwnDeclaration<
	TKind extends CustomKind,
	TKey extends string,
> = Omit<
	CustomDeclaration,
	'kind' | 'provides' | 'provider' | 'environment'
> & {
	kind: TKind;
	provides?: readonly TKey[];
};

export interface ConstructDefinition<
	TKind extends CustomKind,
	TKey extends string,
	TOptions extends StandardSchemaV1,
	TClient,
> {
	/** `<package>/<name>`: the npm package it comes from, so no two collide. */
	kind: TKind;
	/** What its constructor takes, checked when it is constructed. */
	options?: TOptions;
	/**
	 * What it adds to the manifest: its own node, and any built-in ones it
	 * brings with it — a topic, say. Each key it provides starts with `env`.
	 */
	declare(
		context: DeclareContext<StandardSchemaV1.InferOutput<TOptions>>,
	): readonly (OwnDeclaration<TKind, TKey> | Declaration)[];
	/** What depending on it hands a handler, as `services.<id>`. */
	client(
		context: ClientContext<TKey, StandardSchemaV1.InferOutput<TOptions>>,
	): TClient | Promise<TClient>;
}

/** An instance of a defined construct. */
export interface DefinedConstruct<
	TName extends string,
	TKind extends CustomKind,
	TKey extends string,
	TOptions,
	TClient,
> {
	readonly id: TName;
	readonly kind: TKind;
	readonly options: TOptions;
	readonly provider: ProviderOption | undefined;
	readonly service: Service<Uncapitalize<TName>, TClient>;
	/** What a site or an app's server half depends on: see {@link ServerHalf}. */
	readonly server: ServerHalf;
	/** The keys it provides, as declared. */
	readonly keys: readonly TKey[];
	environment(reader: Reader): Environment;
	declare(): Declaration[];
}

/** The class `defineConstruct` returns. */
export interface ConstructClass<
	TKind extends CustomKind,
	TKey extends string,
	TOptions extends StandardSchemaV1,
	TClient,
> {
	readonly kind: TKind;
	new <TName extends string>(
		id: ConstructName<TName>,
		...options: undefined extends StandardSchemaV1.InferInput<TOptions>
			? [options?: StandardSchemaV1.InferInput<TOptions>]
			: [options: StandardSchemaV1.InferInput<TOptions>]
	): DefinedConstruct<
		TName,
		TKind,
		TKey,
		StandardSchemaV1.InferOutput<TOptions>,
		TClient
	>;
}

/** A kind of a package's own that is not named after the package. */
export class CustomKindInvalid extends Error {
	constructor(readonly kind: string) {
		super(
			`defineConstruct's kind is '${kind}'. A kind outside gkm is written ` +
				`<package>/<name>, like '@acme/newsletter', so no two packages — and ` +
				`no kind gkm ships — can share one.`,
		);
		this.name = 'CustomKindInvalid';
	}
}

/** What a construct was constructed with does not pass its options schema. */
export class ConstructOptionsInvalid extends Error {
	constructor(
		readonly id: string,
		readonly kind: string,
		readonly issues: readonly string[],
	) {
		super(`'${id}' (${kind}) has invalid options: ${issues.join('; ')}.`);
		this.name = 'ConstructOptionsInvalid';
	}
}

/** What `declare` answered cannot go in a manifest. */
export class CustomDeclarationInvalid extends Error {
	constructor(
		readonly id: string,
		readonly kind: string,
		readonly reason: string,
	) {
		super(`'${id}' (${kind}) declares something gkm cannot take: ${reason}`);
		this.name = 'CustomDeclarationInvalid';
	}
}

/** `NEWS_API_KEY`, under `NEWS`, is `apiKey`. */
export function providedRole(env: string, key: string): string {
	return key
		.slice(env.length + 1)
		.toLowerCase()
		.replace(/_+([a-z0-9])/g, (_, next: string) => next.toUpperCase());
}

/** Segments joined by slashes, and no `#`: that is what names a provider. */
const KIND = /^[^/\s#]+(\/[^/\s#]+)+$/;

const NO_OPTIONS: StandardSchemaV1<
	Record<string, never> | undefined,
	Record<string, never>
> = {
	'~standard': {
		version: 1,
		vendor: 'geekmidas',
		validate: (value) => ({ value: (value ?? {}) as Record<string, never> }),
	},
};

function parseOptions(
	id: string,
	kind: string,
	schema: StandardSchemaV1,
	value: unknown,
): unknown {
	const result = schema['~standard'].validate(value);
	if (result instanceof Promise) {
		// Not awaited anywhere, and its rejection is not the message to give.
		result.catch(() => {});
		throw new ConstructOptionsInvalid(id, kind, [
			'its schema is asynchronous, and a construct is constructed synchronously',
		]);
	}
	if (result.issues) {
		throw new ConstructOptionsInvalid(
			id,
			kind,
			result.issues.map(({ message, path }) => {
				const at = (path ?? [])
					.map((part) => String(typeof part === 'object' ? part.key : part))
					.join('.');
				return at ? `${at}: ${message}` : message;
			}),
		);
	}
	return result.value;
}

/** The construct's own node among what `declare` answered, checked. */
function ownDeclaration(
	id: string,
	kind: string,
	env: string,
	declared: readonly Declaration[],
): CustomDeclaration {
	const own = declared.filter((d) => d.kind === kind);
	const [first] = own;
	if (!first || own.length > 1 || canonicalId(first.id) !== id) {
		throw new CustomDeclarationInvalid(
			id,
			kind,
			`declare() returns exactly one '${kind}' node, whose id is the one it ` +
				`was given ('${id}').`,
		);
	}
	const foreign = declared.find((d) => d.kind !== kind && isCustomKind(d.kind));
	if (foreign) {
		throw new CustomDeclarationInvalid(
			id,
			kind,
			`it also returned '${foreign.id}' of kind '${foreign.kind}'. Another ` +
				`custom construct is one of its own: export it, and depend on it.`,
		);
	}
	const stray = (first.provides ?? []).find(
		(key) => !key.startsWith(`${env}_`) || key.length === env.length + 1,
	);
	if (stray !== undefined) {
		throw new CustomDeclarationInvalid(
			id,
			kind,
			`it provides ${stray}. Each of its keys starts with '${env}_', which is ` +
				`what keeps it apart from every other construct's.`,
		);
	}
	return first as CustomDeclaration;
}

export function defineConstruct<
	const TKind extends CustomKind,
	const TKey extends string,
	TClient,
	TOptions extends StandardSchemaV1 = typeof NO_OPTIONS,
>(
	definition: ConstructDefinition<TKind, TKey, TOptions, TClient>,
): ConstructClass<TKind, TKey, TOptions, TClient> {
	const { kind } = definition;
	if (!KIND.test(kind)) throw new CustomKindInvalid(kind);
	type Options = StandardSchemaV1.InferOutput<TOptions>;
	const schema: StandardSchemaV1 = definition.options ?? NO_OPTIONS;

	class Defined<TName extends string>
		implements
			DefinedConstruct<TName, TKind, TKey, Options, TClient>,
			Omit<Construct<TName>, 'service'>
	{
		static readonly kind = kind;

		static {
			markConstruct(Defined.prototype);
		}

		readonly id: TName;
		readonly kind = kind;
		readonly options: Options;
		readonly provider: ProviderOption | undefined;
		readonly service: Service<Uncapitalize<TName>, TClient>;
		readonly keys: readonly TKey[];

		private readonly env: string;
		private readonly declared: readonly Declaration[];

		constructor(name: ConstructName<TName>, options?: unknown) {
			const id = canonicalId(name as string);
			this.id = id as TName;
			this.env = environmentCase(id);
			this.options = parseOptions(id, kind, schema, options) as Options;
			this.provider = (
				this.options as { provider?: ProviderOption } | null
			)?.provider;
			this.declared = definition.declare({
				id,
				env: this.env,
				options: this.options,
			}) as readonly Declaration[];
			this.keys = (ownDeclaration(id, kind, this.env, this.declared).provides ??
				[]) as readonly TKey[];

			// A field, not a getter: consumers cache services by object identity.
			this.service = {
				serviceName: serviceKey(id) as Uncapitalize<TName>,
				register: (registerOptions) => this.connect(registerOptions),
			};
		}

		get server(): ServerHalf {
			return serverHalfOf(this);
		}

		environment(reader: Reader): Environment {
			if (!serverCaller(reader)) return {};
			return Object.fromEntries(
				this.keys.map((name) => [
					name,
					{
						name,
						required: true,
						public: false,
						source: 'derived' as const,
						from: { construct: this.id, role: providedRole(this.env, name) },
					},
				]),
			);
		}

		declare(): Declaration[] {
			return [...this.declared];
		}

		private async connect(
			registerOptions: ServiceRegisterOptions,
		): Promise<TClient> {
			const env = registerOptions.envParser
				.create((get) =>
					Object.fromEntries(
						this.keys.map((key) => [
							providedRole(this.env, key),
							get(key).string(),
						]),
					),
				)
				.parse();
			return definition.client({
				...registerOptions,
				id: this.id,
				env: env as ProvidedValues<TKey>,
				options: this.options,
			});
		}
	}

	return Defined as unknown as ConstructClass<TKind, TKey, TOptions, TClient>;
}

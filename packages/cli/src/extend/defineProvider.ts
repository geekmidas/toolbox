/**
 * A provider from outside gkm: what creates one kind of construct in a cloud.
 *
 * ```ts
 * export const acmeNewsletter = defineProvider({
 *   kind: '@acme/newsletter',
 *   name: 'acme',
 *   cloud: acmeCloud,
 *   options: z.object({ region: z.string() }),
 *   runtimeKeys: (construct) => [`${construct.env}_URL`, `${construct.env}_KEY`],
 *   async ensure({ construct, stage, options, credential, state, secrets }) {
 *     const list = state.get(construct.id) ?? (await createList(…));
 *     state.set(construct.id, list);
 *     secrets.set(`${construct.env}_URL`, list.url);
 *     secrets.set(`${construct.env}_KEY`, list.key);
 *   },
 *   async teardown({ construct, credential, state }) { … },
 * });
 * ```
 *
 * gkm finds it through the package's `package.json` —
 * `"gkm": { "providers": "./dist/provider.js" }` — and never through the
 * module an app imports, so it is in no app's bundle.
 */

import type { ConstructManifest, Declaration } from '@geekmidas/manifest';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { Cloud } from '../clouds/define';
import type { CredentialLookup } from '../providers/types.js';

/** The mark {@link defineProvider} leaves: how a package's exports are read. */
const PROVIDER = Symbol.for('gkm.provider');

/** The construct a provider creates something for. */
export interface ProviderConstruct {
	/** `News`. */
	readonly id: string;
	/** What its keys start with: `NEWS`. */
	readonly env: string;
	readonly kind: string;
	/** The keys it provides, as it declares them. */
	readonly provides: readonly string[];
	/**
	 * Its whole declaration. Absent when what is torn down belonged to a
	 * construct no longer declared.
	 */
	readonly declaration?: Declaration;
}

/**
 * What a provider remembers of a construct on a stage, kept with the rest of
 * the stage's deploy state. JSON, and not for secrets: a key belongs in
 * `secrets`.
 *
 * `set` returns nothing to wait for. gkm writes each value as it is set, in
 * order, and has written every one before the deploy goes on — even when
 * `ensure` throws after setting it, so a resource made is never forgotten.
 */
export interface ProviderState {
	// biome-ignore lint/suspicious/noExplicitAny: whatever the provider itself set
	get(key: string): any;
	set(key: string, value: unknown): void;
	delete(key: string): void;
}

/** The stage's secrets, as far as this construct's own keys. */
export interface ProviderSecrets {
	/** One of the construct's runtime keys, as it is now. */
	get(key: string): string | undefined;
	/** Write one of the construct's runtime keys. Kept as `state.set` is. */
	set(key: string, value: string): void;
}

interface ProviderRun<Credential> {
	readonly construct: ProviderConstruct;
	readonly stage: string;
	readonly credential: Credential;
	readonly state: ProviderState;
	/** `<workspace>` and what else names the project's own resources. */
	readonly workspace: { readonly name: string; readonly root: string };
	log(line: string): void;
}

export interface EnsureInput<Options, Credential>
	extends ProviderRun<Credential> {
	readonly options: Options;
	readonly secrets: ProviderSecrets;
	readonly manifest: ConstructManifest;
	/** `--rotate-keys`: issue each runtime key a successor. */
	readonly rotateKeys: boolean;
}

export type TeardownInput<Credential> = ProviderRun<Credential>;

export interface VerifyInput<Options> {
	readonly construct: ProviderConstruct;
	readonly stage: string;
	readonly options: Options;
	readonly secrets: Pick<ProviderSecrets, 'get'>;
	log(line: string): void;
}

export interface ProviderDefinition<
	Options extends StandardSchemaV1 = StandardSchemaV1,
	Credential = unknown,
> {
	/** The kind it creates: a package's own, or one gkm ships (`email`). */
	kind: string;
	/** Its name in the package: `'<package>#<name>'` is what a construct says. */
	name: string;
	/** Whose account it creates things in. */
	cloud?: Cloud<Credential>;
	/**
	 * Its credential, when the cloud's own is not what it needs. Defaults to
	 * the cloud's; with neither, it needs none.
	 */
	credentials?(
		lookup: CredentialLookup,
	): Credential | undefined | Promise<Credential | undefined>;
	/** What a descriptor's `options` must be. */
	options?: Options;
	/** What a schema cannot say: throws when the options do not suit the stage. */
	check?(
		options: StandardSchemaV1.InferOutput<Options>,
		context: { stage: string; construct: ProviderConstruct },
	): void;
	/** The keys it writes for a construct. Defaults to all it provides. */
	runtimeKeys?(construct: ProviderConstruct): readonly string[];
	/**
	 * Find or create what backs the construct, and write its keys. Run by
	 * every deploy, so it must be safe to run again.
	 */
	ensure(
		input: EnsureInput<StandardSchemaV1.InferOutput<Options>, Credential>,
	): Promise<void> | void;
	/**
	 * Delete what `ensure` made: the construct is gone, or another provider has
	 * it now. Without one, gkm forgets it and says it is left where it is.
	 */
	teardown?(input: TeardownInput<Credential>): Promise<void> | void;
	/** The cheap check every deploy runs once `ensure` is done. */
	verify?(
		input: VerifyInput<StandardSchemaV1.InferOutput<Options>>,
	): Promise<void> | void;
}

/** A provider: what {@link defineProvider} returns. */
export type DefinedProvider<
	Options extends StandardSchemaV1 = StandardSchemaV1,
	Credential = unknown,
> = Readonly<ProviderDefinition<Options, Credential>>;

/** Any provider, whatever its options and credential. */
export type AnyDefinedProvider = DefinedProvider<any, any>;

/** A provider, typed from its options schema and its cloud. */
export function defineProvider<
	Credential = undefined,
	Options extends StandardSchemaV1 = StandardSchemaV1<
		Record<string, never> | undefined
	>,
>(
	definition: ProviderDefinition<Options, Credential>,
): DefinedProvider<Options, Credential> {
	return Object.freeze(
		Object.defineProperty({ ...definition }, PROVIDER, { value: true }),
	);
}

export function isDefinedProvider(value: unknown): value is AnyDefinedProvider {
	const candidate = value as
		| (Partial<AnyDefinedProvider> & { [PROVIDER]?: unknown })
		| null;
	return (
		typeof candidate === 'object' &&
		candidate !== null &&
		candidate[PROVIDER] === true &&
		typeof candidate.kind === 'string' &&
		typeof candidate.name === 'string' &&
		typeof candidate.ensure === 'function'
	);
}

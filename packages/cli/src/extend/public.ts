/**
 * `@geekmidas/cli/extend`: create a kind of construct in a cloud of your own.
 *
 * | Write                 | With                                          |
 * | --------------------- | --------------------------------------------- |
 * | a cloud               | `defineCloud` — how a credential is found       |
 * | a provider            | `defineProvider` — what creates a kind there    |
 * | a kind of construct   | `defineConstruct`, from `@geekmidas/constructs` |
 *
 * Importing this loads no deploy engine and no provider of gkm's own.
 */

export {
	type Cloud,
	type CloudCi,
	type CloudCredentialLookup,
	type CloudDefinition,
	CloudInvalid,
	type CloudLogin,
	type CloudLoginContext,
	type DeviceLogin,
	defineCloud,
	isCloud,
	type StoredLogin,
} from '../clouds/define';
export type { CredentialLookup } from '../providers/types.js';
export {
	type DefinedProvider,
	defineProvider,
	type EnsureInput,
	isDefinedProvider,
	type ProviderConstruct,
	type ProviderDefinition,
	type ProviderSecrets,
	type ProviderState,
	type TeardownInput,
	type VerifyInput,
} from './defineProvider';

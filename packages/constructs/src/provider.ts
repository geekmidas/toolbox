/**
 * What backs a construct, chosen where the construct is written.
 *
 * ```ts
 * export const mail = new Email('Mail', {
 *   templates,
 *   provider: ({ stage, env }) =>
 *     stage === 'production'
 *       ? { provider: 'ses', options: { region: env.MAIL_REGION } }
 *       : 'external',
 * });
 * ```
 *
 * A name and its options, never the implementation: gkm loads that at build
 * and deploy, so nothing here — and nothing a package's descriptor helper
 * returns — reaches an app's bundle but plain data.
 *
 * These are the option types of the providers gkm ships. The CLI reads the
 * same ones, so what a construct may say and what a deploy accepts cannot
 * drift apart.
 */

import type { ProviderChoice, ProviderDescriptor } from '@geekmidas/manifest';
import type { DeployedStage, LocalStage } from './stages';

export type { ProviderChoice, ProviderDescriptor } from '@geekmidas/manifest';

/** A provider from a package: `<package>#<name>`, `'@acme/newsletter#acme'`. */
export type PackageProviderName = `${string}#${string}`;

/** A provider a package brings, for any kind it says it creates. */
export type PackageProvider = ProviderDescriptor<PackageProviderName>;

/** The stage a provider is chosen for: one of the workspace's. */
export type ProviderStage = LocalStage | DeployedStage;

/** What a construct's `provider` function is given. */
export interface ProviderContext {
	/**
	 * The stage being built or deployed. `gkm test` asks as the local stage:
	 * its suite runs on what the local stage runs on.
	 */
	readonly stage: ProviderStage;
	/**
	 * The stage's shared values, by key — what `gkm secrets:set` stores.
	 *
	 * Reading a key is what declares it: a stage that does not set one the
	 * function reads fails the build, naming the key, so a value read here is
	 * always there. Nothing of the machine's own environment is in it.
	 */
	readonly env: Readonly<Record<string, string>>;
}

/** A construct's `provider`: a choice, or one made from the stage. */
export type ProviderOption<TProvider extends ProviderChoice = ProviderChoice> =
	| TProvider
	| ((context: ProviderContext) => TProvider);

/** Every kind also takes a package's provider, `'fake'` and `'external'`. */
type ProviderFor<TBuiltin extends ProviderDescriptor> = ProviderOption<
	TBuiltin | PackageProvider | 'fake' | 'external'
>;

/** `s3` — a bucket per construct in the stage's AWS account. */
export interface S3Options {
	/**
	 * Where the buckets are created. Defaults to the secrets store's region,
	 * then `AWS_REGION`.
	 */
	region?: string;
	/** Keep previous versions of every object. Defaults to the construct's own `versioned`. */
	versioning?: boolean;
	/**
	 * Serve each file server through a CDN on `<fileserver>.<domain>`: a
	 * CloudFront distribution reading the bucket, its certificate and its DNS
	 * records, all created by the deploy. On by default, which needs the
	 * stage to have a domain; `false` serves from the bucket's own endpoint.
	 */
	cdn?: boolean;
}

/** `ses`, receiving — each inbox received by SES in the stage's account. */
export interface SesInboxOptions {
	/**
	 * Where mail is received, and the inbox's bucket and topic live. Defaults
	 * to the secrets store's region, then `AWS_REGION` — and must be one SES
	 * receives mail in.
	 */
	region?: string;
}

/** `ses`, sending — through SES's SMTP interface in the stage's account. */
export interface SesEmailOptions {
	/**
	 * Where mail is sent from: the identity, and the SMTP endpoint the URL
	 * names. Defaults to the secrets store's region, then `AWS_REGION`.
	 */
	region?: string;
	/**
	 * The address mail is sent from — what `<ID>_FROM` holds. Its domain is
	 * the SES identity the deploy verifies. Defaults to `noreply@` the
	 * stage's domain.
	 */
	from?: string;
}

/** `google-play` — a mobile app set up for EAS Submit to publish. */
export interface GooglePlayOptions {
	/**
	 * The Play developer account: the number in Play Console's address,
	 * `https://play.google.com/console/developers/<id>/…`.
	 */
	developer: string;
	/**
	 * The Google Cloud project the publishing service account lives in.
	 * Defaults to `<workspace>-play`, made when absent — one for every stage,
	 * since every stage publishes the same app. `--project` wins over it.
	 */
	project?: string;
}

/** `google` — a `Maps` construct's keys, in a Google Cloud project. */
export interface GoogleMapsOptions {
	/**
	 * The Google Cloud project the keys are made in. `--project` wins; absent
	 * both, `<workspace>-<stage>`, created when it is not there. Maps serves
	 * only a project with billing linked.
	 */
	project?: string;
	/**
	 * The SHA-1 fingerprints of the certificates the stage's Android builds are
	 * signed with that EAS does not know: Play's app signing certificate, from
	 * Play Console → Test and release → App integrity. Each EAS keystore's is
	 * read from EAS and added. Google restricts an Android key by package
	 * *and* certificate, so a key with none is refused
	 * (`MapsAndroidKeyUnsigned`) — as is a stage that ships through Play and
	 * names none of Play's.
	 */
	android?: { sha1?: readonly string[] };
}

/** What an `ObjectStorage`'s or a `FileServer`'s `provider` takes. */
export type ObjectsProvider = ProviderFor<ProviderDescriptor<'s3', S3Options>>;
/** What an `Inbox`'s `provider` takes. */
export type InboxProvider = ProviderFor<
	ProviderDescriptor<'ses', SesInboxOptions>
>;
/** What an `Email`'s `provider` takes. */
export type EmailProvider = ProviderFor<
	ProviderDescriptor<'ses', SesEmailOptions>
>;
/** What a `MobileApp`'s `provider` takes. */
export type MobileProvider = ProviderFor<
	ProviderDescriptor<'google-play', GooglePlayOptions>
>;
/** What a `Maps`'s `provider` takes. */
export type MapsProvider = ProviderFor<
	ProviderDescriptor<'google', GoogleMapsOptions>
>;

/** Whether a value is a choice a construct may make — checked, not trusted. */
export function isProviderChoice(value: unknown): value is ProviderChoice {
	if (value === 'fake' || value === 'external') return true;
	if (typeof value !== 'object' || value === null) return false;
	const { provider, options } = value as Partial<ProviderDescriptor>;
	return (
		typeof provider === 'string' &&
		provider.length > 0 &&
		(options === undefined || (typeof options === 'object' && options !== null))
	);
}

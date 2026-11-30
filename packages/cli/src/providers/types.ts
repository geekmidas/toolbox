/**
 * Providers: what creates the thing a construct is backed by, on a stage.
 *
 * The manifest says a bucket exists (`ObjectStorage`); `deploy.<kind>.<stage>`
 * says what backs it there. A stage that names a provider has gkm *create*
 * the backing resource — when it holds the account's provisioning
 * credentials — and write the connection value into the stage's secrets,
 * where every deploy reads it as if it had been set by hand. A stage that
 * names none is `external`: the value is yours to set, as it always was.
 *
 * | Part                     | What it is                                              |
 * | ------------------------ | ------------------------------------------------------- |
 * | provisioning credentials | What creates the resource. Never given to an app.       |
 * | `ensure()`               | Idempotent find-or-create. Records in state. Never deletes. |
 * | runtime credentials      | The keys it writes into the stage's secrets.            |
 * | `verify()`               | The cheap check every deploy runs.                      |
 *
 * The key under `deploy` is the manifest kind — `objects`, which
 * `ObjectStorage` and `FileServer` produce, `inbox`, `email` — so a kind
 * such as `deploy.cache` slots in beside them with providers of its own.
 * `mobile` is the one short name: it backs `mobile-app` declarations, and
 * `deploy['mobile-app']` is no key anyone wants to write.
 */

import type { ConstructManifest, Declaration } from '@geekmidas/manifest';
import type { DeployIdentity } from '../deploy/identity.js';
import type { ResourceRecord } from '../deploy/StateStore.js';
import type { BoundSubscriber } from '../reconcile/discover.js';
import type { NormalizedWorkspace } from '../workspace/types.js';

/** The manifest kinds a stage can name a provider for. */
export const PROVIDER_KINDS = [
	'objects',
	'inbox',
	'email',
	'mobile',
	'maps',
] as const;

export type ProviderKind = (typeof PROVIDER_KINDS)[number];

/** The manifest kind each provider kind backs. */
export const DECLARATION_KINDS: {
	readonly [K in ProviderKind]: Declaration['kind'];
} = {
	objects: 'objects',
	inbox: 'inbox',
	email: 'email',
	mobile: 'mobile-app',
	maps: 'maps',
};

/**
 * What a kind is on the local stage — the one place that says it.
 *
 * - `stand-in`: the construct plan runs `container` for it locally (MinIO
 *   for buckets, Mailpit for mail) — `reconcile/plan.ts` reads it from here —
 *   so there is nothing to provision and naming a provider for the local
 *   stage is a config error.
 * - `none`: it means nothing off a deployed stage (a store listing), so
 *   naming one for the local stage is a config error too.
 * - `provisioned`: there is no local stand-in, so the local stage may name a
 *   provider and `gkm provision --stage <local>` creates what it backs.
 */
export type LocalProviderRule =
	| { mode: 'stand-in'; container: 'minio' | 'mailpit'; by: string }
	| { mode: 'none'; why: string }
	| { mode: 'provisioned' };

/** Each kind's {@link LocalProviderRule}. */
export const LOCAL_PROVIDER_RULES: {
	readonly [K in ProviderKind]: LocalProviderRule;
} = {
	objects: { mode: 'stand-in', container: 'minio', by: 'MinIO' },
	inbox: { mode: 'stand-in', container: 'mailpit', by: 'Mailpit' },
	email: { mode: 'stand-in', container: 'mailpit', by: 'Mailpit' },
	mobile: {
		mode: 'none',
		why: 'a store listing belongs to a deployed stage',
	},
	maps: { mode: 'provisioned' },
};

/** The clouds a provider can provision in. */
export type ProviderCloud = 'aws' | 'google';

/** A provider's own entry: `{ provider: 's3', … }`. */
export interface ProviderConfig {
	provider: string;
}

/**
 * One stage's entry under `deploy.<kind>`:
 *
 * - `'external'` — the default: the stage's secrets hold the key, set by you.
 * - `{ provider, … }` — that provider creates the resource and writes the key.
 * - `false` — the stage has none of this kind; a construct of it is refused.
 */
export type StageProviderEntry<C extends ProviderConfig = ProviderConfig> =
	| 'external'
	| C
	| false;

/** One change `ensure()` makes, or — in a dry run — would make. */
export interface ProvisionAction {
	/** The construct it is for. */
	construct: string;
	/** What it acts on: `bucket acme-shop-prod-uploads`. */
	resource: string;
	/** What it does: `create`, `set CORS (2 origins)`. */
	change: string;
}

/** The stage's provisioning record, as `ensure()` reads and writes it. */
export interface ProvisionState {
	/** A resource recorded by an earlier run. */
	record(key: string): ResourceRecord | undefined;
	/** About to be created — written before the call that creates it. */
	pending(entry: StateEntry): Promise<void>;
	/** Exists, as `id`. */
	ready(entry: StateEntry, id: string): Promise<void>;
	/** Every record, by key — what an earlier run made, to find what is stale. */
	records(): Readonly<Record<string, ResourceRecord>>;
	/** Gone: its record is removed. */
	forget(key: string): Promise<void>;
	/** When the stage was last deployed, for a rotation to know it was. */
	readonly lastDeployedAt?: string;
}

export interface StateEntry {
	/** `<type>:<name>`, unique within the stage. */
	key: string;
	type: string;
	data?: Record<string, unknown>;
}

/** What `ensure()` is handed. */
export interface EnsureContext<C extends ProviderConfig, K> {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	/**
	 * Each Worker's subscribers, from discovery — by export and the key its
	 * deliveries come from. What a provider subscribes on a worker's behalf.
	 */
	subscribers?: Readonly<Record<string, readonly BoundSubscriber[]>>;
	stage: string;
	identity: DeployIdentity;
	config: C;
	/** The provisioning credentials {@link ResourceProvider.credentials} found. */
	credential: K;
	/** The stage's secrets as they are now, by key. */
	secrets: Readonly<Record<string, string>>;
	state: ProvisionState;
	dryRun: boolean;
	/** `--rotate-keys`: issue each runtime key a successor. */
	rotateKeys: boolean;
	/** `--retire-old-keys`: delete a rotated-out key without waiting for a deploy. */
	retireOldKeys: boolean;
	/**
	 * `--id`: the constructs this run provisions — by id, a file server's
	 * standing for its bucket — when it is not every one of the kind.
	 * Everything else is left as it is: nothing outside the selection is
	 * created, changed or retired, so a run that selects never deletes what
	 * a construct it did not select still uses. Absent, every construct.
	 * See {@link selects}.
	 */
	only?: ReadonlySet<string>;
	/**
	 * Runs `apply` and records `action` — or, in a dry run, only records it.
	 * Every write to the provider's account goes through here.
	 */
	change(action: ProvisionAction, apply: () => Promise<void>): Promise<void>;
	/**
	 * Writes keys into the stage's secrets now — not at the end of the run, so
	 * a secret the account shows only once is kept the moment it exists. A
	 * key given `null` is removed: a key the provider wrote for something it
	 * has since deleted. A dry run writes nothing.
	 */
	writeSecrets(values: Record<string, string | null>): Promise<void>;
	/**
	 * Writes DNS records through the stage's DNS providers (`dns`), as the
	 * deploy's own DNS step does — what a certificate's validation record and
	 * a CDN's name, a domain's inbound mail (MX) need. A dry run prints them
	 * and writes nothing.
	 */
	writeDns(records: readonly ProviderDnsRecord[]): Promise<ProviderDnsResult>;
	log(line: string): void;
}

/** One record a provider asks the stage's DNS for. */
export type ProviderDnsRecord =
	| {
			/** The full name: `_abc.files.example.com`. */
			host: string;
			type: 'CNAME';
			value: string;
	  }
	| {
			/** The full name: `example.com`, `*.example.com`. */
			host: string;
			type: 'MX';
			/** The mail server: `inbound-smtp.eu-west-1.amazonaws.com`. */
			value: string;
			/** Lower is preferred: `10`. */
			priority: number;
	  };

/** What writing a provider's records came to. */
export interface ProviderDnsResult {
	/**
	 * Hosts no DNS provider wrote — under no domain in `dns`, or a `manual`
	 * one — printed for the person to create.
	 */
	manual: string[];
}

/** What `verify()` is handed. */
export interface VerifyContext<C extends ProviderConfig> {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	stage: string;
	config: C;
	/** The stage's secrets, by key. */
	secrets: Readonly<Record<string, string>>;
	/**
	 * What the stage's state records, by key — how a provider knows a key it
	 * checks was issued moments ago. Absent when nothing was read.
	 */
	resources?: Readonly<Record<string, ResourceRecord>>;
	/** Progress worth printing: waiting on something. */
	log?: (line: string) => void;
}

/** Where a provider's provisioning credentials are looked for. */
export interface CredentialLookup {
	stage: string;
	/** `--profile`, when given: the AWS profile for the stage's account. */
	profile?: string;
	/** `--project`, when given: the Google Cloud project for the stage. */
	project?: string;
	env: NodeJS.ProcessEnv;
	/** The CLI's home, for stored logins. */
	home?: string;
}

/**
 * A provider. `C` is its config entry, `K` its provisioning credential.
 *
 * Built-ins are registered in `providers/registry.ts`, the way a deploy
 * target's built-ins are.
 */
export interface ResourceProvider<
	C extends ProviderConfig = ProviderConfig,
	K = unknown,
> {
	readonly kind: ProviderKind;
	/** What `provider:` names it. */
	readonly name: string;
	/**
	 * The cloud whose account it provisions in — what `stageClouds` reads to
	 * know a stage needs that cloud's credentials, in CI and on a deploy.
	 */
	readonly cloud: ProviderCloud;
	/**
	 * Its config entry checked: returns it, or throws a named error saying
	 * what is wrong — what the workspace schema runs.
	 */
	check(stage: string, config: ProviderConfig): C;
	/** How its provisioning credentials are supplied, for messages. */
	readonly provisioning: {
		/** The environment variables it reads. */
		env: readonly string[];
		/** A `gkm login --provider` name, where it has one. */
		login?: string;
		/** One line saying how to supply them. */
		describe: string;
	};
	/** Its provisioning credentials, or `undefined` when there are none. */
	credentials(lookup: CredentialLookup): Promise<K | undefined>;
	/**
	 * The keys it writes into the stage's secrets for these constructs — for
	 * those in `only` alone, when given (see {@link EnsureContext.only}).
	 */
	runtimeKeys(
		manifest: ConstructManifest,
		only?: ReadonlySet<string>,
	): string[];
	ensure(ctx: EnsureContext<C, K>): Promise<void>;
	verify(ctx: VerifyContext<C>): Promise<void>;
	/**
	 * A Google provider: what the stage's CI identity is granted, so a deploy
	 * from GitHub Actions can do what `ensure()` does there — and nothing
	 * more. `gkm deploy:github` grants exactly these to the stage's deploy
	 * service account.
	 */
	ciGrants?(input: CiGrantInput<C>): readonly GoogleCiGrant[];
}

/** What {@link ResourceProvider.ciGrants} is handed. */
export interface CiGrantInput<C extends ProviderConfig> {
	workspace: NormalizedWorkspace;
	stage: string;
	config: C;
	/** `--project`, when given. */
	project?: string;
}

/** One role the stage's CI identity holds in Google Cloud. */
export interface GoogleCiGrant {
	/** The project it is held in. */
	project: string;
	/** `roles/serviceusage.apiKeysAdmin`. */
	role: string;
	/**
	 * Held on this one service account (its email) rather than on the
	 * project — what lets CI read one account's keys and no other's.
	 */
	serviceAccount?: string;
}

/**
 * Whether a run provisions a construct: every one when nothing was selected,
 * else one whose id — or any of `ids`, a bucket's file servers — is.
 */
export function selects(
	only: ReadonlySet<string> | undefined,
	...ids: readonly string[]
): boolean {
	return only === undefined || ids.some((id) => only.has(id));
}

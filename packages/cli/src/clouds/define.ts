/**
 * A cloud: an account providers create things in, and how gkm gets a
 * credential for it — from a person, from what they stored, and in CI.
 *
 * One cloud serves every provider that names it, so one `gkm login` does for
 * everything a package creates. `aws` and `google` are written with this too
 * (`clouds/builtins.ts`); nothing in gkm asks which a cloud is.
 */

import { GkmError } from '../errors';

/** The mark {@link defineCloud} leaves: how a package's exports are read. */
const CLOUD = Symbol.for('gkm.cloud');

/** A login kept in the CLI's home by `gkm login --provider <cloud>`. */
export interface StoredLogin {
	token: string;
	refreshToken?: string;
	/** When the token stops working, as an ISO date. */
	expiresAt?: string;
	/** Whatever else the cloud's own login returned. */
	[key: string]: unknown;
}

/** What a cloud finds a credential for a stage from. */
export interface CloudCredentialLookup {
	stage: string;
	/** The deploying process's environment: what CI hands it. */
	env: NodeJS.ProcessEnv;
	/** The login `gkm login --provider <name>` stored, if there is one. */
	stored(name: string): StoredLogin | undefined;
	/**
	 * In a CI job that may ask for one, the job's OIDC token for the audience
	 * the cloud's `ci.oidc` names. Undefined anywhere else.
	 */
	idToken(): Promise<string | undefined>;
	/** `--profile`, when given. */
	profile?: string;
	/** `--project`, when given. */
	project?: string;
	/** The CLI's home, for stored logins. */
	home?: string;
}

/** RFC 8628: a code a person confirms in a browser. */
export interface DeviceLogin {
	/** The device authorization endpoint. */
	start: string;
	/** The token endpoint, polled until the person confirms. */
	token: string;
	/** Defaults to `gkm`. */
	clientId?: string;
	scope?: string;
}

/** What a cloud's own login is handed. */
export interface CloudLoginContext {
	/** Ask the person at the terminal. */
	ask(question: string, options?: { hidden?: boolean }): Promise<string>;
	log(line: string): void;
	/** `--token`, when given. */
	token?: string;
	/** `--endpoint`, when given. */
	endpoint?: string;
}

/** How a person signs in. */
export type CloudLogin =
	| { device: DeviceLogin }
	/** A token they paste, and where to make one. */
	| { token: { url?: string; hint?: string } }
	/** Anything else: returns what to store. */
	| ((context: CloudLoginContext) => Promise<StoredLogin>);

/** How a CI job gets a credential. */
export type CloudCi =
	/** A secret of the stage's GitHub environment, by name. */
	| { secret: string }
	/** The job's own OIDC token, exchanged by `credentials`. */
	| { oidc: { audience?: string } };

/** A cloud, as {@link defineCloud} is given it. */
export interface CloudDefinition<Credential = unknown> {
	/** What `gkm login --provider` and `credentials` call it. */
	name: string;
	login?: CloudLogin;
	/** A credential for a stage, or `undefined` when there is none. */
	credentials(
		lookup: CloudCredentialLookup,
	): Credential | undefined | Promise<Credential | undefined>;
	ci?: CloudCi;
	/** How a credential is supplied, for messages. Derived when absent. */
	describe?: {
		/** On a person's machine: "`gkm login --provider acme`". */
		machine?: string;
		/** In a stage's CI job. */
		ci?: (stage: string) => string;
	};
}

/** A cloud: what {@link defineCloud} returns. */
export type Cloud<Credential = unknown> = Readonly<CloudDefinition<Credential>>;

/** A cloud's definition is not one. */
export class CloudInvalid extends GkmError {
	constructor(
		readonly cloud: string,
		readonly reason: string,
	) {
		super(`defineCloud('${cloud}'): ${reason}`);
		this.name = 'CloudInvalid';
	}
}

/**
 * A cloud, typed from what its `credentials` returns.
 *
 * ```ts
 * export const acmeCloud = defineCloud({
 *   name: 'acme',
 *   login: { device: { start: 'https://auth.acme.dev/device', token: 'https://auth.acme.dev/token' } },
 *   credentials: ({ env, stored }) => env.ACME_TOKEN ?? stored('acme')?.token,
 *   ci: { secret: 'ACME_TOKEN' },
 * });
 * ```
 *
 * @throws {CloudInvalid} for a name that is no single word, or a CI secret
 *   GitHub could not hold
 */
export function defineCloud<Credential>(
	definition: CloudDefinition<Credential>,
): Cloud<Credential> {
	const { name, ci } = definition;
	if (!/^[a-z][a-z0-9-]*$/.test(name ?? '')) {
		throw new CloudInvalid(
			String(name),
			`its name is what a person types after gkm login --provider: lower-case letters, digits and hyphens.`,
		);
	}
	if (ci && 'secret' in ci && !/^[A-Z][A-Z0-9_]*$/.test(ci.secret)) {
		throw new CloudInvalid(
			name,
			`ci.secret is '${ci.secret}'; a CI secret is an environment variable's name, like ACME_TOKEN.`,
		);
	}
	return Object.freeze(
		Object.defineProperty({ ...definition }, CLOUD, { value: true }),
	);
}

export function isCloud(value: unknown): value is Cloud {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { [CLOUD]?: unknown })[CLOUD] === true
	);
}

/** How a person supplies `cloud`'s credential on their machine. */
export function machineCredentials(cloud: Cloud): string {
	return (
		cloud.describe?.machine ??
		[
			...(cloud.ci && 'secret' in cloud.ci ? [cloud.ci.secret] : []),
			...(cloud.login ? [`gkm login --provider ${cloud.name}`] : []),
		].join(', or ')
	);
}

/** What a stage's CI job needs for `cloud`. */
export function ciCredentials(cloud: Cloud, stage: string): string {
	if (cloud.describe?.ci) return cloud.describe.ci(stage);
	if (!cloud.ci) return `a credential for ${cloud.name} it can find`;
	if ('secret' in cloud.ci) {
		return (
			`the '${stage}' environment's ${cloud.ci.secret} secret ` +
			`(gh secret set ${cloud.ci.secret} --env ${stage})`
		);
	}
	return 'permission to ask for an OIDC token (permissions: id-token: write)';
}

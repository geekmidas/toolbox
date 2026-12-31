/**
 * Asking a cloud for a credential: what was handed to the deploy, else what
 * the cloud itself finds.
 */

import { readCredentials } from '../auth/credentials';
import { GkmError } from '../errors';
import type { CredentialLookup } from '../providers/types.js';
import type { Cloud, CloudCredentialLookup } from './define';

/** GitHub refused the job an OIDC token it is set up to ask for. */
export class IdTokenRefused extends GkmError {
	constructor(
		readonly cloud: string,
		readonly status: number,
	) {
		super(
			`GitHub answered ${status} when the job asked for its OIDC token for ` +
				`${cloud}. The job needs permissions: id-token: write.`,
		);
		this.name = 'IdTokenRefused';
	}
}

/** The job's OIDC token, where the environment says how to ask for one. */
async function githubIdToken(
	cloud: Cloud,
	env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
	if (!cloud.ci || !('oidc' in cloud.ci)) return undefined;
	const url = env.ACTIONS_ID_TOKEN_REQUEST_URL;
	const bearer = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
	if (!url || !bearer) return undefined;

	const request = new URL(url);
	if (cloud.ci.oidc.audience) {
		request.searchParams.set('audience', cloud.ci.oidc.audience);
	}
	const response = await fetch(request, {
		headers: { authorization: `Bearer ${bearer}` },
	});
	if (!response.ok) throw new IdTokenRefused(cloud.name, response.status);
	return ((await response.json()) as { value: string }).value;
}

/** What `cloud.credentials` is handed, from a provider's own lookup. */
export async function cloudLookup(
	cloud: Cloud,
	lookup: CredentialLookup,
): Promise<CloudCredentialLookup> {
	const logins =
		(await readCredentials(lookup.home ? { home: lookup.home } : undefined))
			.clouds ?? {};
	return {
		...lookup,
		stored: (name) => (Object.hasOwn(logins, name) ? logins[name] : undefined),
		idToken: () => githubIdToken(cloud, lookup.env),
	};
}

/** `cloud`'s credential for the stage, or `undefined` when there is none. */
export async function cloudCredential<Credential>(
	cloud: Cloud<Credential>,
	lookup: CredentialLookup,
): Promise<Credential | undefined> {
	return cloud.credentials(await cloudLookup(cloud, lookup));
}

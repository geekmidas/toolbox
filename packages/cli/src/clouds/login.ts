/**
 * `gkm login --provider <cloud>`, for a cloud a package registers: the login
 * it describes — a code confirmed in a browser, a token to paste, or its own
 * function — run at this terminal, and what it returns kept in the CLI's home.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import {
	type CredentialOptions,
	readCredentials,
	writeCredentials,
} from '../auth/credentials';
import { GkmError } from '../errors';
import { registeredClouds } from '../extend/packages';
import { prompt } from '../prompt';
import {
	type Cloud,
	type DeviceLogin,
	machineCredentials,
	type StoredLogin,
} from './define';

/** What `gkm login` signs in to that is no cloud: gkm's own, by name. */
export const LOGIN_SERVICES = [
	'dokploy',
	'hostinger',
	'godaddy',
	'cloudflare',
] as const;

export type LoginService = (typeof LOGIN_SERVICES)[number];

export function isLoginService(name: string): name is LoginService {
	return (LOGIN_SERVICES as readonly string[]).includes(name);
}

/** `--provider` names nothing gkm or an installed package signs in to. */
export class UnknownLoginProvider extends GkmError {
	constructor(
		readonly provider: string,
		readonly known: readonly string[],
	) {
		super(
			`There is no '${provider}' to log in to. It takes ${known.join(', ')}. ` +
				`A package's cloud is found once the package is in the workspace ` +
				`root's dependencies.`,
		);
		this.name = 'UnknownLoginProvider';
	}
}

/** A cloud with no login of its own: its credentials come another way. */
export class CloudHasNoLogin extends GkmError {
	constructor(
		readonly cloud: string,
		readonly instead: string,
	) {
		super(
			`gkm stores no login for ${cloud}${instead ? `. Supply ${instead}` : ''}.`,
		);
		this.name = 'CloudHasNoLogin';
	}
}

/** The cloud did not give a login: denied, timed out, or not understood. */
export class CloudLoginFailed extends GkmError {
	constructor(
		readonly cloud: string,
		readonly reason: string,
	) {
		super(`Not logged in to ${cloud}: ${reason}. Run gkm login again.`);
		this.name = 'CloudLoginFailed';
	}
}

export interface CloudLoginDeps {
	ask?: (question: string, options?: { hidden?: boolean }) => Promise<string>;
	log?: (line: string) => void;
	/** Between two polls of the token endpoint. */
	wait?: (ms: number) => Promise<unknown>;
}

export interface CloudLoginOptions extends CredentialOptions {
	/** `--token`. */
	token?: string;
	/** `--endpoint`. */
	endpoint?: string;
}

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
/** RFC 8628: the wait where the server names none, and what `slow_down` adds. */
const DEFAULT_INTERVAL_S = 5;
const SLOW_DOWN_S = 5;
const DEFAULT_LIFETIME_S = 900;

async function post(
	cloud: string,
	url: string,
	form: Record<string, string>,
): Promise<{ status: number; body: Record<string, unknown> }> {
	const response = await fetch(url, {
		method: 'POST',
		headers: { accept: 'application/json' },
		body: new URLSearchParams(form),
	});
	const body = await response.json().catch(() => undefined);
	if (typeof body !== 'object' || body === null) {
		throw new CloudLoginFailed(
			cloud,
			`${url} answered ${response.status} with no JSON`,
		);
	}
	return {
		status: response.status,
		body: body as Record<string, unknown>,
	};
}

async function deviceLogin(
	cloud: string,
	device: DeviceLogin,
	deps: Required<CloudLoginDeps>,
): Promise<StoredLogin> {
	const client = { client_id: device.clientId ?? 'gkm' };
	const { status, body: started } = await post(cloud, device.start, {
		...client,
		...(device.scope ? { scope: device.scope } : {}),
	});
	const { device_code: code, user_code: userCode } = started;
	const where = started.verification_uri_complete ?? started.verification_uri;
	if (
		typeof code !== 'string' ||
		typeof userCode !== 'string' ||
		typeof where !== 'string'
	) {
		throw new CloudLoginFailed(
			cloud,
			`${device.start} answered ${status} without a code to confirm`,
		);
	}
	deps.log(`\n  Open ${where}\n  and confirm the code ${userCode}\n`);

	let interval = Number(started.interval ?? DEFAULT_INTERVAL_S);
	let left = Number(started.expires_in ?? DEFAULT_LIFETIME_S);
	while (left > 0) {
		await deps.wait(interval * 1000);
		left -= Math.max(interval, 1);
		const { body } = await post(cloud, device.token, {
			...client,
			grant_type: DEVICE_GRANT,
			device_code: code,
		});
		if (typeof body.access_token === 'string') {
			return {
				token: body.access_token,
				...(typeof body.refresh_token === 'string'
					? { refreshToken: body.refresh_token }
					: {}),
				...(typeof body.expires_in === 'number'
					? {
							expiresAt: new Date(
								Date.now() + body.expires_in * 1000,
							).toISOString(),
						}
					: {}),
			};
		}
		if (body.error === 'slow_down') interval += SLOW_DOWN_S;
		else if (body.error !== 'authorization_pending') {
			throw new CloudLoginFailed(
				cloud,
				String(body.error_description ?? body.error ?? 'it gave no token'),
			);
		}
	}
	throw new CloudLoginFailed(cloud, 'the code was not confirmed in time');
}

/** Run `cloud`'s login, and return what it gave. Nothing is stored. */
export async function signIn(
	cloud: Cloud,
	options: CloudLoginOptions = {},
	given: CloudLoginDeps = {},
): Promise<StoredLogin> {
	const deps: Required<CloudLoginDeps> = {
		ask:
			given.ask ??
			((question, asked) =>
				prompt(question, {
					...asked,
					instead: 'Please provide --token option.',
				})),
		log: given.log ?? ((line) => console.log(line)),
		wait: given.wait ?? sleep,
	};
	const { login } = cloud;
	if (!login) throw new CloudHasNoLogin(cloud.name, machineCredentials(cloud));
	if (typeof login === 'function') {
		return login({
			ask: deps.ask,
			log: deps.log,
			...(options.token ? { token: options.token } : {}),
			...(options.endpoint ? { endpoint: options.endpoint } : {}),
		});
	}
	if (options.token) return { token: options.token };
	if ('device' in login) return deviceLogin(cloud.name, login.device, deps);

	const { url, hint } = login.token;
	if (url) deps.log(`\n  Create a token at ${url}`);
	if (hint) deps.log(`  ${hint}`);
	const token = (await deps.ask('Token: ', { hidden: true })).trim();
	if (!token) throw new CloudLoginFailed(cloud.name, 'no token was given');
	return { token };
}

/** The cloud `name` is, from gkm or a package the workspace root installs. */
export async function cloudNamed(name: string, root: string): Promise<Cloud> {
	const clouds = await registeredClouds(root);
	const found = clouds.find((cloud) => cloud.name === name);
	if (!found) {
		throw new UnknownLoginProvider(name, [
			...LOGIN_SERVICES,
			...clouds.filter((cloud) => cloud.login).map((cloud) => cloud.name),
		]);
	}
	return found;
}

/** `gkm login --provider <cloud>`. */
export async function cloudLoginCommand(
	name: string,
	root: string,
	options: CloudLoginOptions = {},
	deps: CloudLoginDeps = {},
): Promise<void> {
	const log = deps.log ?? ((line: string) => console.log(line));
	const cloud = await cloudNamed(name, root);
	log(`\n🔐 Logging in to ${cloud.name}...`);
	const login = await signIn(cloud, options, deps);
	const stored = await readCredentials(options);
	await writeCredentials(
		{ ...stored, clouds: { ...stored.clouds, [cloud.name]: login } },
		options,
	);
	log(`\n✓ Logged in to ${cloud.name}.`);
}

/** Forget a cloud's login. Whether there was one. */
export async function removeCloudLogin(
	name: string,
	options?: CredentialOptions,
): Promise<boolean> {
	const stored = await readCredentials(options);
	if (!stored.clouds || !Object.hasOwn(stored.clouds, name)) return false;
	const { [name]: _removed, ...clouds } = stored.clouds;
	await writeCredentials({ ...stored, clouds }, options);
	return true;
}

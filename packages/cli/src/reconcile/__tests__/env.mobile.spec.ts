import type { ConstructManifest } from '@geekmidas/manifest';
import { environmentReads, provisionOrder } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { portKeys } from '../containers';
import { envFor } from '../env';
import { lanAddress } from '../lan';
import { planFor } from '../plan';
import { TEST_CREDENTIALS } from './__helpers__/credentials';

/**
 * A browser and a phone calling the same two surfaces: what the local target
 * resolves differs only where a phone cannot do what a browser does.
 */
const manifest = {
	Api: {
		kind: 'rest-api',
		id: 'Api',
		path: 'apps/api',
		provides: ['API_URL', 'API_TRUSTED_ORIGINS', 'API_COOKIE_DOMAIN'],
		endpoints: [],
	},
	Auth: {
		kind: 'rest-api',
		id: 'Auth',
		path: 'apps/auth',
		provides: ['AUTH_URL', 'AUTH_TRUSTED_ORIGINS', 'AUTH_COOKIE_DOMAIN'],
		endpoints: [],
	},
	Web: {
		kind: 'site',
		id: 'Web',
		environment: {
			client: environmentReads(
				['WEB_URL', 'API_URL', 'AUTH_URL'],
				['WEB_URL', 'API_URL', 'AUTH_URL'],
				true,
			),
		},
		variant: 'next',
		app: { path: 'apps/web' },
		dependencies: [
			{ target: 'Api', kind: 'rest-api' },
			{ target: 'Auth', kind: 'rest-api' },
		],
		provides: ['WEB_URL'],
	},
	App: {
		kind: 'mobile-app',
		id: 'App',
		environment: {
			client: environmentReads(
				['APP_SCHEME', 'API_URL', 'AUTH_URL'],
				['APP_SCHEME', 'API_URL', 'AUTH_URL'],
				true,
			),
		},
		variant: 'expo',
		app: { path: 'apps/app' },
		dependencies: [
			{ target: 'Api', kind: 'rest-api' },
			{ target: 'Auth', kind: 'rest-api' },
		],
		provides: ['APP_SCHEME'],
	},
} as const satisfies ConstructManifest;

const LAN = '192.168.1.20';
const addresses = {
	Api: 'http://localhost:3000',
	Auth: 'http://localhost:3001',
	Web: 'http://localhost:3002',
};

/** `null` for a machine on no network. */
const env = (lan: string | null = LAN, metroPorts?: Record<string, number>) => {
	const plan = planFor(manifest, 'dev', provisionOrder(manifest), {
		localStage: 'dev',
	});
	const ports = Object.fromEntries(
		portKeys(plan.containers).map((key, index) => [key, 28000 + index]),
	);
	return envFor(plan, {
		credentials: TEST_CREDENTIALS,
		ports,
		project: 'shop',
		addresses,
		...(lan ? { lanAddress: lan } : {}),
		...(metroPorts ? { metroPorts } : {}),
	});
};

describe('a mobile app on a local stage', () => {
	it('answers on its scheme — the same on every stage', () => {
		expect(env().APP_SCHEME).toBe('shop');
	});

	it('is built with each surface’s own port, which a phone can reach', () => {
		// The browser gets the edge's hostname; a phone cannot resolve it, and
		// the edge routes by it, so the app gets the port it swaps a host into.
		const resolved = env();
		expect(resolved.EXPO_PUBLIC_API_URL).toBe('http://localhost:3000');
		expect(resolved.EXPO_PUBLIC_AUTH_URL).toBe('http://localhost:3001');
		expect(resolved.NEXT_PUBLIC_API_URL).toMatch(/^https:\/\/.+\.localhost:/);
	});

	it('is trusted by what it calls: its scheme, and Expo Go on this machine', () => {
		const origins = env().AUTH_TRUSTED_ORIGINS!.split(',');

		expect(origins).toContain('shop://');
		expect(origins).toContain('shop://*');
		expect(origins).toContain(`exp://${LAN}:*`);
		expect(origins).toContain('exp://localhost:*');
		// The browser is still there, and no subnet is.
		expect(origins.some((o) => o.startsWith('https://'))).toBe(true);
		expect(origins.join(',')).not.toContain('*.*');
		expect(env().API_TRUSTED_ORIGINS).toContain('shop://');
	});

	it('trusts Expo Go on Metro’s exact port when the workspace placed it', () => {
		const origins = env(LAN, { App: 8081 }).AUTH_TRUSTED_ORIGINS!.split(',');

		expect(origins).toContain(`exp://${LAN}:8081`);
		expect(origins).toContain('exp://localhost:8081');
		expect(
			origins.some((o) => o.startsWith('exp://') && o.includes(':*')),
		).toBe(false);
	});

	it('gives the auth server the address a phone reaches it on', () => {
		expect(env().AUTH_DEVICE_URL).toBe(`http://${LAN}:3001`);
	});

	it('gives no device address on a machine with no network', () => {
		const resolved = env(null);
		expect(resolved.AUTH_DEVICE_URL).toBeUndefined();
		expect(resolved.AUTH_TRUSTED_ORIGINS).toContain('exp://localhost:*');
	});
});

describe('lanAddress', () => {
	it('is the first private IPv4 address of an interface that is up', () => {
		expect(
			lanAddress({
				lo0: [
					{ address: '127.0.0.1', family: 'IPv4', internal: true } as never,
				],
				utun0: [
					{ address: 'fe80::1', family: 'IPv6', internal: false } as never,
				],
				en0: [
					{ address: '192.168.1.20', family: 'IPv4', internal: false } as never,
				],
			}),
		).toBe('192.168.1.20');
	});

	it('is nothing for a public or link-local address', () => {
		expect(
			lanAddress({
				en0: [
					{ address: '169.254.3.4', family: 'IPv4', internal: false } as never,
					{ address: '8.8.8.8', family: 'IPv4', internal: false } as never,
				],
			}),
		).toBeUndefined();
	});
});

/**
 * The inbox, shared over the same edge a surface's address is: a sign-in link
 * the server just mailed can be opened from the app, rather than fished out of
 * Mailpit by hand (#125).
 */
describe('an app that depends on mail, locally', () => {
	const withMail = {
		Mailer: {
			kind: 'email',
			id: 'Mailer',
			provides: ['MAILER_URL', 'MAILER_FROM'],
		},
		App: {
			kind: 'mobile-app',
			id: 'App',
			variant: 'expo',
			app: { path: 'apps/app' },
			environment: {
				client: environmentReads(
					['MAILER_INBOX_URL'],
					['MAILER_INBOX_URL'],
					true,
				),
			},
			dependencies: [{ target: 'Mailer', kind: 'email' }],
			provides: ['APP_SCHEME'],
		},
		Web: {
			kind: 'site',
			id: 'Web',
			variant: 'static',
			app: { path: 'apps/web' },
			environment: {
				client: environmentReads(
					['MAILER_INBOX_URL'],
					['MAILER_INBOX_URL'],
					true,
				),
			},
			dependencies: [{ target: 'Mailer', kind: 'email' }],
			provides: ['WEB_URL'],
		},
	} as const satisfies ConstructManifest;

	const resolve = () => {
		const plan = planFor(withMail, 'dev', provisionOrder(withMail), {
			localStage: 'dev',
		});
		const ports = Object.fromEntries(
			portKeys(plan.containers).map((key, index) => [key, 28000 + index]),
		);
		return {
			ports,
			env: envFor(plan, {
				ports,
				project: 'shop',
				addresses: {},
				credentials: TEST_CREDENTIALS,
			}),
		};
	};

	it('is handed Mailpit’s inbox — on a phone and in a browser', () => {
		const { env, ports } = resolve();
		const inbox = `http://localhost:${ports['mailpit-web']}`;

		expect(env.MAILER_INBOX_URL).toBe(inbox);
		expect(env.EXPO_PUBLIC_MAILER_INBOX_URL).toBe(inbox);
		expect(env.VITE_MAILER_INBOX_URL).toBe(inbox);
	});

	it('is never handed the SMTP URL, which carries the credentials', () => {
		const { env } = resolve();

		expect(env).not.toHaveProperty('EXPO_PUBLIC_MAILER_URL');
		expect(env).not.toHaveProperty('VITE_MAILER_URL');
		expect(env).not.toHaveProperty('EXPO_PUBLIC_MAILER_FROM');
	});
});

/**
 * A bucket whose links a surface hands a phone: a photo URL the API built is
 * opened on the device, which resolves no `*.localhost` host and reaches no
 * `localhost` (#335).
 */
describe('a bucket whose links reach a phone, locally', () => {
	const withBuckets = (
		app: 'Api' | 'Web',
		processors: { prefix: string }[] = [],
	) =>
		({
			Documents: {
				kind: 'objects',
				id: 'Documents',
				provides: ['DOCUMENTS_CONNECTION_STRING'],
			},
			Photos: {
				kind: 'objects',
				id: 'Photos',
				provides: ['PHOTOS_CONNECTION_STRING'],
			},
			Assets: {
				kind: 'file-server',
				id: 'Assets',
				of: 'Photos',
				open: ['**'],
				...(processors.length ? { processors } : {}),
				provides: ['ASSETS_URL'],
			},
			// The buckets are an endpoint's, as `.dependsOn([…])` declares them
			// (#337) — not the surface's.
			Api: {
				kind: 'rest-api',
				id: 'Api',
				path: 'apps/api',
				provides: ['API_URL', 'API_TRUSTED_ORIGINS', 'API_COOKIE_DOMAIN'],
				endpoints: [
					{
						id: 'ApiGET/trips/:id',
						handler: 'endpoints/trips.ts#getTrip',
						method: 'GET',
						path: '/trips/:id',
						dependencies: [
							{ target: 'Documents', kind: 'objects' },
							{ target: 'Assets', kind: 'file-server' },
						],
					},
				],
			},
			Caller: {
				kind: app === 'Api' ? 'mobile-app' : 'site',
				id: 'Caller',
				variant: app === 'Api' ? 'expo' : 'static',
				app: { path: 'apps/caller' },
				dependencies: [{ target: 'Api', kind: 'rest-api' }],
				provides: [app === 'Api' ? 'CALLER_SCHEME' : 'CALLER_URL'],
			},
		}) as unknown as ConstructManifest;

	const resolve = (
		manifest: ConstructManifest,
		/** `null` for a machine on no network. */
		lan: string | null = LAN,
	) => {
		const plan = planFor(manifest, 'dev', provisionOrder(manifest), {
			localStage: 'dev',
		});
		const ports = Object.fromEntries(
			portKeys(plan.containers).map((key, index) => [key, 28000 + index]),
		);
		return {
			minio: ports.minio,
			env: envFor(plan, {
				ports,
				project: 'shop',
				addresses: { Api: 'http://localhost:3000' },
				credentials: TEST_CREDENTIALS,
				...(lan ? { lanAddress: lan } : {}),
			}),
		};
	};

	it('presigns against MinIO on the LAN address', () => {
		const { env, minio } = resolve(withBuckets('Api'));

		expect(env.DOCUMENTS_CONNECTION_STRING).toContain(
			`endpoint=http://${LAN}:${minio}&`,
		);
	});

	it('serves a file server’s links from MinIO on the LAN address', () => {
		const { env, minio } = resolve(withBuckets('Api'));

		expect(env.ASSETS_URL).toBe(`http://${LAN}:${minio}/photos`);
	});

	it('keeps a file server with processors behind the edge', () => {
		const { env } = resolve(withBuckets('Api', [{ prefix: '/i/' }]));

		expect(env.ASSETS_URL).toMatch(/^https:\/\/.+\.shop\.localhost:/);
	});

	it('stays on localhost when only a browser calls the surface', () => {
		const { env, minio } = resolve(withBuckets('Web'));

		expect(env.DOCUMENTS_CONNECTION_STRING).toContain(
			`endpoint=http://localhost:${minio}&`,
		);
		expect(env.ASSETS_URL).toMatch(/^https:\/\/.+\.shop\.localhost:/);
	});

	it('stays on localhost on a machine with no network', () => {
		const { env, minio } = resolve(withBuckets('Api'), null);

		expect(env.DOCUMENTS_CONNECTION_STRING).toContain(
			`endpoint=http://localhost:${minio}&`,
		);
	});
});

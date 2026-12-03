import { describe, expect, it } from 'vitest';
import type { ConstructManifest, PublicDeclaration } from '../declaration';
import { publicEnvFor } from '../derive';
import {
	isMapsCallerKey,
	mapsCallerOf,
	mapsEnvironment,
	mapsKeyOf,
	mapsRoleOf,
} from '../maps';

const edge = { target: 'Maps', kind: 'maps' } as const;
const site = {
	kind: 'site',
	id: 'Web',
	variant: 'next',
	app: { path: 'apps/web' },
	environment: {
		client: mapsEnvironment('Maps', {
			construct: 'Web',
			side: 'client',
			relation: 'caller',
		}),
	},
	dependencies: [edge],
} as unknown as PublicDeclaration;
const app = {
	kind: 'mobile-app',
	id: 'App',
	variant: 'expo',
	android: { package: 'com.shop.app' },
	ios: { bundleIdentifier: 'com.shop.app' },
	app: { path: 'apps/app' },
	environment: {
		client: mapsEnvironment('Maps', {
			construct: 'App',
			side: 'client',
			relation: 'caller',
			mobile: ['android', 'ios'],
		}),
	},
	dependencies: [edge],
} as unknown as PublicDeclaration;

const manifest = {
	Maps: { kind: 'maps', id: 'Maps', apis: ['maps'] },
	Geocode: {
		kind: 'function',
		id: 'Geocode',
		handler: 'geocode.ts#handler',
		dependencies: [edge],
	},
	Web: site,
	App: app,
} as unknown as ConstructManifest;

describe("who holds a Maps construct's keys", () => {
	it('records separate holders for a site bundle and its server', () => {
		const client = mapsEnvironment('Maps', {
			construct: 'Web',
			side: 'client',
			relation: 'caller',
		});
		const server = mapsEnvironment('Maps', {
			construct: 'Web',
			side: 'server',
			relation: 'caller',
		});

		expect(client.MAPS_BROWSER_KEY).toMatchObject({
			public: true,
			source: 'provisioned',
			holder: { construct: 'Web', side: 'client' },
		});
		expect(server.MAPS_API_KEY).toMatchObject({
			public: false,
			source: 'provisioned',
			holder: { construct: 'Web', side: 'server' },
		});
	});

	it("keeps each caller's own key under the role's name and the caller's", () => {
		expect(mapsKeyOf('Maps', 'browserKey', 'Web')).toBe('MAPS_BROWSER_KEY_WEB');
		expect(mapsKeyOf('StoreMaps', 'apiKey', 'AdminApi')).toBe(
			'STORE_MAPS_API_KEY_ADMIN_API',
		);
	});

	it.for([
		['MAPS_ANDROID_KEY', 'androidKey'],
		['MAPS_API_KEY', 'apiKey'],
		['MAPS_BROWSER_KEY_WEB', undefined],
		['ORDERS_URL', undefined],
	] as const)('reads %s as the role %s', ([key, role]) => {
		expect(mapsRoleOf('Maps', key)).toBe(role);
	});

	it.for([
		['MAPS_BROWSER_KEY_WEB', true],
		['MAPS_API_KEY_JOBS', true],
		['MAPS_API_KEY', false],
		['MAPS_API_KEY_', false],
		['OTHER_API_KEY_WEB', false],
		['STRIPE_KEY', false],
	] as const)('%s is a caller key: %s', ([key, expected]) => {
		expect(isMapsCallerKey(manifest, key)).toBe(expected);
	});

	it.for([
		['MAPS_BROWSER_KEY_WEB', { role: 'browserKey', caller: 'WEB' }],
		['MAPS_API_KEY_ADMIN_APP', { role: 'apiKey', caller: 'ADMIN_APP' }],
		['MAPS_ANDROID_KEY_APP', { role: 'androidKey', caller: 'APP' }],
		['MAPS_API_KEY', undefined],
		['MAPS_API_KEYRING', undefined],
	] as const)('reads %s against the role names exactly', ([key, expected]) => {
		expect(mapsCallerOf('Maps', key)).toEqual(expected);
	});

	it("inlines a site's browser key, and no other", () => {
		expect(publicEnvFor(site, manifest)).toMatchObject({
			NEXT_PUBLIC_MAPS_BROWSER_KEY: 'MAPS_BROWSER_KEY',
		});
		expect(Object.keys(publicEnvFor(site, manifest))).not.toContain(
			'NEXT_PUBLIC_MAPS_ANDROID_KEY',
		);
	});

	it("inlines a mobile app's own keys, and not the browser's", () => {
		expect(Object.keys(publicEnvFor(app, manifest)).sort()).toEqual([
			'EXPO_PUBLIC_MAPS_ANDROID_KEY',
			'EXPO_PUBLIC_MAPS_IOS_KEY',
		]);
	});
});

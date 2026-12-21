import { describe, expect, it } from 'vitest';
import type { ConstructManifest, PublicDeclaration } from '../declaration';
import { publicEnvFor } from '../derive';
import {
	isMapsCallerKey,
	mapsAndroidCert,
	mapsCallerOf,
	mapsCredentialValue,
	mapsEnvironment,
	mapsHolderFor,
	mapsKeyOf,
	mapsRoleOf,
	mobileMapsKeys,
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

	it('looks up credentials only for actual Maps holders', () => {
		const read = site.environment!.client!.MAPS_BROWSER_KEY!;
		expect(mapsHolderFor(manifest, read)).toEqual({
			maps: 'Maps',
			role: 'browserKey',
			caller: 'Web',
			key: 'MAPS_BROWSER_KEY',
		});
		expect(mapsHolderFor({}, read)).toBeUndefined();
		expect(
			mapsHolderFor(manifest, { ...read, name: 'MAPS_UNKNOWN_KEY' }),
		).toBeUndefined();
		expect(
			mapsHolderFor(manifest, {
				name: read.name,
				required: true,
				public: true,
				source: 'stored',
			}),
		).toBeUndefined();
		if (read.source !== 'provisioned')
			throw new Error('Expected a provisioned Maps read');
		const { from: _, ...unbound } = read;
		expect(mapsHolderFor(manifest, unbound)).toBeUndefined();
		expect(
			mapsCredentialValue('Maps', 'browserKey', 'Web', {
				MAPS_BROWSER_KEY_WEB: 'own',
				MAPS_BROWSER_KEY: 'shared',
			}),
		).toBe('own');
		expect(
			mapsCredentialValue('Maps', 'browserKey', 'Web', {
				MAPS_BROWSER_KEY: 'shared',
				MAPS_BROWSER_KEY_OTHER: 'other',
			}),
		).toBe('shared');
		expect(
			mapsCredentialValue('Maps', 'browserKey', 'Web', {}),
		).toBeUndefined();
		expect(
			mapsEnvironment('Maps', {
				construct: 'Maps',
				side: 'server',
				relation: 'self',
			}),
		).toEqual({});
	});

	it("keeps each caller's own key under the role's name and the caller's", () => {
		expect(mapsKeyOf('Maps', 'browserKey', 'Web')).toBe('MAPS_BROWSER_KEY_WEB');
		expect(mapsKeyOf('StoreMaps', 'apiKey', 'AdminApi')).toBe(
			'STORE_MAPS_API_KEY_ADMIN_API',
		);
	});

	it('hands an Android app the certificate beside its key, its rule the stage config’s', () => {
		const android = mapsEnvironment('Maps', {
			construct: 'App',
			side: 'client',
			relation: 'caller',
			mobile: ['android'],
		});

		expect(Object.keys(android).sort()).toEqual([
			'MAPS_ANDROID_CERT',
			'MAPS_ANDROID_KEY',
		]);
		expect(android.MAPS_ANDROID_KEY).toMatchObject({ required: true });
		expect(android.MAPS_ANDROID_CERT).toMatchObject({
			required: false,
			public: true,
			source: 'provisioned',
			holder: { construct: 'App', side: 'client' },
			from: { construct: 'Maps', role: 'androidCert' },
		});
	});

	it('hands an iOS-only app no certificate', () => {
		expect(
			Object.keys(
				mapsEnvironment('Maps', {
					construct: 'App',
					side: 'client',
					relation: 'caller',
					mobile: ['ios'],
				}),
			),
		).toEqual(['MAPS_IOS_KEY']);
	});

	it('never reads the certificate from the stage’s secrets', () => {
		const read = app.environment!.client!.MAPS_ANDROID_CERT!;
		expect(mapsHolderFor(manifest, read)).toEqual({
			maps: 'Maps',
			role: 'androidCert',
			caller: 'App',
			key: 'MAPS_ANDROID_CERT',
		});
		expect(
			mapsCredentialValue('Maps', 'androidCert', 'App', {
				MAPS_ANDROID_CERT_APP: 'stored',
				MAPS_ANDROID_CERT: 'stored',
			}),
		).toBeUndefined();
	});

	it.each([
		[
			['10:00:F8:E3:84:13:6B:CF:D6:CC:1F:FE:7B:D0:5D:B1:42:EA:92:57'],
			'1000F8E384136BCFD6CC1FFE7BD05DB142EA9257',
		],
		[
			[
				'ab:cd:ef:01:23:45:67:89:ab:cd:ef:01:23:45:67:89:ab:cd:ef:01',
				'10:00:F8:E3:84:13:6B:CF:D6:CC:1F:FE:7B:D0:5D:B1:42:EA:92:57',
			],
			'ABCDEF0123456789ABCDEF0123456789ABCDEF01',
		],
		[[], undefined],
		[undefined, undefined],
	])('hands over the first of %j as %s', (sha1, certificate) => {
		expect(mapsAndroidCert(sha1)).toBe(certificate);
	});

	it.for([
		['MAPS_ANDROID_CERT', 'androidCert'],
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
		['MAPS_ANDROID_CERT_APP', false],
		['MAPS_ANDROID_CERT', false],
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
		['MAPS_ANDROID_CERT_APP', undefined],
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
			'EXPO_PUBLIC_MAPS_ANDROID_CERT',
			'EXPO_PUBLIC_MAPS_ANDROID_KEY',
			'EXPO_PUBLIC_MAPS_IOS_KEY',
		]);
	});

	it("names a mobile app's values as the bundle inlines them", () => {
		const names = mobileMapsKeys();
		expect(Object.keys(publicEnvFor(app, manifest)).sort()).toEqual(
			[names.androidCert, names.android, names.ios].sort(),
		);
	});
});

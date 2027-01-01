import type { ConstructManifest, SiteDeclaration } from '@geekmidas/manifest';
import {
	mapsCredentialValue,
	mapsEnvironment,
	mapsKeyOf,
} from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { processEnv, processServerEnvironment } from '../apps';
import { appCaller, mapsHolders } from '../mapsKeys';
import { MapsAndroidCertMissing } from '../mapsStage';

/**
 * Who holds each `Maps` key, and what one of them reads: every caller its
 * own key, under the role's name.
 */
const mapsFor = (
	construct: string,
	side: 'server' | 'client',
	mobile?: ('android' | 'ios')[],
) =>
	mapsEnvironment('Maps', {
		construct,
		side,
		relation: 'caller',
		...(mobile ? { mobile } : {}),
	});
const edge = { target: 'Maps', kind: 'maps' };
const PLAY = '10:00:F8:E3:84:13:6B:CF:D6:CC:1F:FE:7B:D0:5D:B1:42:EA:92:57';
const EAS = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01';
const site = (id: string) => ({
	kind: 'site',
	id,
	variant: 'static',
	app: { path: `apps/${id.toLowerCase()}` },
	dependencies: [edge],
	environment: { client: mapsFor(id, 'client') },
});
const manifest = {
	Maps: {
		kind: 'maps',
		id: 'Maps',
		apis: ['maps', 'geocoding'],
		provides: [
			'MAPS_API_KEY',
			'MAPS_BROWSER_KEY',
			'MAPS_ANDROID_KEY',
			'MAPS_IOS_KEY',
		],
	},
	Api: {
		kind: 'rest-api',
		id: 'Api',
		path: 'apps/api',
		endpoints: [
			{
				id: 'ApiGET/geocode',
				handler: 'endpoints/geocode.ts#geocode',
				method: 'GET',
				path: '/geocode',
				dependencies: [edge],
			},
		],
		provides: ['API_URL'],
		environment: { server: mapsFor('Api', 'server') },
	},
	Jobs: {
		kind: 'worker',
		id: 'Jobs',
		dependencies: [],
		environment: { server: mapsFor('Jobs', 'server') },
	},
	Nightly: {
		kind: 'cron',
		id: 'Nightly',
		handler: 'crons/nightly.ts#nightly',
		schedule: 'rate(1 day)',
		owner: 'Jobs',
		dependencies: [edge],
	},
	Geocode: {
		kind: 'function',
		id: 'Geocode',
		handler: 'functions/geocode.ts#geocode',
		environment: { server: mapsFor('Geocode', 'server') },
		dependencies: [edge],
	},
	Web: site('Web'),
	Admin: site('Admin'),
	App: {
		kind: 'mobile-app',
		id: 'App',
		variant: 'expo',
		app: { path: 'apps/app' },
		android: { package: 'com.shop.app' },
		environment: { client: mapsFor('App', 'client', ['android']) },
		dependencies: [edge],
	},
} as unknown as ConstructManifest;

describe("who holds a Maps construct's keys", () => {
	it('is each process that reads one, by the role it reads', () => {
		expect(
			mapsHolders(manifest).map(({ role, caller }) => `${role}:${caller}`),
		).toEqual([
			'apiKey:Api',
			'apiKey:Geocode',
			'apiKey:Jobs',
			'browserKey:Admin',
			'browserKey:Web',
			'androidKey:App',
		]);
	});

	it('holds no phone key for a platform the app does not declare', () => {
		expect(
			mapsHolders(manifest).some(
				(holder) => holder.caller === 'App' && holder.role === 'iosKey',
			),
		).toBe(false);
	});

	it('narrows to one construct', () => {
		expect(mapsHolders(manifest, 'Other')).toEqual([]);
	});
});

describe("where a caller's key is kept", () => {
	const web = { maps: 'Maps', role: 'browserKey', caller: 'Web' } as const;

	it('is the caller’s own name, on every stage', () => {
		expect(mapsKeyOf(web.maps, web.role, web.caller)).toBe(
			'MAPS_BROWSER_KEY_WEB',
		);
	});

	it.for([
		[
			'its own',
			{ MAPS_BROWSER_KEY_WEB: 'own', MAPS_BROWSER_KEY: 'shared' },
			'own',
		],
		['the shared one', { MAPS_BROWSER_KEY: 'shared' }, 'shared'],
		['nothing', {}, undefined],
	] as const)('reads %s', ([, stored, value]) => {
		expect(mapsCredentialValue(web.maps, web.role, web.caller, stored)).toBe(
			value,
		);
	});
});

describe('process keys', () => {
	it('hands no process a caller’s own key as a stage key', () => {
		const keys = new Set(
			Object.keys(processServerEnvironment(manifest, { app: 'api' })),
		);

		expect({
			stage: keys?.has('STRIPE_KEY'),
			callers: [...(keys ?? [])].filter((key) => /^MAPS_[A-Z]+_KEY_/.test(key)),
		}).toEqual({ stage: false, callers: [] });
	});
});

describe('one process’s env, as gkm dev and gkm test hand it', () => {
	const stored = {
		MAPS_API_KEY: 'by-hand',
		MAPS_API_KEY_API: 'api-own',
		MAPS_API_KEY_JOBS: 'jobs-own',
		MAPS_BROWSER_KEY_WEB: 'web-own',
	};

	it.for([
		['its app’s own key', { app: 'api', workers: ['Jobs'] }, 'api-own'],
		['its worker’s own key', { workers: ['Jobs'] }, 'jobs-own'],
	] as const)('reads %s under the role’s name', ([, units, value]) => {
		expect(processEnv(manifest, units, stored, {}).MAPS_API_KEY).toBe(value);
	});

	it('falls back to the role’s key set by hand', () => {
		const { MAPS_API_KEY_API: _, MAPS_API_KEY_JOBS: __, ...byHand } = stored;

		expect(processEnv(manifest, { app: 'api' }, byHand, {})).toMatchObject({
			MAPS_API_KEY: 'by-hand',
		});
	});

	it('keeps a server-only Maps edge out of the bundle', () => {
		const web = manifest.Web as SiteDeclaration;
		const withServer = {
			...manifest,
			Web: {
				...web,
				variant: 'next' as const,
				environment: { server: mapsFor('Web', 'server') },
				dependencies: [{ ...web.dependencies[0]!, server: true }],
			},
		};
		const env = processEnv(
			withServer,
			{ app: 'web' },
			{
				...stored,
				MAPS_API_KEY_WEB: 'web-server',
			},
			{},
		);

		expect(env.MAPS_API_KEY).toBe('web-server');
		expect(env).not.toHaveProperty('NEXT_PUBLIC_MAPS_BROWSER_KEY');
		expect(mapsHolders(withServer)).toContainEqual({
			maps: 'Maps',
			caller: 'Web',
			role: 'apiKey',
			key: 'MAPS_API_KEY',
		});
	});

	it('hands an Android app the first certificate its stage’s config names', () => {
		const env = processEnv(
			manifest,
			{ app: 'app' },
			{ MAPS_ANDROID_KEY_APP: 'app-own', MAPS_ANDROID_CERT: 'stored' },
			{},
			{
				stage: 'staging',
				restricted: { Maps: { androidSha1: [PLAY, EAS] } },
			},
		);

		expect({
			key: env.EXPO_PUBLIC_MAPS_ANDROID_KEY,
			cert: env.EXPO_PUBLIC_MAPS_ANDROID_CERT,
		}).toEqual({
			key: 'app-own',
			cert: '1000F8E384136BCFD6CC1FFE7BD05DB142EA9257',
		});
	});

	it('refuses an Android app on a provider’s stage whose config names no certificate', () => {
		expect(() =>
			processEnv(
				manifest,
				{ app: 'app' },
				{ MAPS_ANDROID_KEY_APP: 'app-own' },
				{},
				{ stage: 'staging', restricted: { Maps: { androidSha1: [] } } },
			),
		).toThrow(
			expect.objectContaining({
				constructor: MapsAndroidCertMissing,
				stage: 'staging',
				app: 'App',
				message: expect.stringContaining(
					"android.sha1 in the provider Maps has on 'staging'",
				),
			}),
		);
	});

	it('hands no certificate on a stage whose keys are set by hand', () => {
		const env = processEnv(
			manifest,
			{ app: 'app' },
			{ MAPS_ANDROID_KEY: 'by-hand', MAPS_ANDROID_CERT: 'stored' },
			{},
			{ stage: 'development', restricted: {} },
		);

		expect({
			key: env.EXPO_PUBLIC_MAPS_ANDROID_KEY,
			cert: 'EXPO_PUBLIC_MAPS_ANDROID_CERT' in env,
		}).toEqual({ key: 'by-hand', cert: false });
	});

	it('hands a site no certificate, whatever its stage names', () => {
		const env = processEnv(
			manifest,
			{ app: 'web' },
			stored,
			{},
			{
				stage: 'staging',
				restricted: { Maps: { androidSha1: [PLAY] } },
			},
		);

		expect(
			Object.keys(env).filter((key) => key.includes('MAPS_ANDROID_CERT')),
		).toEqual([]);
	});

	it('lists no holder for the certificate: nothing is made for it', () => {
		expect(
			mapsHolders(manifest).filter((holder) => holder.caller === 'App'),
		).toEqual([
			{
				maps: 'Maps',
				role: 'androidKey',
				caller: 'App',
				key: 'MAPS_ANDROID_KEY',
			},
		]);
	});

	it('hands a site its own browser key, and no one’s server key', () => {
		const env = processEnv(manifest, { app: 'web' }, stored, {});

		expect({
			browser: env.VITE_MAPS_BROWSER_KEY,
			server: env.MAPS_API_KEY,
			callers: Object.keys(env).filter((key) => /^MAPS_[A-Z]+_KEY_/.test(key)),
		}).toEqual({ browser: 'web-own', server: undefined, callers: [] });
	});
});

describe('the construct an app is', () => {
	it.for([
		['api', 'Api'],
		['admin', 'Admin'],
		['jobs', undefined],
	] as const)('%s is %s', ([app, id]) => {
		expect(appCaller(manifest, app)).toBe(id);
	});
});

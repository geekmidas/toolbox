import type { ConstructManifest } from '@geekmidas/manifest';
import {
	assertDerivations,
	dependentsOf,
	InvalidProblemDocsSurface,
	problemDocsReferences,
	UnknownParent,
} from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { Cache } from '../cache';
import { edgeTo, NotAConstruct } from '../construct-interface';
import { KyselyDatabase } from '../database/kysely';
import { MobileApp } from '../mobile-app';
import { RandomPassword } from '../random-password';
import { RestApi } from '../rest-api';
import {
	PrerenderNeedsStaticSite,
	SiteHostsNeedsWildcard,
	SiteHostsNotGet,
	StaticSite,
	WildcardSiteCannotBeRoot,
} from '../site';

const api = new RestApi('Api', {
	path: '.',
	authorizers: ['iam'],
	defaultAuthorizer: 'none',
});

describe('RestApi', () => {
	it('declares one surface providing its address and both caller-derived keys', () => {
		const [surface] = api.declare();

		expect(surface).toMatchObject({
			kind: 'rest-api',
			id: 'Api',
			path: '.',
			authorizers: ['iam'],
			defaultAuthorizer: 'none',
			provides: ['API_URL', 'API_TRUSTED_ORIGINS', 'API_COOKIE_DOMAIN'],
		});
	});

	it('canonicalises its id, so one surface cannot be spelled four ways', () => {
		expect(
			new RestApi('user-api', { path: '.', defaultAuthorizer: 'none' }).id,
		).toBe('UserApi');
	});

	it('leaves its routes to discovery', () => {
		// Discovery already imports every endpoint built from it, so it nests
		// them. Restating any of that on the declaration is how the two come to
		// disagree — and a `routes` glob here duplicated a string `gkm.config.ts`
		// already holds.
		const [surface] = api.declare();

		expect(surface).toMatchObject({ endpoints: [] });
	});
});

describe('StaticSite', () => {
	const site = new StaticSite('Console', { path: 'apps/console' });

	it('declares where it lives and how it is built', () => {
		expect(site.declare()[0]).toMatchObject({
			kind: 'site',
			id: 'Console',
			variant: 'static',
			app: { path: 'apps/console' },
			dependencies: [],
			provides: ['CONSOLE_URL'],
		});
	});

	it('turns an edge into the surface’s caller list', () => {
		// The whole point: nobody writes down who may call the API.
		const console = site.dependsOn([api]);

		const manifest = Object.fromEntries(
			[...api.declare(), ...console.declare()].map((d) => [d.id, d]),
		) as ConstructManifest;

		expect(dependentsOf(manifest, 'Api')).toEqual(['Console']);
	});

	it('documents several surfaces and preserves the references across builder calls', () => {
		const internal = new RestApi('Internal', { path: 'apps/internal' });
		const docs = site
			.documentsErrorsOf(api, { path: '/errors/' })
			.dependsOn([api])
			.documentsErrorsOf(internal, { path: '/internal/errors/' });
		const manifest = Object.fromEntries(
			[...api.declare(), ...internal.declare(), ...docs.declare()].map((d) => [
				d.id,
				d,
			]),
		);

		expect(problemDocsReferences(manifest)).toEqual(
			new Map([
				['Api', { site: site.id, path: '/errors/' }],
				['Internal', { site: site.id, path: '/internal/errors/' }],
			]),
		);
		expect(site.declare()[0]).not.toHaveProperty('documentsErrors');
		expect(dependentsOf(manifest, api.id)).toEqual([site.id]);
		expect(dependentsOf(manifest, site.id)).toEqual([]);
	});

	it('refuses non-HTTP targets', () => {
		expect(() => site.documentsErrorsOf(site, { path: '/errors/' })).toThrow(
			InvalidProblemDocsSurface,
		);
	});

	describe('on every subdomain', () => {
		const hosts = api.get('/tenants/hosts').handle(async () => ({}));

		it('declares its hosts check and the two keys a tenant is read with', () => {
			const app = new StaticSite('App', {
				path: 'apps/app',
				variant: 'next',
				subdomain: '*',
				hosts,
			});

			expect(app.declare()[0]).toMatchObject({
				subdomain: '*',
				hosts: { surface: 'Api', path: '/tenants/hosts' },
				provides: ['APP_URL', 'APP_DOMAIN', 'APP_PROTECTED_SUBDOMAINS'],
			});
		});

		it('names its hosts route by surface and path, without the endpoint', () => {
			const app = new StaticSite('App', {
				path: 'apps/app',
				subdomain: '*',
				hosts: { surface: api, path: '/tenants/hosts' },
			});

			expect(app.declare()[0]).toMatchObject({
				hosts: { surface: 'Api', path: '/tenants/hosts' },
			});
		});

		it('needs no hosts check, and still reads its tenant off the host', () => {
			const app = new StaticSite('App', { path: 'apps/app', subdomain: '*' });
			const [declaration] = app.declare();

			expect(declaration).not.toHaveProperty('hosts');
			expect(declaration).toMatchObject({
				subdomain: '*',
				provides: ['APP_URL', 'APP_DOMAIN', 'APP_PROTECTED_SUBDOMAINS'],
			});
		});

		it('is refused a hosts check on a single host', () => {
			for (const check of [hosts, { surface: api, path: '/tenants/hosts' }]) {
				expect(
					() =>
						new StaticSite('App', {
							path: 'apps/app',
							subdomain: 'app',
							hosts: check,
						}),
				).toThrow(SiteHostsNeedsWildcard);
			}
		});

		it('is refused a hosts check the edge cannot ask with GET', () => {
			const post = api.post('/tenants/hosts').handle(async () => ({}));

			expect(
				() =>
					new StaticSite('App', {
						path: 'apps/app',
						subdomain: '*',
						hosts: post,
					}),
			).toThrow(SiteHostsNotGet);
		});

		it('is refused the base domain', () => {
			expect(
				() =>
					new StaticSite('App', {
						path: 'apps/app',
						subdomain: '*',
						hosts,
						root: true,
					}),
			).toThrow(WildcardSiteCannotBeRoot);
		});
	});

	it('names the password it is served behind, and on which stages', () => {
		const sitePassword = new RandomPassword('SitePassword');
		const guarded = new StaticSite('Console', {
			path: 'apps/console',
			password: { secret: sitePassword, stages: ['staging'] },
		});

		expect(guarded.declare()[0]).toMatchObject({
			password: { secret: 'SitePassword', stages: ['staging'] },
			// Not an edge: the site is handed none of the password.
			dependencies: [],
		});
		expect(site.declare()[0]).not.toHaveProperty('password');
	});

	it('says when its build pre-renders against the stage, and only for a static site', () => {
		const prerendered = new StaticSite('Docs', {
			path: 'apps/docs',
			prerender: 'stage',
		}).dependsOn([api]);

		expect(prerendered.declare()[0]).toMatchObject({
			variant: 'static',
			prerender: 'stage',
			dependencies: [{ target: 'Api', kind: 'rest-api' }],
		});
		expect(site.declare()[0]).not.toHaveProperty('prerender');
		expect(
			() =>
				new StaticSite('Shop', {
					path: 'apps/shop',
					variant: 'next',
					prerender: 'stage',
				}),
		).toThrow(PrerenderNeedsStaticSite);
	});
});

describe('MobileApp', () => {
	const app = new MobileApp('App', { path: 'apps/app' });

	it('declares where it lives, its variant, and the scheme it provides', () => {
		expect(app.declare()[0]).toEqual({
			kind: 'mobile-app',
			id: 'App',
			variant: 'expo',
			app: { path: 'apps/app' },
			dependencies: [],
			provides: ['APP_SCHEME'],
		});
	});

	it('carries a port and config into its app, as a site does', () => {
		expect(
			new MobileApp('App', {
				path: 'apps/app',
				port: 8081,
				config: { client: './config.ts' },
			}).declare()[0],
		).toMatchObject({
			app: { path: 'apps/app', port: 8081, config: { client: './config.ts' } },
		});
	});

	it('carries the scheme base it was given', () => {
		expect(
			new MobileApp('App', { path: 'apps/app', scheme: 'fit' }).declare()[0],
		).toMatchObject({ scheme: 'fit' });
	});

	it('declares how its stages ship, and its identity in the stores and EAS', () => {
		expect(
			new MobileApp('App', {
				path: 'apps/app',
				stages: {
					beta: { environment: 'preview', android: { track: 'alpha' } },
				},
				android: { package: 'com.shop.app' },
				ios: { bundleIdentifier: 'com.shop.app' },
				eas: { projectId: 'b5c3c8f4-0000-4000-8000-000000000000' },
			}).declare()[0],
		).toMatchObject({
			stages: { beta: { environment: 'preview', android: { track: 'alpha' } } },
			android: { package: 'com.shop.app' },
			ios: { bundleIdentifier: 'com.shop.app' },
			eas: { projectId: 'b5c3c8f4-0000-4000-8000-000000000000' },
		});
	});

	it('is a caller of what it depends on, like a site', () => {
		const manifest = Object.fromEntries(
			[...api.declare(), ...app.dependsOn([api]).declare()].map((d) => [
				d.id,
				d,
			]),
		) as ConstructManifest;

		expect(dependentsOf(manifest, 'Api')).toEqual(['App']);
	});
});

describe('edgeTo', () => {
	it('reads the kind off the construct rather than taking it on trust', () => {
		expect(edgeTo(api)).toEqual({ target: 'Api', kind: 'rest-api' });
	});

	it('refuses something that declares nothing under its own id', () => {
		// A construct's other nodes are things it owns, not things it is — an
		// auth server's signing secret is not the thing you depend on.
		expect(() =>
			edgeTo({
				id: 'Auth',
				declare: () => [{ kind: 'secret', id: 'AuthSecret' }],
			}),
		).toThrow(NotAConstruct);
	});
});

describe('database.cache()', () => {
	const database = new KyselyDatabase('Orders');

	it('names the database it lives in', () => {
		// Which removes a guess: "the declared database" is unambiguous with one
		// and arbitrary with two.
		expect(database.cache().declare()).toEqual([
			{
				kind: 'cache',
				id: 'OrdersCache',
				of: 'Orders',
				provides: ['ORDERS_CACHE_URL'],
			},
		]);
	});

	it('takes a name and a table when the defaults will not do', () => {
		expect(database.cache('Sessions', { table: 'sessions' }).declare()).toEqual(
			[
				{
					kind: 'cache',
					id: 'Sessions',
					of: 'Orders',
					table: 'sessions',
					provides: ['SESSIONS_URL'],
				},
			],
		);
	});

	it('resolves against its parent, or fails the build', () => {
		const manifest = Object.fromEntries(
			[...database.declare(), ...database.cache().declare()].map((d) => [
				d.id,
				d,
			]),
		) as ConstructManifest;

		expect(() => assertDerivations(manifest)).not.toThrow();

		const orphan = Object.fromEntries(
			database
				.cache()
				.declare()
				.map((d) => [d.id, d]),
		) as ConstructManifest;

		expect(() => assertDerivations(orphan)).toThrow(UnknownParent);
	});

	it('leaves a standalone cache underived', () => {
		// `new Cache('Sessions')` says the app caches and leaves where to the
		// deployment. Treating it as a derivation with a missing parent is the
		// trap `isDerived` testing the value rather than the kind avoids.
		const standalone = Object.fromEntries(
			new Cache('Sessions').declare().map((d) => [d.id, d]),
		) as ConstructManifest;

		expect(() => assertDerivations(standalone)).not.toThrow();
	});
});

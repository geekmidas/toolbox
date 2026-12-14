import type { ConstructManifest } from '@geekmidas/manifest';
import { environmentReads } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import type { NormalizedWorkspace } from '../../workspace/types';
import {
	APPS_PROFILE,
	appServices,
	inNetworkEnv,
	localSiteBuildArgs,
} from '../apps';
import { TEST_CREDENTIALS } from './__helpers__/credentials';

/**
 * A database that is not called `Database`, and a schema tenant inside it —
 * the two cases the old hand-written compose got wrong: it wired every app to
 * `DATABASE_URL` at `postgres:5432/app`, whatever the project declared.
 */
const manifest = {
	Orders: { kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] },
	Auth: {
		kind: 'database-schema',
		id: 'Auth',
		of: 'Orders',
		schema: 'auth',
		provides: ['AUTH_URL'],
	},
} as unknown as ConstructManifest;

const workspace = {
	name: 'shop',
	root: '/tmp/shop',
	stages: { local: 'dev', deployed: ['prod'] },
	deploy: { default: 'dokploy' },
	shared: { packages: [] },
	secrets: {},
	apps: {
		api: {
			type: 'backend',
			path: 'apps/api',
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
		},
		mobile: {
			type: 'mobile',
			path: 'apps/mobile',
			port: 8081,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
		},
	},
} as unknown as NormalizedWorkspace;

describe('inNetworkEnv', () => {
	it('gives each construct its own key, at the container on the network', () => {
		const env = inNetworkEnv(workspace, manifest, TEST_CREDENTIALS);

		expect(env.ORDERS_URL).toMatch(/^postgres(ql)?:\/\/[^@]+@postgres:5432\//);
		expect(env.AUTH_URL).toMatch(/@postgres:5432\//);
		// Nothing the project did not declare.
		expect(env).not.toHaveProperty('DATABASE_URL');
		expect(env).not.toHaveProperty('REDIS_URL');
	});

	it('never points an app at the host', () => {
		const env = inNetworkEnv(workspace, manifest, TEST_CREDENTIALS);

		for (const value of Object.values(env)) {
			expect(value).not.toMatch(/localhost:\d+|127\.0\.0\.1:\d+/);
		}
	});

	it('addresses the local stage, whatever stage is being reconciled', () => {
		// `gkm test` rewrites the same file; the apps must still point at the
		// local stage's databases, not the test stage's suffixed ones.
		const env = inNetworkEnv(workspace, manifest, TEST_CREDENTIALS);

		expect(env.ORDERS_URL).not.toMatch(/_test\b|-test\b/);
	});
});

/**
 * The graph an app's environment is composed from: an API whose endpoint uses
 * the `Auth` tenant, and a site that calls the API. `Orders` is reached by
 * nothing.
 */
const withApps = {
	...manifest,
	Api: {
		kind: 'rest-api',
		id: 'Api',
		environment: {
			server: environmentReads(
				['AUTH_URL', 'API_URL', 'WEB_URL'],
				['AUTH_URL', 'API_URL', 'WEB_URL'],
			),
		},
		path: 'apps/api',
		endpoints: [
			{
				id: 'ApiGET/me',
				handler: 'endpoints/me.ts#me',
				method: 'GET',
				path: '/me',
				dependencies: [{ target: 'Auth', kind: 'database-schema' }],
			},
		],
		provides: ['API_URL', 'API_TRUSTED_ORIGINS', 'API_COOKIE_DOMAIN'],
	},
	Web: {
		kind: 'site',
		id: 'Web',
		environment: {
			client: {
				WEB_URL: {
					name: 'WEB_URL',
					required: false,
					public: true,
					source: 'derived',
					from: { construct: 'Web', role: 'url' },
				},
				API_URL: {
					name: 'API_URL',
					required: false,
					public: true,
					source: 'derived',
					from: { construct: 'Api', role: 'url' },
				},
			},
		},
		variant: 'static',
		app: { path: 'apps/web' },
		dependencies: [{ target: 'Api', kind: 'rest-api' }],
		provides: ['WEB_URL'],
	},
	Signer: {
		kind: 'rest-api',
		id: 'Signer',
		environment: {
			server: environmentReads(['SIGNER_SECRET'], ['SIGNER_SECRET']),
		},
		path: 'apps/signer',
		provides: ['SIGNER_URL'],
		endpoints: [
			{
				id: 'SignerHandler',
				handler: 'Signer.handler',
				method: 'ANY',
				path: '/*',
				dependencies: [],
				requires: ['SIGNER_SECRET'],
			},
		],
	},
	SignerSecret: {
		kind: 'secret',
		id: 'SignerSecret',
		provides: ['SIGNER_SECRET'],
	},
} as unknown as ConstructManifest;

const withAppsWorkspace = {
	...workspace,
	apps: {
		api: workspace.apps.api,
		web: { ...workspace.apps.api, type: 'web', path: 'apps/web', port: 3002 },
		signer: { ...workspace.apps.api, path: 'apps/signer', port: 3004 },
	},
} as unknown as NormalizedWorkspace;

describe('appServices', () => {
	it('runs apps behind their own profile', () => {
		const services = appServices(
			withAppsWorkspace,
			withApps,
			['postgres'],
			TEST_CREDENTIALS,
		);

		expect(Object.keys(services)).toEqual(['api', 'web', 'signer']);
		expect(services.api).toMatchObject({
			image: 'api:${TAG:-latest}',
			profiles: [APPS_PROFILE],
			ports: ['3000:3000'],
			depends_on: ['postgres'],
		});
		expect(services.api?.environment).toMatchObject({
			NODE_ENV: 'production',
			PORT: '3000',
		});
		expect(services.api?.environment?.AUTH_URL).toContain('@postgres:5432/');
	});

	// Every app used to be handed every key the workspace resolved — a site got
	// the database's owner URL. An app's environment is its edges.
	describe('an app gets what its edges reach, and nothing else', () => {
		const env = (app: string) =>
			appServices(withAppsWorkspace, withApps, ['postgres'], TEST_CREDENTIALS)[
				app
			]?.environment ?? {};

		it('gives the API the tenant its endpoints use, and not the database nothing reaches', () => {
			expect(env('api')).toHaveProperty('AUTH_URL');
			expect(env('api')).toHaveProperty('API_URL');
			expect(env('api')).not.toHaveProperty('ORDERS_URL');
			// The site that calls it, to link and redirect back to.
			expect(env('api')).toHaveProperty('WEB_URL');
			// Not the signer, which nothing on the API calls or is called by.
			expect(env('api')).not.toHaveProperty('SIGNER_URL');
		});

		it('gives a surface what its own handler requires', () => {
			expect(env('signer')).toHaveProperty('SIGNER_SECRET');
			expect(env('signer')).not.toHaveProperty('AUTH_URL');
		});
	});

	// `gkm dev --fake` hands a credential's fake to the process that reads
	// it, in its container as in `gkm dev`'s own server — and to no other.
	describe("a credential's fake", () => {
		const faked = {
			...withApps,
			// The API's endpoint charges through the credential too.
			Api: {
				...withApps.Api,
				environment: {
					server: environmentReads(
						['PAYMENTS_CREDENTIALS'],
						['PAYMENTS_CREDENTIALS'],
					),
				},
				endpoints: [
					{
						id: 'ApiPOST/charges',
						handler: 'endpoints/charges.ts#charge',
						method: 'POST',
						path: '/charges',
						dependencies: [{ target: 'Payments', kind: 'credential' }],
					},
				],
			},
			Payments: {
				kind: 'credential',
				id: 'Payments',
				provides: ['PAYMENTS_CREDENTIALS'],
			},
		} as unknown as ConstructManifest;
		const env = (app: string, credentialFakes = {}) =>
			appServices(
				withAppsWorkspace,
				faked,
				['postgres'],
				TEST_CREDENTIALS,
				{},
				credentialFakes,
			)[app]?.environment ?? {};

		it('reaches the app that reads the credential', () => {
			const value = JSON.stringify({ secretKey: 'sk_test_fake' });

			expect(env('api', { Payments: value })).toHaveProperty(
				'PAYMENTS_CREDENTIALS',
				value,
			);
			expect(env('signer', { Payments: value })).not.toHaveProperty(
				'PAYMENTS_CREDENTIALS',
			);
		});

		it('is not invented without a fake', () => {
			expect(env('api')).not.toHaveProperty('PAYMENTS_CREDENTIALS');
		});
	});

	// A static bundle is finished when it is built: a public URL handed to its
	// container at runtime reaches nothing, and the site was built against an
	// empty `VITE_API_URL`.
	describe('a site', () => {
		const web = () =>
			appServices(withAppsWorkspace, withApps, ['postgres'], TEST_CREDENTIALS)
				.web;

		it('is built with its public URLs as build args, at addresses a browser opens', () => {
			expect(
				localSiteBuildArgs(
					withAppsWorkspace,
					withApps,
					TEST_CREDENTIALS,
					'web',
				),
			).toEqual({
				WEB_URL: 'http://localhost:3002',
				VITE_WEB_URL: 'http://localhost:3002',
				VITE_API_URL: 'http://localhost:3000',
				VITE_STAGE: 'dev',
			});
		});

		it('gets no server env and waits on no infrastructure', () => {
			expect(web()?.environment).toBeUndefined();
			expect(web()?.depends_on).toBeUndefined();
		});
	});

	it('runs the tagged app images without Compose build configuration', () => {
		const services = appServices(
			withAppsWorkspace,
			withApps,
			['postgres'],
			TEST_CREDENTIALS,
		);
		expect(services.api?.image).toBe('api:${TAG:-latest}');
		expect(services.api).not.toHaveProperty('build');
		expect(services.web).not.toHaveProperty('build');
	});

	it('does not depend on the local edge, which fronts the browser', () => {
		const services = appServices(
			workspace,
			manifest,
			['caddy', 'postgres'],
			TEST_CREDENTIALS,
		);

		expect(services.api?.depends_on).toEqual(['postgres']);
	});
});

import type { Reader } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { BetterAuth } from '../auth';
import { Cache } from '../cache';
import { Credential } from '../credential';
import { KyselyDatabase } from '../database/kysely';
import { Email } from '../email';
import { Encryption } from '../encryption';
import { ExternalApi } from '../external-api';
import { FileServer } from '../file-server';
import { Inbox } from '../inbox';
import { MobileApp } from '../mobile-app';
import { ObjectStorage } from '../object-storage';
import { RandomPassword } from '../random-password';
import { RestApi } from '../rest-api';
import { Secret } from '../secret';
import { StaticSite } from '../site';
import { Telemetry } from '../telemetry';
import { Topic } from '../topic/Topic';
import { WebSocketApi } from '../websocket-api';
import { Worker } from '../worker';

const server: Reader = {
	construct: 'Reader',
	side: 'server',
	relation: 'caller',
};
const client: Reader = { ...server, side: 'client' };
const self: Reader = { ...server, relation: 'self' };
const bound: Reader = { ...server, relation: 'bound' };
const callee: Reader = { ...server, relation: 'callee' };
const database = new KyselyDatabase('Database');
const docs = new ObjectStorage('Documents');

describe('construct environment offers', () => {
	it.for([
		[new Secret('SigningKey'), 'SIGNING_KEY', 'stored'],
		[new RandomPassword('Password'), 'PASSWORD', 'drawn'],
		[
			new Credential('Stripe', { schema: z.string() }),
			'STRIPE_CREDENTIALS',
			'stored',
		],
		[
			new ExternalApi('Polar', {
				url: 'https://polar.example',
				credentials: z.string(),
				client: () => ({}),
			}),
			'POLAR_CREDENTIALS',
			'stored',
		],
		[new Encryption('Keyring'), 'KEYRING_URL', 'drawn'],
		[database, 'DATABASE_URL', 'derived'],
		[database.schema('Tenant'), 'TENANT_URL', 'derived'],
		[new Cache('Sessions'), 'SESSIONS_URL', 'derived'],
		[
			new Topic('Users', { events: {} }),
			'USERS_PUBLISHER_CONNECTION_STRING',
			'derived',
		],
		[
			new Inbox('Replies', { addresses: ['replies'] }),
			'REPLIES_URL',
			'derived',
		],
	] as const)('offers %s only to a server caller', ([
		provider,
		key,
		source,
	]) => {
		expect(provider.environment(server)[key]).toEqual(
			expect.objectContaining({ name: key, public: false, source }),
		);
		expect(provider.environment(client)).toEqual({});
		expect(provider.environment(self)).toEqual({});
	});

	it('offers signing origins to bundles and storage writes to servers', () => {
		const files = new FileServer('Files', { origin: docs });
		expect(Object.keys(docs.environment(client))).toEqual([
			'DOCUMENTS_SIGNED_ORIGIN',
		]);
		expect(Object.keys(files.environment(client)).sort()).toEqual([
			'DOCUMENTS_SIGNED_ORIGIN',
			'FILES_URL',
		]);
		expect(docs.environment(server)).toHaveProperty(
			'DOCUMENTS_CONNECTION_STRING',
		);
		expect(files.environment(server)).toHaveProperty(
			'DOCUMENTS_CONNECTION_STRING',
		);
		expect(docs.environment(bound)).toHaveProperty(
			'DOCUMENTS_EVENTS_CONNECTION_STRING',
		);
		expect(files.environment(bound)).toHaveProperty(
			'DOCUMENTS_EVENTS_CONNECTION_STRING',
		);
		expect(docs.environment(self)).toEqual({});
		expect(files.environment({ ...client, relation: 'bound' })).toEqual({});
		expect(new FileServer('Images').environment(client)).toHaveProperty(
			'IMAGES_SIGNED_ORIGIN',
		);
	});

	it('offers only the inbox URL to mail clients', () => {
		const mail = new Email('Mail', { templates: {} });
		expect(mail.environment(client)).toEqual({
			MAIL_INBOX_URL: expect.objectContaining({ public: true }),
		});
		expect(mail.environment(server)).toHaveProperty('MAIL_URL');
		expect(mail.environment(self)).toEqual({});
	});

	it('offers surface URLs to callers and private identity keys to their own server', () => {
		const api = new RestApi('Api', {
			path: 'apps/api',
			defaultAuthorizer: 'none',
		});
		const auth = new BetterAuth('Auth', { path: 'apps/auth', database });
		const sockets = new WebSocketApi('Realtime', { path: 'apps/realtime' });
		expect(api.environment(client)).toEqual({
			API_URL: expect.objectContaining({ public: true }),
		});
		expect(api.environment(self)).toHaveProperty('API_TRUSTED_ORIGINS');
		expect(auth.environment(client)).toEqual({
			AUTH_URL: expect.objectContaining({ public: true }),
		});
		expect(auth.environment(server)).toHaveProperty('GKM_EDGE_TOKEN');
		expect(auth.environment(self).AUTH_SECRET).toMatchObject({
			source: 'drawn',
			required: true,
			public: false,
		});
		expect(sockets.environment(client)).toEqual({
			REALTIME_URL: expect.objectContaining({ public: true }),
		});
		expect(sockets.environment(server)).toHaveProperty(
			'REALTIME_PUBLISHER_CONNECTION_STRING',
		);
		expect(sockets.environment(self)).toHaveProperty(
			'REALTIME_TRUSTED_ORIGINS',
		);
		for (const surface of [api, auth, sockets]) {
			expect(surface.environment({ ...client, relation: 'self' })).toEqual({});
			expect(surface.environment(callee)).toEqual({});
		}
	});

	it('offers the identities static sites and mobile clients give back to an API', () => {
		const web = new StaticSite('Web', { path: 'apps/web' });
		const tenants = new StaticSite('Tenants', {
			path: 'apps/tenants',
			variant: 'next',
			subdomain: '*',
		});
		const app = new MobileApp('Phone', { path: 'apps/phone' });
		expect(web.environment(client)).toHaveProperty('WEB_URL');
		expect(web.environment(callee)).toHaveProperty('WEB_URL');
		expect(web.environment(bound)).toEqual({});
		expect(Object.keys(tenants.environment(self)).sort()).toEqual([
			'TENANTS_DOMAIN',
			'TENANTS_PROTECTED_SUBDOMAINS',
			'TENANTS_URL',
		]);
		expect(
			app.environment({ ...client, relation: 'self' }).PHONE_SCHEME?.public,
		).toBe(true);
		expect(app.environment(callee).PHONE_SCHEME?.public).toBe(false);
		expect(app.environment(client)).toEqual({});
	});

	it('keeps worker and telemetry server values scoped', () => {
		const worker = new Worker('Jobs');
		const telemetry = new Telemetry('Telemetry');
		expect(worker.environment(self)).toHaveProperty(
			'EVENT_PUBLISHER_CONNECTION_STRING',
		);
		expect(worker.environment(server)).toEqual({});
		expect(worker.environment({ ...client, relation: 'self' })).toEqual({});
		expect(telemetry.environment(server)).toHaveProperty(
			'OTEL_EXPORTER_OTLP_ENDPOINT',
		);
		expect(telemetry.environment(client)).toEqual({});
	});
});

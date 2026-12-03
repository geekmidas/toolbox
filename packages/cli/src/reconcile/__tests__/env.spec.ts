import type { ConstructManifest } from '@geekmidas/manifest';
import { environmentReads, provisionOrder } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { portKeys } from '../containers';
import { envFor, stageEnv } from '../env';
import { planFor } from '../plan';
import { TEST_CREDENTIALS } from './__helpers__/credentials';

const manifest = {
	Orders: { kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] },
	Auth: {
		kind: 'database-schema',
		id: 'Auth',
		of: 'Orders',
		schema: 'auth',
		provides: ['AUTH_URL'],
	},
	AuthReader: {
		kind: 'database-reader',
		id: 'AuthReader',
		of: 'Auth',
		provides: ['AUTH_READER_URL'],
	},
	Uploads: {
		kind: 'objects',
		id: 'Uploads',
		provides: ['UPLOADS_CONNECTION_STRING'],
	},
	UploadsServer: {
		kind: 'file-server',
		id: 'UploadsServer',
		of: 'Uploads',
		open: ['brand/**'],
		provides: ['UPLOADS_URL'],
	},
	Mail: { kind: 'email', id: 'Mail', provides: ['MAIL_URL', 'MAIL_FROM'] },
	Sessions: { kind: 'cache', id: 'Sessions', provides: ['SESSIONS_URL'] },
	AuthApi: {
		kind: 'rest-api',
		id: 'AuthApi',
		path: '.',
		provides: [
			'AUTH_API_URL',
			'AUTH_API_TRUSTED_ORIGINS',
			'AUTH_API_COOKIE_DOMAIN',
		],
		endpoints: [],
	},
	Console: {
		kind: 'site',
		id: 'Console',
		environment: {
			client: environmentReads(
				['AUTH_API_URL', 'CONSOLE_URL'],
				['AUTH_API_URL', 'CONSOLE_URL'],
				true,
			),
		},
		variant: 'static',
		app: { path: 'apps/console' },
		dependencies: [
			{ target: 'AuthApi', kind: 'rest-api' },
			{ target: 'Orders', kind: 'database' },
		],
		provides: ['CONSOLE_URL'],
	},
	Emails: {
		kind: 'queue',
		id: 'Emails',
		provides: ['EMAILS_PUBLISHER_CONNECTION_STRING'],
	},
	Users: {
		kind: 'topic',
		id: 'Users',
		provides: ['USERS_PUBLISHER_CONNECTION_STRING'],
	},
} as const satisfies ConstructManifest;

const portsFor = (stage: string) => {
	const plan = planFor(manifest, stage, provisionOrder(manifest), {
		localStage: 'development',
	});

	return Object.fromEntries(
		portKeys(plan.containers).map((key, index) => [key, 20000 + index]),
	);
};

const env = (stage = 'development', mailDomain?: string) => {
	const plan = planFor(manifest, stage, provisionOrder(manifest), {
		localStage: 'development',
	});

	return envFor(plan, {
		credentials: TEST_CREDENTIALS,
		ports: portsFor(stage),
		addresses: {
			AuthApi: 'http://localhost:3000',
			Console: 'http://localhost:5173',
		},
		...(mailDomain ? { mailDomain } : {}),
	});
};

describe('envFor', () => {
	it('resolves one URL per construct', () => {
		expect(Object.keys(env()).sort()).toEqual([
			'AUTH_API_TRUSTED_ORIGINS',
			'AUTH_API_URL',
			'AUTH_OWNER_URL',
			'AUTH_READER_URL',
			'AUTH_URL',
			'AWS_ACCESS_KEY_ID',
			'AWS_REGION',
			'AWS_SECRET_ACCESS_KEY',
			'CONSOLE_URL',
			'EMAILS_PUBLISHER_CONNECTION_STRING',
			'EVENT_PUBLISHER_CONNECTION_STRING',
			// A surface resolved: the token its callers prove themselves with
			// at the edge.
			'GKM_EDGE_TOKEN',
			'MAIL_FROM',
			'MAIL_INBOX_URL',
			'MAIL_URL',
			'ORDERS_OWNER_URL',
			'ORDERS_URL',
			'SESSIONS_URL',
			'UPLOADS_CONNECTION_STRING',
			'UPLOADS_SIGNED_ORIGIN',
			'UPLOADS_URL',
			'USERS_PUBLISHER_CONNECTION_STRING',
			// The site's own copy of its API's address, under the name its
			// bundler inlines. No database URL has one: `PUBLIC` decides which
			// values may be prefixed, and a connection string never may.
			'VITE_AUTH_API_URL',
			// And the site's own address, the same way.
			'VITE_CONSOLE_URL',
			// And the stage it runs in, as a deployed build inlines it.
			'VITE_STAGE',
		]);
	});

	it('points a database at the port it was published on', () => {
		// Never the image default: the app reads a URL and never sees the port,
		// which is the whole reason allocation is free to move it.
		expect(env().ORDERS_URL).toContain(
			`@localhost:${portsFor('development').postgres}/orders`,
		);
	});

	it('names the stage-scoped database', () => {
		expect(env('test').ORDERS_URL).toContain('/orders_test');
	});

	it('connects a handler as the runtime role, not the cluster master', () => {
		// The security property the role split exists for: a compromised handler
		// cannot DROP TABLE, because its role holds no such grant.
		expect(env().ORDERS_URL).toMatch(/^postgres:\/\/orders:/);
	});

	it('keeps the owner URL out of what any edge can name', () => {
		// It exists — a migrator needs DDL rights — and it is deliberately not in
		// `provides`, so nothing can be granted it by mistake.
		expect(env().ORDERS_OWNER_URL).toMatch(/^postgres:\/\/orders_owner:/);
	});

	it('gives each role a password of its own', () => {
		const resolved = env();

		expect(resolved.ORDERS_URL).not.toBe(resolved.ORDERS_OWNER_URL);
	});

	it('reads through a role that may only read', () => {
		// Read-only is enforced by the grants, which is what makes falling back
		// to the writer's endpoint safe where no replica exists.
		expect(env().AUTH_READER_URL).toMatch(/^postgres:\/\/auth_reader:/);
	});

	it('puts a tenant in its parent’s database, on its own role', () => {
		// A tenant is a schema, never a database of its own — that is what makes
		// pg-boss an instance of this rather than a special case.
		expect(env().AUTH_URL).toContain('/orders');
		expect(env().AUTH_URL).toMatch(/^postgres:\/\/auth:/);
	});

	it('pins search_path on the role rather than in the URL', () => {
		// A connection string that has to remember `search_path` is one that
		// eventually forgets, and the forgetting looks like an empty database
		// rather than an error. `ALTER ROLE … SET search_path` is what carries it.
		expect(env().AUTH_URL).not.toContain('search_path');
	});

	it('walks a reader to the database that actually exists', () => {
		// AuthReader → Auth → Orders. Reading the immediate parent would name a
		// database that was never created.
		expect(env().AUTH_READER_URL).toContain('/orders');
	});

	it('gives object storage an endpoint so one client serves both', () => {
		// `?endpoint=` is the whole difference between S3 and MinIO — the client
		// is identical.
		expect(env().UPLOADS_CONNECTION_STRING).toMatch(/^s3:\/\/uploads\?/);
		expect(env().UPLOADS_CONNECTION_STRING).toContain(
			'endpoint=http://localhost:',
		);
	});

	it('always carries a region, never inheriting one', () => {
		// A bucket can live in a different region than the function reading it,
		// so a URL missing this breaks cross-region silently at runtime.
		expect(env().UPLOADS_CONNECTION_STRING).toContain('region=');
	});

	it('resolves mail to the same scheme a deployed provider gets', () => {
		expect(env().MAIL_URL).toMatch(/^smtp:\/\/localhost:\d+$/);
	});

	it('supplies a sending identity', () => {
		expect(env().MAIL_FROM).toBe('noreply@localhost');
	});

	it('says where the mail it sent can be read back', () => {
		// Mailpit's inbox, on its own port beside SMTP — what a feature test
		// reads a magic link from.
		const ports = portsFor('development');
		expect(env().MAIL_INBOX_URL).toBe(
			`http://localhost:${ports['mailpit-web']}`,
		);
		expect(env().MAIL_INBOX_URL).not.toBe(
			env().MAIL_URL.replace('smtp:', 'http:'),
		);
	});

	it("sends from the stage's domain", () => {
		expect(env('development', 'myapp.test').MAIL_FROM).toBe(
			'noreply@myapp.test',
		);
	});

	it("sends as the construct's own local part, at the stage's domain", () => {
		const named = {
			...manifest,
			Mail: { ...manifest.Mail, from: 'info' },
		} as typeof manifest;
		const resolve = (mailDomain?: string) =>
			envFor(
				planFor(named, 'development', provisionOrder(named), {
					localStage: 'development',
				}),
				{
					credentials: TEST_CREDENTIALS,
					ports: portsFor('development'),
					addresses: {
						AuthApi: 'http://localhost:3000',
						Console: 'http://localhost:5173',
					},
					...(mailDomain ? { mailDomain } : {}),
				},
			);
		expect(resolve().MAIL_FROM).toBe('info@localhost');
		expect(resolve('shop.example.com').MAIL_FROM).toBe('info@shop.example.com');
	});

	it('sends at the label of the stage’s domain the construct names', () => {
		const named = {
			...manifest,
			Mail: { ...manifest.Mail, from: 'info', subdomain: 'mail' },
		} as typeof manifest;
		const resolve = (mailDomain?: string) =>
			envFor(
				planFor(named, 'development', provisionOrder(named), {
					localStage: 'development',
				}),
				{
					credentials: TEST_CREDENTIALS,
					ports: portsFor('development'),
					addresses: {
						AuthApi: 'http://localhost:3000',
						Console: 'http://localhost:5173',
					},
					...(mailDomain ? { mailDomain } : {}),
				},
			);

		expect(resolve().MAIL_FROM).toBe('info@mail.localhost');
		expect(resolve('shop.example.com').MAIL_FROM).toBe(
			'info@mail.shop.example.com',
		);
	});

	it('resolves the same keys whatever the stage', () => {
		// Only the value differs; the key an app reads is fixed, which is what
		// lets one construct serve both stages.
		expect(Object.keys(env('test')).sort()).toEqual(
			Object.keys(env('development')).sort(),
		);
	});

	it('resolves nothing without ports', () => {
		const plan = planFor(manifest, 'test', provisionOrder(manifest));

		expect(envFor(plan, { ports: {}, credentials: TEST_CREDENTIALS })).toEqual(
			{},
		);
	});

	it('carries the cache token in the URL that addresses it', () => {
		// An address and the credential that opens it are one fact — the same
		// shape as a Postgres URL, and the reason the client takes one string.
		expect(env().SESSIONS_URL).toMatch(/^http:\/\/:[^@]+@localhost:\d+$/);
	});

	it('addresses a local bucket path-style', () => {
		// Virtual-host style would resolve `uploads.localhost`, which is not
		// MinIO and not anything.
		expect(env().UPLOADS_CONNECTION_STRING).toContain('forcePathStyle=true');
	});

	it('injects the credentials the S3 client resolves for MinIO', () => {
		// The URL deliberately carries none — deployed they come from the
		// execution role — so locally they arrive beside it, on the chain the
		// same client already reads.
		expect(env().AWS_ACCESS_KEY_ID).toBe(TEST_CREDENTIALS.minio.user);
		expect(env().AWS_SECRET_ACCESS_KEY).toBe(TEST_CREDENTIALS.minio.password);
	});

	it('gives a queue and a topic the same pg-boss connection', () => {
		// Both live in the database the app already declared, in pg-boss's own
		// schema — which is what makes it a schema tenant rather than a broker.
		const url = `@localhost:${portsFor('development').postgres}/orders?schema=pgboss`;

		expect(env().EMAILS_PUBLISHER_CONNECTION_STRING).toContain(url);
		expect(env().USERS_PUBLISHER_CONNECTION_STRING).toContain(url);
	});

	it('resolves no shared subscriber connection — each consumer reads its own', () => {
		// A queue's consumer polls the queue's string and a subscriber its
		// topic's; one shared string reached only the first carrier in the plan.
		expect(env().EVENT_SUBSCRIBER_CONNECTION_STRING).toBeUndefined();
	});

	it('follows the stage into the queue database', () => {
		expect(env('test').EMAILS_PUBLISHER_CONNECTION_STRING).toContain(
			'/orders_test?schema=pgboss',
		);
	});

	it('answers a surface on a host of its own, behind the edge', () => {
		// Deployed, a surface has a real hostname and a certificate. Locally it
		// now has both too — which is the point of the edge, and is invisible to
		// the application: it reads whichever address was injected and composes
		// none, so this is the target's decision alone.
		expect(env().AUTH_API_URL).toBe(
			`https://authapi.localhost:${portsFor('development').caddy}`,
		);
	});

	it('answers on the assigned port when there is no edge', () => {
		// The other half of the same statement. `edge: false` and the address is
		// the one whatever started the process assigned — and not one line of
		// application code differs between the two.
		const plan = planFor(manifest, 'development', provisionOrder(manifest), {
			localStage: 'development',
			edge: false,
		});

		const resolved = envFor(plan, {
			credentials: TEST_CREDENTIALS,
			ports: portsFor('development'),
			addresses: {
				AuthApi: 'http://localhost:3000',
				Console: 'http://localhost:5173',
			},
		});

		expect(resolved.AUTH_API_URL).toBe('http://localhost:3000');
	});

	it('derives who may call a surface from its inbound edges', () => {
		// Better Auth rejects an untrusted origin whether or not it is a browser,
		// so a sibling service calling it needs to be on this list — and the one
		// thing that declared it calls this surface is the console's edge.
		// The caller's *resolved* address, which behind the edge is its own host —
		// the same origin a browser would send, and the one it will send
		// deployed.
		expect(env().AUTH_API_TRUSTED_ORIGINS).toBe(
			`https://console.localhost:${portsFor('development').caddy}`,
		);
	});

	it('leaves a surface out of its own origin list', () => {
		// A surface does not need permission to call itself, and putting its own
		// address on the list would make every surface sharing a port trust
		// every other one — which is not an edge anybody declared.
		expect(env().AUTH_API_TRUSTED_ORIGINS).not.toContain(
			'http://localhost:3000',
		);
	});

	it('scopes no cookie domain across one host', () => {
		// Everything local is `localhost` on a different port, and cookies ignore
		// the port — so there is nothing for a Domain attribute to widen, and
		// `.localhost` is not a domain a browser accepts.
		expect(env().AUTH_API_COOKIE_DOMAIN).toBeUndefined();
	});

	it('serves a file server on a host of its own, over TLS', () => {
		// The deployed shape — a domain serving a bucket — which MinIO alone
		// cannot produce: its virtual-host mode reads the leading label as the
		// bucket name, so it matches only when the server's id and the bucket's
		// agree and never for a server fronting two buckets. The edge in front of
		// it does the mapping, and issues the certificate.
		expect(env().UPLOADS_URL).toBe(
			`https://uploads.localhost:${portsFor('development').caddy}`,
		);
	});

	it('gives each stage its own host rather than its own path', () => {
		// The stage is in the *name*, which is the leading label — so two stages
		// cannot answer on one address, and neither carries a bucket in its path.
		expect(env('test').UPLOADS_URL).toContain('https://uploads-test.');
	});

	it('gives a site its API’s address under the name its bundler inlines', () => {
		// The same value the server reads, renamed — not a second derivation, so
		// the two cannot come to disagree about where the API is.
		expect(env().VITE_AUTH_API_URL).toBe(
			`https://authapi.localhost:${portsFor('development').caddy}`,
		);
	});

	it('keeps a credential-bearing URL out of a bundle', () => {
		// `PUBLIC` decides what may be prefixed. A database URL carries its
		// password, so no prefixed form of it exists at all.
		expect(
			Object.keys(env()).some((key) => key.startsWith('VITE_ORDERS')),
		).toBe(false);
	});

	it('scopes a cookie to the domain a surface and its callers share', () => {
		// The prize the edge buys, and the reason a project names the hosts: a
		// surface and a site under one parent share a cookie locally, exactly as
		// they will deployed. On `http://localhost:<port>` they are one host with
		// two ports, which derives nothing — a *different* cookie model rather
		// than a less secure one.
		const plan = planFor(manifest, 'development', provisionOrder(manifest), {
			localStage: 'development',
		});

		const resolved = envFor(plan, {
			credentials: TEST_CREDENTIALS,
			ports: portsFor('development'),
			project: 'shop',
			addresses: {
				AuthApi: 'http://localhost:3000',
				Console: 'http://localhost:5173',
			},
		});

		expect(resolved.AUTH_API_COOKIE_DOMAIN).toBe('.shop.localhost');
	});

	it('derives it from real addresses when there is no edge', () => {
		const plan = planFor(manifest, 'development', provisionOrder(manifest), {
			localStage: 'development',
			edge: false,
		});

		const resolved = envFor(plan, {
			credentials: TEST_CREDENTIALS,
			ports: portsFor('development'),
			addresses: {
				AuthApi: 'https://api.example.com',
				Console: 'https://console.example.com',
			},
		});

		expect(resolved.AUTH_API_COOKIE_DOMAIN).toBe('.example.com');
	});
});

describe('cache backends', () => {
	const cacheEnv = (backend?: 'upstash' | 'elasticache' | 'db') => {
		const plan = planFor(manifest, 'development', provisionOrder(manifest), {
			localStage: 'development',
			...(backend ? { cache: backend } : {}),
		});

		return envFor(plan, {
			credentials: TEST_CREDENTIALS,
			ports: Object.fromEntries(
				portKeys(plan.containers).map((key, index) => [key, 20000 + index]),
			),
			addresses: { AuthApi: 'http://localhost:3000' },
		});
	};

	it('speaks HTTP with a token for upstash', () => {
		// The same protocol Upstash speaks deployed, which is what lets one
		// client serve both.
		expect(cacheEnv().SESSIONS_URL).toMatch(/^http:\/\/:.+@localhost:/);
	});

	it('speaks the wire protocol for elasticache', () => {
		expect(cacheEnv('elasticache').SESSIONS_URL).toMatch(/^redis:\/\//);
	});

	it('is the declared database for db, plus the table it reads', () => {
		// No second address and no second credential: the cache is a table
		// reached by the same role, which is why the backend costs nothing. The
		// table is in the URL because two caches in one database resolve the same
		// connection string, and something has to say which is which.
		const env = cacheEnv('db');

		expect(env.SESSIONS_URL).toBe(`${env.ORDERS_URL}?table=cache_sessions`);
	});
});

/**
 * A worker's crons are scheduled through the events broker on a server — the
 * app's one pg-boss. Crons are not in the manifest, so a declared worker is
 * what says the broker is needed, even with no queue or topic.
 */
describe('the broker a worker schedules through', () => {
	const workerOnly = {
		Orders: { kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] },
		Jobs: { kind: 'worker', id: 'Jobs', provides: [] },
	} as const satisfies ConstructManifest;

	function workerEnv(manifest: ConstructManifest, events?: 'pgboss' | 'sns') {
		const plan = planFor(manifest, 'development', provisionOrder(manifest), {
			localStage: 'development',
			...(events ? { events } : {}),
		});

		return envFor(plan, {
			credentials: TEST_CREDENTIALS,
			ports: Object.fromEntries(
				portKeys(plan.containers).map((key, index) => [key, 20000 + index]),
			),
		});
	}

	it('resolves pg-boss in the declared database for a worker alone', () => {
		const env = workerEnv(workerOnly);

		expect(env.EVENT_PUBLISHER_CONNECTION_STRING).toMatch(
			/^pgboss:\/\/.*\/orders\?schema=pgboss$/,
		);
	});

	it('resolves nothing when the broker is not pg-boss', () => {
		// On AWS a cron is an EventBridge rule; nothing in the process schedules.
		expect(
			workerEnv(workerOnly, 'sns').EVENT_PUBLISHER_CONNECTION_STRING,
		).toBeUndefined();
	});

	it('resolves nothing for a worker with no database to hold pg-boss', () => {
		// Starting a Postgres to hold only a schedule is the container reconcile
		// refuses to invent; the generated scheduler says what is missing.
		const { Jobs } = workerOnly;

		expect(
			workerEnv({ Jobs }).EVENT_PUBLISHER_CONNECTION_STRING,
		).toBeUndefined();
	});
});

describe('stage environment precedence', () => {
	it('keeps live local addresses and explicit deployed overrides', () => {
		const stored = {
			DATABASE_URL: 'postgres://stale',
			NEXT_PUBLIC_STAGE: 'preview',
		};
		const resolved = {
			DATABASE_URL: 'postgres://live',
			NEXT_PUBLIC_STAGE: 'development',
			GKM_SERVER_IPV4: '192.0.2.10',
		};
		expect(stageEnv(stored, resolved)).toMatchObject({
			DATABASE_URL: 'postgres://live',
			NEXT_PUBLIC_STAGE: 'preview',
		});
		expect(
			stageEnv(stored, resolved, {
				explicit: {
					DATABASE_URL: stored.DATABASE_URL,
					GKM_SERVER_IPV4: '192.0.2.10',
				},
			}),
		).toEqual({
			DATABASE_URL: 'postgres://stale',
			NEXT_PUBLIC_STAGE: 'preview',
		});
	});
});

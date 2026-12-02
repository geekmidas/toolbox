import { X509Certificate } from 'node:crypto';
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	ensureLocalAuthority,
	issueLocalCertificate,
	localAuthorityPaths,
} from '@geekmidas/edge/certificates/local';
import type { ConstructManifest } from '@geekmidas/manifest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { processEnv } from '../apps';
import { toCaddyfile } from '../caddyfile';
import type { Docker } from '../index';
import { COMPOSE_PATH, reconcile } from '../index';
import { LEGACY_LOCAL_LOGIN } from '../logins';
import { isPortFree } from '../ports';
import { localRoutes } from '../routes';
import { planHash, saveState } from '../state';
import { TEST_CREDENTIALS } from './__helpers__/credentials';

/** No container is running here to sign in to. */
const unchecked: NonNullable<
	Parameters<typeof reconcile>[0]['logins']
> = async ({ credentials }) => ({ credentials, outcomes: [] });

/** A database and mail — one container that provisions, one that does not. */
const manifest = {
	Orders: { kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] },
	Mail: { kind: 'email', id: 'Mail', provides: ['MAIL_URL', 'MAIL_FROM'] },
} as const satisfies ConstructManifest;

/** Records what was asked of Docker, and reports whatever it is told to. */
function fakeDocker(
	options: {
		running?: Record<string, number>;
		healthy?: boolean;
		/** The compose project publishing each host port. */
		publishers?: Record<number, string>;
	} = {},
) {
	const calls = {
		up: [] as string[][],
		shown: [] as boolean[],
		healthy: 0,
	};

	const docker: Docker = {
		async publishedPort(_path, service, inside) {
			return options.running?.[`${service}:${inside}`];
		},
		async publisher(port) {
			return options.publishers?.[port];
		},
		async up(_path, services, upOptions = {}) {
			calls.up.push([...services]);
			calls.shown.push(upOptions.show ?? false);
		},
		async healthy() {
			calls.healthy++;
			return options.healthy ?? false;
		},
		async reload() {},
	};

	return { docker, calls };
}

/**
 * Postgres holding these databases: answers the existence check reconcile's
 * fast path makes, and nothing else.
 */
function postgresWith(databases: readonly string[]) {
	return () => ({
		query: async (_database: string | undefined, sql: string) =>
			sql.includes('pg_database')
				? databases.map((datname) => ({ datname }))
				: [],
	});
}

describe('reconcile', () => {
	let root: string;
	const rootDir = () => root;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), 'gkm-reconcile-'));
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	const run = (overrides: Partial<Parameters<typeof reconcile>[0]> = {}) => {
		const { docker } = fakeDocker();

		return reconcile({
			credentials: TEST_CREDENTIALS,
			logins: unchecked,
			root,
			project: 'toolbox',
			manifest,
			stage: 'development',
			localStage: 'development',
			docker,
			probe: async () => true,
			sql: () => ({ query: async () => [] }),
			buckets: () => ({
				exists: async () => true,
				create: async () => {},
				policy: async () => undefined,
				setPolicy: async () => {},
				notification: async () => ({}),
				setNotification: async () => {},
				lifecycle: async () => undefined,
				setLifecycle: async () => {},
			}),
			...overrides,
		});
	};

	describe("a watched bucket's events", () => {
		/** A bucket, and a queue on pg-boss beside the database it lives in. */
		const watching = {
			...manifest,
			Uploads: { kind: 'objects', id: 'Uploads', provides: ['UPLOADS_URL'] },
			Emails: {
				kind: 'queue',
				id: 'Emails',
				provides: ['EMAILS_PUBLISHER_CONNECTION_STRING'],
			},
		} as unknown as ConstructManifest;
		const hook = {
			bucket: 'Uploads',
			endpoint: 'http://host.docker.internal:3000/__gkm/objects/Uploads',
			token: 'the-token',
		};
		/** A MinIO that records which buckets were pointed at a target. */
		const recording = () => {
			const pointed: string[] = [];
			return {
				pointed,
				buckets: () => ({
					exists: async () => true,
					create: async () => {},
					policy: async () => undefined,
					setPolicy: async () => {},
					notification: async () => ({}),
					setNotification: async (bucket: string) => {
						pointed.push(bucket);
					},
					lifecycle: async () => undefined,
					setLifecycle: async () => {},
				}),
			};
		};

		it("starts MinIO with each bucket's target, and points the local stage's bucket at it", async () => {
			const { pointed, buckets } = recording();
			const { docker } = fakeDocker({ healthy: true });

			const result = await run({
				manifest: watching,
				events: 'pgboss',
				objectWebhooks: [hook],
				docker,
				buckets,
			});

			expect(result.compose.services.minio?.environment).toMatchObject({
				MINIO_NOTIFY_WEBHOOK_ENABLE_UPLOADS: 'on',
				MINIO_NOTIFY_WEBHOOK_ENDPOINT_UPLOADS: hook.endpoint,
				MINIO_NOTIFY_WEBHOOK_AUTH_TOKEN_UPLOADS: 'the-token',
			});
			// It posts to a process on the host, which Linux has to map.
			expect(result.compose.services.minio?.extra_hosts).toEqual([
				'host.docker.internal:host-gateway',
			]);
			expect(pointed).toEqual(['uploads']);
			// Delivered from the one broker, with the token MinIO presents.
			expect(result.env.UPLOADS_EVENTS_CONNECTION_STRING).toBe(
				result.env.EVENT_PUBLISHER_CONNECTION_STRING,
			);
			expect(result.env.UPLOADS_EVENTS_CONNECTION_STRING).toMatch(/^pgboss:/);
			expect(result.env.UPLOADS_EVENTS_TOKEN).toMatch(/^[\w-]{32}$/);
		});

		it("leaves `gkm test`'s bucket alone, on the same MinIO", async () => {
			const { pointed, buckets } = recording();
			const { docker } = fakeDocker({ healthy: true });

			const result = await run({
				manifest: watching,
				events: 'pgboss',
				objectWebhooks: [hook],
				stage: 'test',
				docker,
				buckets,
			});

			// The same container definition, so the two stages never fight over
			// it — but only the local stage's bucket posts its events.
			expect(
				result.compose.services.minio?.environment
					?.MINIO_NOTIFY_WEBHOOK_ENDPOINT_UPLOADS,
			).toBe(hook.endpoint);
			expect(pointed).toEqual([]);
		});

		it('resolves no events key for a bucket nothing watches', async () => {
			const { docker } = fakeDocker({ healthy: true });

			const result = await run({
				manifest: watching,
				events: 'pgboss',
				docker,
			});

			expect(result.env).not.toHaveProperty('UPLOADS_EVENTS_CONNECTION_STRING');
			expect(result.env).not.toHaveProperty('UPLOADS_EVENTS_TOKEN');
			expect(
				Object.keys(result.compose.services.minio?.environment ?? {}).some(
					(key) => key.startsWith('MINIO_NOTIFY'),
				),
			).toBe(false);
		});
	});

	it('says what it is doing as it does it, and lets Docker show its own progress', async () => {
		// A first `gkm dev` pulls every image and creates every database: minutes
		// of work that, captured, read as a hang.
		const { docker, calls } = fakeDocker();
		const said: string[] = [];

		await run({ docker, progress: (message) => said.push(message) });

		expect(said).toEqual([
			expect.stringMatching(
				/^🐳 Starting mailpit, postgres|^🐳 Starting postgres, mailpit/,
			),
			expect.stringMatching(/^🗄️ {2}Creating what the constructs declare/),
		]);
		expect(calls.shown).toEqual([true]);
	});

	it('stays silent, with Docker captured, when nobody asked for progress', async () => {
		// `gkm test` and anything else that reconciles in the background.
		const { docker, calls } = fakeDocker();

		await run({ docker });

		expect(calls.shown).toEqual([false]);
	});

	it('says nothing when there is nothing to do', async () => {
		const { docker } = fakeDocker({ healthy: true });
		const said: string[] = [];
		const progress = (message: string) => said.push(message);

		await run({ docker, progress });
		said.length = 0;
		await run({
			docker,
			progress,
			sql: postgresWith(['orders']),
		});

		expect(said).toEqual([]);
	});

	it('derives its containers from what the app declared', async () => {
		// The list stops being a hand-maintained `services:` block: a database
		// implies Postgres, mail implies Mailpit.
		const { plan } = await run();

		expect(plan.containers.sort()).toEqual(['mailpit', 'postgres']);
	});

	it('writes the compose file it derived', async () => {
		await run();

		const written = await readFile(join(root, COMPOSE_PATH), 'utf-8');

		expect(written).toContain('postgres');
		expect(written).toContain('mailpit');
	});

	it('marks the generated file as generated', async () => {
		await run();

		expect(await readFile(join(root, COMPOSE_PATH), 'utf-8')).toMatch(
			/do not edit/i,
		);
	});

	it('starts every planned container', async () => {
		const { docker, calls } = fakeDocker();
		await run({ docker });

		expect(calls.up).toHaveLength(1);
		expect(calls.up[0].sort()).toEqual(['mailpit', 'postgres']);
	});

	it('drops the routes of a stage that was renamed', async () => {
		// `development` became `dev`: both files declare the same hosts, and Caddy
		// refuses the pair as ambiguous rather than picking one.
		const withApi = {
			...manifest,
			Api: {
				kind: 'rest-api',
				id: 'Api',
				path: '.',
				endpoints: [],
				provides: ['API_URL'],
			},
		} as const satisfies ConstructManifest;
		const sites = join(root, '.gkm/caddy-sites');
		await mkdir(sites, { recursive: true });
		await writeFile(join(sites, 'development.caddy'), 'stale');
		await writeFile(join(sites, 'development.pem'), 'stale');
		await writeFile(join(sites, 'test.caddy'), 'the test stage');
		await writeFile(join(sites, 'test.pem'), 'the test stage');

		await run({
			manifest: withApi,
			stage: 'dev',
			localStage: 'dev',
			addresses: { Api: 'http://localhost:3000' },
		});

		// Each stage's certificate goes with its routes.
		expect((await readdir(sites)).sort()).toEqual([
			'dev.caddy',
			'dev.pem',
			'test.caddy',
			'test.pem',
		]);
	});

	describe('the edge certificate', () => {
		const withApi = {
			...manifest,
			Api: {
				kind: 'rest-api',
				id: 'Api',
				path: '.',
				endpoints: [],
				provides: ['API_URL'],
			},
		} as const satisfies ConstructManifest;
		const authority = () => localAuthorityPaths(join(root, 'home'));
		const edged = (overrides: Partial<Parameters<typeof reconcile>[0]> = {}) =>
			run({
				manifest: withApi,
				authority: authority(),
				addresses: { Api: 'http://localhost:3000' },
				...overrides,
			});

		it('is issued from gkm’s local CA before anything starts, and Node trusts its root', async () => {
			const result = await edged();

			const root = new X509Certificate(
				await readFile(authority().certFile, 'utf-8'),
			);
			const pem = await readFile(
				join(rootDir(), '.gkm/caddy-sites/development.pem'),
				'utf-8',
			);
			const leaf = new X509Certificate(pem);
			expect(leaf.verify(root.publicKey)).toBe(true);
			expect(leaf.checkIssued(root)).toBe(true);
			expect(leaf.checkHost('api.toolbox.localhost')).toBe(
				'*.toolbox.localhost',
			);
			expect(leaf.checkHost('toolbox.localhost')).toBe('toolbox.localhost');
			// The key beside it, for the edge — the authority's own never is.
			expect(pem).toMatch(/PRIVATE KEY/);
			expect(pem).not.toContain(
				(await readFile(authority().keyFile, 'utf-8')).trim(),
			);
			expect(result.env.NODE_EXTRA_CA_CERTS).toBe(authority().certFile);
			const sites = await readFile(
				join(rootDir(), '.gkm/caddy-sites/development.caddy'),
				'utf-8',
			);
			expect(sites).toContain(
				'tls /etc/caddy/sites/development.pem /etc/caddy/sites/development.pem',
			);
		});

		it('reaches a site’s own process, with the origins its images load from', async () => {
			// A Next site showing a file server's objects, as `gkm exec -- next
			// dev` runs it: scoped to the keys its own process reads.
			const withSite = {
				...withApi,
				Assets: {
					kind: 'objects',
					id: 'Assets',
					provides: ['ASSETS_CONNECTION_STRING'],
				},
				AssetsServer: {
					kind: 'file-server',
					id: 'AssetsServer',
					of: 'Assets',
					provides: ['ASSETS_SERVER_URL'],
				},
				Web: {
					kind: 'site',
					id: 'Web',
					variant: 'next',
					environment: {
						client: {
							ASSETS_URL: {
								name: 'ASSETS_URL',
								required: false,
								public: true,
								source: 'derived',
								from: { construct: 'AssetsServer', role: 'url' },
							},
							ASSETS_SIGNED_ORIGIN: {
								name: 'ASSETS_SIGNED_ORIGIN',
								required: false,
								public: true,
								source: 'derived',
								from: { construct: 'Assets', role: 'signedOrigin' },
							},
						},
					},
					app: { path: 'apps/web' },
					dependencies: [
						{ target: 'Api', kind: 'rest-api' },
						{ target: 'AssetsServer', kind: 'file-server' },
					],
					provides: ['WEB_URL'],
				},
			} as unknown as ConstructManifest;
			const result = await edged({
				manifest: withSite,
				addresses: {
					Api: 'http://localhost:3000',
					Web: 'http://localhost:3001',
				},
			});

			const env = processEnv(withSite, { app: 'web' }, {}, result.env);

			expect(env.NODE_EXTRA_CA_CERTS).toBe(authority().certFile);
			expect(env.NEXT_PUBLIC_GKM_IMAGE_ORIGINS?.split(',')).toContain(
				new URL(env.NEXT_PUBLIC_ASSETS_URL!).origin,
			);
		});

		it('is kept across runs, so a converged stack stays converged', async () => {
			await edged();
			const first = await readFile(
				join(rootDir(), '.gkm/caddy-sites/development.pem'),
				'utf-8',
			);

			const { docker } = fakeDocker({ healthy: true });
			const second = await edged({ docker, sql: postgresWith(['orders']) });

			expect(second.changed).toBe(false);
			expect(
				await readFile(
					join(rootDir(), '.gkm/caddy-sites/development.pem'),
					'utf-8',
				),
			).toBe(first);
		});

		it('is issued again when one in the file was not the authority’s', async () => {
			await edged();
			const file = join(rootDir(), '.gkm/caddy-sites/development.pem');
			const other = await ensureLocalAuthority(
				localAuthorityPaths(join(rootDir(), 'other-home')),
			);
			await writeFile(
				file,
				Object.values(issueLocalCertificate(other, ['x.localhost'])).join(''),
			);

			const { docker } = fakeDocker({ healthy: true });
			const again = await edged({ docker, sql: postgresWith(['orders']) });

			expect(again.changed).toBe(true);
			const leaf = new X509Certificate(await readFile(file, 'utf-8'));
			expect(
				leaf.checkIssued(
					new X509Certificate(await readFile(authority().certFile, 'utf-8')),
				),
			).toBe(true);
		});
	});

	it('reports what changed on a first run', async () => {
		expect((await run()).changed).toBe(true);
	});

	it('brings each container onto its login before creating anything in it', async () => {
		const order: string[] = [];
		await run({
			logins: async ({ credentials, containers }) => {
				order.push(`logins:${[...containers].sort().join(',')}`);
				return { credentials, outcomes: [] };
			},
			sql: (_port, login) => ({
				query: async () => {
					order.push(`sql:${login.user}`);
					return [];
				},
			}),
		});

		expect(order[0]).toBe('logins:mailpit,postgres');
		expect(order.slice(1).every((step) => step === 'sql:shop_admin')).toBe(
			true,
		);
	});

	it('uses the login a container kept, where it could not be rotated', async () => {
		const result = await run({
			// Connecting as the superuser: a database without roles.
			manifest: {
				Orders: {
					kind: 'database',
					id: 'Orders',
					roles: false,
					provides: ['ORDERS_URL'],
				},
			} as const satisfies ConstructManifest,
			logins: async ({ credentials }) => ({
				credentials: { ...credentials, postgres: LEGACY_LOCAL_LOGIN },
				outcomes: [
					{ service: 'postgres', status: 'kept', login: LEGACY_LOCAL_LOGIN },
				],
			}),
		});

		expect(result.credentials.postgres).toEqual(LEGACY_LOCAL_LOGIN);
		expect(result.logins).toHaveLength(1);
		// Every URL that connects as the superuser follows it.
		expect(new URL(result.env.ORDERS_URL!).username).toBe(
			LEGACY_LOCAL_LOGIN.user,
		);
	});

	it('does nothing when the plan is unchanged and containers are healthy', async () => {
		// The fast path — reconciling on every start is only acceptable if the
		// converged case is free.
		await run();

		const { docker, calls } = fakeDocker({ healthy: true });
		const second = await reconcile({
			credentials: TEST_CREDENTIALS,
			logins: unchecked,
			root,
			project: 'toolbox',
			manifest,
			stage: 'development',
			localStage: 'development',
			docker,
			probe: async () => true,
			sql: postgresWith(['orders']),
			buckets: () => ({
				exists: async () => true,
				create: async () => {},
				policy: async () => undefined,
				setPolicy: async () => {},
				notification: async () => ({}),
				setNotification: async () => {},
				lifecycle: async () => undefined,
				setLifecycle: async () => {},
			}),
		});

		expect(second.changed).toBe(false);
		expect(calls.up).toHaveLength(0);
	});

	it('creates a database again when it was dropped behind the recorded state', async () => {
		// Every checkout shares one Postgres. Another checkout's test teardown
		// drops `orders_test` by name, and this checkout's state still says it
		// was created — trusting it left the suite with no database at all.
		await run();

		const created: string[] = [];
		const { docker } = fakeDocker({ healthy: true });
		const second = await reconcile({
			credentials: TEST_CREDENTIALS,
			logins: unchecked,
			root,
			project: 'toolbox',
			manifest,
			stage: 'development',
			localStage: 'development',
			docker,
			probe: async () => true,
			sql: () => ({
				query: async (_database, sql) => {
					if (sql.includes('pg_database')) return [];
					if (sql.startsWith('CREATE DATABASE')) created.push(sql);
					return [];
				},
			}),
			buckets: () => ({
				exists: async () => true,
				create: async () => {},
				policy: async () => undefined,
				setPolicy: async () => {},
				notification: async () => ({}),
				setNotification: async () => {},
				lifecycle: async () => undefined,
				setLifecycle: async () => {},
			}),
		});

		expect(second.changed).toBe(true);
		expect(created).toEqual(['CREATE DATABASE "orders"']);
	});

	it('provisions again when the role DDL changed, though no container did', async () => {
		// A toolbox upgrade that adds a grant changes no container and no route.
		// The state an older toolbox recorded hashed neither, so without the
		// statements in the hash the existing database never got the grant.
		// A database with a schema, so it has roles of its own to provision.
		const withRoles = {
			Orders: {
				kind: 'database',
				id: 'Orders',
				schema: 'app',
				provides: ['ORDERS_URL'],
			},
		} as const satisfies ConstructManifest;
		const first = await run({ manifest: withRoles });
		await saveState(root, {
			stage: 'development',
			hash: planHash(first.plan, first.compose, {
				caddyfile: toCaddyfile(localRoutes(first.plan, 'toolbox'), {
					certificate: '/etc/caddy/sites/development.pem',
				}),
			}),
		});

		const ran: string[] = [];
		const { docker } = fakeDocker({ healthy: true });
		const second = await run({
			manifest: withRoles,
			docker,
			sql: () => ({
				async query(_db: string | undefined, sql: string) {
					ran.push(sql);
					return [];
				},
			}),
		});

		expect(second.changed).toBe(true);
		expect(ran.some((sql) => sql.startsWith('GRANT CREATE ON DATABASE'))).toBe(
			true,
		);
	});

	it('acts again when the containers are not healthy', async () => {
		await run();

		const { docker, calls } = fakeDocker({ healthy: false });
		await run({ docker });

		expect(calls.up).toHaveLength(1);
	});

	it('acts again when the compose document changes without the plan', async () => {
		// The plan is unchanged, but an app service appearing is a different
		// file — which is why the hash covers the compose document, not just
		// the plan.
		await run();

		const { docker, calls } = fakeDocker({ healthy: true });
		const second = await run({
			docker,
			apps: () => ({ api: { image: 'api:latest', profiles: ['apps'] } }),
		});

		expect(second.changed).toBe(true);
		expect(calls.up).toHaveLength(1);
	});

	it('writes the compose file again when it is gone, however the state reads', async () => {
		// Gitignored and derived: a checkout without it must get one, even
		// with the recorded hash still matching.
		await run();
		const { rm } = await import('node:fs/promises');
		const { join } = await import('node:path');
		await rm(join(root, 'docker-compose.constructs.yml'));

		const { docker } = fakeDocker({ healthy: true });
		const again = await run({ docker });

		expect(again.changed).toBe(true);
	});

	it('keeps stages apart', async () => {
		// A file written for another stage is not this stage's state; treating it
		// as one is how `gkm test` would skip the work `gkm dev` did.
		await run();

		const { docker, calls } = fakeDocker({ healthy: true });
		const test = await run({ docker, stage: 'test' });

		expect(test.changed).toBe(true);
		expect(calls.up).toHaveLength(1);
	});

	it('reuses the port a running container already publishes', async () => {
		// A container someone started by hand is still the container serving the
		// app, so reconcile converges against what is running, not just its file.
		const { docker } = fakeDocker({ running: { 'postgres:5432': 55432 } });
		const { ports } = await run({ docker });

		expect(ports.postgres).toBe(55432);
	});

	it('keeps assignments from previous runs', async () => {
		const { ports } = await run({ saved: { postgres: 21111 } });

		expect(ports.postgres).toBe(21111);
	});

	describe('a saved port something is bound to', () => {
		let server: Server;
		let occupied: number;

		beforeEach(async () => {
			// Another stack, standing in as a real listener on a port the OS
			// picked.
			server = createServer();
			occupied = await new Promise<number>((resolve) => {
				server.listen(0, '0.0.0.0', () => {
					const address = server.address();
					resolve(typeof address === 'object' && address ? address.port : 0);
				});
			});
		});

		afterEach(async () => {
			vi.unstubAllEnvs();
			await new Promise((resolve) => server.close(resolve));
		});

		it('moves off one another project holds, and says so', async () => {
			// What a second checkout hit: its saved ports were the ones the first
			// checkout's stack had since bound, and `compose up` failed on them.
			const { docker } = fakeDocker({ publishers: { [occupied]: 'other' } });
			const { ports, moved } = await run({
				docker,
				probe: isPortFree,
				saved: { postgres: occupied },
			});

			expect(ports.postgres).not.toBe(occupied);
			expect(moved).toEqual([
				{ key: 'postgres', from: occupied, to: ports.postgres },
			]);
		});

		it('keeps one this project’s own container holds', async () => {
			// Compose's own name for the project, unless the environment renames it.
			vi.stubEnv('COMPOSE_PROJECT_NAME', '');
			const { docker } = fakeDocker({
				publishers: { [occupied]: 'toolbox' },
			});
			const { ports, moved } = await run({
				docker,
				probe: isPortFree,
				saved: { postgres: occupied },
			});

			expect(ports.postgres).toBe(occupied);
			expect(moved).toEqual([]);
		});
	});

	it('publishes no container on a fixed default port', async () => {
		// One container publishing 5432 means the second project on the machine
		// cannot start.
		const { compose } = await run();

		expect(compose.services.postgres.ports).not.toContain('5432:5432');
	});

	it('reports every port a person might open, the inbox as a link', async () => {
		const { services, ports } = await run({ saved: { postgres: 21111 } });

		expect(services).toEqual(
			expect.arrayContaining([
				{
					container: 'postgres',
					label: 'postgres',
					address: 'localhost:21111',
				},
				{
					container: 'mailpit',
					label: 'smtp',
					address: `localhost:${ports.mailpit}`,
				},
				// Not only the port an app connects to: the inbox is why Mailpit
				// is a real container, and it is no use if nobody can find it.
				{
					container: 'mailpit',
					label: 'mailpit inbox',
					address: `http://localhost:${ports['mailpit-web']}`,
				},
			]),
		);
	});

	it('resolves a URL for every construct', async () => {
		const { env } = await run();

		expect(Object.keys(env).sort()).toEqual([
			'MAIL_FROM',
			// Local only: where the mail it sent is read back.
			'MAIL_INBOX_URL',
			'MAIL_URL',
			// Not in `provides`: the owner URL is what a migrator connects with,
			// so no edge in any manifest can name it.
			'ORDERS_OWNER_URL',
			'ORDERS_URL',
		]);
	});

	it('creates the databases the plan names', async () => {
		const created: string[] = [];
		const { provisioned } = await run({
			sql: () => ({
				async query(_db: string | undefined, sql: string) {
					if (sql.startsWith('CREATE')) created.push(sql);
					return [];
				},
			}),
		});

		expect(created.some((sql) => sql.includes('CREATE DATABASE'))).toBe(true);
		expect(provisioned.map((p) => p.describe)).toContain('database orders');
	});

	it('creates nothing when asked only what would change', async () => {
		const created: string[] = [];
		const { provisioned } = await run({
			start: false,
			sql: () => ({
				async query(_db: string | undefined, sql: string) {
					if (sql.startsWith('CREATE')) created.push(sql);
					return [];
				},
			}),
		});

		expect(created).toEqual([]);
		expect(provisioned).toEqual([]);
	});

	it('adds the events container a declared topic needs', async () => {
		const withTopic = {
			...manifest,
			Users: {
				kind: 'topic',
				id: 'Users',
				provides: ['USERS_PUBLISHER_CONNECTION_STRING'],
			},
		} as const satisfies ConstructManifest;

		expect(
			(await run({ manifest: withTopic, events: 'rabbitmq' })).plan.containers,
		).toContain('rabbitmq');
	});

	it('starts no broker for a project that publishes nothing', async () => {
		// Selecting a backend is not the same as needing one — the declarations
		// decide whether a broker exists at all.
		expect((await run({ events: 'rabbitmq' })).plan.containers).not.toContain(
			'rabbitmq',
		);
	});

	it('resolves a queue onto pg-boss inside the declared database', async () => {
		const withQueue = {
			...manifest,
			Emails: {
				kind: 'queue',
				id: 'Emails',
				provides: ['EMAILS_PUBLISHER_CONNECTION_STRING'],
			},
		} as const satisfies ConstructManifest;

		const { env } = await run({ manifest: withQueue });

		expect(env.EMAILS_PUBLISHER_CONNECTION_STRING).toMatch(
			/^pgboss:\/\/.*\/orders\?schema=pgboss$/,
		);
		// The queue's consumer polls the queue's own string; there is no shared
		// subscriber string to fall out of step with it.
		expect(env.EVENT_SUBSCRIBER_CONNECTION_STRING).toBeUndefined();
	});

	it('starts nothing when asked only what would change', async () => {
		const { docker, calls } = fakeDocker();
		await run({ docker, start: false });

		expect(calls.up).toHaveLength(0);
	});

	it('plans nothing for a manifest that declares no resources', async () => {
		const { plan, changed } = await run({ manifest: {} });

		expect(plan.containers).toEqual([]);
		expect(changed).toBe(true);
	});

	it('starts no containers for an empty plan', async () => {
		const { docker, calls } = fakeDocker();
		await run({ docker, manifest: {} });

		expect(calls.up).toHaveLength(0);
	});
});

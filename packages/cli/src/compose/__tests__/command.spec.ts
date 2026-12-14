import { spawnSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { localAuthorityPaths } from '@geekmidas/edge/certificates/local';
import { migrationTargets } from '@geekmidas/manifest';
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { parse } from 'yaml';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import { loadWorkspaceSettings } from '../../config';
import { ExternalServicesNotConfigured } from '../../deploy/devServices';
import { gkmHome } from '../../home';
import { SeedFailed } from '../../migrate/databases';
import { ProviderCredentialsMissing } from '../../providers/index';
import type { SqlClient } from '../../reconcile/provision';
import { CredentialsInvalid } from '../../secrets/credentialSchemas';
import { FileSecretsStore } from '../../secrets/file';
import { secretsInitCommand, secretsSetCommand } from '../../secrets/index';
import { keystoreProject } from '../../secrets/keystore';
import { StaleStageSecrets } from '../../secrets/stale';
import { initStageSecrets } from '../../secrets/storage';
import { ensureStageSecrets } from '../../setup/index';
import { HealthRequestTimedOut } from '../../target/compose/health';
import { CHECK_LOG_LINES } from '../../target/compose/startupCheck';
import { DeploySeedsFailed } from '../../target/seeds';
import { DnsCredentialMissing } from '../dns';
import {
	ComposeModeConflict,
	ComposePinNeedsPull,
	ComposePushNeedsBuild,
	composeCommand,
	ImageDigestMismatch,
	ImageDigestMissing,
	ImageTagNotFound,
	lookupRef,
	RedisClientMissing,
	RegistryRequired,
	StartupCheckFailed,
	StartupCheckNeedsBuild,
	StartupCheckNeedsDeployedStage,
	StartupCheckStageProtected,
} from '../index';
import {
	resolvesHere,
	SERVER_IPV4,
	serveFrom,
	stageGenerated,
	writeComposeApp,
} from './__helpers__/composeApp';
import {
	answering,
	fakeDigest,
	fakeDocker,
	fakeServer,
	TUNNEL_PORT,
} from './__helpers__/fakeDocker';

/** No Postgres is running here: its login is taken as the one it was given. */
const signedIn: NonNullable<Parameters<typeof composeCommand>[1]>['logins'] =
	async ({ login }) => ({ service: 'postgres', status: 'current', login });

/**
 * `gkm compose` with Docker, the registry, Postgres and the
 * health probe replaced by recorders — everything else real: the command runs
 * the compose target through `deploy()`, the workspace is loaded (in its
 * sandbox) and discovered, the stage's secrets and state are its real stores,
 * and the files are written where the command writes them.
 *
 * Each run loads the config in a child process, so the runs get the time a
 * child needs to start.
 */

const RUN_TIMEOUT = 60_000;

let dir: string;

async function project(): Promise<string> {
	const root = realpathSync(await createTempDir('gkm-compose-command-'));
	writeComposeApp(root, { registry: 'registry.example.com/acme' });
	// A deployed stage that serves a domain names its server.
	await serveFrom(root);
	return root;
}

beforeEach(() => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('gkm compose --tag', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('asks the registry for every image and starts nothing when any is missing', async () => {
		const refs = {
			api: 'registry.example.com/acme/compose-app/compose-app-api:v1.4.0-production',
			auth: 'registry.example.com/acme/compose-app/compose-app-auth:v1.4.0-production',
			jobs: 'registry.example.com/acme/compose-app/compose-app-jobs:v1.4.0-production',
			web: 'registry.example.com/acme/compose-app/compose-app-web:v1.4.0-production',
		};
		const { docker, ops } = fakeDocker({ registry: [refs.api] });

		const error = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v1.4.0' },
			{ lookup: resolvesHere, docker },
		).catch((e: unknown) => e);

		expect(error).toBeInstanceOf(ImageTagNotFound);
		expect((error as ImageTagNotFound).refs.sort()).toEqual(
			[refs.auth, refs.jobs, refs.web].sort(),
		);
		// Asked, and nothing more: no pull, no build, no container touched.
		expect(new Set(ops())).toEqual(new Set(['lookup']));
		// The worker's image is a release's too.
		expect(ops()).toHaveLength(4);
		// Nor a file written, nor the stage's secrets generated.
		expect(existsSync(join(dir, '.gkm', 'compose'))).toBe(false);
		expect(await stageGenerated(dir)).toBe(false);
	});

	it('pulls the tag and builds nothing when every image is there', async () => {
		const { docker, ops } = fakeDocker({
			registry: [
				'registry.example.com/acme/compose-app/compose-app-api:v1.4.0-production',
				'registry.example.com/acme/compose-app/compose-app-auth:v1.4.0-production',
				'registry.example.com/acme/compose-app/compose-app-jobs:v1.4.0-production',
				'registry.example.com/acme/compose-app/compose-app-web:v1.4.0-production',
			],
		});
		const migrate = vi.fn(async () => []);
		const sql = () => ({ query: async () => [] }) satisfies SqlClient;

		const result = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v1.4.0' },
			{
				lookup: resolvesHere,
				docker,
				server: fakeServer([]),
				sql,
				logins: signedIn,
				migrate,
				seed: async () => [],
				revision: vi.fn(),
				probe: async () => 200,
			},
		);

		expect(ops()).toContain('pull');
		expect(ops()).not.toContain('build');
		// Every image carries the stage, not only the site's.
		expect(result?.images?.api?.tag).toBe('v1.4.0-production');
		expect(result?.images?.web?.tag).toBe('v1.4.0-production');
	});
});

describe(
	'gkm compose, building from this checkout',
	{
		timeout: RUN_TIMEOUT,
	},
	() => {
		// One run, asserted from every side: it is the slow part.
		let ran: Awaited<ReturnType<typeof run>>;

		beforeAll(async () => {
			dir = await project();
			vi.spyOn(console, 'log').mockImplementation(() => {});
			ran = await run();
		}, RUN_TIMEOUT);

		afterAll(async () => {
			await cleanupDir(dir);
		});

		async function run() {
			const fake = fakeDocker();
			const statements: string[] = [];
			const migrations: { env: Record<string, string | undefined> }[] = [];
			const seeds: {
				env: Record<string, string | undefined>;
				stage: string;
			}[] = [];
			const result = await composeCommand(
				{ cwd: dir, stage: 'development' },
				{
					lookup: resolvesHere,
					docker: fake.docker,
					server: fakeServer([]),
					probe: answering(fake.calls),
					revision: async () => 'abc1234',
					logins: signedIn,

					sql: (port, login) => ({
						async query(_database, sql) {
							statements.push(sql);
							fake.calls.push({ op: 'sql', args: [port, login.user] });
							return [];
						},
					}),
					migrate: async (options) => {
						fake.calls.push({ op: 'migrate' });
						migrations.push(options);
						return [];
					},
					seed: async (options) => {
						fake.calls.push({ op: 'seed' });
						seeds.push(options);
						const target = migrationTargets(options.manifest).find(
							(t) => t.id === 'Database',
						)!;
						return [{ target, seeded: ['001_welcome_note'] }];
					},
				},
			);
			const lines = vi
				.mocked(console.log)
				.mock.calls.map((call) => String(call[0]));
			return { ...fake, statements, migrations, seeds, lines, result };
		}

		it('creates the databases and migrates before any app starts', async () => {
			const { ops, calls } = ran;
			const sequence = ops().filter((op, i, all) => op !== all[i - 1]);

			// provision → build → release → verify
			expect(sequence).toEqual([
				'up',
				'port',
				'sql',
				'migrate',
				'seed',
				'build',
				'up',
				'probe',
				// The worker has no route: Docker's health check is asked.
				'health',
			]);
			expect(
				calls.filter((call) => call.op === 'up').map((c) => c.args),
			).toEqual([['postgres', 'redis'], 'all']);
		});

		it('builds every image inside Docker, and nothing on this machine first', async () => {
			const stack = join(dir, '.gkm', 'compose', 'development');
			const api = readFileSync(join(stack, 'Dockerfile.api'), 'utf-8');
			const web = readFileSync(join(stack, 'Dockerfile.web'), 'utf-8');

			// The backend is bundled by gkm build in the image, from a pruned
			// slice — the same template `gkm docker` writes.
			expect(api).toContain('prune @compose-app/api --docker');
			expect(api).toContain(
				'node "$GKM_BIN" build --provider server --production',
			);
			expect(web).toContain("run build --filter='@compose-app/web'");
			// No backend was bundled here, so there is no bundle to copy in.
			expect(existsSync(join(dir, 'apps', 'api', '.gkm', 'server'))).toBe(
				false,
			);
		});

		it("builds each backend with nothing of the stage's in it: its env file is read at runtime", async () => {
			const stack = join(dir, '.gkm', 'compose', 'development');
			const compose = readFileSync(join(stack, 'docker-compose.yml'), 'utf-8');

			expect(compose).not.toContain('gkm_credentials');
			expect(compose).not.toContain('GKM_CIPHERTEXT_HASH');
			expect(compose).not.toMatch(/^secrets:/m);
			expect(
				readdirSync(stack).filter((file) => file.endsWith('.credentials')),
			).toEqual([]);
			// Every secret the API reads is in its env file, and no key to
			// decrypt anything is.
			const env = readFileSync(join(stack, 'api.env'), 'utf-8');
			expect(env).toMatch(/^DATABASE_URL=postgres:\/\//m);
			expect(env).not.toContain('GKM_MASTER_KEY');
		});

		it("serves a certificate from gkm's local CA, whose root every app container trusts and reaches the edge by", async () => {
			const stack = join(dir, '.gkm', 'compose', 'development');
			const compose = parse(
				readFileSync(join(stack, 'docker-compose.yml'), 'utf-8'),
			);
			const authority = localAuthorityPaths(gkmHome());
			const root = new X509Certificate(
				readFileSync(authority.certFile, 'utf-8'),
			);

			// Caddy's certificate is the one issued for the stage's hosts, and
			// its CA is gkm's — not one Caddy made.
			const leaf = new X509Certificate(compose.configs['tls-cert'].content);
			expect(leaf.checkIssued(root)).toBe(true);
			expect(leaf.verify(root.publicKey)).toBe(true);
			for (const host of [
				'api.compose-app.localhost',
				'auth.compose-app.localhost',
				'compose-app.localhost',
			]) {
				expect(leaf.checkHost(host), host).toBeDefined();
			}
			expect(compose.configs['tls-key'].content).toMatch(/PRIVATE KEY/);
			// The root's key is never in the stack.
			expect(JSON.stringify(compose)).not.toContain(
				readFileSync(authority.keyFile, 'utf-8').trim().split('\n')[1],
			);
			// Kept for the next run, so an unchanged stack keeps its Caddy.
			expect(readFileSync(join(stack, 'local-edge.pem'), 'utf-8')).toContain(
				compose.configs['tls-cert'].content.trim(),
			);

			for (const name of ['api', 'auth', 'web', 'jobs']) {
				const service = compose.services[name];
				expect(service.extra_hosts, name).toContain(
					'api.compose-app.localhost:host-gateway',
				);
				expect(service.volumes, name).toContain(
					`${authority.certFile}:/etc/gkm/local-ca.pem:ro`,
				);
				expect(service.environment.NODE_EXTRA_CA_CERTS, name).toBe(
					'/etc/gkm/local-ca.pem',
				);
			}
		});

		it('creates the roles with the master credential on the published port', async () => {
			const { calls, statements } = ran;

			// This machine's generated superuser — the one `gkm dev` uses.
			const [port, user] = calls.find((call) => call.op === 'sql')?.args as [
				number,
				string,
			];
			expect(port).toBe(55432);
			expect(user).toMatch(/_admin$/);
			expect(statements.join('\n')).toMatch(/CREATE DATABASE "database"/);
			expect(statements.join('\n')).toMatch(/CREATE ROLE "authdatabase"/);
		});

		it("migrates with the owner's URL on the published port", async () => {
			const [options] = ran.migrations;

			expect(options?.env.AUTH_DATABASE_OWNER_URL).toMatch(
				/^postgres:\/\/authdatabase_owner:[^@]+@localhost:55432\/database$/,
			);
		});

		it("seeds the stage after migrating, as the owner, with the migrations' URLs", () => {
			const [options] = ran.seeds;

			expect(options?.stage).toBe('development');
			expect(options?.env).toEqual(ran.migrations[0]?.env);
		});

		it('says what it seeded', () => {
			expect(ran.lines).toContain('🌱 db/database/seeds: ran 1');
			expect(ran.lines).toContain('   ✓ 001_welcome_note');
		});

		it('writes the env files for their owner alone', async () => {
			const stack = join(dir, '.gkm', 'compose', 'development');

			expect(statSync(stack).mode & 0o777).toBe(0o700);
			expect(statSync(join(stack, 'api.env')).mode & 0o777).toBe(0o600);
			expect(statSync(join(stack, 'auth.env')).mode & 0o777).toBe(0o600);
			// A site reads nothing at runtime, so it has no file.
			expect(existsSync(join(stack, 'web.env'))).toBe(false);
			expect(readFileSync(join(stack, 'auth.env'), 'utf-8')).toMatch(
				/^AUTH_URL=https:\/\/auth\.compose-app\.localhost$/m,
			);
		});

		it('keeps the stacks out of every image build context', async () => {
			expect(readFileSync(join(dir, '.dockerignore'), 'utf-8')).toMatch(
				/^\*\*\/\.gkm\/compose$/m,
			);
		});

		it("records each app's tag and what it resolved to in the stage's state", async () => {
			const { result } = ran;
			const { state } = JSON.parse(
				readFileSync(join(dir, '.gkm', 'deploy-development.json'), 'utf-8'),
			);

			expect(state.releases.api.current).toMatchObject({
				ref: 'registry.example.com/acme/compose-app/compose-app-api:abc1234-development',
				tag: 'abc1234-development',
				digest: result?.images?.api?.digest,
			});
			expect(state.releases.web.current.tag).toBe('abc1234-development');
			expect(state.identity).toBe(result?.deploy.identity);
		});

		it('asks each app through the edge: an API at /health, a site at /', () => {
			const asked = ran.calls
				.filter((call) => call.op === 'probe')
				.map((call) => call.args);

			expect(asked.sort()).toEqual([
				'https://api.compose-app.localhost/health',
				'https://auth.compose-app.localhost/health',
				'https://compose-app.localhost/',
			]);
		});
	},
);

describe('a failing seed', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('stops the run after the migrations, naming the construct and the seed, and starts no app', async () => {
		const fake = fakeDocker();
		const cause = new Error('relation "roles" does not exist');

		const error = await composeCommand(
			{ cwd: dir, stage: 'development' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => {
					fake.calls.push({ op: 'migrate' });
					return [];
				},
				seed: async () => {
					fake.calls.push({ op: 'seed' });
					throw new SeedFailed('Database', '001_welcome_note', cause);
				},
			},
		).catch((e: unknown) => e);

		expect(error).toBeInstanceOf(DeploySeedsFailed);
		expect(error).toMatchObject({
			stage: 'development',
			construct: 'Database',
			seed: '001_welcome_note',
		});
		expect((error as DeploySeedsFailed).cause).toBeInstanceOf(SeedFailed);
		expect((error as Error).message).toContain(cause.message);

		// Postgres alone came up; nothing was built, and no app started.
		expect(fake.ops()).toEqual(['up', 'port', 'migrate', 'seed']);
		expect(
			fake.calls.filter((call) => call.op === 'up').map((c) => c.args),
		).toEqual([['postgres', 'redis']]);
		expect(existsSync(join(dir, '.gkm', 'deploy-development.json'))).toBe(
			false,
		);
	});
});

describe('gkm compose --dry-run', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('writes the files and touches nothing else', async () => {
		const { docker, ops } = fakeDocker();

		const result = await composeCommand(
			{ cwd: dir, stage: 'development', dryRun: true },
			{ lookup: resolvesHere, docker, revision: async () => 'abc1234' },
		);

		expect(ops()).toEqual([]);
		expect(result?.files.map((file) => file.slice(dir.length + 1))).toEqual(
			expect.arrayContaining([
				'.gkm/compose/development/docker-compose.yml',
				'.gkm/compose/development/Caddyfile',
				'.gkm/compose/development/api.env',
				'.gkm/compose/development/auth.env',
				'.gkm/compose/development/Dockerfile.web',
			]),
		);
		expect(existsSync(join(dir, '.gkm', 'deploy-development.json'))).toBe(
			false,
		);
	});

	it('lists the seeds a release would run, and runs none', async () => {
		const { docker } = fakeDocker();
		const seed = vi.fn();

		await composeCommand(
			{ cwd: dir, stage: 'development', dryRun: true },
			{ lookup: resolvesHere, docker, seed, revision: async () => 'abc1234' },
		);

		const lines = vi
			.mocked(console.log)
			.mock.calls.map((call) => String(call[0]));
		expect(lines).toContain(
			'🌱 db/database/seeds: would run 1 (001_welcome_note)',
		);
		expect(seed).not.toHaveBeenCalled();
	});
});

describe(
	'the local stage, with the deployed stages’ state in S3',
	{
		timeout: RUN_TIMEOUT,
	},
	() => {
		beforeEach(async () => {
			dir = realpathSync(await createTempDir('gkm-compose-command-'));
			writeComposeApp(dir, {
				registry: 'registry.example.com/acme',
				state: { provider: 's3', region: 'eu-west-1' },
			});
			// No AWS credential anywhere this process could find one: reading the
			// remote store would fail rather than reach AWS.
			for (const key of [
				'AWS_ACCESS_KEY_ID',
				'AWS_SECRET_ACCESS_KEY',
				'AWS_SESSION_TOKEN',
				'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI',
				'AWS_CONTAINER_CREDENTIALS_FULL_URI',
				'AWS_WEB_IDENTITY_TOKEN_FILE',
			]) {
				vi.stubEnv(key, undefined);
			}
			vi.stubEnv('AWS_PROFILE', 'gkm-no-such-profile');
			vi.stubEnv('AWS_SHARED_CREDENTIALS_FILE', join(dir, 'no-credentials'));
			vi.stubEnv('AWS_CONFIG_FILE', join(dir, 'no-config'));
			vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true');
		});
		afterEach(async () => {
			vi.unstubAllEnvs();
			await cleanupDir(dir);
		});

		it('plans a dry run from local state, and needs no AWS credentials', async () => {
			const { docker, ops } = fakeDocker();

			const result = await composeCommand(
				{ cwd: dir, stage: 'development', dryRun: true },
				{ lookup: resolvesHere, docker, revision: async () => 'abc1234' },
			);

			expect(ops()).toEqual([]);
			expect(result?.files.map((file) => file.slice(dir.length + 1))).toContain(
				'.gkm/compose/development/docker-compose.yml',
			);
		});
	},
);

/**
 * Whether Docker leaves `path` (relative to the context) out of a build,
 * by the `**`, `*` and plain patterns gkm writes: a path is out when it, or a
 * directory above it, matches.
 */
function dockerIgnores(ignore: string, path: string): boolean {
	const patterns = ignore
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#') && !line.startsWith('!'))
		.map(
			(pattern) =>
				new RegExp(
					`^${pattern
						.replace(/[.+^${}()|[\]\\]/g, '\\$&')
						.replace(/\*\*\//g, '\0')
						.replace(/\*/g, '[^/]*')
						.replace(/\0/g, '(?:.*/)?')}$`,
				),
		);
	const parts = path.split('/');
	return parts.some((_, i) => {
		const prefix = parts.slice(0, i + 1).join('/');
		return patterns.some((pattern) => pattern.test(prefix));
	});
}

describe('a workspace nested in a monorepo', { timeout: RUN_TIMEOUT }, () => {
	let root: string;

	beforeEach(async () => {
		root = realpathSync(await createTempDir('gkm-compose-nested-'));
		writeFileSync(
			join(root, 'package.json'),
			JSON.stringify({ name: 'monorepo', private: true }),
		);
		writeFileSync(
			join(root, 'pnpm-workspace.yaml'),
			'packages:\n  - examples/*\n  - examples/shop/apps/*\n',
		);
		writeFileSync(join(root, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
		writeFileSync(join(root, 'turbo.json'), '{}');
		// The project's own ignore file, which says nothing of gkm's stacks.
		writeFileSync(join(root, '.dockerignore'), 'coverage\n');

		dir = join(root, 'examples', 'shop');
		mkdirSync(dir, { recursive: true });
		writeComposeApp(dir);
		// Its packages are the monorepo's: one install, at the root.
		rmSync(join(dir, 'pnpm-workspace.yaml'));
	});
	afterEach(async () => {
		await cleanupDir(root);
	});

	it("builds from the monorepo's root, and keeps the stack's env files out of its context", async () => {
		const { docker } = fakeDocker();

		const result = await composeCommand(
			{ cwd: dir, stage: 'development', dryRun: true },
			{ lookup: resolvesHere, docker, revision: async () => 'abc1234' },
		);

		const stack = join(dir, '.gkm', 'compose', 'development');
		const compose = readFileSync(join(stack, 'docker-compose.yml'), 'utf-8');
		expect(parse(compose).services.api).not.toHaveProperty('build');
		expect(result?.stack.builds.api).toMatchObject({
			context: root,
			dockerfile: join(stack, 'Dockerfile.api'),
		});
		expect(readFileSync(join(stack, 'Dockerfile.api'), 'utf-8')).toContain(
			'cd /app/examples/shop/apps/api && GKM_BIN=',
		);

		// The build root's ignore file is the one that applies, and it now
		// leaves out every stack's env files.
		const ignore = readFileSync(join(root, '.dockerignore'), 'utf-8');
		expect(ignore.startsWith('coverage\n')).toBe(true);
		for (const file of ['api.env', 'auth.env']) {
			expect(existsSync(join(stack, file))).toBe(true);
			expect(
				dockerIgnores(ignore, `examples/shop/.gkm/compose/development/${file}`),
			).toBe(true);
		}
		// What the image is built from is not.
		expect(dockerIgnores(ignore, 'examples/shop/apps/api/package.json')).toBe(
			false,
		);
		expect(existsSync(join(dir, '.dockerignore'))).toBe(false);
	});
});

/** The API with an endpoint that sends mail and writes to a bucket. */
function withMailAndStorage(root: string): void {
	writeFileSync(
		join(root, 'constructs', 'storage.ts'),
		`import { Email } from '@geekmidas/constructs/email';
import { ObjectStorage } from '@geekmidas/constructs/object-storage';

export const uploads = new ObjectStorage('Uploads');
export const mail = new Email('Mail', { templates: {} });
`,
	);
	writeFileSync(
		join(root, 'apps', 'api', 'endpoints', 'upload.ts'),
		`import { api } from '../../../constructs/api.js';
import { mail, uploads } from '../../../constructs/storage.js';

export const upload = api
	.post('/upload')
	.dependsOn([uploads, mail])
	.handle(async () => ({ ok: true }));
`,
	);
}

/** A bucket client that records what it was asked to create, and with what. */
function recordingBuckets(calls: { op: string; args?: unknown }[]) {
	return (port: number, credentials?: { user: string; password: string }) => {
		calls.push({ op: 'buckets', args: [port, credentials?.user] });
		return {
			async exists() {
				return false;
			},
			async create(bucket: string) {
				calls.push({ op: 'bucket', args: bucket });
			},
			async policy() {
				return undefined;
			},
			async setPolicy() {},
			async notification() {
				return {};
			},
			async setNotification() {},
			async lifecycle() {
				return undefined;
			},
			async setLifecycle(bucket: string) {
				calls.push({ op: 'lifecycle', args: bucket });
			},
		};
	};
}

describe('mail and storage', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = await project();
		withMailAndStorage(dir);
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('runs MinIO and Mailpit on the local stage with no secret, creating the bucket before any app starts', async () => {
		const said: string[] = [];
		vi.spyOn(console, 'log').mockImplementation((...a) => {
			said.push(a.join(' '));
		});
		const fake = fakeDocker();

		const result = await composeCommand(
			{ cwd: dir, stage: 'development' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async () => [],
				buckets: recordingBuckets(fake.calls),
			},
		);

		expect(result?.stack.infra).toEqual([
			'mailpit',
			'minio',
			'postgres',
			'redis',
		]);
		const ops = fake.calls.map((call) =>
			call.op === 'up' || call.op === 'bucket' || call.op === 'buckets'
				? `${call.op} ${JSON.stringify(call.args)}`
				: call.op,
		);
		expect(ops.indexOf('bucket "uploads"')).toBeGreaterThan(
			ops.indexOf('up ["mailpit","minio","postgres"]'),
		);
		expect(ops.indexOf('bucket "uploads"')).toBeLessThan(
			ops.indexOf('up "all"'),
		);
		expect(ops).toContain('buckets [55432,"minio"]');
		const env = readFileSync(
			join(dir, '.gkm', 'compose', 'development', 'api.env'),
			'utf-8',
		);
		expect(env).toContain(
			'UPLOADS_CONNECTION_STRING=s3://uploads?region=us-east-1&endpoint=http://minio:9000&forcePathStyle=true',
		);
		expect(env).toContain('MAIL_URL=smtp://mailpit:1025');
		// The inbox, through the stack's edge, printed with its other URLs.
		expect(result?.stack.mailInbox?.url).toBe(
			'https://mail.compose-app.localhost',
		);
		expect(said.join('\n')).toMatch(
			/ mail +https:\/\/mail\.compose-app\.localhost +\(inbox\)/,
		);
		// Its host is on the certificate gkm's local CA issued for the edge.
		const compose = parse(
			readFileSync(
				join(dir, '.gkm', 'compose', 'development', 'docker-compose.yml'),
				'utf-8',
			),
		);
		const leaf = new X509Certificate(compose.configs['tls-cert'].content);
		expect(
			leaf.checkIssued(
				new X509Certificate(
					readFileSync(localAuthorityPaths(gkmHome()).certFile, 'utf-8'),
				),
			),
		).toBe(true);
		expect(leaf.checkHost('mail.compose-app.localhost')).toBeDefined();
		expect(compose.services.api.extra_hosts).toContain(
			'mail.compose-app.localhost:host-gateway',
		);
	});

	it('refuses a deployed stage with neither configured, naming every key, and writes nothing', async () => {
		const fake = fakeDocker();

		const run = composeCommand(
			{ cwd: dir, stage: 'production' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
			},
		);

		await expect(run).rejects.toBeInstanceOf(ExternalServicesNotConfigured);
		await expect(run).rejects.toThrow(
			/MAIL_URL[\s\S]*MAIL_FROM[\s\S]*UPLOADS_CONNECTION_STRING/,
		);
		// Refused by the deploy's one readiness check, not by the target.
		const error = (await run.catch((e: unknown) => e)) as Error;
		expect(error.stack).toContain('assertStageReady');
		expect(fake.ops()).toEqual([]);
		expect(existsSync(join(dir, '.gkm', 'compose', 'production'))).toBe(false);
		expect(await stageGenerated(dir)).toBe(false);
	});

	it('runs both on a deployed stage with --allow-dev-services, warning loudly', async () => {
		const warned: string[] = [];
		vi.spyOn(console, 'warn').mockImplementation((...a) => {
			warned.push(a.join(' '));
		});
		const said: string[] = [];
		vi.spyOn(console, 'log').mockImplementation((...a) => {
			said.push(a.join(' '));
		});
		const fake = fakeDocker();

		const result = await composeCommand(
			{ cwd: dir, stage: 'production', allowDevServices: true },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer(fake.calls),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async () => [],
				buckets: recordingBuckets(fake.calls),
			},
		);

		expect(result?.stack.infra).toEqual([
			'mailpit',
			'minio',
			'postgres',
			'redis',
		]);
		// MinIO is published on the server's loopback alone, and reached
		// through an SSH tunnel to it — closed once the buckets are made.
		expect(fake.calls).toContainEqual({
			op: 'tunnel',
			args: [`deploy@${SERVER_IPV4}`, 55432],
		});
		expect(fake.calls).toContainEqual({
			op: 'buckets',
			args: [TUNNEL_PORT, 'compose-app-minio'],
		});
		expect(fake.calls).toContainEqual({ op: 'tunnel-closed', args: 55432 });
		expect(fake.calls).toContainEqual({
			op: 'bucket',
			args: 'uploads-production',
		});
		expect(warned.join('\n')).toMatch(
			/DEV SERVICE ON A DEPLOYED STAGE \(production\): Mailpit[\s\S]*delivers NO mail/,
		);
		expect(warned.join('\n')).toMatch(
			/DEV SERVICE ON A DEPLOYED STAGE \(production\): MinIO/,
		);
		// Once each, by the deploy — the target decides, and says nothing.
		expect(
			warned.filter((line) => line.includes('DEV SERVICE ON A DEPLOYED STAGE')),
		).toHaveLength(2);
		expect(result?.deploy.stage).toBe('production');
		// Its Mailpit stays internal: no route to its inbox, none printed.
		expect(result?.stack.mailInbox).toBeUndefined();
		expect(said.join('\n')).not.toMatch(/\(inbox\)/);
	});
});

describe("a stage's third-party credentials", { timeout: RUN_TIMEOUT }, () => {
	let home: string;

	beforeEach(async () => {
		dir = await project();
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
		await serveFrom(dir);
		writeFileSync(
			join(dir, 'constructs', 'shipping.ts'),
			`import { ExternalApi } from '@geekmidas/constructs/external-api';
import { z } from 'zod';

export const shipping = new ExternalApi('Shipping', {
  url: 'https://api.carrier.example',
  credentials: z.object({ apiKey: z.string() }),
  client: () => ({}),
});
`,
		);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	it("refuses a stored value its construct's schema refuses, before anything is built", async () => {
		await new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		).write('production', {
			...initStageSecrets('production'),
			custom: {
				SHIPPING_CREDENTIALS: '{"apikey":"wrong-field-value"}',
				GKM_SERVER_IPV4: SERVER_IPV4,
			},
		});
		const fake = fakeDocker();

		const error = await composeCommand(
			{ cwd: dir, stage: 'production' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
			},
		).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(CredentialsInvalid);
		expect((error as CredentialsInvalid).invalid).toEqual([
			{
				key: 'SHIPPING_CREDENTIALS',
				issues: [
					{
						path: 'apiKey',
						message: 'Invalid input: expected string, received undefined',
					},
				],
			},
		]);
		expect((error as Error).message).toContain(
			'SHIPPING_CREDENTIALS.apiKey: Invalid input',
		);
		expect((error as Error).message).not.toContain('wrong-field-value');
		expect(fake.ops()).toEqual([]);
		expect(existsSync(join(dir, '.gkm', 'compose', 'production'))).toBe(false);
	});
});

/**
 * A stage's secrets started the way a user starts them — `gkm secrets:init`,
 * then `gkm secrets:set` — and the stack composed from them. Initialising
 * used to store a `localhost` URL for each app's database under the key a
 * tenant now provides, and a stored key wins over a derived one: the auth
 * server was handed a database where nothing answers.
 */
describe("a stage's addresses", { timeout: RUN_TIMEOUT }, () => {
	let home: string;
	let cwd: string;

	beforeEach(async () => {
		dir = await project();
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
		await serveFrom(dir);
		cwd = process.cwd();
		process.chdir(dir);
	});
	afterEach(async () => {
		process.chdir(cwd);
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	const store = async () =>
		new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		);
	const envFile = (app: string) =>
		Object.fromEntries(
			readFileSync(
				join(dir, '.gkm', 'compose', 'development', `${app}.env`),
				'utf-8',
			)
				.split('\n')
				.filter((line) => line.includes('='))
				.map((line) => [
					line.slice(0, line.indexOf('=')),
					line.slice(line.indexOf('=') + 1),
				]),
		);
	const dryRun = () =>
		composeCommand(
			{ cwd: dir, stage: 'development', dryRun: true },
			{
				lookup: resolvesHere,
				docker: fakeDocker().docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
			},
		);

	/** No key of a construct's address, stored. */
	const addressKeys = (custom: Record<string, string> = {}) =>
		Object.keys(custom).filter((key) =>
			/_(DATABASE_URL|DB_PASSWORD)$|^(AUTH|WEB)_URL$/.test(key),
		);

	it("hands the auth server its tenant's derived URL after secrets:init and secrets:set", async () => {
		await secretsInitCommand({ stage: 'development' });
		await secretsSetCommand('SOME_KEY', 'x', { stage: 'development' });

		const stored = await (await store()).read('development');
		expect(stored?.custom.SOME_KEY).toBe('x');
		// The workspace's own secrets were generated.
		expect(stored?.custom.JWT_SECRET).toBeTruthy();
		expect(addressKeys(stored?.custom)).toEqual([]);

		await dryRun();

		expect(envFile('auth').AUTH_DATABASE_URL).toMatch(
			/^postgres:\/\/authdatabase:[^@]+@postgres:5432\/database$/,
		);
	});

	// `gkm test --auto-setup` and `gkm setup` start a stage knowing its
	// containers — and with a Postgres among them, they stored a URL and a
	// password for every backend app.
	it("hands the auth server its tenant's derived URL after gkm test's auto-setup", async () => {
		expect(await ensureStageSecrets('development', dir)).toBe(true);
		await secretsSetCommand('SOME_KEY', 'x', { stage: 'development' });

		const stored = await (await store()).read('development');
		expect(stored?.custom.JWT_SECRET).toBeTruthy();
		expect(addressKeys(stored?.custom)).toEqual([]);

		await dryRun();

		expect(envFile('auth').AUTH_DATABASE_URL).toMatch(
			/^postgres:\/\/authdatabase:[^@]+@postgres:5432\/database$/,
		);
	});

	it('refuses a stage holding a localhost URL for a tenant, naming the command that removes it', async () => {
		await (await store()).write('development', {
			...initStageSecrets('development'),
			custom: {
				AUTH_DATABASE_URL:
					'postgresql://auth:k3x9@localhost:5432/compose_app_dev',
				AUTH_DB_PASSWORD: 'k3x9',
			},
		});

		const error = await dryRun().catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(StaleStageSecrets);
		expect((error as StaleStageSecrets).stale).toEqual([
			{
				key: 'AUTH_DATABASE_URL',
				construct: 'AuthDatabase',
				host: 'localhost',
			},
		]);
		expect((error as Error).message).toContain(
			'gkm secrets:unset AUTH_DATABASE_URL --stage development',
		);
		// Never the password it holds.
		expect((error as Error).message).not.toContain('k3x9');
		expect(existsSync(join(dir, '.gkm', 'compose', 'development'))).toBe(false);
	});

	it('keeps a managed database the stage set, as before', async () => {
		const managed = 'postgres://auth:pw@db.managed.example:5432/auth';
		await (await store()).write('development', {
			...initStageSecrets('development'),
			custom: { AUTH_DATABASE_URL: managed },
		});

		await dryRun();

		expect(envFile('auth').AUTH_DATABASE_URL).toBe(managed);
	});
});

describe("a seed's environment", { timeout: RUN_TIMEOUT }, () => {
	let home: string;

	beforeEach(async () => {
		dir = await project();
		home = realpathSync(await createTempDir('gkm-compose-seed-home-'));
		vi.stubEnv('GKM_HOME', home);
		// A file server over its own bucket, as a seed that uploads uses it.
		writeFileSync(
			join(dir, 'constructs', 'assets.ts'),
			`import { FileServer } from '@geekmidas/constructs/file-server';

export const assets = new FileServer('Assets', { open: ['public/**'] });
`,
		);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	it('is what `gkm seed` hands it: the stored secrets, and every URL the stack resolves, on the ports this machine reaches it by', async () => {
		await new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		).write('development', {
			...initStageSecrets('development'),
			custom: { ADMIN_EMAIL: 'admin@example.com' },
		});
		const fake = fakeDocker();
		let env: Readonly<Record<string, string>> = {};

		await composeCommand(
			{ cwd: dir, stage: 'development' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,
				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async (options) => {
					env = options.env;
					fake.calls.push({ op: 'seed' });
					return [];
				},
				buckets: recordingBuckets(fake.calls),
			},
		);

		expect(env.ADMIN_EMAIL).toBe('admin@example.com');
		// The bucket in the stack's MinIO, reached on its loopback port.
		expect(env.ASSETS_CONNECTION_STRING).toMatch(
			/^s3:\/\/[^?]+\?region=us-east-1&endpoint=http:\/\/localhost:55432&forcePathStyle=true$/,
		);
		// Signed for with the MinIO login the stack runs, and no key in the URL.
		expect(env.AWS_ACCESS_KEY_ID).toBeTruthy();
		expect(env.ASSETS_CONNECTION_STRING).not.toContain(env.AWS_ACCESS_KEY_ID!);
		// The file server at its host on the stack's edge — what the apps are
		// handed, so a link a seed stores is the one they serve.
		const api = readFileSync(
			join(dir, '.gkm', 'compose', 'development', 'api.env'),
			'utf-8',
		);
		expect(env.ASSETS_URL).toMatch(/^https:\/\//);
		expect(api).not.toContain('ASSETS_URL=http://localhost');
		expect(env.DATABASE_URL).toContain('@localhost:55432/');

		// The bucket exists before the seed that uploads to it runs.
		const ops = fake.ops();
		expect(ops).toContain('bucket');
		expect(ops.indexOf('bucket')).toBeLessThan(ops.indexOf('seed'));
	});
});

describe('telemetry, self-hosted by default', { timeout: RUN_TIMEOUT }, () => {
	let home: string;
	const registry = [
		'registry.example.com/acme/compose-app/compose-app-api:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-auth:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-jobs:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-web:v1.4.0-production',
	];

	beforeEach(async () => {
		dir = realpathSync(await createTempDir('gkm-compose-logs-'));
		// A Telemetry construct, and a deployed stage that names no provider.
		writeComposeApp(dir, {
			registry: 'registry.example.com/acme',
			telemetry: true,
		});
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
		await serveFrom(dir);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	const store = async () =>
		new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		);

	const release = async () => {
		const said: string[] = [];
		vi.spyOn(console, 'log').mockImplementation((...a) => {
			said.push(a.join(' '));
		});
		const fake = fakeDocker({ registry });
		const result = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v1.4.0' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async () => [],
			},
		);
		return { ...fake, result, said: said.join('\n') };
	};

	it('generates the root password once, keeps it in the stage, and reads it back every run', async () => {
		const first = await release();
		const stored = (await (await store()).read('production'))?.custom
			.ZO_ROOT_USER_PASSWORD;

		expect(stored).toBeTruthy();
		expect(first.said).toContain('ZO_ROOT_USER_PASSWORD');
		const file = join(dir, '.gkm', 'compose', 'production', 'openobserve.env');
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(readFileSync(file, 'utf-8')).toContain(
			`ZO_ROOT_USER_PASSWORD=${stored}`,
		);

		const second = await release();
		expect(
			(await (await store()).read('production'))?.custom.ZO_ROOT_USER_PASSWORD,
		).toBe(stored);
		expect(second.result?.stack.logs?.password).toBe(stored);
		// Never printed: the access line points at secrets:show instead.
		expect(second.said).not.toContain(stored);
		expect(second.said).toContain(
			'gkm secrets:show --stage production --reveal → ZO_ROOT_USER_PASSWORD',
		);
	});

	it('starts it with the infrastructure, checks it in verify, and says how to open it', async () => {
		const { calls, said } = await release();

		expect(calls.find((call) => call.op === 'up')?.args).toEqual([
			'openobserve',
			'postgres',
			'redis',
		]);
		expect(calls).toContainEqual({
			op: 'health',
			args: 'openobserve',
			host: `ssh://deploy@${SERVER_IPV4}`,
		});
		expect(said).toContain(
			'📜 Logs (OpenObserve) on 127.0.0.1:5080 — from your computer:',
		);
		// The tunnel is to the stage's server, by its login — not a guess.
		expect(said).toContain(
			`ssh -N -L 5080:localhost:5080 deploy@${SERVER_IPV4}\n`,
		);
		expect(said).toContain('Docker-published ports bypass ufw');
	});
});

describe(
	"the project's own docker-compose.<stage>.yml",
	{ timeout: RUN_TIMEOUT },
	() => {
		beforeEach(async () => {
			dir = await project();
			writeFileSync(
				join(dir, 'docker-compose.development.yml'),
				'services:\n  api:\n    logging:\n      driver: local\n',
			);
		});
		afterEach(async () => {
			await cleanupDir(dir);
		});

		it('is merged over the stack, and stopped with it', async () => {
			const refs: unknown[] = [];
			const fake = fakeDocker();
			const docker = {
				...fake.docker,
				async up(
					ref: Parameters<typeof fake.docker.up>[0],
					services?: readonly string[],
				) {
					refs.push(ref.overrides);
					return fake.docker.up(ref, services);
				},
				async down(ref: Parameters<typeof fake.docker.down>[0]) {
					refs.push(ref.overrides);
					return fake.docker.down(ref);
				},
			};

			await composeCommand(
				{ cwd: dir, stage: 'development' },
				{
					lookup: resolvesHere,
					docker,
					server: fakeServer([]),
					probe: answering(fake.calls),
					revision: async () => 'abc1234',
					logins: signedIn,

					sql: () => ({ query: async () => [] }),
					migrate: async () => [],
					seed: async () => [],
				},
			);
			await composeCommand(
				{ cwd: dir, stage: 'development', down: true },
				{ lookup: resolvesHere, docker },
			);

			const override = join(dir, 'docker-compose.development.yml');
			expect(refs).toEqual([[override], [override], [override]]);
		});
	},
);

describe('a site behind a password', { timeout: RUN_TIMEOUT }, () => {
	let home: string;
	const registry = [
		'registry.example.com/acme/compose-app/compose-app-api:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-auth:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-jobs:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-web:v1.4.0-production',
	];

	beforeEach(async () => {
		dir = realpathSync(await createTempDir('gkm-compose-command-'));
		writeComposeApp(dir, {
			registry: 'registry.example.com/acme',
			sitePassword: ['production'],
		});
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
		await serveFrom(dir);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	const store = async () =>
		new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		);

	const release = async () => {
		const said: string[] = [];
		vi.spyOn(console, 'log').mockImplementation((...a) => {
			said.push(a.join(' '));
		});
		const fake = fakeDocker({ registry });
		const asked: { url: string; authorization?: string }[] = [];
		const result = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v1.4.0' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: async ({ url, authorization }) => {
					asked.push({ url, ...(authorization ? { authorization } : {}) });
					return 200;
				},
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async () => [],
			},
		);
		return { result, asked, said: said.join('\n') };
	};

	const caddyfile = () =>
		readFileSync(
			join(dir, '.gkm', 'compose', 'production', 'Caddyfile'),
			'utf-8',
		);

	it('generates its RandomPassword once, puts the site behind it, and checks it with the login', async () => {
		const first = await release();
		const stored = (await (await store()).read('production'))?.custom
			.SITE_PASSWORD;

		expect(stored).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(first.said).toContain('SITE_PASSWORD');
		expect(first.said).toContain(
			'🔒 user: production, password: gkm secrets:show --stage production --reveal → SITE_PASSWORD',
		);

		// The site's host asks for the login; the API's does not, and the
		// password itself is never written down.
		const web = caddyfile().match(
			/^https:\/\/shop\.example\.com \{[\s\S]*?^\}/m,
		)?.[0];
		expect(web).toContain('basic_auth {\n\t\tproduction $2a$10$');
		expect(caddyfile().match(/basic_auth/g)).toHaveLength(1);
		expect(caddyfile()).not.toContain(stored);

		// The check goes through the edge with the login, the API's without.
		const login = `Basic ${Buffer.from(`production:${stored}`).toString('base64')}`;
		expect(first.asked).toContainEqual({
			url: 'https://shop.example.com/',
			authorization: login,
		});
		expect(first.asked).toContainEqual({
			url: 'https://api.shop.example.com/health',
		});

		// A second run reads it back and renders the same edge.
		const before = caddyfile();
		const second = await release();
		expect(
			(await (await store()).read('production'))?.custom.SITE_PASSWORD,
		).toBe(stored);
		expect(second.said).not.toContain('Generated for');
		expect(caddyfile()).toBe(before);
	});

	it("hands Caddy the password's hash whole, through compose's interpolation", async () => {
		await release();
		const stack = join(dir, '.gkm', 'compose', 'production');

		// Compose reads every `$` in the file as a variable — the hash's salt
		// among them — unless it is escaped. `config` prints what it read,
		// escaped again for a compose file: one `$$` for each `$` it kept.
		const config = spawnSync(
			'docker',
			['compose', '-f', 'docker-compose.yml', 'config', '--format', 'json'],
			{ cwd: stack, encoding: 'utf-8' },
		);
		expect(config.stderr).not.toMatch(/variable is not set/);
		expect(config.status, config.stderr).toBe(0);
		const content: string = JSON.parse(
			config.stdout,
		).configs.caddyfile.content.replaceAll('$$', '$');
		expect(content).toMatch(/production \$2a\$10\$[./A-Za-z0-9]{53}\n/);
		expect(content).toBe(caddyfile());
	});

	it('serves the site to everyone on a stage its password does not name', async () => {
		// A project of its own: a process imports a config once, so rewriting
		// the one beforeEach already loaded would still read as it was.
		await cleanupDir(dir);
		dir = realpathSync(await createTempDir('gkm-compose-command-'));
		writeComposeApp(dir, {
			registry: 'registry.example.com/acme',
			deployed: ['production', 'staging'],
			sitePassword: ['staging'],
		});
		await serveFrom(dir);

		const { result } = await release();

		expect(caddyfile()).not.toContain('basic_auth');
		expect(result?.stack.apps.every((app) => app.auth === undefined)).toBe(
			true,
		);
	});
});

describe("the stack's Redis", { timeout: RUN_TIMEOUT }, () => {
	let home: string;
	const registry = [
		'registry.example.com/acme/compose-app/compose-app-api:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-auth:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-jobs:v1.4.0-production',
		'registry.example.com/acme/compose-app/compose-app-web:v1.4.0-production',
	];

	beforeEach(async () => {
		dir = await project();
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
		await serveFrom(dir);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	const store = async () =>
		new FileSecretsStore(
			dir,
			keystoreProject(await loadWorkspaceSettings(dir), home),
		);

	const release = async () => {
		const said: string[] = [];
		vi.spyOn(console, 'log').mockImplementation((...a) => {
			said.push(a.join(' '));
		});
		const fake = fakeDocker({ registry });
		const result = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v1.4.0' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				probe: answering(fake.calls),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }),
				migrate: async () => [],
				seed: async () => [],
			},
		);
		return { ...fake, result, said: said.join('\n') };
	};

	const stackFile = (name: string) =>
		join(dir, '.gkm', 'compose', 'production', name);

	it('generates its password once, keeps it in the stage, and reads it back every run', async () => {
		const first = await release();
		const stored = (await (await store()).read('production'))?.custom
			.REDIS_PASSWORD;

		expect(stored).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(first.said).toContain('REDIS_PASSWORD');
		expect(first.result?.stack.infra).toContain('redis');
		expect(first.calls.find((call) => call.op === 'up')?.args).toContain(
			'redis',
		);

		// Its own env file, and the API's URL, both the owner's alone.
		for (const name of ['redis.env', 'api.env']) {
			expect(statSync(stackFile(name)).mode & 0o777).toBe(0o600);
		}
		expect(readFileSync(stackFile('redis.env'), 'utf-8')).toContain(
			`REDIS_PASSWORD=${stored}\n`,
		);
		expect(readFileSync(stackFile('api.env'), 'utf-8')).toContain(
			`SESSIONS_URL=redis://:${stored}@redis:6379/0\n`,
		);
		// Never in the compose file.
		expect(
			readFileSync(stackFile('docker-compose.yml'), 'utf-8'),
		).not.toContain(stored);

		const second = await release();
		expect(
			(await (await store()).read('production'))?.custom.REDIS_PASSWORD,
		).toBe(stored);
		expect(second.result?.stack.redis?.password).toBe(stored);
		expect(second.said).not.toContain('REDIS_PASSWORD');
		expect(readFileSync(stackFile('api.env'), 'utf-8')).toContain(
			`SESSIONS_URL=redis://:${stored}@redis:6379/0\n`,
		);
	});

	it("runs no Redis and generates no password where the stage set the cache's URL", async () => {
		const managed = 'rediss://default:token@cache.example.com:6380';
		await (await store()).write('production', {
			...initStageSecrets('production'),
			custom: { SESSIONS_URL: managed, GKM_SERVER_IPV4: SERVER_IPV4 },
		});

		const { result, calls } = await release();

		expect(result?.stack.infra).not.toContain('redis');
		expect(calls.find((call) => call.op === 'up')?.args).not.toContain('redis');
		expect(existsSync(stackFile('redis.env'))).toBe(false);
		expect(readFileSync(stackFile('api.env'), 'utf-8')).toContain(
			`SESSIONS_URL=${managed}\n`,
		);
		expect(
			(await (await store()).read('production'))?.custom,
		).not.toHaveProperty('REDIS_PASSWORD');
	});

	it('refuses to build a stack with a cache for apps that cannot resolve ioredis, before anything is touched', async () => {
		writeFileSync(
			join(dir, 'package.json'),
			JSON.stringify({ name: 'compose-app', private: true, type: 'module' }),
		);
		const fake = fakeDocker();

		const error = await composeCommand(
			{ cwd: dir, stage: 'development' },
			{
				lookup: resolvesHere,
				docker: fake.docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
			},
		).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(RedisClientMissing);
		// The API's endpoints reach the cache; the auth server's process does
		// not, so it registers no cache driver and needs no client.
		expect((error as RedisClientMissing).apps).toEqual(['api']);
		expect(fake.ops()).toEqual([]);
	});
});

describe('gkm compose --down', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it("stops the stage's stack by its project", async () => {
		const { docker, calls } = fakeDocker();

		await composeCommand(
			{ cwd: dir, stage: 'development', down: true },
			{ lookup: resolvesHere, docker },
		);

		expect(calls).toEqual([{ op: 'down', args: 'compose-app-development' }]);
	});
});

it('refuses --build with --pull', async () => {
	await expect(
		composeCommand({
			cwd: '/nowhere',
			stage: 'development',
			build: true,
			pull: true,
		}),
	).rejects.toBeInstanceOf(ComposeModeConflict);
});

describe('gkm compose --build --push', { timeout: RUN_TIMEOUT }, () => {
	const REGISTRY = 'registry.example.com/acme/compose-app';
	const refs = {
		api: `${REGISTRY}/compose-app-api:v2-production`,
		auth: `${REGISTRY}/compose-app-auth:v2-production`,
		jobs: `${REGISTRY}/compose-app-jobs:v2-production`,
		web: `${REGISTRY}/compose-app-web:v2-production`,
	};

	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('pushes no tag another stage pushes, when two stages build one commit', async () => {
		// The deploy workflow's build matrix: every deployed stage, one commit.
		await cleanupDir(dir);
		dir = realpathSync(await createTempDir('gkm-compose-command-'));
		writeComposeApp(dir, {
			registry: 'registry.example.com/acme',
			deployed: ['production', 'staging'],
			domains: {
				production: 'shop.example.com',
				staging: 'staging.shop.example.com',
			},
		});
		await serveFrom(dir);

		const pushed: Record<string, string[]> = {};
		for (const stage of ['production', 'staging']) {
			const { docker, calls } = fakeDocker();
			await composeCommand(
				{ cwd: dir, stage, build: true, push: true, tag: 'v2' },
				{ lookup: resolvesHere, docker },
			);
			pushed[stage] = calls
				.filter((call) => call.op === 'push')
				.map((call) => call.args as string);
		}

		expect(pushed.production).toHaveLength(4);
		expect(pushed.staging).toHaveLength(4);
		expect(
			pushed.production!.filter((ref) => pushed.staging!.includes(ref)),
		).toEqual([]);
		expect(pushed.production).toContain(refs.api);
		expect(pushed.staging).toContain(`${REGISTRY}/compose-app-api:v2-staging`);
		expect(pushed.staging).toContain(`${REGISTRY}/compose-app-jobs:v2-staging`);
	});

	it('builds and pushes every image at <tag>-<stage> — backends, the worker, the site — and starts nothing', async () => {
		const { docker, calls, ops } = fakeDocker();
		const sql = vi.fn();
		const migrate = vi.fn();
		const seed = vi.fn();
		const probe = vi.fn();

		const result = await composeCommand(
			{
				cwd: dir,
				stage: 'production',
				build: true,
				push: true,
				tag: 'v2',
				digestsFile: 'release/digests.json',
			},
			{ lookup: resolvesHere, docker, sql, migrate, seed, probe },
		);

		expect(ops()).toEqual(['build', 'push', 'push', 'push', 'push']);
		expect(calls[0]?.args).toEqual(['api', 'auth', 'web', 'jobs']);
		expect(
			calls.filter((call) => call.op === 'push').map((call) => call.args),
		).toEqual([refs.api, refs.auth, refs.web, refs.jobs]);
		// Nothing provisioned, migrated or asked.
		expect(sql).not.toHaveBeenCalled();
		expect(migrate).not.toHaveBeenCalled();
		expect(seed).not.toHaveBeenCalled();
		expect(probe).not.toHaveBeenCalled();
		expect(result?.images?.api).toEqual({
			ref: refs.api,
			tag: 'v2-production',
			digest: fakeDigest(refs.api),
		});

		// The digests file: each image as <ref>@sha256:…, for the deploy step.
		const digests = JSON.parse(
			readFileSync(join(dir, 'release', 'digests.json'), 'utf-8'),
		);
		expect(digests).toEqual(
			Object.fromEntries(
				Object.entries(refs).map(([app, ref]) => [
					app,
					`${ref}@${fakeDigest(ref)}`,
				]),
			),
		);
	});

	it('records nothing, keeps none of the secrets it generated, and reads no env file', async () => {
		const { docker } = fakeDocker();

		const result = await composeCommand(
			{ cwd: dir, stage: 'production', build: true, push: true, tag: 'v2' },
			{ lookup: resolvesHere, docker },
		);

		expect(existsSync(join(dir, '.gkm', 'deploy-production.json'))).toBe(false);
		expect(await stageGenerated(dir)).toBe(false);
		const stack = join(dir, '.gkm', 'compose', 'production');
		expect(readdirSync(stack).filter((file) => file.endsWith('.env'))).toEqual(
			[],
		);
		const compose = readFileSync(join(stack, 'docker-compose.yml'), 'utf-8');
		expect(compose).not.toContain('env_file');
		// The site is built with the stage's public URLs.
		expect(result?.stack.builds.web?.buildEnv?.VITE_API_URL).toBe(
			'https://api.shop.example.com',
		);
		// The same Dockerfiles a deploy builds: the backends register the
		// stack's Redis cache driver.
		for (const backend of ['api', 'jobs']) {
			expect(
				readFileSync(join(stack, `Dockerfile.${backend}`), 'utf-8'),
			).toContain('--cache redis');
		}
		// Nor is the Redis password written: nothing reads an env file.
		expect(existsSync(join(stack, 'redis.env'))).toBe(false);
	});

	it('takes no lock: a push runs while the stage is being deployed', async () => {
		const { docker } = fakeDocker();
		const { createStateStore } = await import('../../deploy/StateStore');
		const store = await createStateStore({
			config: undefined,
			workspaceRoot: dir,
			workspaceName: 'compose-app',
		});
		const lock = await store.lock('production', { operation: 'deploy' });

		try {
			await expect(
				composeCommand(
					{ cwd: dir, stage: 'production', build: true, push: true, tag: 'v2' },
					{ lookup: resolvesHere, docker },
				),
			).resolves.toBeDefined();
		} finally {
			await lock.release();
		}
	});

	it('refuses --push without --build, and with --pull, before anything runs', async () => {
		await expect(
			composeCommand({ cwd: '/nowhere', stage: 'production', push: true }),
		).rejects.toBeInstanceOf(ComposePushNeedsBuild);
		await expect(
			composeCommand({
				cwd: '/nowhere',
				stage: 'production',
				push: true,
				pull: true,
			}),
		).rejects.toBeInstanceOf(ComposePushNeedsBuild);
		await expect(
			composeCommand({
				cwd: '/nowhere',
				stage: 'production',
				push: true,
				tag: 'v2',
			}),
		).rejects.toBeInstanceOf(ComposePushNeedsBuild);
	});

	it('refuses a digests file on a build that neither pushes nor pulls', async () => {
		await expect(
			composeCommand({
				cwd: '/nowhere',
				stage: 'production',
				build: true,
				digestsFile: 'digests.json',
			}),
		).rejects.toBeInstanceOf(ComposePinNeedsPull);
	});
});

describe('gkm compose --build --check', { timeout: RUN_TIMEOUT }, () => {
	const REGISTRY = 'registry.example.com/acme/compose-app';

	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	/** The deps a check runs on: Docker and Postgres as recorders. */
	function checkDeps(fake: ReturnType<typeof fakeDocker>) {
		return {
			lookup: resolvesHere,
			docker: fake.docker,
			server: fakeServer(fake.calls),
			probe: answering(fake.calls),
			logins: signedIn,
			sql: () => ({ query: async () => [] }),
			migrate: async () => {
				fake.calls.push({ op: 'migrate' });
				return [];
			},
			seed: async () => {
				fake.calls.push({ op: 'seed' });
				return [];
			},
			buckets: recordingBuckets(fake.calls),
			healthAttempts: 1,
			healthIntervalMs: 0,
		};
	}

	it("starts every image here with the stage's secrets and its migrated services, then removes it all and pushes nothing", async () => {
		const fake = fakeDocker();

		const result = await composeCommand(
			{
				cwd: dir,
				stage: 'production',
				build: true,
				check: true,
				tag: 'v2',
				allowDevServices: true,
			},
			checkDeps(fake),
		);

		const sequence = fake.ops().filter((op, i, all) => op !== all[i - 1]);
		expect(sequence).toEqual([
			'build',
			'up',
			'port',
			'migrate',
			'up',
			'down --volumes',
		]);
		const ups = fake.calls.filter((call) => call.op === 'up');
		expect(ups.at(-1)?.args).toEqual(['api', 'auth', 'web', 'jobs']);
		// Here, on this machine's engine, never the stage's server.
		expect(fake.calls.filter((call) => call.host)).toEqual([]);
		// As a project of its own: the stage's stack is never touched.
		expect(fake.calls.find((call) => call.op === 'down --volumes')?.args).toBe(
			'compose-app-production-check',
		);
		// Not seeded, not pushed, not asked through any edge.
		expect(fake.ops()).not.toContain('seed');
		expect(fake.ops()).not.toContain('push');
		expect(fake.ops()).not.toContain('probe');
		expect(result?.images?.api?.ref).toBe(
			`${REGISTRY}/compose-app-api:v2-production`,
		);

		// Started with the stage's runtime env, unlike a push's build.
		const stack = join(dir, '.gkm', 'compose', 'production');
		expect(readFileSync(join(stack, 'api.env'), 'utf-8')).toMatch(
			/^DATABASE_URL=postgres:\/\//m,
		);
		// Nothing recorded, and no generated secret kept.
		expect(existsSync(join(dir, '.gkm', 'deploy-production.json'))).toBe(false);
		expect(await stageGenerated(dir)).toBe(false);
	});

	it('pushes only once every image passed, the images it checked', async () => {
		const fake = fakeDocker();

		await composeCommand(
			{
				cwd: dir,
				stage: 'production',
				build: true,
				check: true,
				push: true,
				tag: 'v2',
				allowDevServices: true,
			},
			checkDeps(fake),
		);

		const ops = fake.ops();
		expect(ops.indexOf('down --volumes')).toBeLessThan(ops.indexOf('push'));
		expect(
			fake.calls.filter((call) => call.op === 'push').map((call) => call.args),
		).toEqual(
			['api', 'auth', 'web', 'jobs'].map(
				(app) => `${REGISTRY}/compose-app-${app}:v2-production`,
			),
		);
	});

	it('fails naming each image that did not start, with its last log lines, and pushes nothing', async () => {
		const fake = fakeDocker({
			upFails: ['api'],
			health: { api: undefined },
			logs: {
				api: "Error: Cannot find module 'pdfjs-dist/package.json'\nRequire stack:\n- /app/server.mjs",
			},
		});

		const error = await composeCommand(
			{
				cwd: dir,
				stage: 'production',
				build: true,
				check: true,
				push: true,
				tag: 'v2',
				allowDevServices: true,
			},
			checkDeps(fake),
		).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(StartupCheckFailed);
		expect((error as StartupCheckFailed).apps).toEqual([
			{
				app: 'api',
				last: 'not running',
				logs: "Error: Cannot find module 'pdfjs-dist/package.json'\nRequire stack:\n- /app/server.mjs",
			},
		]);
		expect((error as Error).message).toContain(
			"Cannot find module 'pdfjs-dist/package.json'",
		);
		expect(fake.calls.find((call) => call.op === 'logs')?.args).toEqual([
			'api',
			CHECK_LOG_LINES,
		]);
		// Torn down all the same, and nothing pushed.
		expect(fake.ops()).toContain('down --volumes');
		expect(fake.ops()).not.toContain('push');
	});

	it('refuses a protected stage before anything is built or read', async () => {
		await cleanupDir(dir);
		dir = realpathSync(await createTempDir('gkm-compose-command-'));
		writeComposeApp(dir, {
			registry: 'registry.example.com/acme',
			deployed: ['production', 'staging'],
			protected: ['production'],
			domains: {
				production: 'shop.example.com',
				staging: 'staging.shop.example.com',
			},
		});
		const fake = fakeDocker();

		const error = await composeCommand(
			{ cwd: dir, stage: 'production', build: true, check: true },
			checkDeps(fake),
		).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(StartupCheckStageProtected);
		expect((error as StartupCheckStageProtected).checkable).toEqual([
			'staging',
		]);
		expect(fake.ops()).toEqual([]);
		expect(existsSync(join(dir, '.gkm', 'compose'))).toBe(false);
	});

	it('refuses the local stage, which has no real secrets', async () => {
		const fake = fakeDocker();

		await expect(
			composeCommand(
				{ cwd: dir, stage: 'development', build: true, check: true },
				checkDeps(fake),
			),
		).rejects.toBeInstanceOf(StartupCheckNeedsDeployedStage);
		expect(fake.ops()).toEqual([]);
	});

	it('refuses --check without --build, before anything runs', async () => {
		await expect(
			composeCommand({ cwd: '/nowhere', stage: 'production', check: true }),
		).rejects.toBeInstanceOf(StartupCheckNeedsBuild);
		await expect(
			composeCommand({
				cwd: '/nowhere',
				stage: 'production',
				check: true,
				tag: 'v2',
			}),
		).rejects.toBeInstanceOf(StartupCheckNeedsBuild);
	});
});

describe(
	'a stage whose keys its deploy writes, built before it deploys',
	{ timeout: RUN_TIMEOUT },
	() => {
		// The CI build that runs on every merge: the bucket is the deploy's to
		// create, its records the deploy's to write — and the deploy runs after
		// this build, so none of the stage's keys exist yet.
		beforeEach(async () => {
			dir = realpathSync(await createTempDir('gkm-compose-command-'));
			writeComposeApp(dir, {
				registry: 'registry.example.com/acme',
				domains: { production: 'example.app' },
				dns: { 'example.app': { provider: 'godaddy' } },
				deployObjects: { production: { provider: 's3', region: 'eu-west-1' } },
			});
			withMailAndStorage(dir);
			const home = join(dir, '.no-home');
			vi.stubEnv('GODADDY_API_TOKEN', undefined);
			vi.stubEnv('GODADDY_API_KEY', undefined);
			vi.stubEnv('GODADDY_API_SECRET', undefined);
			vi.stubEnv('AWS_ACCESS_KEY_ID', undefined);
			vi.stubEnv('AWS_SECRET_ACCESS_KEY', undefined);
			vi.stubEnv('AWS_SESSION_TOKEN', undefined);
			vi.stubEnv('AWS_PROFILE', undefined);
			vi.stubEnv('AWS_ROLE_ARN', undefined);
			vi.stubEnv('AWS_CONFIG_FILE', join(home, 'no-aws-config'));
			vi.stubEnv(
				'AWS_SHARED_CREDENTIALS_FILE',
				join(home, 'no-aws-credentials'),
			);
			vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true');
		});
		afterEach(async () => {
			vi.unstubAllEnvs();
			await cleanupDir(dir);
		});

		it('builds and pushes with an empty secrets store: no key, server, DNS token or cloud credential asked for', async () => {
			const { docker, ops } = fakeDocker();

			const result = await composeCommand(
				{
					cwd: dir,
					stage: 'production',
					build: true,
					push: true,
					tag: 'abc',
					digestsFile: 'digests.json',
				},
				{ docker },
			);

			expect(ops()).toEqual(['build', 'push', 'push', 'push', 'push']);
			const digests = JSON.parse(
				readFileSync(join(dir, 'digests.json'), 'utf-8'),
			);
			expect(Object.keys(digests).sort()).toEqual([
				'api',
				'auth',
				'jobs',
				'web',
			]);
			// The site is built with the stage's public URLs, from `domains`.
			expect(result?.stack.builds.web?.buildEnv?.VITE_API_URL).toBe(
				'https://api.example.app',
			);
			// Nothing was created, generated or written for the stage.
			expect(await stageGenerated(dir)).toBe(false);
		});

		it('deploying it asks for the DNS token, then the cloud credentials, before any key', async () => {
			const { docker, ops } = fakeDocker();
			const deps = {
				docker,
				server: fakeServer([]),
				lookup: resolvesHere,
				revision: async () => 'abc1234',
			};

			await expect(
				composeCommand({ cwd: dir, stage: 'production' }, deps),
			).rejects.toBeInstanceOf(DnsCredentialMissing);
			await expect(
				composeCommand({ cwd: dir, stage: 'production', skipDns: true }, deps),
			).rejects.toBeInstanceOf(ProviderCredentialsMissing);
			expect(ops()).toEqual([]);
		});
	},
);

describe('with no deploy.registry', { timeout: RUN_TIMEOUT }, () => {
	beforeEach(async () => {
		dir = realpathSync(await createTempDir('gkm-compose-command-'));
		writeComposeApp(dir);
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('refuses to push, before anything is built or contacted', async () => {
		const { docker, ops } = fakeDocker();

		const error = await composeCommand(
			{ cwd: dir, stage: 'production', build: true, push: true, tag: 'v2' },
			{ lookup: resolvesHere, docker },
		).catch((e: unknown) => e);

		expect(error).toBeInstanceOf(RegistryRequired);
		expect((error as RegistryRequired).operation).toBe('push');
		// The Docker Hub name it would have had.
		expect((error as RegistryRequired).ref).toMatch(
			/^compose-app\/compose-app-[a-z]+:v2-production$/,
		);
		expect((error as Error).message).toContain('deploy.registry');
		expect(ops()).toEqual([]);
		expect(existsSync(join(dir, '.gkm', 'compose'))).toBe(false);
	});

	it('refuses to pull a tag, or --pull, before the registry is asked', async () => {
		for (const options of [{ tag: 'v2' }, { pull: true }]) {
			const { docker, ops } = fakeDocker();
			const error = await composeCommand(
				{ cwd: dir, stage: 'production', ...options },
				{ lookup: resolvesHere, docker },
			).catch((e: unknown) => e);

			expect(error).toBeInstanceOf(RegistryRequired);
			expect((error as RegistryRequired).operation).toBe('pull');
			expect(ops()).toEqual([]);
		}
	});

	it('still builds and runs here with no tag, as it always has', async () => {
		const { docker, ops } = fakeDocker();

		await composeCommand(
			{ cwd: dir, stage: 'development' },
			{
				lookup: resolvesHere,
				docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
				logins: signedIn,

				sql: () => ({ query: async () => [] }) satisfies SqlClient,
				migrate: async () => [],
				seed: async () => [],
				probe: async () => 200,
			},
		);

		expect(ops()).toContain('build');
		expect(ops()).not.toContain('push');
	});
});

describe('gkm compose --tag --digests-file', { timeout: RUN_TIMEOUT }, () => {
	const REGISTRY = 'registry.example.com/acme/compose-app';
	const refs = {
		api: `${REGISTRY}/compose-app-api:v2-production`,
		auth: `${REGISTRY}/compose-app-auth:v2-production`,
		jobs: `${REGISTRY}/compose-app-jobs:v2-production`,
		web: `${REGISTRY}/compose-app-web:v2-production`,
	};
	const pinned = Object.fromEntries(
		Object.entries(refs).map(([app, ref]) => [
			app,
			`${ref}@${fakeDigest(ref)}`,
		]),
	);

	beforeEach(async () => {
		dir = await project();
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	it('pulls and runs each image at its digest, and records it', async () => {
		writeFileSync(join(dir, 'digests.json'), JSON.stringify(pinned));
		// The registry has each pushed image by its digest, and no tag points
		// at any of them any more: a later push moved every one.
		const byDigest = Object.values(pinned).map(lookupRef);
		const { docker, calls } = fakeDocker({ registry: byDigest });

		await composeCommand(
			{
				cwd: dir,
				stage: 'production',
				tag: 'v2',
				digestsFile: 'digests.json',
			},
			{
				lookup: resolvesHere,
				docker,
				server: fakeServer([]),
				revision: vi.fn(),
				logins: signedIn,

				sql: () => ({ query: async () => [] }) satisfies SqlClient,
				migrate: async () => [],
				seed: async () => [],
				probe: async () => 200,
			},
		);

		// Asked by digest alone, so a moved tag cannot change the answer.
		expect(
			calls.filter((call) => call.op === 'lookup').map((call) => call.args),
		).toEqual(expect.arrayContaining(byDigest));
		expect(byDigest).toContain(
			`${REGISTRY}/compose-app-api@${fakeDigest(refs.api)}`,
		);
		const compose = readFileSync(
			join(dir, '.gkm', 'compose', 'production', 'docker-compose.yml'),
			'utf-8',
		);
		expect(compose).toContain(`image: ${pinned.api}`);
		expect(compose).toContain(`image: ${pinned.web}`);

		const { state } = JSON.parse(
			readFileSync(join(dir, '.gkm', 'deploy-production.json'), 'utf-8'),
		);
		expect(state.releases.api.current.ref).toBe(pinned.api);
		expect(state.releases.api.current.tag).toBe('v2-production');
	});

	it('refuses a file missing an app, or pinning another image, before the registry is asked', async () => {
		const { api: _, ...noApi } = pinned;
		writeFileSync(join(dir, 'digests.json'), JSON.stringify(noApi));
		const { docker, ops } = fakeDocker({ registry: Object.values(pinned) });

		const missing = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v2', digestsFile: 'digests.json' },
			{ lookup: resolvesHere, docker },
		).catch((e: unknown) => e);
		expect(missing).toBeInstanceOf(ImageDigestMissing);
		expect((missing as ImageDigestMissing).apps).toEqual(['api']);

		// Written by a push of another tag.
		writeFileSync(
			join(dir, 'digests.json'),
			JSON.stringify({ ...pinned, web: pinned.web!.replace(':v2-', ':v1-') }),
		);
		const mismatch = await composeCommand(
			{ cwd: dir, stage: 'production', tag: 'v2', digestsFile: 'digests.json' },
			{ lookup: resolvesHere, docker },
		).catch((e: unknown) => e);
		expect(mismatch).toBeInstanceOf(ImageDigestMismatch);
		expect(ops()).toEqual([]);
	});
});

describe(
	'gkm compose --build --push, with a site pre-rendered against its stage',
	{
		timeout: RUN_TIMEOUT,
	},
	() => {
		beforeEach(async () => {
			dir = realpathSync(await createTempDir('gkm-compose-command-'));
			writeComposeApp(dir, {
				registry: 'registry.example.com/acme',
				sitePrerender: true,
			});
			await serveFrom(dir);
		});
		afterEach(async () => {
			await cleanupDir(dir);
		});

		it('asks the running stage for the APIs the site pre-renders from, then builds and pushes everything', async () => {
			const { docker, calls } = fakeDocker();
			const build = vi.spyOn(docker, 'build');
			const asked: string[] = [];

			await composeCommand(
				{ cwd: dir, stage: 'production', build: true, push: true, tag: 'v2' },
				{
					lookup: resolvesHere,
					docker,
					probe: async ({ url, connectTo }) => {
						// No server is reached for a push: the stage's hosts, as DNS has them.
						expect(connectTo).toBeUndefined();
						asked.push(url);
						return 200;
					},
				},
			);

			expect(asked.sort()).toEqual([
				'https://api.shop.example.com/health',
				'https://auth.shop.example.com/health',
			]);
			expect(calls[0]).toMatchObject({
				op: 'build',
				args: ['api', 'auth', 'web', 'jobs'],
			});
			const compose = readFileSync(
				join(dir, '.gkm', 'compose', 'production', 'docker-compose.yml'),
				'utf-8',
			);
			expect(parse(compose).services.web).not.toHaveProperty('build');
			const web = build.mock.calls[0]?.[1].web;
			expect(web?.addHosts).toBeUndefined();
			expect(web?.buildEnv?.GKM_PRERENDER_RUN).toEqual(expect.any(String));
		});

		it('refuses to build when the stage it pre-renders from is not running, and pushes nothing', async () => {
			const { docker, ops } = fakeDocker();

			const pushed = composeCommand(
				{ cwd: dir, stage: 'production', build: true, push: true, tag: 'v2' },
				{
					lookup: resolvesHere,
					docker,
					healthAttempts: 1,
					probe: async ({ url, timeoutMs }) => {
						throw new HealthRequestTimedOut(url, timeoutMs);
					},
				},
			);

			await expect(pushed).rejects.toMatchObject({
				name: 'SitePrerenderApisDown',
				site: 'web',
				via: 'push',
				message: expect.stringContaining(
					'deploy the stage first, then build and push the site',
				),
			});
			expect(ops()).toEqual([]);
		});
	},
);

describe("a Next site's edge to a bucket", { timeout: RUN_TIMEOUT }, () => {
	let home: string;

	/** A Next site that depends on the bucket through `edge`. */
	const withDocuments = (edge: 'documents' | 'documents.server') => {
		writeFileSync(
			join(dir, 'constructs', 'documents.ts'),
			`import { ObjectStorage } from '@geekmidas/constructs/object-storage';

export const documents = new ObjectStorage('Documents');
`,
		);
		writeFileSync(
			join(dir, 'constructs', 'site.ts'),
			`import { StaticSite } from '@geekmidas/constructs/site';
import { api } from './api.js';
import { auth } from './auth.js';
import { documents } from './documents.js';

export const web = new StaticSite('Web', {
	path: 'apps/web',
	variant: 'next',
}).dependsOn([api, auth, ${edge}]);
`,
		);
	};

	beforeEach(async () => {
		dir = await project();
		home = realpathSync(await createTempDir('gkm-compose-home-'));
		vi.stubEnv('GKM_HOME', home);
	});
	afterEach(async () => {
		vi.unstubAllEnvs();
		await cleanupDir(dir);
		await cleanupDir(home);
	});

	const webEnv = async () => {
		await composeCommand(
			{ cwd: dir, stage: 'development', dryRun: true },
			{
				lookup: resolvesHere,
				docker: fakeDocker().docker,
				server: fakeServer([]),
				revision: async () => 'abc1234',
			},
		);
		return Object.fromEntries(
			readFileSync(
				join(dir, '.gkm', 'compose', 'development', 'web.env'),
				'utf-8',
			)
				.split('\n')
				.filter((line) => line.includes('='))
				.map((line) => [
					line.slice(0, line.indexOf('=')),
					line.slice(line.indexOf('=') + 1),
				]),
		);
	};

	const WRITES = [
		'DOCUMENTS_CONNECTION_STRING',
		'AWS_ACCESS_KEY_ID',
		'AWS_SECRET_ACCESS_KEY',
		'AWS_REGION',
	];

	it('keeps a client-only bucket edge out of the server environment', async () => {
		withDocuments('documents');
		const env = await webEnv();

		expect(env).not.toHaveProperty('DOCUMENTS_SIGNED_ORIGIN');
		for (const key of WRITES) expect(env).not.toHaveProperty(key);
	});

	it('hands it the connection and the key pair through .server', async () => {
		withDocuments('documents.server');
		const env = await webEnv();

		expect(env.DOCUMENTS_CONNECTION_STRING).toMatch(/^s3:\/\//);
		expect(env.AWS_ACCESS_KEY_ID).toBeTruthy();
		expect(env.AWS_SECRET_ACCESS_KEY).toBeTruthy();
		expect(env.DOCUMENTS_SIGNED_ORIGIN).toMatch(/^https?:\/\//);
	});
});

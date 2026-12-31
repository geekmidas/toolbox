/**
 * `deploy()` as a library call, and `gkm deploy` as the terminal around it,
 * against the stand-in Dokploy. The process mocks stand in for Docker and
 * Trivy while the deployment follows its normal path.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupServer } from 'msw/node';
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
import { storeDokployCredentials } from '../../auth/credentials';
import {
	ConfigObjectNotSerializable,
	loadRawWorkspaceConfig,
} from '../../config';
import { TRIVY_VERSION } from '../../docker/imageScan';
import { run, runOutput } from '../../run';
import { LocalSandbox } from '../../sandbox/local';
import type { Sandbox } from '../../sandbox/sandbox';
import { CredentialsInvalid } from '../../secrets/credentialSchemas';
import { FileSecretsStore } from '../../secrets/file';
import { StaleStageSecrets } from '../../secrets/stale';
import {
	NothingToRollBack,
	rollbackStage,
} from '../../target/dokploy/rollback';
import { deployCli } from '../cli';
import { type CredentialProvider, MissingCredential } from '../credentials';
import { type DeployInput, deploy } from '../deploy';
import { ExternalServicesNotConfigured } from '../devServices';
import type { DeployEvent } from '../events';
import { deployCommand } from '../index';
import { LocalStateInCi } from '../StateStore';
import {
	type Dokploy,
	ENDPOINT,
	emptyDokploy,
	serveDokploy,
	writeShopWorkspace,
} from './__helpers__/dokployStandIn';

vi.mock('../../run', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../run')>()),
	run: vi.fn(),
	runOutput: vi.fn(),
}));

function mockImageOutput(digestOf: (ref: string) => string) {
	vi.mocked(runOutput).mockImplementation(async (command, args) => {
		if (command === 'trivy') return `Version: ${TRIVY_VERSION}\n`;
		const ref = args.at(-1)!;
		const repository = ref.replace(/:[\w][\w.-]*$/, '');
		return JSON.stringify([`${repository}@sha256:${digestOf(ref)}`]);
	});
}

const digestForRef = (ref: string) =>
	Buffer.from(ref).toString('hex').padEnd(64, '0').slice(0, 64);

const STAGE = 'production';
/** What `gkm deploy` printed for this deploy before it was made headless. */
const GOLDEN = './__snapshots__/gkm-deploy-first-deploy.txt';

let dokploy: Dokploy;
const server = setupServer();

/** Every request the deploy made of Dokploy, as `METHOD /api/<procedure>`. */
let requests: string[] = [];
server.events.on('request:start', ({ request }) => {
	requests.push(`${request.method} ${new URL(request.url).pathname}`);
});

// Each deploy starts real children in its sandbox — loading the config,
// discovering the constructs, sniffing each app — and each compiles the
// project's TypeScript with tsx on start. That is a second or two here and
// several times that on a CI runner under coverage, which a whole deploy, and
// a test running two of them, does not fit in 5s.
describe('deploy()', { timeout: 30_000 }, () => {
	let root: string;
	let home: string;
	let elsewhere: string;
	let cwd: string;
	let out: string[];

	/** What was printed, with what differs between runs made stable. */
	const printed = () =>
		out
			.join('\n')
			.replaceAll(root, '<root>')
			.replace(/\b(proj|env|app|dom|reg|pg)_\d+\b/g, '$1_<id>');

	/** A run of this workspace, with whatever the test adds. */
	const start = (input: Partial<DeployInput> = {}) =>
		deploy({ cwd: root, stage: STAGE, tag: 'v1', ...input });

	/** Every event of a run, in order, once it has ended. */
	const eventsOf = async (input: Partial<DeployInput> = {}) => {
		const run = start(input);
		const events: DeployEvent[] = [];
		for await (const event of run) events.push(event);
		return { events, result: run.result };
	};

	beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
	afterAll(() => server.close());

	beforeEach(async () => {
		root = realpathSync(mkdtempSync(join(tmpdir(), 'gkm-headless-')));
		home = mkdtempSync(join(tmpdir(), 'gkm-headless-home-'));
		// Somewhere that is not the project: nothing may lean on the process's
		// working directory to find it.
		elsewhere = realpathSync(mkdtempSync(join(tmpdir(), 'gkm-headless-cwd-')));
		vi.stubEnv('HOME', home);
		vi.stubEnv('GKM_HOME', undefined);
		vi.stubEnv('DOKPLOY_API_TOKEN', undefined);
		vi.stubEnv('DOKPLOY_ENDPOINT', undefined);
		vi.stubEnv('DOCKER_REGISTRY_USERNAME', undefined);
		vi.stubEnv('DOCKER_REGISTRY_PASSWORD', undefined);
		cwd = process.cwd();
		process.chdir(elsewhere);
		dokploy = emptyDokploy(STAGE);
		serveDokploy(server, () => dokploy);
		requests = [];
		out = [];
		for (const level of ['log', 'warn', 'error'] as const) {
			vi.spyOn(console, level).mockImplementation((...a) => {
				out.push(
					`${level === 'log' ? '' : `${level.toUpperCase()} `}${a.join(' ')}`,
				);
			});
		}
		vi.mocked(run).mockReset();
		vi.mocked(run).mockResolvedValue();
		vi.mocked(runOutput).mockReset();
		mockImageOutput(() => '0'.repeat(64));
		await storeDokployCredentials('token', ENDPOINT);
		writeShopWorkspace(root, STAGE);
	});

	afterEach(() => {
		process.chdir(cwd);
		server.resetHandlers();
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		for (const dir of [root, home, elsewhere]) {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	describe('gkm deploy', () => {
		it('prints what it always printed for a first deploy', async () => {
			const code = await deployCli({
				cwd: root,
				target: 'dokploy',
				stage: STAGE,
				tag: 'v1',
			});

			expect(code).toBe(0);
			await expect(printed()).toMatchFileSnapshot(GOLDEN);
		});

		it('prints the same through the deprecated deployCommand', async () => {
			process.chdir(root);

			await deployCommand({ provider: 'dokploy', stage: STAGE, tag: 'v1' });

			await expect(printed()).toMatchFileSnapshot(GOLDEN);
		});

		it('writes one JSON object per line with --json, and nothing else to stdout', async () => {
			const written: string[] = [];

			const code = await deployCli(
				{ cwd: root, target: 'dokploy', stage: STAGE, tag: 'v1', json: true },
				{ stdout: { write: (chunk: string) => written.push(chunk) > 0 } },
			);

			expect(code).toBe(0);
			const lines = written.join('').split('\n');
			expect(lines.pop()).toBe('');
			const events = lines.map((line) => JSON.parse(line) as DeployEvent);
			expect(events[0]).toEqual({ type: 'phase.started', phase: 'validate' });
			expect(events.at(-1)).toMatchObject({
				type: 'deploy.finished',
				result: { successCount: 2, failedCount: 0 },
			});
			// The progress lines travel inside the stream, not beside it.
			expect(events.filter((e) => e.type === 'log').length).toBeGreaterThan(10);
			expect(out.filter((line) => !line.startsWith('WARN '))).toEqual([]);
		});

		it('ends a --json run that fails with the error, and exits 1', async () => {
			rmSync(join(home, '.gkm'), { recursive: true, force: true });
			const written: string[] = [];

			const code = await deployCli(
				{ cwd: root, target: 'dokploy', stage: STAGE, json: true },
				{ stdout: { write: (chunk: string) => written.push(chunk) > 0 } },
			);

			expect(code).toBe(1);
			const last = JSON.parse(written.at(-1)!) as DeployEvent;
			expect(last).toMatchObject({
				type: 'deploy.failed',
				error: { name: 'MissingCredential' },
			});
		});

		it('creates, changes, builds and pushes nothing with --dry-run', async () => {
			const code = await deployCli({
				cwd: root,
				target: 'dokploy',
				stage: STAGE,
				tag: 'v1',
				dryRun: true,
			});

			expect(code).toBe(0);
			// Every Dokploy call was a read; no registry was pushed to.
			expect(requests.length).toBeGreaterThan(0);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(dokploy.created).toEqual([]);
			expect(run).not.toHaveBeenCalled();
			// No state, no lock, no generated secrets.
			expect(existsSync(join(root, '.gkm'))).toBe(false);
			expect(printed()).toContain(
				'Dry run: nothing will be created, changed, built or pushed.',
			);
			expect(printed()).toContain('+ create application:api');
		});

		it('refuses a removed provider, says what replaced it, and exits 1', async () => {
			const code = await deployCli({
				cwd: root,
				provider: 'docker',
				stage: STAGE,
			});

			expect(code).toBe(1);
			expect(printed()).toContain('--provider docker has been removed');
			expect(printed()).toContain('gkm compose');
			expect(requests).toEqual([]);
		});

		it('deploys through --provider dokploy as --target dokploy, warning once', async () => {
			const code = await deployCli({
				cwd: root,
				provider: 'dokploy',
				stage: STAGE,
				tag: 'v1',
			});

			expect(code).toBe(0);
			const warning = 'WARN --provider is deprecated; use --target dokploy.';
			expect(out.filter((line) => line === warning)).toHaveLength(1);
			// Otherwise exactly what --target prints.
			await expect(printed().replace(`${warning}\n`, '')).toMatchFileSnapshot(
				GOLDEN,
			);
		});

		it('deploys through deploy.default when neither flag is given', async () => {
			const code = await deployCli({ cwd: root, stage: STAGE, tag: 'v1' });

			expect(code).toBe(0);
			await expect(printed()).toMatchFileSnapshot(GOLDEN);
		});
	});

	it('deploys the project it is pointed at, building each app from what gkm docker writes', async () => {
		const result = await start().result;

		expect(result).toMatchObject({
			stage: STAGE,
			identity: 'shop/shop',
			tag: 'v1-production',
			dryRun: false,
			successCount: 2,
			failedCount: 0,
			urls: {
				api: 'https://api.shop.example.com',
				web: 'https://shop.example.com',
			},
			skipped: [{ app: 'app', reason: 'deploys via its framework toolchain' }],
		});
		// Each image is built from the project root, never the process's
		// directory, with the Dockerfile `gkm docker` writes for the app there —
		// one per app in a workspace. It once looked under the app instead, for
		// a file nothing had written.
		const builds = vi
			.mocked(run)
			.mock.calls.filter(
				([, args]) => args[0] === 'buildx' && args[1] === 'build',
			);
		expect(builds.map(([, , options]) => options?.cwd)).toEqual([root, root]);
		const dockerfiles = builds.map(([, args]) =>
			args.find((a) => a.startsWith('--file='))!.slice('--file='.length),
		);
		expect(dockerfiles).toEqual([
			join(root, '.gkm/docker/Dockerfile.api'),
			join(root, '.gkm/docker/Dockerfile.web'),
		]);
		for (const dockerfile of dockerfiles) {
			expect(existsSync(dockerfile)).toBe(true);
		}
		expect(readdirSync(elsewhere)).toEqual([]);
		// Headless: nothing was printed.
		expect(out.filter((line) => !line.startsWith('WARN '))).toEqual([]);
	});

	it('reports a run as events, in order', async () => {
		const { events, result } = await eventsOf();
		await result;

		// Everything but the progress lines, compactly.
		const sequence = events
			.filter((e) => e.type !== 'log')
			.map((e) => {
				switch (e.type) {
					case 'phase.started':
					case 'phase.finished':
						return `${e.type} ${e.phase}`;
					case 'resource.applied':
						return `${e.type} ${e.key} ${e.via}`;
					case 'artifact.built':
					case 'app.deployed':
					case 'app.skipped':
						return `${e.type} ${e.app}`;
					default:
						return e.type;
				}
			});
		expect(sequence).toMatchSnapshot();
		// Through the built-in target, which `deploy.default` names.
		expect(events.find((e) => e.type === 'deploy.started')).toMatchObject({
			target: 'dokploy',
			apps: ['api', 'web'],
		});
		// Plain data all the way down.
		expect(JSON.parse(JSON.stringify(events))).toEqual(events);
	});

	it('hands its progress lines to the logger it was given', async () => {
		const logger = { info: vi.fn(), warn: vi.fn() };

		await start({ logger }).result;

		expect(logger.info).toHaveBeenCalledWith(
			'\n🚀 Deploying workspace "shop" to Dokploy...',
		);
		expect(logger.info).toHaveBeenCalledWith(
			'      ✓ api deployed successfully',
		);
	});

	describe('with no terminal to ask at', () => {
		const stdin = process.stdin as NodeJS.ReadStream & {
			setRawMode?: (mode: boolean) => NodeJS.ReadStream;
		};
		const tty = stdin.isTTY;

		afterEach(() => {
			stdin.isTTY = tty;
		});

		it.each([
			['closed', false],
			['looking like a terminal', true],
		])('never prompts or exits, with stdin %s', async (_, isTTY) => {
			rmSync(join(home, '.gkm'), { recursive: true, force: true });
			stdin.isTTY = isTTY;
			const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
				throw new Error(`process.exit(${code}) below the CLI`);
			});
			const read = vi.spyOn(process.stdin, 'on');
			const resume = vi.spyOn(process.stdin, 'resume');
			const write = vi.spyOn(process.stdout, 'write');

			const { events, result } = await eventsOf();

			await expect(result).rejects.toBeInstanceOf(MissingCredential);
			expect(exit).not.toHaveBeenCalled();
			expect(read).not.toHaveBeenCalled();
			expect(resume).not.toHaveBeenCalled();
			expect(write).not.toHaveBeenCalled();
			expect(events.at(-1)).toMatchObject({
				type: 'deploy.failed',
				error: { name: 'MissingCredential' },
			});
		});
	});

	describe('MissingCredential', () => {
		it('names the Dokploy login and how to supply it', async () => {
			rmSync(join(home, '.gkm'), { recursive: true, force: true });

			const error = await start().result.catch((e: unknown) => e);

			expect(error).toBeInstanceOf(MissingCredential);
			expect(error).toMatchObject({ kind: 'dokploy', target: ENDPOINT });
			expect((error as Error).message).toContain('DOKPLOY_API_TOKEN');
			expect((error as Error).message).toContain('gkm login');
			// Stopped before anything was created, and the stage is free again.
			expect(dokploy.created).toEqual([]);
			expect(existsSync(join(root, '.gkm', `deploy-${STAGE}.lock`))).toBe(
				false,
			);
		});

		it('names the registry login Dokploy would need, and creates nothing', async () => {
			dokploy.registries = [];

			const error = await start().result.catch((e: unknown) => e);

			expect(error).toMatchObject({
				name: 'MissingCredential',
				kind: 'registry',
				target: 'ghcr.io/acme',
			});
			expect(dokploy.registries).toEqual([]);
			expect(run).not.toHaveBeenCalled();
		});
	});

	it('uses the credentials it was handed, and nothing stored', async () => {
		rmSync(join(home, '.gkm'), { recursive: true, force: true });
		dokploy.registries = [];
		const asked: unknown[] = [];
		const credentials: CredentialProvider = {
			async get(request) {
				asked.push(request);
				return (
					request.kind === 'dokploy'
						? { endpoint: ENDPOINT, token: 'from-the-host' }
						: { username: 'bot', password: 'pat' }
				) as never;
			},
		};

		const result = await start({ credentials }).result;

		expect(result.successCount).toBe(2);
		expect(asked).toEqual([
			{ kind: 'dokploy', endpoint: ENDPOINT },
			{ kind: 'registry', url: 'ghcr.io/acme' },
		]);
		expect(dokploy.registries).toEqual([
			expect.objectContaining({ registryUrl: 'ghcr.io/acme', username: 'bot' }),
		]);
		// Nothing was stored on the host's behalf.
		expect(existsSync(join(home, '.gkm', 'credentials.json'))).toBe(false);
	});

	describe('its sandbox', () => {
		/** Every command the run started in its sandbox, with its whole env. */
		let execs: { script: string; env: Record<string, string> }[];
		let sandbox: Sandbox;

		beforeEach(() => {
			execs = [];
			const local = new LocalSandbox({ root });
			sandbox = {
				root: local.root,
				isolating: false,
				env: local.env,
				exec: (command, args, options) => {
					execs.push({
						script:
							args.find((a) => /[\\/][\w-]+-worker\.[cm]?[tj]s$/.test(a)) ??
							command,
						env: { ...options.env },
					});
					return local.exec(command, args, options);
				},
			};
			// An API with an entry, so its environment is sniffed by running it.
			writeShopWorkspace(root, STAGE, {
				apps: `{
    api: { type: 'backend', path: 'apps/api', port: 3000, entry: './src/index.ts' },
  }`,
			});
			mkdirSync(join(root, 'apps', 'api', 'src'), { recursive: true });
			writeFileSync(
				join(root, 'apps', 'api', 'src', 'index.ts'),
				`import { writeFileSync } from 'node:fs';
writeFileSync(new URL('../seen.json', import.meta.url), JSON.stringify(process.env));`,
			);
		});

		it('runs the project’s code there, where no credential reaches', async () => {
			vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'aws-key-of-the-deploy');
			const credentials: CredentialProvider = {
				async get(request) {
					return (
						request.kind === 'dokploy'
							? { endpoint: ENDPOINT, token: 'dokploy-token-of-the-host' }
							: { username: 'bot', password: 'registry-password-of-the-host' }
					) as never;
				},
			};

			const result = await start({ credentials, sandbox }).result;

			expect(result.successCount).toBe(1);
			const scripts = execs.map(({ script }) =>
				script.replace(/^.*[\\/]([\w-]+)\.[cm]?[tj]s$/, '$1'),
			);
			// Loading the config, discovering its constructs and sniffing the
			// API all ran in it — once each. The engine asks for the config and
			// the constructs again (for the Dockerfiles, for provisioning), and
			// gets the run's first answer rather than a child of its own.
			expect(scripts).toEqual([
				'config-worker',
				'discover-worker',
				'sniffer-worker',
			]);

			const handed = execs.flatMap(({ env }) => Object.entries(env));
			expect(handed.map(([key]) => key)).not.toContain('AWS_SECRET_ACCESS_KEY');
			expect(handed.map(([, value]) => value).join('\n')).not.toMatch(
				/aws-key-of-the-deploy|dokploy-token-of-the-host|registry-password-of-the-host/,
			);

			// And what the API's own code saw, from inside.
			const seen = JSON.parse(
				readFileSync(join(root, 'apps', 'api', 'seen.json'), 'utf8'),
			);
			expect(seen).not.toHaveProperty('AWS_SECRET_ACCESS_KEY');
			expect(seen).not.toHaveProperty('DOKPLOY_API_TOKEN');
		});

		it('reads the config its caller handed it, and imports it nowhere again', async () => {
			const { config } = await loadRawWorkspaceConfig(root);

			const result = await start({ sandbox, config }).result;

			expect(result.successCount).toBe(1);
			const scripts = execs.map(({ script }) =>
				script.replace(/^.*[\\/]([\w-]+)\.[cm]?[tj]s$/, '$1'),
			);
			// The constructs and the API are still run in the sandbox.
			expect(scripts).toEqual(['discover-worker', 'sniffer-worker']);
		});

		it('refuses a config holding live objects when the sandbox isolates', async () => {
			writeFileSync(
				join(root, 'gkm.config.ts'),
				`${readFileSync(join(root, 'gkm.config.ts'), 'utf8').replace(
					"name: 'shop',",
					"name: 'shop',\n  state: { provider: { read: async () => null, write: async () => {} } },",
				)}`,
			);

			const { events, result } = await eventsOf({
				sandbox: { ...sandbox, isolating: true },
			});

			await expect(result).rejects.toBeInstanceOf(ConfigObjectNotSerializable);
			expect(events.at(-1)).toMatchObject({
				type: 'deploy.failed',
				error: { name: 'ConfigObjectNotSerializable' },
			});
			// Nothing was asked of Dokploy for a project it could not read.
			expect(requests).toEqual([]);
		});
	});

	describe('a dry run', () => {
		it('plans what a first deploy would create, and touches nothing', async () => {
			const { events, result } = await eventsOf({ dryRun: true });
			const planned = await result;

			expect(planned).toMatchObject({ dryRun: true, projectId: '' });
			expect(
				events
					.filter((e) => e.type === 'resource.planned')
					.map((e) => `${e.action} ${e.key}`),
			).toEqual([
				'create project',
				'create environment',
				'reuse registry',
				'create application:api',
				'build image:api',
				'create domain:api.shop.example.com',
				'create application:web',
				'build image:web',
				'create domain:shop.example.com',
			]);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(run).not.toHaveBeenCalled();
			expect(existsSync(join(root, '.gkm'))).toBe(false);
		});

		it('reuses what an earlier deploy made', async () => {
			const deployed = await start().result;
			requests = [];
			vi.mocked(run).mockClear();

			const planned = await start({ dryRun: true, tag: 'v2' }).result;

			expect(planned.projectId).toBe(deployed.projectId);
			expect(
				planned.changes
					.filter((c) => c.action !== 'build')
					.map((c) => c.action),
			).toEqual(Array(7).fill('reuse'));
			expect(planned.apps.map((a) => a.applicationId)).toEqual(
				deployed.apps.map((a) => a.applicationId),
			);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(run).not.toHaveBeenCalled();
		});
	});

	describe('stopped through its signal', () => {
		it('starts nothing when the signal has already fired', async () => {
			const controller = new AbortController();
			controller.abort(new Error('not now'));

			await expect(start({ signal: controller.signal }).result).rejects.toThrow(
				'not now',
			);
			expect(requests).toEqual([]);
		});

		it('stops part way, with the reason, and releases the stage', async () => {
			const controller = new AbortController();
			const reason = new Error('the operator stopped it');
			vi.mocked(run).mockImplementation(async (_, args) => {
				if (args[0] === 'buildx' && args[1] === 'build')
					controller.abort(reason);
			});

			const { events, result } = await eventsOf({ signal: controller.signal });

			await expect(result).rejects.toBe(reason);
			expect(events.at(-1)).toEqual({
				type: 'deploy.failed',
				error: { name: 'Error', message: 'the operator stopped it' },
			});
			// The site after the API was never started.
			expect(
				vi
					.mocked(run)
					.mock.calls.filter(
						([, args]) => args[0] === 'buildx' && args[1] === 'build',
					),
			).toHaveLength(1);
			expect(existsSync(join(root, '.gkm', `deploy-${STAGE}.lock`))).toBe(
				false,
			);
		});
	});

	describe('rolling back', () => {
		const ref = (app: string, tag: string) =>
			`ghcr.io/acme/shop/shop-${app}:${tag}-${STAGE}`;
		const applicationOf = (app: string) =>
			dokploy.projects[0]!.environments[0]!.applications.find(
				(a) => a.name === `production-shop-${app}`,
			)!.applicationId;
		const state = () =>
			JSON.parse(
				readFileSync(join(root, '.gkm', `deploy-${STAGE}.json`), 'utf8'),
			).state;
		const running = () => ({
			api: dokploy.images[applicationOf('api')],
			web: dokploy.images[applicationOf('web')],
		});

		beforeEach(() => {
			// A digest of each image's own: two releases with one digest are the
			// same image, and releasing it again is no new release.
			mockImageOutput(digestForRef);
		});

		it('rolls back every app the run released when atomic, not only the one that failed', async () => {
			writeShopWorkspace(root, STAGE, { verify: 'healthTimeoutMs: 30' });
			await start().result;
			dokploy.health['shop.example.com'] = [500];

			const { events, result } = await eventsOf({ tag: 'v2', atomic: true });

			await expect(result).rejects.toMatchObject({
				name: 'FrontendDeployFailed',
				apps: ['web'],
			});
			// The API was healthy, and goes back anyway: the site it was
			// released beside did not come up.
			expect(running()).toEqual({
				api: ref('api', 'v1'),
				web: ref('web', 'v1'),
			});
			expect(state().releases.api.current.ref).toBe(ref('api', 'v1'));
			expect(
				events.filter((e) => e.type.startsWith('phase.')).slice(-3),
			).toEqual([
				expect.objectContaining({ type: 'phase.failed', phase: 'verify' }),
				{ type: 'phase.started', phase: 'rollback' },
				{ type: 'phase.finished', phase: 'rollback' },
			]);
		});

		describe('gkm deploy:rollback', () => {
			beforeEach(async () => {
				await start().result;
				await start({ tag: 'v2' }).result;
			});

			it('puts one app back on its previous release', async () => {
				const rolled = await rollbackStage({
					cwd: root,
					stage: STAGE,
					app: 'api',
				});

				expect(rolled).toEqual([
					{
						app: 'api',
						from: expect.objectContaining({ ref: ref('api', 'v2') }),
						to: expect.objectContaining({ ref: ref('api', 'v1') }),
					},
				]);
				expect(running()).toEqual({
					api: ref('api', 'v1'),
					web: ref('web', 'v2'),
				});
				// Deployed, and waited on, like any release.
				expect(dokploy.deployments[applicationOf('api')]).toHaveLength(3);
				expect(state().releases.api).toMatchObject({
					current: { ref: ref('api', 'v1') },
					history: [
						{ ref: ref('api', 'v2'), rolledBack: true },
						{ ref: ref('api', 'v1') },
					],
				});
				// v1 was the first release: nothing further back to go to.
				await expect(
					rollbackStage({ cwd: root, stage: STAGE, app: 'api' }),
				).rejects.toBeInstanceOf(NothingToRollBack);
			});

			it('puts every app back with --atomic', async () => {
				const rolled = await rollbackStage({
					cwd: root,
					stage: STAGE,
					atomic: true,
				});

				expect(rolled.map((r) => r.app)).toEqual(['api', 'web']);
				expect(running()).toEqual({
					api: ref('api', 'v1'),
					web: ref('web', 'v1'),
				});
				expect(state().releases.web.current.ref).toBe(ref('web', 'v1'));
				// The lock was held for it, and let go.
				expect(existsSync(join(root, '.gkm', `deploy-${STAGE}.lock`))).toBe(
					false,
				);
			});

			it('refuses in CI while the stage keeps its state locally, rolling nothing back', async () => {
				vi.stubEnv('GITHUB_ACTIONS', 'true');
				try {
					await expect(
						rollbackStage({ cwd: root, stage: STAGE, app: 'api' }),
					).rejects.toBeInstanceOf(LocalStateInCi);
				} finally {
					vi.unstubAllEnvs();
				}
				expect(running()).toEqual({
					api: ref('api', 'v2'),
					web: ref('web', 'v2'),
				});
			});

			it('asks which app when given neither', async () => {
				await expect(
					rollbackStage({ cwd: root, stage: STAGE }),
				).rejects.toMatchObject({
					name: 'RollbackNeedsApp',
					apps: ['api', 'web'],
				});
				expect(running()).toEqual({
					api: ref('api', 'v2'),
					web: ref('web', 'v2'),
				});
			});
		});
	});

	describe('a Worker', () => {
		const ref = (app: string, tag: string) =>
			`ghcr.io/acme/shop/shop-${app}:${tag}-${STAGE}`;
		const applicationOf = (app: string) =>
			dokploy.projects[0]!.environments[0]!.applications.find(
				(a) => a.name === `production-shop-${app}`,
			)?.applicationId;

		beforeEach(() => {
			mkdirSync(join(root, 'src', 'constructs'), { recursive: true });
			writeFileSync(
				join(root, 'src', 'constructs', 'jobs.ts'),
				`import { Worker } from '@geekmidas/constructs/worker';

export const jobs = new Worker('Jobs');

export const sweep = jobs.cron('rate(1 hour)').handle(async () => null);
`,
			);
			mockImageOutput(digestForRef);
		});

		it('is deployed as an application of its own, with no domain, checked by its status', async () => {
			const { events, result } = await eventsOf();
			const deployed = await result;

			const jobs = applicationOf('jobs');
			expect(jobs).toBeDefined();
			expect(deployed.apps).toContainEqual(
				expect.objectContaining({
					appName: 'jobs',
					type: 'backend',
					success: true,
					applicationId: jobs,
					imageRef: ref('jobs', 'v1'),
				}),
			);
			// Nothing routes to it.
			expect(deployed.urls).not.toHaveProperty('jobs');
			expect(dokploy.domains.filter((d) => d.applicationId === jobs)).toEqual(
				[],
			);
			expect(dokploy.images[jobs!]).toBe(ref('jobs', 'v1'));

			// Built from its own Dockerfile: the API's slice, the worker's bundle.
			const dockerfiles = vi
				.mocked(run)
				.mock.calls.filter(
					([, args]) => args[0] === 'buildx' && args[1] === 'build',
				)
				.map(([, args]) =>
					args.find((a) => a.startsWith('--file='))!.slice('--file='.length),
				);
			expect(dockerfiles).toContain(join(root, '.gkm/docker/Dockerfile.jobs'));
			expect(
				readFileSync(join(root, '.gkm/docker/Dockerfile.jobs'), 'utf8'),
			).toContain(
				'/app/apps/api/.gkm/server/dist/worker-jobs.mjs ./worker.mjs',
			);

			// Its environment: what it runs with, and no address of its own.
			const env = dokploy.env[jobs!]!.split('\n');
			expect(env).toEqual(
				expect.arrayContaining([
					'NODE_ENV=production',
					'PORT=3000',
					`STAGE=${STAGE}`,
				]),
			);
			expect(env.some((line) => line.startsWith('JOBS_URL='))).toBe(false);

			// Checked by Dokploy's status — its container's own health check.
			expect(events).toContainEqual(
				expect.objectContaining({
					type: 'health.checked',
					app: 'jobs',
					url: `dokploy:application.status/${jobs}`,
					healthy: true,
				}),
			);
			expect(dokploy.checked.some((url) => url.includes('jobs'))).toBe(false);
		});

		it('is rolled back to its previous image when its release fails', async () => {
			await start().result;
			dokploy.statuses['production-shop-jobs'] = ['error'];

			await expect(start({ tag: 'v2' }).result).rejects.toMatchObject({
				name: 'BackendDeployFailed',
				app: 'jobs',
			});

			expect(dokploy.images[applicationOf('jobs')!]).toBe(ref('jobs', 'v1'));
			const { state } = JSON.parse(
				readFileSync(join(root, '.gkm', `deploy-${STAGE}.json`), 'utf8'),
			);
			expect(state.releases.jobs.current.ref).toBe(ref('jobs', 'v1'));
		});

		it('is planned by a dry run, with no domain', async () => {
			const { result } = await eventsOf({ dryRun: true });
			const planned = await result;

			expect(planned.apps).toContainEqual(
				expect.objectContaining({
					appName: 'jobs',
					imageRef: ref('jobs', 'v1'),
				}),
			);
			expect(planned.changes).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						key: 'application:jobs',
						action: 'create',
					}),
					expect.objectContaining({ key: 'image:jobs', action: 'build' }),
				]),
			);
			expect(
				planned.changes.some(
					(c) => c.key.startsWith('domain:') && c.key.includes('jobs'),
				),
			).toBe(false);
		});
	});

	describe("a file server's processors", () => {
		const ref = (app: string, tag: string) =>
			`ghcr.io/acme/shop/shop-${app}:${tag}-${STAGE}`;
		const applicationOf = (app: string) =>
			dokploy.projects[0]!.environments[0]!.applications.find(
				(a) => a.name === `production-shop-${app}`,
			)?.applicationId;
		/** The bucket on S3 behind a CDN, as the s3 provider leaves the stage. */
		const fronted = (custom: Record<string, string> = {}) =>
			new FileSecretsStore(root).write(STAGE, {
				stage: STAGE,
				createdAt: '2026-01-01T00:00:00.000Z',
				updatedAt: '2026-01-01T00:00:00.000Z',
				services: {},
				urls: {},
				custom: {
					ASSETS_CONNECTION_STRING: 's3://acme-assets?region=eu-west-1',
					ASSETS_URL: 'https://assets.shop.example.com',
					...custom,
				},
			});

		beforeEach(() => {
			mkdirSync(join(root, 'src', 'constructs'), { recursive: true });
			writeFileSync(
				join(root, 'src', 'constructs', 'assets.ts'),
				`import { FileServer } from '@geekmidas/constructs/file-server';

export const assets = new FileServer('Assets', { open: ['**'] });

export const echo = assets
  .process('/e/*')
  .handle(async ({ object }) => ({
    body: await object.bytes(),
    contentType: 'application/octet-stream',
  }));
`,
			);
			mockImageOutput(digestForRef);
		});

		it('are deployed as an application of their own, on the host the CDN reaches', async () => {
			await fronted({ ASSETS_SERVER_ORIGIN_SECRET: 'from-the-cdn' });

			const deployed = await start().result;

			const unit = applicationOf('assets-processors');
			expect(unit).toBeDefined();
			expect(deployed.apps).toContainEqual(
				expect.objectContaining({
					appName: 'assets-processors',
					type: 'backend',
					success: true,
					applicationId: unit,
					imageRef: ref('assets-processors', 'v1'),
				}),
			);
			expect(dokploy.domains.filter((d) => d.applicationId === unit)).toEqual([
				expect.objectContaining({
					host: 'assets-processors.shop.example.com',
				}),
			]);
			expect(deployed.urls['assets-processors']).toBe(
				'https://assets-processors.shop.example.com',
			);

			// Dokploy's Traefik routes by host alone, so the unit checks the
			// CDN's header itself — and reads its bucket.
			const env = dokploy.env[unit!]!.split('\n');
			expect(env).toEqual(
				expect.arrayContaining([
					'GKM_PROCESSOR_ORIGIN_SECRET=from-the-cdn',
					'ASSETS_CONNECTION_STRING=s3://acme-assets?region=eu-west-1',
					'PORT=3000',
				]),
			);
		});

		it('refuse to deploy where nothing could reach them', async () => {
			await fronted();

			await expect(start().result).rejects.toMatchObject({
				name: 'ProcessorsNeedCdn',
				fileServer: 'AssetsServer',
				secretKey: 'ASSETS_SERVER_ORIGIN_SECRET',
			});
			expect(applicationOf('assets-processors')).toBeUndefined();
		});

		it('are planned by a dry run, at their host', async () => {
			await fronted({ ASSETS_SERVER_ORIGIN_SECRET: 'from-the-cdn' });

			const planned = await start({ dryRun: true }).result;

			expect(planned.apps).toContainEqual(
				expect.objectContaining({
					appName: 'assets-processors',
					imageRef: ref('assets-processors', 'v1'),
					url: 'https://assets-processors.shop.example.com',
				}),
			);
			expect(planned.changes).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						key: 'application:assets-processors',
						action: 'create',
					}),
				]),
			);
		});
	});

	describe("a deployed stage's third-party credentials", () => {
		beforeEach(async () => {
			mkdirSync(join(root, 'src', 'constructs'), { recursive: true });
			// Structural, as discovery is: an id, a declaration — and a Standard
			// Schema for its credentials, as an ExternalApi exposes one.
			writeFileSync(
				join(root, 'src', 'constructs', 'shipping.ts'),
				`export const Shipping = {
  [Symbol.for('gkm.construct')]: true,
  id: 'Shipping',
  credentialsSchema: {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) =>
        typeof value?.apiKey === 'string'
          ? { value }
          : { issues: [{ message: 'required', path: ['apiKey'] }] },
    },
  },
  environment: () => ({}),
  declare: () => [
    {
      kind: 'external-api',
      id: 'Shipping',
      url: 'https://api.carrier.example',
      provides: ['SHIPPING_URL', 'SHIPPING_CREDENTIALS'],
    },
  ],
};
`,
			);
			await new FileSecretsStore(root).write(STAGE, {
				stage: STAGE,
				createdAt: '2026-01-01T00:00:00.000Z',
				updatedAt: '2026-01-01T00:00:00.000Z',
				services: {},
				urls: {},
				custom: { SHIPPING_CREDENTIALS: '{"apikey":"not-this-one"}' },
			});
		});

		it('fails validate on a stored value its schema refuses, naming the key and path, and builds nothing', async () => {
			const { events, result } = await eventsOf();
			const error = await result.catch((caught: unknown) => caught);

			expect(error).toBeInstanceOf(CredentialsInvalid);
			expect((error as Error).message).toContain(
				'SHIPPING_CREDENTIALS.apiKey: required',
			);
			expect((error as Error).message).toContain(
				'gkm secrets:add --stage production',
			);
			expect((error as Error).message).not.toContain('not-this-one');
			expect(events).toContainEqual(
				expect.objectContaining({ type: 'phase.failed', phase: 'validate' }),
			);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(run).not.toHaveBeenCalled();
		});
	});

	describe('a deployed stage holding a localhost database URL', () => {
		beforeEach(async () => {
			mkdirSync(join(root, 'src', 'constructs'), { recursive: true });
			writeFileSync(
				join(root, 'src', 'constructs', 'database.ts'),
				`export const Orders = {
  [Symbol.for('gkm.construct')]: true,
  id: 'Orders',
  environment: () => ({}),
  declare: () => [{ kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] }],
};
`,
			);
			// What an older gkm stored for an app called \`orders\`, now the
			// database's own key.
			await new FileSecretsStore(root).write(STAGE, {
				stage: STAGE,
				createdAt: '2026-01-01T00:00:00.000Z',
				updatedAt: '2026-01-01T00:00:00.000Z',
				services: {},
				urls: {},
				custom: {
					ORDERS_URL: 'postgresql://orders:s3cr3t@localhost:5432/shop_dev',
				},
			});
		});

		it('fails validate naming the key and the command that removes it, and builds nothing', async () => {
			const { events, result } = await eventsOf();
			const error = await result.catch((caught: unknown) => caught);

			expect(error).toBeInstanceOf(StaleStageSecrets);
			expect((error as Error).message).toContain(
				'gkm secrets:unset ORDERS_URL --stage production',
			);
			expect((error as Error).message).not.toContain('s3cr3t');
			expect(events).toContainEqual(
				expect.objectContaining({ type: 'phase.failed', phase: 'validate' }),
			);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(run).not.toHaveBeenCalled();
		});
	});

	describe("a deployed stage's mail and storage", () => {
		beforeEach(() => {
			mkdirSync(join(root, 'src', 'constructs'), { recursive: true });
			// The API receives its mail and bucket values from the connected constructs.
			writeFileSync(
				join(root, 'src', 'constructs', 'services.ts'),
				`const serverReads = (reader, names) => reader.side === 'server' && reader.relation === 'caller'
  ? Object.fromEntries(names.map((name) => [name, { name, public: false, required: true, source: 'derived' }]))
  : {};
export const Api = {
  [Symbol.for('gkm.construct')]: true,
  id: 'Api',
  environment: () => ({}),
  declare: () => [{
    kind: 'rest-api', id: 'Api', path: 'apps/api', endpoints: [],
    dependencies: [{ target: 'Uploads', kind: 'objects' }, { target: 'Mail', kind: 'email' }],
  }],
};
export const Uploads = {
  [Symbol.for('gkm.construct')]: true,
  id: 'Uploads',
  environment: (reader) => serverReads(reader, ['UPLOADS_CONNECTION_STRING']),
  declare: () => [{ kind: 'objects', id: 'Uploads', provides: ['UPLOADS_CONNECTION_STRING'] }],
};
export const Mail = {
  [Symbol.for('gkm.construct')]: true,
  id: 'Mail',
  environment: (reader) => serverReads(reader, ['MAIL_URL', 'MAIL_FROM']),
  declare: () => [{ kind: 'email', id: 'Mail', provides: ['MAIL_URL', 'MAIL_FROM'] }],
};
`,
			);
		});

		it('fails validate naming every missing key, and creates and writes nothing', async () => {
			const { events, result } = await eventsOf();
			const error = await result.catch((caught: unknown) => caught);

			expect(error).toBeInstanceOf(ExternalServicesNotConfigured);
			expect(
				(error as ExternalServicesNotConfigured).missing.map((m) => m.key),
			).toEqual(['MAIL_URL', 'MAIL_FROM', 'UPLOADS_CONNECTION_STRING']);
			// Refused by the deploy's one readiness check, not by the target.
			expect((error as Error).stack).toContain('assertStageReady');
			expect((error as Error).message).toContain(
				"gkm secrets:set UPLOADS_CONNECTION_STRING 's3://uploads?region=eu-west-1' --stage production",
			);
			expect((error as Error).message).toContain(
				'can run instead, with --allow-dev-services.',
			);
			expect((error as Error).message).toMatch(
				/Or run: gkm secrets:add --stage production$/,
			);
			expect(events).toContainEqual(
				expect.objectContaining({ type: 'phase.failed', phase: 'validate' }),
			);
			expect(requests.filter((r) => !r.startsWith('GET '))).toEqual([]);
			expect(run).not.toHaveBeenCalled();
			// Not even the stage's seed, and no state: nothing is generated or
			// recorded for a run that stops here. The lock it took is gone.
			expect(existsSync(join(root, '.gkm', 'secrets'))).toBe(false);
			expect(readdirSync(join(root, '.gkm'))).toEqual([]);
		});

		it('runs MinIO and Mailpit where allowed, warning that neither is production-grade', async () => {
			const { events, result } = await eventsOf({ allowDevServices: true });
			const deployed = await result;

			expect(deployed.successCount).toBeGreaterThan(0);
			expect(events.filter((e) => e.type === 'dev-service.used')).toEqual([
				{
					type: 'dev-service.used',
					service: 'mailpit',
					stage: STAGE,
					constructs: ['Mail'],
				},
				{
					type: 'dev-service.used',
					service: 'minio',
					stage: STAGE,
					constructs: ['Uploads'],
				},
			]);
			expect(
				events.some(
					(e) =>
						e.type === 'log' &&
						e.level === 'warn' &&
						e.message.includes('It delivers NO mail'),
				),
			).toBe(true);

			// MinIO for the bucket, as a Dokploy compose service — as it always
			// was — and Mailpit beside it.
			const stacks = dokploy.projects[0]!.environments[0]!.compose ?? [];
			expect(stacks.map((c) => c.name).sort()).toEqual([
				'production-shop-mail',
				'production-shop-uploads',
			]);
			const minio = stacks.find((c) => c.name === 'production-shop-uploads')!;
			expect(minio.composeFile).toContain(
				'mc mb --ignore-existing s3/uploads-production',
			);
			expect(minio.deploys).toBe(1);

			const api = dokploy.projects[0]!.environments[0]!.applications.find((a) =>
				a.name.endsWith('-api'),
			)!;
			const env = dokploy.env[api.applicationId]!;
			expect(env).toContain(
				'UPLOADS_CONNECTION_STRING=s3://uploads-production?region=us-east-1&endpoint=http://production-shop-uploads:9000&forcePathStyle=true',
			);
			expect(env).toContain('MAIL_URL=smtp://production-shop-mail:1025');
			expect(env).toContain('MAIL_FROM=noreply@shop.example.com');
		});

		it('runs neither where the stage set its own', async () => {
			await new FileSecretsStore(root).write(STAGE, {
				stage: STAGE,
				createdAt: '2026-01-01T00:00:00.000Z',
				updatedAt: '2026-01-01T00:00:00.000Z',
				services: {},
				urls: {},
				custom: {
					MAIL_URL: 'smtp://user:password@smtp.example.com:587',
					MAIL_FROM: 'hi@shop.example.com',
					UPLOADS_CONNECTION_STRING: 's3://acme-uploads?region=eu-west-1',
					AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
					AWS_SECRET_ACCESS_KEY: 'external-secret',
				},
			});

			const { events, result } = await eventsOf({ allowDevServices: true });
			await result;

			expect(events.filter((e) => e.type === 'dev-service.used')).toEqual([]);
			expect(dokploy.projects[0]!.environments[0]!.compose ?? []).toEqual([]);
			const api = dokploy.projects[0]!.environments[0]!.applications.find((a) =>
				a.name.endsWith('-api'),
			)!;
			expect(dokploy.env[api.applicationId]).toContain(
				'UPLOADS_CONNECTION_STRING=s3://acme-uploads?region=eu-west-1',
			);
		});

		it('runs Mailpit alone where the stage set its bucket, at the terminal too', async () => {
			await new FileSecretsStore(root).write(STAGE, {
				stage: STAGE,
				createdAt: '2026-01-01T00:00:00.000Z',
				updatedAt: '2026-01-01T00:00:00.000Z',
				services: {},
				urls: {},
				custom: {
					UPLOADS_CONNECTION_STRING: 's3://acme-uploads?region=eu-west-1',
				},
			});

			const code = await deployCli(
				{ cwd: root, stage: STAGE, allowDevServices: true },
				{ stdout: { write: () => true } },
			);

			expect(code).toBe(0);
			const stacks = dokploy.projects[0]!.environments[0]!.compose ?? [];
			expect(stacks.map((c) => c.name)).toEqual(['production-shop-mail']);
		});
	});
});

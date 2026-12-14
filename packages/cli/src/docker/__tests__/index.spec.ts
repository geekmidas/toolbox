import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeShopWorkspace } from '../../deploy/__tests__/__helpers__/dokployStandIn';
import { CommandFailed, run, runOutput } from '../../run';
import type {
	NormalizedAppConfig,
	NormalizedWorkspace,
} from '../../workspace/types';
import {
	ImageScanFailed,
	ImageVulnerabilitiesFound,
	TRIVY_VERSION,
} from '../imageScan';
import {
	dockerCommand,
	ImageRefInvalid,
	MonorepoNeedsTurbo,
	workspaceDockerCommand,
} from '../index';

// Record the external Docker and Trivy calls in order.
vi.mock('../../run', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../run')>()),
	run: vi.fn(),
	runOutput: vi.fn(),
}));

/** Every `docker …` invocation, as [program, ...argv]. */
const commands = () =>
	vi.mocked(run).mock.calls.map(([command, args]) => [command, ...args]);

const STAGES = { local: 'dev', deployed: ['prod'] };

describe('gkm docker', () => {
	let root: string;
	let cwd: string;
	let log: ReturnType<typeof vi.spyOn>;
	const printed = () => log.mock.calls.flat().join('\n');

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'gkm-docker-'));
		cwd = process.cwd();
		log = vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.mocked(run).mockReset();
		vi.mocked(run).mockResolvedValue();
		vi.mocked(runOutput).mockReset();
		vi.mocked(runOutput).mockResolvedValue(`Version: ${TRIVY_VERSION}\n`);
	});

	afterEach(() => {
		process.chdir(cwd);
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
		rmSync(root, { recursive: true, force: true });
	});

	describe('a workspace', () => {
		const app = (
			type: NormalizedAppConfig['type'],
			path: string,
			extra: Partial<NormalizedAppConfig> = {},
		) =>
			({
				type,
				path,
				port: 3000,
				dependencies: [],
				resolvedDeployTarget: 'dokploy',
				...extra,
			}) as NormalizedAppConfig;

		const workspace = (apps: Record<string, NormalizedAppConfig>) =>
			({
				name: 'shop',
				root,
				apps,
				services: {},
				deploy: { default: 'dokploy' },
				shared: { packages: [] },
				stages: STAGES,
				secrets: {},
			}) as unknown as NormalizedWorkspace;

		it('writes one Dockerfile per deployable app, built for its kind', async () => {
			writeFileSync(join(root, 'pnpm-lock.yaml'), '');
			writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: [apps/*]\n');
			writeFileSync(join(root, 'turbo.json'), '{}');
			mkdirSync(join(root, 'apps/api'), { recursive: true });
			writeFileSync(
				join(root, 'apps/api/package.json'),
				JSON.stringify({ name: '@shop/api' }),
			);

			const result = await workspaceDockerCommand(
				workspace({
					api: app('backend', 'apps/api'),
					worker: app('backend', 'apps/worker', { entry: './src/main.ts' }),
					web: app('web', 'apps/web', { framework: 'nextjs' }),
					site: app('web', 'apps/site', { framework: 'vite' }),
					store: app('web', 'apps/store', { framework: 'tanstack-start' }),
					remix: app('web', 'apps/remix', { framework: 'remix' }),
					mobile: app('mobile', 'apps/mobile'),
				}),
			);

			// The mobile app ships through its own toolchain.
			expect(result.apps.map((a) => a.appName)).toEqual([
				'api',
				'worker',
				'web',
				'site',
				'store',
				'remix',
			]);
			const dockerfile = (name: string) =>
				readFileSync(join(root, `.gkm/docker/Dockerfile.${name}`), 'utf-8');

			// Pruned by the package.json name where there is one.
			expect(dockerfile('api')).toContain('@shop/api');
			expect(dockerfile('worker')).toContain('src/main.ts');
			expect(dockerfile('web')).toMatch(/next/i);
			expect(dockerfile('site')).toMatch(/FROM alpine:/);
			expect(existsSync(join(root, '.dockerignore'))).toBe(true);
			expect(result.dockerCompose).toBe(
				join(root, 'docker-compose.constructs.yml'),
			);
			expect(printed()).toContain('Skipping Docker for mobile');
			expect(printed()).toContain('--profile apps up --no-build');
		});

		it("writes each Worker's Dockerfile, built from the app that holds its work", async () => {
			writeFileSync(join(root, 'pnpm-lock.yaml'), '');
			writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: [apps/*]\n');
			writeFileSync(join(root, 'turbo.json'), '{}');
			mkdirSync(join(root, 'apps/api'), { recursive: true });
			writeFileSync(
				join(root, 'apps/api/package.json'),
				JSON.stringify({ name: '@shop/api' }),
			);

			const result = await workspaceDockerCommand(
				workspace({
					api: app('backend', 'apps/api'),
					admin: app('backend', 'apps/admin'),
				}),
				{
					Api: { kind: 'rest-api', id: 'Api', path: 'apps/api', endpoints: [] },
					Jobs: { kind: 'worker', id: 'Jobs' },
					// Declared, with nothing to run: no image.
					Idle: { kind: 'worker', id: 'Idle' },
				} as never,
				{},
				{ Jobs: [join(root, 'apps/api/queues/emails.ts')] },
			);

			expect(result.apps.map((a) => a.appName)).toEqual([
				'api',
				'admin',
				'jobs',
			]);
			const dockerfile = readFileSync(
				join(root, '.gkm/docker/Dockerfile.jobs'),
				'utf-8',
			);
			expect(dockerfile).toContain('prune @shop/api --docker');
			expect(dockerfile).toContain(
				'/app/apps/api/.gkm/server/dist/worker-jobs.mjs ./worker.mjs',
			);
			expect(dockerfile).toContain('CMD ["node", "worker.mjs"]');
			expect(printed()).toContain('worker Jobs, built from api');
		});

		it('scans the remaining images after a finding and blocks every push', async () => {
			writeShopWorkspace(root, 'production');
			writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: [apps/*]\n');
			writeFileSync(join(root, 'turbo.json'), '{}');
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy') {
					throw new CommandFailed(command, args, 42, null);
				}
			});

			const result = dockerCommand({
				cwd: root,
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
			});

			await expect(result).rejects.toMatchObject({
				findings: [
					{ imageRef: 'ghcr.io/acme/api:latest' },
					{ imageRef: 'ghcr.io/acme/web:latest' },
				],
			});
			expect(commands().map(([command, action]) => [command, action])).toEqual([
				['docker', 'buildx'],
				['docker', 'image'],
				['trivy', 'image'],
				['docker', 'buildx'],
				['docker', 'image'],
				['trivy', 'image'],
			]);
		});

		it("layers the project's own compose file in the run instructions", async () => {
			writeFileSync(join(root, 'docker-compose.yml'), 'services: {}\n');

			await workspaceDockerCommand(
				workspace({ api: app('backend', 'apps/api') }),
			);

			expect(printed()).toContain(
				'-f docker-compose.constructs.yml -f docker-compose.yml',
			);
		});
	});

	describe('a single app', () => {
		/** A one-app project the way `gkm init` lays one out. */
		function project(extra = '') {
			writeFileSync(
				join(root, 'gkm.config.ts'),
				`import { defineConfig } from '@geekmidas/cli/config';

export default defineConfig({
  stages: { local: 'dev', deployed: ['prod'] },
  constructs: './src/constructs/**/*.ts',
  // A process-level key: what makes this one app's config, not a workspace's.
  openapi: false,${extra}
});
`,
			);
			writeFileSync(
				join(root, 'package.json'),
				JSON.stringify({ name: '@shop/api', type: 'module' }),
			);
			writeFileSync(join(root, 'pnpm-lock.yaml'), '');
			process.chdir(root);
		}

		it("writes the app's Dockerfile, which builds it inside Docker, and the ignore file", async () => {
			project();

			const result = await dockerCommand({});

			const [api] = result.apps;
			expect(api?.dockerfile).toBe(
				join(realpathSync(root), '.gkm/docker/Dockerfile'),
			);
			const dockerfile = readFileSync(api!.dockerfile, 'utf-8');
			// A single package: copied whole, built in the image, no bundle from
			// the host.
			expect(dockerfile).toContain('cp -a . /tmp/out/full/');
			expect(dockerfile).toContain(
				'node "$GKM_BIN" build --provider server --production',
			);
			expect(existsSync(result.dockerignore)).toBe(true);
			expect(run).not.toHaveBeenCalled();
		});

		it('builds and pushes the image to the registry', async () => {
			project();

			await dockerCommand({
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
				tag: 'v1',
			});

			expect(
				readFileSync(join(root, 'docker-compose.constructs.yml'), 'utf8'),
			).toContain('image: ghcr.io/acme/api:v1');

			expect(commands()).toEqual([
				[
					'docker',
					'buildx',
					'build',
					'--load',
					'--pull',
					`--file=${join(realpathSync(root), '.gkm/docker/Dockerfile')}`,
					'--tag=ghcr.io/acme/api:v1',
					expect.stringMatching(/^--build-arg=GKM_SECURITY_UPDATES=.+/),
					'.',
				],
				[
					'docker',
					'image',
					'save',
					expect.stringMatching(/^--output=/),
					'ghcr.io/acme/api:v1',
				],
				expect.arrayContaining([
					'trivy',
					'image',
					'--severity=HIGH,CRITICAL',
					'--exit-code=42',
				]),
				['docker', 'push', 'ghcr.io/acme/api:v1'],
			]);
			expect(vi.mocked(run).mock.calls[0]![2]).toMatchObject({
				cwd: realpathSync(root),
			});
		});

		it.each([
			[42, ImageVulnerabilitiesFound],
			[1, ImageScanFailed],
		])('blocks a push when Trivy exits %i', async (code, Failure) => {
			project();
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy')
					throw new CommandFailed(command, args, code, null);
			});

			const result = dockerCommand({
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
			});
			await expect(result).rejects.toBeInstanceOf(Failure);
			await expect(result).rejects.toThrow('ghcr.io/acme/api:latest');
			expect(commands().map(([command, action]) => [command, action])).toEqual([
				['docker', 'buildx'],
				['docker', 'image'],
				['trivy', 'image'],
			]);
		});

		it.each([
			200, 500,
		])('continues after Slack responds with %i', async (status) => {
			project();
			const webhook = 'https://hooks.slack.com/services/test/channel/token';
			vi.stubEnv('GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL', webhook);
			const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
			vi.stubGlobal('fetch', fetch);
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy') {
					expect(args).toContain('--severity=MEDIUM,HIGH,CRITICAL');
					throw new CommandFailed(command, args, 42, null);
				}
			});

			await dockerCommand({
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
				notifyImageScan: true,
				imageScanSeverity: 'medium',
			});

			expect(fetch).toHaveBeenCalledOnce();
			const [[url, request]] = fetch.mock.calls;
			expect(String(url)).toBe(webhook);
			expect(JSON.parse(request.body).text).toContain('MEDIUM severity');
			expect(commands().at(-1)).toEqual([
				'docker',
				'push',
				'ghcr.io/acme/api:latest',
			]);
			if (status === 500) {
				expect(console.warn).toHaveBeenCalledWith(
					expect.stringContaining(
						'Slack image scan notification failed (HTTP 500)',
					),
				);
			}
		});

		it('keeps scanner errors blocking in notify mode', async () => {
			project();
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy') {
					throw new CommandFailed(command, args, 1, null);
				}
			});

			await expect(
				dockerCommand({
					build: true,
					push: true,
					registry: 'ghcr.io/acme',
					notifyImageScan: true,
				}),
			).rejects.toBeInstanceOf(ImageScanFailed);
			expect(commands().at(-1)?.slice(0, 2)).toEqual(['trivy', 'image']);
		});
		it('warns and pushes when a scanner error is skipped', async () => {
			project();
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy') {
					throw new CommandFailed(command, args, 1, null);
				}
			});

			await dockerCommand({
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
				skipScanError: true,
			});

			expect(console.warn).toHaveBeenCalledWith(
				expect.stringContaining('Continuing (--skip-scan-error)'),
			);
			expect(commands().at(-1)).toEqual([
				'docker',
				'push',
				'ghcr.io/acme/api:latest',
			]);
		});

		it('blocks findings when scanner errors are skipped', async () => {
			project();
			vi.mocked(run).mockImplementation(async (command, args) => {
				if (command === 'trivy') {
					throw new CommandFailed(command, args, 42, null);
				}
			});

			await expect(
				dockerCommand({
					build: true,
					push: true,
					registry: 'ghcr.io/acme',
					skipScanError: true,
				}),
			).rejects.toBeInstanceOf(ImageVulnerabilitiesFound);
			expect(commands().at(-1)?.slice(0, 2)).toEqual(['trivy', 'image']);
		});

		it('logs the explicit opt-out and pushes without invoking Trivy', async () => {
			project();
			const warn = vi.mocked(console.warn);
			await dockerCommand({
				build: true,
				push: true,
				registry: 'ghcr.io/acme',
				skipImageScan: true,
			});
			expect(runOutput).not.toHaveBeenCalled();
			expect(commands().map(([command, action]) => [command, action])).toEqual([
				['docker', 'buildx'],
				['docker', 'push'],
			]);
			expect(warn).toHaveBeenCalledWith(
				expect.stringContaining('--skip-image-scan'),
			);
		});

		it.each([
			['a shell separator', 'v1;id'],
			['a command substitution', '$(id)'],
			['a space', 'v1 --push'],
			['a leading dash', '-v1'],
		])('refuses a tag holding %s before running docker', async (_, tag) => {
			project();

			await expect(
				dockerCommand({ build: true, registry: 'ghcr.io/acme', tag }),
			).rejects.toBeInstanceOf(ImageRefInvalid);
			await expect(
				dockerCommand({ push: true, registry: 'ghcr.io/acme', tag }),
			).rejects.toBeInstanceOf(ImageRefInvalid);
			expect(run).not.toHaveBeenCalled();
		});

		it('refuses to push without a registry', async () => {
			project();

			await expect(dockerCommand({ push: true })).rejects.toThrow(
				'Registry is required to push',
			);
		});

		it('names the step that failed when docker does', async () => {
			project();
			vi.mocked(run).mockRejectedValue(new Error('daemon down'));

			await expect(dockerCommand({ build: true })).rejects.toThrow(
				'Failed to build Docker image: daemon down',
			);
			await expect(
				dockerCommand({
					push: true,
					registry: 'ghcr.io/acme',
					skipImageScan: true,
				}),
			).rejects.toThrow('Failed to push Docker image: daemon down');
		});

		describe('inside a monorepo', () => {
			/** The app one level below a workspace root that holds the lockfile. */
			function nested(turbo: boolean) {
				const app = join(root, 'apps/api');
				mkdirSync(app, { recursive: true });
				writeFileSync(join(root, 'pnpm-lock.yaml'), '');
				writeFileSync(
					join(root, 'pnpm-workspace.yaml'),
					'packages:\n  - apps/*\n',
				);
				writeFileSync(
					join(root, 'package.json'),
					JSON.stringify({
						name: 'shop',
						private: true,
						packageManager: 'pnpm@10.30.1+sha512.abc',
					}),
				);
				if (turbo) writeFileSync(join(root, 'turbo.json'), '{}');
				writeFileSync(
					join(app, 'gkm.config.ts'),
					`import { defineConfig } from '@geekmidas/cli/config';

export default defineConfig({
  stages: { local: 'dev', deployed: ['prod'] },
  constructs: './src/constructs/**/*.ts',
  openapi: false,
});
`,
				);
				writeFileSync(
					join(app, 'package.json'),
					JSON.stringify({ name: '@shop/api', type: 'module' }),
				);
				process.chdir(app);
				return app;
			}

			it('refuses a monorepo without turbo.json', async () => {
				nested(false);

				await expect(dockerCommand({})).rejects.toBeInstanceOf(
					MonorepoNeedsTurbo,
				);
			});

			it('builds from the root, pruned to the app, with the root’s pnpm', async () => {
				const app = nested(true);

				await dockerCommand({ build: true });

				expect(commands()).toEqual([
					[
						'docker',
						'buildx',
						'build',
						'--load',
						'--pull',
						`--file=${join(realpathSync(root), 'apps/api/.gkm/docker/Dockerfile')}`,
						'--tag=api:latest',
						expect.stringMatching(/^--build-arg=GKM_SECURITY_UPDATES=.+/),
						'.',
					],
					[
						'docker',
						'image',
						'save',
						expect.stringMatching(/^--output=/),
						'api:latest',
					],
					expect.arrayContaining([
						'trivy',
						'image',
						'--severity=HIGH,CRITICAL',
						'--exit-code=42',
					]),
				]);
				expect(vi.mocked(run).mock.calls[0]![2]).toMatchObject({
					cwd: realpathSync(root),
				});
				const dockerfile = readFileSync(
					join(app, '.gkm/docker/Dockerfile'),
					'utf-8',
				);
				expect(dockerfile).toContain('prune @shop/api --docker');
				expect(dockerfile).toContain(
					'corepack prepare pnpm@10.30.1 --activate',
				);
				expect(dockerfile).toContain('cd /app/apps/api && GKM_BIN=');
				// Nothing is copied into the app for the build: the root is the
				// context.
				expect(existsSync(join(app, 'pnpm-lock.yaml'))).toBe(false);
				expect(existsSync(join(root, '.dockerignore'))).toBe(true);
			});
		});
	});
});

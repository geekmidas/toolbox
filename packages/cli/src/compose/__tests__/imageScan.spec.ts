import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageBuild } from '../../docker/buildImage';
import { TRIVY_VERSION } from '../../docker/imageScan';
import { CommandFailed, run, runOutput } from '../../run';
import { dockerCompose } from '../docker';

vi.mock('../../run', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../run')>()),
	run: vi.fn(),
	runOutput: vi.fn(),
}));

const stack = {
	project: 'example',
	file: 'docker-compose.yml',
	overrides: ['docker-compose.prod.yml'],
	cwd: import.meta.dirname,
	host: 'ssh://compose@example.test',
};

const builds = {
	api: {
		context: stack.cwd,
		dockerfile: join(stack.cwd, 'Dockerfile.api'),
		imageRef: 'example/api:planned',
	},
	worker: {
		context: stack.cwd,
		dockerfile: join(stack.cwd, 'Dockerfile.worker'),
		imageRef: 'example/worker:latest',
	},
	web: {
		context: stack.cwd,
		dockerfile: join(stack.cwd, 'Dockerfile.web'),
		imageRef: 'example/web:latest',
		buildEnv: { VITE_API_URL: 'https://api.example.test' },
		addHosts: ['api.example.test:host-gateway'],
		secrets: { gkm_local_ca: '/tmp/root.pem' },
	},
	processors: {
		context: stack.cwd,
		dockerfile: join(stack.cwd, 'Dockerfile.processors'),
		imageRef: 'example/processors:latest',
	},
	postgres: {
		context: join(stack.cwd, 'postgres'),
		dockerfile: join(stack.cwd, 'postgres/Dockerfile'),
		imageRef: 'example-postgres:pg18-current',
	},
	backups: {
		context: join(stack.cwd, 'backups'),
		dockerfile: join(stack.cwd, 'backups/Dockerfile'),
		imageRef: 'example-backups:pg18-current',
	},
} satisfies Record<string, ImageBuild>;

describe('Compose image builds', () => {
	beforeEach(() => {
		vi.mocked(run).mockReset().mockResolvedValue();
		vi.mocked(runOutput)
			.mockReset()
			.mockImplementation(async (command) =>
				command === 'trivy'
					? `Version: ${TRIVY_VERSION}`
					: JSON.stringify({
							services: { api: { image: 'example/api:overridden' } },
						}),
			);
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it('scans the effective image on the engine that built it before Compose starts it', async () => {
		await dockerCompose.build(stack, { api: builds.api });
		await dockerCompose.up(stack);

		expect(vi.mocked(runOutput).mock.calls[0]?.[1]).toContain(
			'docker-compose.prod.yml',
		);
		const calls = vi.mocked(run).mock.calls;
		expect(calls.map(([command, args]) => [command, args[0], args[1]])).toEqual(
			[
				['docker', 'buildx', 'build'],
				['docker', 'image', 'save'],
				['trivy', 'image', expect.any(String)],
				['docker', 'compose', '-p'],
			],
		);
		expect(calls[0]?.[1]).toContain('--tag=example/api:overridden');
		expect(calls[1]?.[1].at(-1)).toBe('example/api:overridden');
		expect(calls[0]?.[2]?.env?.DOCKER_HOST).toBe(stack.host);
		expect(calls[1]?.[2]?.env?.DOCKER_HOST).toBe(stack.host);
		expect(calls[3]?.[1]).toContain('--no-build');
	});

	it.each([
		undefined,
		'gha',
		'builder',
		'none',
	])('refreshes each image in cache mode %s', async (mode) => {
		vi.stubEnv('GKM_DOCKER_CACHE', mode);
		vi.stubEnv('GKM_DOCKER_CACHE_STAGE', 'staging');

		const ref = { ...stack, overrides: [], skipImageScan: true };
		await dockerCompose.build(ref, builds);
		await dockerCompose.build(ref, builds);
		const calls = vi.mocked(run).mock.calls;
		const securityArgs = new Set<string>();
		const scopes = new Set<string>();
		expect(calls).toHaveLength(Object.keys(builds).length * 2);

		for (const [index, build] of [
			...Object.values(builds),
			...Object.values(builds),
		].entries()) {
			const [command, args, options] = calls[index]!;
			expect(command).toBe('docker');
			expect(args.slice(0, 4)).toEqual(['buildx', 'build', '--load', '--pull']);
			expect(args).toContain(`--file=${build.dockerfile}`);
			expect(args).toContain(`--tag=${build.imageRef}`);
			expect(options?.cwd).toBe(build.context);
			expect(options?.env?.DOCKER_HOST).toBe(stack.host);
			expect(args.includes('--no-cache')).toBe(mode === 'none');

			const securityArg = args.find((arg) =>
				arg.startsWith('--build-arg=GKM_SECURITY_UPDATES='),
			);
			expect(securityArg).toMatch(
				/^--build-arg=GKM_SECURITY_UPDATES=\d+-[\da-f-]+$/,
			);
			securityArgs.add(securityArg!);

			const cacheArgs = args.filter((arg) => arg.startsWith('--cache-'));
			if (mode === 'gha') {
				expect(cacheArgs).toHaveLength(2);
				const [from, to] = cacheArgs;
				expect(from).toMatch(/^--cache-from=type=gha,scope=gkm-[a-f0-9]+$/);
				expect(to).toBe(
					`${from?.replace('--cache-from=', '--cache-to=')},mode=max,ignore-error=true`,
				);
				scopes.add(from!);
			} else {
				expect(cacheArgs).toEqual([]);
			}
		}
		expect(securityArgs.size).toBe(calls.length);
		expect(scopes.size).toBe(mode === 'gha' ? Object.keys(builds).length : 0);
		const web = calls.find(([, args]) =>
			args.includes('--tag=example/web:latest'),
		);
		expect(web?.[1]).toEqual(
			expect.arrayContaining([
				'--build-arg=VITE_API_URL',
				'--add-host=api.example.test:host-gateway',
				'--secret=id=gkm_local_ca,src=/tmp/root.pem',
			]),
		);
		expect(web?.[2]?.env?.VITE_API_URL).toBe('https://api.example.test');
	});

	it('reports scan findings from the infrastructure build before startup', async () => {
		vi.mocked(run).mockImplementation(async (command, args) => {
			if (command === 'trivy') throw new CommandFailed(command, args, 42, null);
		});
		await expect(
			dockerCompose.build(
				{ ...stack, overrides: [] },
				{ backups: builds.backups },
			),
		).rejects.toThrow('example-backups:pg18-current');
	});
});

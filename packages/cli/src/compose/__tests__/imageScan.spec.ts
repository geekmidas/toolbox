import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRIVY_VERSION } from '../../docker/imageScan';
import { CommandFailed, run, runOutput } from '../../run';
import { ComposePreStartBuildFailed, dockerCompose } from '../docker';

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

describe('Compose image scans', () => {
	beforeEach(() => {
		vi.mocked(run).mockReset().mockResolvedValue();
		vi.mocked(runOutput)
			.mockReset()
			.mockImplementation(async (command) =>
				command === 'trivy'
					? `Version: ${TRIVY_VERSION}`
					: JSON.stringify({
							services: {
								api: { image: 'example/api:overridden' },
								worker: { image: 'example/worker:latest' },
								backups: {
									image: 'example/backups:latest',
									pull_policy: 'build',
								},
							},
						}),
			);
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it('scans every explicitly built service using the effective image and engine', async () => {
		await dockerCompose.build(stack, ['api', 'worker']);

		const calls = vi.mocked(run).mock.calls;
		expect(calls[0]?.[1]).toContain('docker-compose.prod.yml');
		const exports = calls.filter(([, args]) => args[1] === 'save');
		expect(exports.map(([, args]) => args.at(-1))).toEqual([
			'example/api:overridden',
			'example/worker:latest',
		]);
		for (const [, , options] of exports) {
			expect(options?.env?.DOCKER_HOST).toBe(stack.host);
		}
		expect(calls.filter(([command]) => command === 'trivy')).toHaveLength(2);
	});

	it.each([
		'gha',
		'none',
	] as const)('applies the %s cache policy to the same image build', async (mode) => {
		vi.stubEnv('GKM_DOCKER_CACHE', mode);
		vi.stubEnv('GKM_DOCKER_CACHE_STAGE', 'staging');
		let override: string | undefined;
		vi.mocked(run).mockImplementation(async (command, args, options) => {
			if (command !== 'docker' || !args.includes('build')) return;

			const file = args[args.lastIndexOf('-f') + 1]!;
			override = await readFile(file, 'utf8');
			expect(args.includes('--no-cache')).toBe(mode === 'none');
			expect(options?.env?.COMPOSE_BAKE).toBe('true');
		});

		await dockerCompose.build(stack, ['api', 'worker']);

		expect(override).toContain('"api":');
		expect(override).toContain('"worker":');
		if (mode === 'gha') {
			const scopes = [...override!.matchAll(/type=gha,scope=(gkm-[a-f0-9]+)/g)];
			expect(new Set(scopes.map((scope) => scope[1])).size).toBe(2);
			expect(scopes).toHaveLength(4);
		} else {
			expect(override).toContain('cache_from: !reset []');
			expect(override).toContain('cache_to: !reset []');
		}
	});

	it('blocks startup when an image Compose builds on startup fails its scan', async () => {
		vi.mocked(run).mockImplementation(async (command, args) => {
			if (command === 'trivy') throw new CommandFailed(command, args, 42, null);
		});
		const result = dockerCompose.up(stack);
		await expect(result).rejects.toBeInstanceOf(ComposePreStartBuildFailed);
		await expect(result).rejects.toThrow('example/backups:latest');
		expect(
			vi.mocked(run).mock.calls.some(([, args]) => args.includes('up')),
		).toBe(false);
	});
});

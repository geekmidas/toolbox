/**
 * The Docker wiring itself, against this machine's engine and the
 * containers the suite already runs (`docker-compose.yml`, project
 * `geekmidas-toolbox-test`): finding a service's container by its labels, a
 * command run in it, and a one-off container that reads its stdin.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { POSTGRES_PORT } from '../../../../testkit/test/ports';
import {
	DockerUnreachable,
	dockerCompose,
	engineEnv,
	projectNetwork,
	publishedPort,
	type StackRef,
	StdinNotDelivered,
} from '../docker';

/** The suite's own compose project, which runs the test Postgres. */
const ROOT = join(import.meta.dirname, '..', '..', '..', '..', '..');
const SUITE: StackRef = {
	project: 'geekmidas-toolbox-test',
	file: join(ROOT, 'docker-compose.yml'),
	cwd: ROOT,
	output: 'ignore',
};

/** The test Postgres's image: on this machine, since it is running. */
const IMAGE = 'postgres:18';

const NETWORK = `gkm-docker-spec-${Date.now().toString(36)}`;

/**
 * The spec's network. A machine running many stacks has no address pool left
 * for Docker to pick from, so there it is made on a small subnet of its own.
 */
async function ensureSpecNetwork() {
	try {
		await dockerCompose.ensureNetwork({}, NETWORK);
	} catch (error) {
		if (!/fully subnetted/.test(String(error))) throw error;
		const octet = () => Math.floor(Math.random() * 256);
		const subnet = `10.204.${octet()}.${octet() & 0xf0}/28`;
		spawnSync('docker', ['network', 'create', '--subnet', subnet, NETWORK]);
	}
	// A second ask finds it.
	await dockerCompose.ensureNetwork({}, NETWORK);
}

afterAll(() => {
	spawnSync('docker', ['network', 'rm', NETWORK]);
});

describe('the engine a command runs on', () => {
	it("is a server's when the stack names one, and this machine's otherwise", () => {
		expect(engineEnv({})).toBeUndefined();
		expect(engineEnv({ host: 'ssh://deploy@203.0.113.10' })).toMatchObject({
			DOCKER_HOST: 'ssh://deploy@203.0.113.10',
		});
		expect(engineEnv({}, { DOCKER_BUILDKIT: '1' })).toMatchObject({
			DOCKER_BUILDKIT: '1',
		});
		expect(projectNetwork('shop-production')).toBe('shop-production_default');
	});
});

describe("a service's container", () => {
	it('is found by its compose labels, with the image it runs', async () => {
		const found = await dockerCompose.container({}, SUITE.project, 'postgres');
		expect(found?.id).toMatch(/^[0-9a-f]{12}$/);
		expect(found?.image).toBe(IMAGE);
		expect(
			await dockerCompose.container({}, SUITE.project, 'no-such-service'),
		).toBeUndefined();
	});

	it('says the port it publishes, without the compose file', async () => {
		expect(
			await dockerCompose.published({}, SUITE.project, 'postgres', 5432),
		).toBe(POSTGRES_PORT);
		expect(
			await dockerCompose.published({}, SUITE.project, 'postgres', 5433),
		).toBeUndefined();
		expect(
			await dockerCompose.published({}, SUITE.project, 'no-such-service', 1),
		).toBeUndefined();
		expect(publishedPort('127.0.0.1:54321->5432/tcp', 5432)).toBe(54321);

		// Docker not answering is said, not taken for a port never published.
		await expect(
			dockerCompose.published(
				{ host: 'unix:///nonexistent/docker.sock' },
				SUITE.project,
				'postgres',
				5432,
			),
		).rejects.toThrow(DockerUnreachable);
		expect(publishedPort('127.0.0.1:54321->15432/tcp', 5432)).toBeUndefined();
	});

	it('runs a command, its input on stdin, and says what it printed', async () => {
		const result = await dockerCompose.exec(
			SUITE,
			'postgres',
			['sh', '-c', 'cat; echo; echo done >&2; exit 4'],
			'hello',
		);
		expect(result).toEqual({ code: 4, stdout: 'hello\n', stderr: 'done\n' });

		expect(
			await dockerCompose.exec(SUITE, 'no-such-service', ['true']),
		).toEqual({
			code: null,
			stdout: '',
			stderr: 'no-such-service is not running',
		});
	});

	it('is among those publishing the port it publishes', async () => {
		const holders = await dockerCompose.publishers({}, POSTGRES_PORT);
		expect(holders).toContainEqual({
			container: expect.any(String),
			project: SUITE.project,
			service: 'postgres',
		});
	});

	it('is removed by its compose labels, alone, and only once', async () => {
		// A service no compose file defines — a stack's Caddy after a switch to
		// the shared edge — beside one of the same project that stays.
		const project = `gkm-docker-spec-${Date.now().toString(36)}`;
		const run = (service: string) =>
			spawnSync(
				'docker',
				[
					'run',
					'--detach',
					'--label',
					`com.docker.compose.project=${project}`,
					'--label',
					`com.docker.compose.service=${service}`,
					'--entrypoint',
					'sleep',
					IMAGE,
					'300',
				],
				{ encoding: 'utf-8' },
			).stdout.trim();
		const caddy = run('caddy');
		const kept = run('api');
		try {
			const removed = await dockerCompose.remove({}, project, 'caddy');

			expect(removed.map((id) => id.slice(0, 12))).toEqual([
				caddy.slice(0, 12),
			]);
			expect(await dockerCompose.container({}, project, 'caddy')).toBe(
				undefined,
			);
			expect(await dockerCompose.container({}, project, 'api')).toMatchObject({
				id: kept.slice(0, 12),
			});
			expect(await dockerCompose.remove({}, project, 'caddy')).toEqual([]);
		} finally {
			spawnSync('docker', ['rm', '--force', caddy, kept]);
		}

		await expect(
			dockerCompose.remove(
				{ host: 'unix:///nonexistent/docker.sock' },
				project,
				'caddy',
			),
		).rejects.toThrow(DockerUnreachable);
	}, 60_000);

	it("resolves to the image's id or digest", async () => {
		expect(await dockerCompose.digest({}, IMAGE)).toMatch(/^sha256:/);
		expect(
			await dockerCompose.digest({}, 'gkm-never-built/nothing:none'),
		).toBeUndefined();
	});
});

describe("the suite's own stack, read through its compose file", () => {
	it('says the host port a service publishes, and refuses one it does not', async () => {
		expect(await dockerCompose.port(SUITE, 'postgres', 5432)).toBe(
			POSTGRES_PORT,
		);
		await expect(dockerCompose.port(SUITE, 'postgres', 5999)).rejects.toThrow();
	});

	it("says a service's health, and nothing for one that is not there", async () => {
		expect(await dockerCompose.health(SUITE, 'postgres')).toBe('healthy');
		expect(
			await dockerCompose.health(
				{ ...SUITE, project: 'gkm-no-such-project' },
				'postgres',
			),
		).toBeUndefined();
	});

	it('cannot ask a registry that is not there about an image, and says so', async () => {
		// An empty Docker config: no credential helper, whose keychain on a
		// developer's machine can hold the CLI up before it asks anything.
		vi.stubEnv('DOCKER_CONFIG', mkdtempSync(join(tmpdir(), 'gkm-docker-')));
		try {
			const answer = await dockerCompose.lookup('localhost:1/gkm/nothing:none');
			expect(answer).toMatchObject({
				ref: 'localhost:1/gkm/nothing:none',
				status: 'unreachable',
			});
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe('a one-off container', () => {
	it('reads a stream on stdin, with its environment passed by name, and is gone after', async () => {
		await ensureSpecNetwork();

		const code = await dockerCompose.runOnce(
			{},
			{
				image: IMAGE,
				network: NETWORK,
				command: [
					'sh',
					'-c',
					'read line; [ "$line" = "streamed" ] && [ "$GKM_SPEC" = "secret value" ]',
				],
				env: { GKM_SPEC: 'secret value' },
				stdin: Readable.from([Buffer.from('streamed\n')]),
				output: 'ignore',
			},
		);
		expect(code).toBe(0);

		expect(
			await dockerCompose.runOnce(
				{},
				{
					image: IMAGE,
					network: NETWORK,
					command: ['sh', '-c', 'exit 3'],
					output: 'ignore',
				},
			),
		).toBe(3);

		const left = spawnSync(
			'docker',
			['ps', '-aq', '--filter', `network=${NETWORK}`],
			{ encoding: 'utf-8' },
		);
		expect(left.stdout.trim()).toBe('');
	}, 60_000);

	it('fails, naming why, when its stdin stops partway — never as a short input', async () => {
		await ensureSpecNetwork();
		const stdin = new Readable({
			read() {
				this.push(Buffer.from('part of it\n'));
				this.destroy(new Error('socket hang up'));
			},
		});
		const error = await dockerCompose
			.runOnce(
				{},
				{
					image: IMAGE,
					network: NETWORK,
					command: ['sh', '-c', 'cat > /dev/null'],
					stdin,
					output: 'ignore',
				},
			)
			.catch((e) => e);
		expect(error).toBeInstanceOf(StdinNotDelivered);
		expect(error.reason.message).toBe('socket hang up');
	}, 60_000);
});

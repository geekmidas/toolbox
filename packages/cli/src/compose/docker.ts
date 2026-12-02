import { existsSync } from 'node:fs';
/**
 * The Docker operations `gkm compose` needs, behind an interface.
 *
 * Small on purpose, like reconcile's: the rules about *when* each runs — the
 * registry is asked before anything is pulled, nothing is started for a tag
 * that is missing — are asserted against a fake, and this file is only the
 * wiring to the real CLI.
 *
 * Every call is an argument array. Image refs, tags and paths come from the
 * workspace, and none of them reaches a shell.
 */

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dockerBuildCache } from '../docker/buildCache';
import { scanImage } from '../docker/imageScan';
import { GkmError } from '../errors';
import { type RunOptions, run, runOutput } from '../run';

/** Where one stack lives: its compose project and the file that defines it. */
export interface StackRef {
	project: string;
	file: string;
	/**
	 * The project's own files merged over `file`, in order — its
	 * `docker-compose.<stage>.yml`, where it has one.
	 */
	overrides?: readonly string[];
	/** Where relative paths in the file resolve — the workspace root. */
	cwd: string;
	/**
	 * The Docker engine the stack runs on, as `DOCKER_HOST` names it: a
	 * deployed stage's server, `ssh://user@host`. Absent for this machine's
	 * engine — the local stage — whose environment is left as it is.
	 *
	 * Compose is a client: it reads the compose file and every `env_file` here
	 * and sends their values in the API calls that create each container. A
	 * stage's secrets therefore never land on the server as a file — they are
	 * in the container's configuration, which only the server's Docker group
	 * can read.
	 */
	host?: string;
	/**
	 * Where docker's own output goes: the terminal (the default), stderr — so
	 * a `--json` run's stdout carries only events — or nowhere.
	 */
	output?: 'inherit' | 'stderr' | 'ignore';
	/** Stops whatever docker is doing for the stack. */
	signal?: AbortSignal;
	/** Skip scanning newly built images. */
	skipImageScan?: boolean;
}

/** `output` as `spawn` reads it. */
const STDIO: Record<NonNullable<StackRef['output']>, RunOptions['stdio']> = {
	inherit: 'inherit',
	stderr: ['ignore', 2, 2],
	ignore: 'ignore',
};

/**
 * The environment a docker command for `engine` runs with: this process's,
 * with `DOCKER_HOST` pointing at the stack's engine when it is a server's.
 */
export function engineEnv(
	engine: Pick<StackRef, 'host'>,
	extra: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv | undefined {
	if (!engine.host && Object.keys(extra).length === 0) return undefined;
	return {
		...process.env,
		...extra,
		...(engine.host ? { DOCKER_HOST: engine.host } : {}),
	};
}

/** How a stack's docker commands run: where it is, where output goes. */
function runOptions(stack: StackRef, extra?: NodeJS.ProcessEnv): RunOptions {
	const env = engineEnv(stack, extra);
	return {
		cwd: stack.cwd,
		stdio: STDIO[stack.output ?? 'inherit'],
		...(env ? { env } : {}),
		...(stack.signal ? { signal: stack.signal } : {}),
	};
}

/** What a command run in a container said, whatever it exited with. */
export interface ExecResult {
	/** Its exit code — null when the service has no running container. */
	code: number | null;
	stdout: string;
	stderr: string;
}

/** The engine a call that is about no stack in particular is made against. */
export type DockerEngine = Pick<StackRef, 'host'>;

/** What the registry said about one image ref. */
export type ImageLookup =
	| { ref: string; status: 'found' }
	| { ref: string; status: 'missing' }
	| { ref: string; status: 'unreachable'; detail: string };

/** A running container that publishes a host port. */
export interface PortHolder {
	/** The container's name. */
	container: string;
	/** Its compose project and service, when compose started it. */
	project?: string;
	service?: string;
}

export interface ComposeDocker {
	/** Ask the registry whether `ref` exists, without pulling it. */
	lookup(ref: string): Promise<ImageLookup>;
	/** Build every service with a `build:` entry. */
	build(stack: StackRef, services: readonly string[]): Promise<void>;
	/** Pull the named services' images. */
	pull(stack: StackRef, services: readonly string[]): Promise<void>;
	/**
	 * Start services, detached, and wait for their health checks. With no
	 * services named, the whole stack — and anything it no longer defines is
	 * removed.
	 */
	up(stack: StackRef, services?: readonly string[]): Promise<void>;
	/**
	 * Stop and remove the stack's containers. `volumes` removes its volumes
	 * too — only `gkm compose --destroy` asks for that.
	 */
	down(stack: StackRef, options?: { volumes?: boolean }): Promise<void>;
	/** The host port a running service publishes for `inside`. */
	port(stack: StackRef, service: string, inside: number): Promise<number>;
	/**
	 * A running service's health, as its own check reports it — `healthy`,
	 * `starting`, `unhealthy` — or undefined when it is not running.
	 */
	health(stack: StackRef, service: string): Promise<string | undefined>;
	/**
	 * A service's last `lines` lines of output, stopped containers included —
	 * what a container that never turned healthy said before it gave up.
	 * Empty when it said nothing, or never ran.
	 */
	logs(stack: StackRef, service: string, lines: number): Promise<string>;
	/**
	 * Push an image built here to its registry, and return the digest the
	 * registry stored it under (`sha256:…`).
	 */
	push(stack: StackRef, ref: string): Promise<string>;
	/**
	 * What an image resolved to on the stack's engine: the registry digest a
	 * pulled image has, or the content id of one built and never pushed.
	 */
	digest(engine: DockerEngine, ref: string): Promise<string | undefined>;
	/** Create a network on the engine, unless one by that name is there. */
	ensureNetwork(engine: DockerEngine, name: string): Promise<void>;
	/** Every running container publishing `port` on the engine's host. */
	publishers(engine: DockerEngine, port: number): Promise<PortHolder[]>;
	/**
	 * Run a command in a service's running container, `input` on its stdin —
	 * how files reach a container on a server, through the engine alone.
	 */
	exec(
		stack: StackRef,
		service: string,
		command: readonly string[],
		input?: string,
	): Promise<ExecResult>;
	/**
	 * A compose project's running container for `service` on the engine, by
	 * its labels — found without the stack's compose file.
	 */
	container(
		engine: DockerEngine,
		project: string,
		service: string,
	): Promise<{ id: string; image: string } | undefined>;
	/**
	 * The host port a compose project's running `service` publishes for
	 * `inside` on the engine, by its labels — found without the stack's
	 * compose file. Undefined when it is not running or publishes none.
	 */
	published(
		engine: DockerEngine,
		project: string,
		service: string,
		inside: number,
	): Promise<number | undefined>;
	/**
	 * Stop every running container of a compose project but those of the
	 * services in `keep`, found by their labels — without the stack's compose
	 * file. Resolves with the ids it stopped, for {@link ComposeDocker.start}.
	 *
	 * @throws {ContainersNotStopped} with every id it meant to stop
	 */
	stop(
		engine: DockerEngine,
		project: string,
		keep: readonly string[],
	): Promise<string[]>;
	/**
	 * Start containers by id — what {@link ComposeDocker.stop} stopped, with
	 * the configuration and network compose gave them.
	 *
	 * @throws {ContainersNotStarted}
	 */
	start(engine: DockerEngine, ids: readonly string[]): Promise<void>;
	/**
	 * Stop and remove every container of one service of a compose project,
	 * found by its labels — a service the stack's compose file no longer
	 * defines, so `docker compose` cannot name it. Resolves with the ids it
	 * removed.
	 *
	 * @throws {ContainersNotRemoved} with every id it meant to remove
	 */
	remove(
		engine: DockerEngine,
		project: string,
		service: string,
	): Promise<string[]>;
	/**
	 * Run `command` once on the engine, in a new container of `image` on
	 * `network`, removed when it ends, with `stdin` streamed in. Each of `env`
	 * is passed by name, never on the command line. Resolves with its exit
	 * code.
	 */
	runOnce(
		engine: DockerEngine,
		options: {
			image: string;
			network: string;
			command: readonly string[];
			env?: Readonly<Record<string, string>>;
			/** `volume:/path` mounts — a compose project's volume by its full name. */
			volumes?: readonly string[];
			stdin?: NodeJS.ReadableStream;
			output?: StackRef['output'];
		},
	): Promise<number>;
}

/** The network compose puts a project's services on. */
export function projectNetwork(project: string): string {
	return `${project}_default`;
}

/** The name compose gives a project's volume: `<project>_<volume>`. */
export function projectVolume(project: string, volume: string): string {
	return `${project}_${volume}`;
}

/**
 * The host ports a `docker ps` Ports column publishes: `0.0.0.0:443->443/tcp,
 * [::]:443->443/tcp, 0.0.0.0:9000-9001->9000-9001/tcp`.
 */
export function publishedPorts(column: string): number[] {
	const ports = new Set<number>();
	for (const match of column.matchAll(
		/(?:[\d.]+|\[[^\]]*\]):(\d+)(?:-(\d+))?->/g,
	)) {
		const first = Number(match[1]);
		const last = match[2] ? Number(match[2]) : first;
		for (let port = first; port <= last; port++) ports.add(port);
	}
	return [...ports];
}

/**
 * The host port a `docker ps` Ports column publishes for `inside`:
 * `127.0.0.1:54321->5432/tcp` is 54321.
 */
export function publishedPort(
	column: string,
	inside: number,
): number | undefined {
	const match = new RegExp(
		`(?:[\\d.]+|\\[[^\\]]*\\]):(\\d+)->${inside}/tcp`,
	).exec(column);
	return match ? Number(match[1]) : undefined;
}

/** Each line `docker ps` printed, as the containers holding `port`. */
export function portHolders(output: string, port: number): PortHolder[] {
	return output
		.split('\n')
		.filter(Boolean)
		.map((line) => line.split('\t'))
		.filter(([, , , column = '']) => publishedPorts(column).includes(port))
		.map(([container = '', project, service]) => ({
			container,
			...(project ? { project } : {}),
			...(service ? { service } : {}),
		}));
}

/** How long a stack has to pass its health checks. */
const WAIT_TIMEOUT_S = 180;

/** `docker` itself failed, before it could say anything about a service. */
export class DockerUnreachable extends GkmError {
	constructor(
		readonly engine: string,
		readonly stderr: string,
	) {
		super(
			`Could not ask Docker on ${engine} which ports its services publish ` +
				`(docker said: ${stderr.trim() || 'nothing'}). Check that ` +
				`\`DOCKER_HOST=${engine} docker ps\` works from here.`,
		);
		this.name = 'DockerUnreachable';
	}
}

/** `docker compose port` printed nothing a port can be read from. */
export class ServicePortUnknown extends GkmError {
	constructor(
		readonly service: string,
		readonly inside: number,
		readonly output: string,
	) {
		super(
			`'${service}' publishes no host port for ${inside} (docker said: ${output.trim() || 'nothing'}). Is it running? \`docker compose ps\` shows the stack.`,
		);
		this.name = 'ServicePortUnknown';
	}
}

/**
 * Whether `ref` names a registry on this machine's loopback — which the
 * daemon pulls from and pushes to over plain HTTP by default, and `docker
 * manifest inspect` reaches only when told `--insecure` (without it, a local
 * registry's image is reported as no such manifest).
 */
export function isLoopbackRegistry(ref: string): boolean {
	const first = ref.split('/')[0]!;
	if (!ref.includes('/') || !/[.:]|^localhost$/.test(first)) return false;
	const host = first.replace(/:\d+$/, '');
	return host === 'localhost' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

/** `docker push` finished without saying what digest the registry stored. */
export class PushDigestUnknown extends GkmError {
	constructor(
		readonly ref: string,
		readonly output: string,
	) {
		super(
			`Pushed ${ref}, but docker did not say which digest the registry stored ` +
				`(it said: ${output.trim().split('\n').slice(-3).join(' / ') || 'nothing'}). ` +
				`Check the push with \`docker buildx imagetools inspect ${ref}\`.`,
		);
		this.name = 'PushDigestUnknown';
	}
}

/** The digest `docker push` reports last: `<tag>: digest: sha256:… size: …`. */
export function pushedDigest(output: string): string | undefined {
	const matches = [...output.matchAll(/digest: (sha256:[0-9a-f]{64})/g)];
	return matches.at(-1)?.[1];
}

function compose(stack: StackRef, args: readonly string[]): string[] {
	return [
		'compose',
		'-p',
		stack.project,
		'-f',
		stack.file,
		...(stack.overrides ?? []).flatMap((file) => ['-f', file]),
		...args,
	];
}

/** Run a program and keep everything it said, whatever it exits with. */
function capture(
	command: string,
	args: readonly string[],
	options: { env?: NodeJS.ProcessEnv; input?: string; timeoutMs?: number } = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
	const { timeoutMs = 60_000 } = options;
	return new Promise((resolve, reject) => {
		const child = spawn(command, [...args], {
			stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
			shell: false,
			...(options.env ? { env: options.env } : {}),
		});
		if (options.input !== undefined) child.stdin?.end(options.input);
		let stdout = '';
		let stderr = '';
		child.stdout?.on('data', (chunk: Buffer) => {
			stdout += chunk.toString();
		});
		child.stderr?.on('data', (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
		timer.unref?.();
		child.on('error', (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			resolve({ code, stdout, stderr });
		});
	});
}

/**
 * Whether a failed `docker manifest inspect` means the tag is not there, as
 * opposed to the registry not answering.
 *
 * Read off the message because that is all the CLI gives. Anything not
 * recognisably "no such tag" is treated as the registry being unreachable:
 * a registry that refused credentials must not be reported as a tag that was
 * never pushed, or the fix offered would be the wrong one.
 */
export function isMissingManifest(output: string): boolean {
	return /no such manifest|manifest unknown|manifest for .* not found|not found: manifest/i.test(
		output,
	);
}

export class ComposeBuildImageMissing extends GkmError {
	constructor(readonly service: string) {
		super(
			`Compose service '${service}' needs an image name to build and scan. Add an image to its Compose configuration.`,
		);
		this.name = 'ComposeBuildImageMissing';
	}
}

interface ComposeServiceBuild {
	image?: string;
	pull_policy?: string;
}

async function composeServices(
	stack: StackRef,
	services: readonly string[],
): Promise<Record<string, ComposeServiceBuild>> {
	const config = JSON.parse(
		await runOutput(
			'docker',
			compose(stack, [
				'config',
				'--format=json',
				'--no-env-resolution',
				...services,
			]),
			{ cwd: stack.cwd, env: engineEnv(stack), signal: stack.signal },
		),
	) as { services: Record<string, ComposeServiceBuild> };
	return config.services;
}

async function buildComposeImages(
	stack: StackRef,
	services: readonly string[],
	config: Record<string, ComposeServiceBuild>,
): Promise<void> {
	const images = new Set(
		services.map((service) => {
			const image = config[service]?.image;
			if (!image) throw new ComposeBuildImageMissing(service);
			return image;
		}),
	);
	const mode = process.env.GKM_DOCKER_CACHE;
	let directory: string | undefined;
	try {
		let buildStack = stack;
		if (mode === 'gha' || mode === 'none') {
			directory = await mkdtemp(join(tmpdir(), 'gkm-compose-cache-'));
			const override = join(directory, 'cache.yml');
			const entries = services.map((service) => {
				const cache = dockerBuildCache(service);
				const from = cache.from ? JSON.stringify([cache.from]) : '!reset []';
				const to = cache.to ? JSON.stringify([cache.to]) : '!reset []';
				return [
					`  ${JSON.stringify(service)}:`,
					'    build:',
					`      cache_from: ${from}`,
					`      cache_to: ${to}`,
				].join('\n');
			});
			await writeFile(override, `services:\n${entries.join('\n')}\n`);
			buildStack = {
				...stack,
				overrides: [...(stack.overrides ?? []), override],
			};
		}
		const flags = mode === 'none' ? ['--no-cache'] : [];
		await run(
			'docker',
			compose(buildStack, ['build', ...flags, ...services]),
			runOptions(stack, {
				DOCKER_BUILDKIT: '1',
				...(mode === 'gha' || mode === 'builder' || mode === 'none'
					? { COMPOSE_BAKE: 'true' }
					: {}),
			}),
		);
	} finally {
		if (directory) await rm(directory, { recursive: true, force: true });
	}
	for (const image of images) {
		await scanImage(image, runOptions(stack), stack.skipImageScan);
	}
}

export class ComposePreStartBuildFailed extends GkmError {
	constructor(cause: unknown) {
		super(
			`Could not prepare Compose images before startup. ${cause instanceof Error ? cause.message : String(cause)}`,
			{ cause },
		);
		this.name = 'ComposePreStartBuildFailed';
	}
}

export const dockerCompose: ComposeDocker = {
	async lookup(ref) {
		const { code, stdout, stderr } = await capture('docker', [
			'manifest',
			'inspect',
			...(isLoopbackRegistry(ref) ? ['--insecure'] : []),
			ref,
		]);
		if (code === 0) return { ref, status: 'found' };

		const output = `${stderr}\n${stdout}`.trim();
		return isMissingManifest(output)
			? { ref, status: 'missing' }
			: { ref, status: 'unreachable', detail: output };
	},

	async build(stack, services) {
		if (services.length === 0) return;
		await buildComposeImages(
			stack,
			services,
			await composeServices(stack, services),
		);
	},

	async pull(stack, services) {
		await run(
			'docker',
			compose(stack, ['pull', ...services]),
			runOptions(stack),
		);
	},

	async up(stack, services) {
		try {
			const config = await composeServices(stack, services ?? []);
			// Backups and PITR Postgres ask Compose to build at startup. Do
			// that explicitly so these images go through the same scan.
			const builds = Object.keys(config).filter(
				(service) => config[service]?.pull_policy === 'build',
			);
			if (builds.length > 0) await buildComposeImages(stack, builds, config);
		} catch (error) {
			if (stack.signal?.aborted) throw error;
			throw new ComposePreStartBuildFailed(error);
		}
		await run(
			'docker',
			compose(stack, [
				'up',
				'-d',
				'--wait',
				'--no-build',
				`--wait-timeout=${WAIT_TIMEOUT_S}`,
				// Only when the whole stack is asked for: starting the databases
				// first must not remove the apps an earlier run left running.
				...(services ? [] : ['--remove-orphans']),
				...(services ?? []),
			]),
			runOptions(stack),
		);
	},

	async down(stack, options) {
		const args = ['down', ...(options?.volumes ? ['--volumes'] : [])];
		await run(
			'docker',
			// A stack whose file is gone is still found by its project's name.
			existsSync(stack.file)
				? compose(stack, args)
				: ['compose', '-p', stack.project, ...args],
			runOptions(stack),
		);
	},

	async port(stack, service, inside) {
		const env = engineEnv(stack);
		const output = await runOutput(
			'docker',
			compose(stack, ['port', service, String(inside)]),
			{
				cwd: stack.cwd,
				...(env ? { env } : {}),
				...(stack.signal ? { signal: stack.signal } : {}),
			},
		);
		// `127.0.0.1:54321` — the part after the last colon is the host port.
		const port = Number(output.trim().split(':').pop());
		if (!Number.isInteger(port) || port <= 0) {
			throw new ServicePortUnknown(service, inside, output);
		}
		return port;
	},

	async health(stack, service) {
		const env = engineEnv(stack);
		const { code, stdout } = await capture(
			'docker',
			compose(stack, ['ps', '--format', '{{.Health}}', service]),
			env ? { env } : {},
		);
		if (code !== 0) return undefined;
		return stdout.trim().split('\n')[0] || undefined;
	},

	async logs(stack, service, lines) {
		const env = engineEnv(stack);
		const { stdout, stderr } = await capture(
			'docker',
			compose(stack, [
				'logs',
				'--no-color',
				'--no-log-prefix',
				'--tail',
				String(lines),
				service,
			]),
			env ? { env } : {},
		);
		return `${stdout}${stderr}`.trimEnd();
	},

	async push(stack, ref) {
		// What it printed is read back for the digest; its errors still reach
		// the terminal.
		const output = await runOutput('docker', ['push', ref], {
			cwd: stack.cwd,
			...(stack.signal ? { signal: stack.signal } : {}),
		});
		const digest = pushedDigest(output);
		if (!digest) throw new PushDigestUnknown(ref, output);
		return digest;
	},

	async digest(engine, ref) {
		const env = engineEnv(engine);
		const { code, stdout } = await capture(
			'docker',
			['image', 'inspect', '--format={{json .RepoDigests}} {{.Id}}', ref],
			env ? { env } : {},
		);
		if (code !== 0) return undefined;

		const [json = '[]', id] = stdout.trim().split(' ');
		const repository = ref.split('@')[0]!.replace(/:[\w][\w.-]*$/, '');
		try {
			const digests = JSON.parse(json) as unknown;
			const match = Array.isArray(digests)
				? digests.find(
						(entry): entry is string =>
							typeof entry === 'string' && entry.startsWith(`${repository}@`),
					)
				: undefined;
			if (match) return match.slice(repository.length + 1);
		} catch {
			// Fall through to the content id.
		}
		return id || undefined;
	},

	async ensureNetwork(engine, name) {
		const env = engineEnv(engine);
		const options = env ? { env } : {};
		const { code } = await capture(
			'docker',
			['network', 'inspect', name],
			options,
		);
		if (code === 0) return;
		const created = await capture(
			'docker',
			['network', 'create', name],
			options,
		);
		// Another run may have created it between the two calls.
		if (created.code !== 0 && !/already exists/.test(created.stderr)) {
			throw new NetworkCreateFailed(name, created.stderr);
		}
	},

	async publishers(engine, port) {
		const env = engineEnv(engine);
		const { stdout } = await capture(
			'docker',
			[
				'ps',
				'--format',
				'{{.Names}}\t{{.Label "com.docker.compose.project"}}\t{{.Label "com.docker.compose.service"}}\t{{.Ports}}',
			],
			env ? { env } : {},
		);
		return portHolders(stdout, port);
	},

	async exec(stack, service, command, input) {
		const env = engineEnv(stack);
		const options = env ? { env } : {};
		// By its compose labels, so it needs no compose file: `--down` reaches
		// the shared edge with nothing but its project's name.
		const { stdout: ids } = await capture(
			'docker',
			[
				'ps',
				'-q',
				'--filter',
				`label=com.docker.compose.project=${stack.project}`,
				'--filter',
				`label=com.docker.compose.service=${service}`,
			],
			options,
		);
		const container = ids.trim().split('\n')[0];
		if (!container) {
			return { code: null, stdout: '', stderr: `${service} is not running` };
		}
		return capture(
			'docker',
			['exec', ...(input === undefined ? [] : ['-i']), container, ...command],
			{ ...options, ...(input === undefined ? {} : { input }) },
		);
	},

	async container(engine, project, service) {
		const env = engineEnv(engine);
		const { stdout } = await capture(
			'docker',
			[
				'ps',
				'--filter',
				`label=com.docker.compose.project=${project}`,
				'--filter',
				`label=com.docker.compose.service=${service}`,
				'--format',
				'{{.ID}}\t{{.Image}}',
			],
			env ? { env } : {},
		);
		const [id, image] = stdout.trim().split('\n')[0]?.split('\t') ?? [];
		return id && image ? { id, image } : undefined;
	},

	async published(engine, project, service, inside) {
		const env = engineEnv(engine);
		const { code, stdout, stderr } = await capture(
			'docker',
			[
				'ps',
				'--filter',
				`label=com.docker.compose.project=${project}`,
				'--filter',
				`label=com.docker.compose.service=${service}`,
				'--format',
				'{{.Ports}}',
			],
			env ? { env } : {},
		);
		// Docker not answering is not a service that publishes nothing.
		if (code !== 0) {
			throw new DockerUnreachable(engine.host ?? 'this machine', stderr);
		}
		return publishedPort(stdout, inside);
	},

	async stop(engine, project, keep) {
		const env = engineEnv(engine);
		const options = env ? { env } : {};
		const listed = await capture(
			'docker',
			[
				'ps',
				'--filter',
				`label=com.docker.compose.project=${project}`,
				'--format',
				'{{.ID}}\t{{.Label "com.docker.compose.service"}}',
			],
			options,
		);
		if (listed.code !== 0) {
			throw new DockerUnreachable(engine.host ?? 'this machine', listed.stderr);
		}
		const ids = listed.stdout
			.split('\n')
			.filter(Boolean)
			.map((line) => line.split('\t'))
			.filter(([, service = '']) => !keep.includes(service))
			.map(([id = '']) => id)
			.filter(Boolean);
		if (ids.length === 0) return [];
		const stopped = await capture('docker', ['stop', ...ids], {
			...options,
			timeoutMs: 120_000,
		});
		if (stopped.code !== 0) {
			throw new ContainersNotStopped(project, ids, stopped.stderr);
		}
		return ids;
	},

	async start(engine, ids) {
		if (ids.length === 0) return;
		const env = engineEnv(engine);
		const started = await capture('docker', ['start', ...ids], {
			...(env ? { env } : {}),
			timeoutMs: 120_000,
		});
		if (started.code !== 0) {
			throw new ContainersNotStarted(ids, started.stderr);
		}
	},

	async remove(engine, project, service) {
		const env = engineEnv(engine);
		const options = env ? { env } : {};
		const listed = await capture(
			'docker',
			[
				'ps',
				'--all',
				'--filter',
				`label=com.docker.compose.project=${project}`,
				'--filter',
				`label=com.docker.compose.service=${service}`,
				'--format',
				'{{.ID}}',
			],
			options,
		);
		if (listed.code !== 0) {
			throw new DockerUnreachable(engine.host ?? 'this machine', listed.stderr);
		}
		const ids = listed.stdout.split('\n').filter(Boolean);
		if (ids.length === 0) return [];
		const removed = await capture('docker', ['rm', '--force', ...ids], {
			...options,
			timeoutMs: 120_000,
		});
		if (removed.code !== 0) {
			throw new ContainersNotRemoved(project, service, ids, removed.stderr);
		}
		return ids;
	},

	runOnce(engine, options) {
		return dockerExit(
			[
				'run',
				'--rm',
				...(options.stdin ? ['-i'] : []),
				'--network',
				options.network,
				...(options.volumes ?? []).flatMap((volume) => ['-v', volume]),
				...Object.keys(options.env ?? {}).flatMap((name) => ['-e', name]),
				'--entrypoint',
				'',
				options.image,
				...options.command,
			],
			{
				env: engineEnv(engine, { ...options.env }) ?? process.env,
				...(options.stdin ? { stdin: options.stdin } : {}),
				...(options.output ? { output: options.output } : {}),
			},
		);
	},
};

/** Spawn `docker`, its output where `output` says; resolve with the exit code. */
function dockerExit(
	args: readonly string[],
	options: {
		env?: NodeJS.ProcessEnv;
		stdin?: NodeJS.ReadableStream;
		output?: StackRef['output'];
	} = {},
): Promise<number> {
	const output = STDIO[options.output ?? 'inherit'];
	const out = Array.isArray(output) ? output : [output, output, output];
	return new Promise((resolve, reject) => {
		const child = spawn('docker', [...args], {
			stdio: [options.stdin ? 'pipe' : 'ignore', out[1], out[2]] as never,
			env: options.env ?? process.env,
			shell: false,
		});
		// A stdin that fails partway must not look like one that ended: the
		// command would see a short input and fail for a reason it can't name.
		let stdinFailed: Error | undefined;
		if (options.stdin && child.stdin) {
			options.stdin.on('error', (error) => {
				stdinFailed = error;
				child.stdin?.destroy(error);
			});
			child.stdin.on('error', () => {});
			options.stdin.pipe(child.stdin);
		}
		child.on('error', reject);
		child.on('close', (code) => {
			if (stdinFailed) reject(new StdinNotDelivered(stdinFailed));
			else resolve(code ?? 1);
		});
	});
}

/** What a command run with {@link dockerExit} read from stdin failed partway. */
export class StdinNotDelivered extends GkmError {
	constructor(readonly reason: Error) {
		super(
			`The input to docker stopped before its end (${reason.message}), so ` +
				'the command only read part of it. Run it again.',
		);
		this.name = 'StdinNotDelivered';
	}
}

/** `docker stop` failed for some of a project's containers. */
export class ContainersNotStopped extends GkmError {
	constructor(
		readonly project: string,
		readonly ids: readonly string[],
		readonly output: string,
	) {
		super(
			`Could not stop ${project}'s containers ${ids.join(', ')} (docker said: ` +
				`${output.trim() || 'nothing'}). Check \`docker ps\` on the stage's server.`,
		);
		this.name = 'ContainersNotStopped';
	}
}

/** `docker start` failed for containers that were stopped. */
export class ContainersNotStarted extends GkmError {
	constructor(
		readonly ids: readonly string[],
		readonly output: string,
	) {
		super(
			`Could not start the containers ${ids.join(', ')} again (docker said: ` +
				`${output.trim() || 'nothing'}). Start them on the stage's server with ` +
				`\`docker start ${ids.join(' ')}\`, or deploy the stage.`,
		);
		this.name = 'ContainersNotStarted';
	}
}

/** `docker rm` failed for a service's containers. */
export class ContainersNotRemoved extends GkmError {
	constructor(
		readonly project: string,
		readonly service: string,
		readonly ids: readonly string[],
		readonly output: string,
	) {
		super(
			`Could not remove ${project}'s ${service} containers ${ids.join(', ')} ` +
				`(docker said: ${output.trim() || 'nothing'}). Remove them on the ` +
				`stage's server with \`docker rm --force ${ids.join(' ')}\`, and deploy again.`,
		);
		this.name = 'ContainersNotRemoved';
	}
}

/** `docker network create` failed. */
export class NetworkCreateFailed extends GkmError {
	constructor(
		readonly network: string,
		readonly output: string,
	) {
		super(
			`Could not create the Docker network '${network}' (docker said: ${output.trim() || 'nothing'}). Create it by hand with \`docker network create ${network}\` and run again.`,
		);
		this.name = 'NetworkCreateFailed';
	}
}

import { randomUUID } from 'node:crypto';
import { output } from '../output';
import { type RunOptions, run } from '../run';
import { dockerBuildCache } from './buildCache';
import { validateImageRef } from './imageRef';
import { type ImageScanOptions, scanImage } from './imageScan';
import { SECURITY_UPDATES_ARG } from './securityUpdates';

export interface ImageBuild {
	context: string;
	dockerfile: string;
	imageRef: string;
	buildArgs?: readonly string[];
	/** Named arguments whose values Buildx reads from its process environment. */
	buildEnv?: Readonly<Record<string, string>>;
	addHosts?: readonly string[];
	secrets?: Readonly<Record<string, string>>;
	/** Defaults to the engine's platform. */
	platform?: string;
}

export class DockerBuildFailed extends Error {
	constructor(
		readonly imageRef: string,
		cause: unknown,
	) {
		super(
			`Failed to build Docker image: ${cause instanceof Error ? cause.message : String(cause)}`,
			{ cause },
		);
		this.name = 'DockerBuildFailed';
	}
}

/** One argument per value. Keep the security argument after caller-supplied args. */
export function dockerBuildArgs(build: ImageBuild): string[] {
	const {
		imageRef,
		dockerfile,
		buildArgs = [],
		buildEnv,
		addHosts = [],
		secrets,
		platform,
	} = build;
	const cache = dockerBuildCache(imageRef.replace(/:[^/:]+$/, ''));
	return [
		'buildx',
		'build',
		'--load',
		'--pull',
		...(cache.mode === 'none' ? ['--no-cache'] : []),
		...(cache.from
			? [`--cache-from=${cache.from}`, `--cache-to=${cache.to}`]
			: []),
		...(platform ? [`--platform=${platform}`] : []),
		`--file=${dockerfile}`,
		`--tag=${imageRef}`,
		...buildArgs.map((arg) => `--build-arg=${arg}`),
		...Object.keys(buildEnv ?? {}).map((key) => `--build-arg=${key}`),
		`--build-arg=${SECURITY_UPDATES_ARG}=${Date.now()}-${randomUUID()}`,
		...addHosts.map((host) => `--add-host=${host}`),
		...Object.entries(secrets ?? {}).map(
			([id, path]) => `--secret=id=${id},src=${path}`,
		),
		'.',
	];
}

/** Load and scan on the same engine before the caller can start or push the image. */
export async function buildImage(
	build: ImageBuild,
	options: RunOptions & ImageScanOptions = {},
): Promise<void> {
	const { context, imageRef } = build;
	validateImageRef(imageRef);
	output.log(`\n🐳 Building Docker image: ${imageRef}`);
	const runOptions = {
		cwd: context,
		env: options.env,
		signal: options.signal,
		stdio: options.stdio,
	};
	try {
		await run('docker', dockerBuildArgs(build), {
			...runOptions,
			...(build.buildEnv
				? {
						env: { ...(options.env ?? process.env), ...build.buildEnv },
					}
				: {}),
		});
	} catch (error) {
		throw new DockerBuildFailed(imageRef, error);
	}
	output.log(`✅ Docker image built: ${imageRef}`);
	await scanImage(imageRef, runOptions, options);
}

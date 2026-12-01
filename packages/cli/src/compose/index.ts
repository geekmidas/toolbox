/**
 * `gkm compose` — a workspace's APIs and sites for one stage, as one Docker
 * Compose stack behind Caddy.
 *
 * A convenience over `gkm deploy --target compose`: the stage defaults to the
 * local one, `--build`/`--pull` choose the images whatever `--tag` says, and
 * `--down` stops the stack. Everything else — the order, the image check, the
 * state, the health checks — is the compose target's, run through the same
 * `deploy()` as any other target, so there is one way a stack comes up.
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { EDGE_PROJECT } from '@geekmidas/edge/proxy/traefik';
import { loadWorkspaceConfig } from '../config';
import { deploy } from '../deploy/deploy';
import type { DeployResult } from '../deploy/types';
import { GkmError } from '../errors';
import {
	type ComposeDeps,
	type ComposeImage,
	ComposePinNeedsPull,
	ComposePushNeedsBuild,
	type ComposeRun,
	composeTarget,
} from '../target/compose/index';
import {
	assertCheckable,
	StartupCheckNeedsBuild,
} from '../target/compose/startupCheck';
import { dockerCompose } from './docker';
import { edgeRef, removeEdgeRoutes } from './edge';
import { type ImageDigests, parseDigests, pinnedRef } from './images';
import { sshTarget } from './server';
import type { ComposeStack } from './stack';

export {
	DEFAULT_EDGE_PROJECT,
	EDGE_NETWORK,
	EDGE_PROJECT,
	EDGE_PROJECT_ENV,
	edgeProject,
	TRAEFIK_IMAGE,
	traefikDynamic,
} from '@geekmidas/edge/proxy/traefik';
export {
	ComposeAppsUnhealthy,
	ComposePinNeedsPull,
	ComposePushNeedsBuild,
	gitRevision,
	NoGitRevision,
	RedisClientMissing,
	StartupCheckFailed,
	StartupCheckNeedsBuild,
	StartupCheckNeedsDeployedStage,
	StartupCheckStageProtected,
} from '../target/compose/index';
export {
	isMissingManifest,
	NetworkCreateFailed,
	PushDigestUnknown,
} from './docker';
export {
	ComposeProxyClash,
	EdgeHostClaimed,
	EdgePortInvalid,
	EdgeWriteFailed,
	edgePorts,
} from './edge';
export {
	assertImagesExist,
	ImageDigestMismatch,
	ImageDigestMissing,
	ImageDigestsInvalid,
	ImageTagNotFound,
	lookupRef,
	PinnedImageMoved,
	RegistryRequired,
	RegistryUnreachable,
} from './images';
export {
	LogsLoginMissing,
	LogsPasswordMissing,
	LogsPasswordWeak,
	OPENOBSERVE_IMAGE,
} from './logs';
export {
	LogsAllowEmpty,
	LogsAllowEntryInvalid,
	LogsPortInvalid,
	LogsRetentionInvalid,
} from './logsConfig';
export {
	ComposeServerOnLocalStage,
	ComposeStageUnknown,
	ComposeTlsFileMissing,
} from './proxy';
export {
	REDIS_MAXMEMORY,
	REDIS_PASSWORD_KEY,
	RedisPasswordMissing,
	STACK_CACHE,
} from './redis';
export {
	ComposeServerMissing,
	ComposeServerUnreachable,
	ComposeTunnelFailed,
	composeServer,
	dockerHost,
} from './server';
export {
	composeStack,
	EnvValueMultiline,
	LOG_ROTATION,
	NothingToCompose,
	StageSecretMissing,
	StageSeedMissing,
} from './stack';

export interface ComposeOptions {
	/** The stage to run. Always named: nothing defaults to the local stage. */
	stage: string;
	/** A release tag: pull every app's image at it, build nothing. */
	tag?: string;
	/** Build images here, whatever `--tag` says. */
	build?: boolean;
	/** Pull images, whatever `--tag` says — `latest` when no tag is given. */
	pull?: boolean;
	/**
	 * With `--build`: push every image built to `deploy.registry`, and start
	 * nothing — no `up`, nothing recorded, and nothing provisioned but what a
	 * site's build reads and the stage has not made yet. What CI runs.
	 */
	push?: boolean;
	/**
	 * With `--build`: start every image built on this machine, with the
	 * stage's secrets and the stack's backing services, and fail unless each
	 * passes its health check — before anything is pushed. The stage must be
	 * deployed and not protected. See `target/compose/startupCheck.ts`.
	 */
	check?: boolean;
	/**
	 * With `--push`, where each pushed image's `<ref>@sha256:…` is written,
	 * as JSON by app. With `--tag`/`--pull`, the file to read them back from:
	 * each image is pulled and run at its digest rather than its tag.
	 */
	digestsFile?: string;
	/** Write the files and print the plan; touch nothing else. */
	dryRun?: boolean;
	/** Stop the stage's stack. Its volumes are kept. */
	down?: boolean;
	/**
	 * Delete everything the stage's deploys made — its stack and volumes,
	 * the AWS resources and DNS records gkm can prove it made — after the
	 * project's name is typed back. See `compose/destroy.ts`.
	 */
	destroy?: boolean;
	/** With `destroy`: delete the stage's secrets too. */
	secrets?: boolean;
	/** The workspace — the current directory when absent. */
	cwd?: string;
	/**
	 * `--allow-dev-services`: on a deployed stage, run the dev service for
	 * every construct the stage does not account for — MinIO for a bucket,
	 * Mailpit for mail.
	 */
	allowDevServices?: boolean;
	/**
	 * `--skip-dns`: neither write the public hosts' DNS records nor check
	 * that they point at the stage's server (`GKM_SERVER_IPV4`).
	 */
	skipDns?: boolean;
	/** Skip scanning newly built Docker images. */
	skipImageScan?: boolean;
	/** Each provider issues its runtime keys a successor. */
	rotateKeys?: boolean;
	/** Delete a rotated-out key now, not after the next deploy. */
	retireOldKeys?: boolean;
	/** `--profile`: the AWS profile for the stage's account. */
	profile?: string;
	/** `--project`: the Google Cloud project for the stage's Google providers. */
	project?: string;
}

export interface ComposeResult {
	stack: ComposeStack;
	/** Every file written, absolute. */
	files: string[];
	/** Each app's recorded image — absent on a dry run. */
	images?: Record<string, ComposeImage>;
	/** What the deploy reports, as `gkm deploy --target compose` would. */
	deploy: DeployResult;
}

/** `--build` and `--pull` together ask for two different things. */
export class ComposeModeConflict extends GkmError {
	constructor() {
		super(
			'--build and --pull ask for opposite things: build images from this ' +
				'checkout, or pull a tag CI pushed. Pass one of them.',
		);
		this.name = 'ComposeModeConflict';
	}
}

/** `--secrets` asks what only `--destroy` does. */
export class ComposeSecretsNeedsDestroy extends GkmError {
	constructor() {
		super(
			"--secrets deletes the stage's secrets, which only --destroy does. " +
				'Pass --destroy with it, or leave it off.',
		);
		this.name = 'ComposeSecretsNeedsDestroy';
	}
}

/** `--destroy` beside a switch for a deploy. */
export class ComposeDestroyConflict extends GkmError {
	constructor(readonly flag: string) {
		super(
			`--destroy deletes the stage; ${flag} is for a deploy of it. Pass one of them.`,
		);
		this.name = 'ComposeDestroyConflict';
	}
}

/** Each pushed image as `<ref>@sha256:…`, by app. */
function pushedDigests(run: ComposeRun): ImageDigests {
	return Object.fromEntries(
		Object.entries(run.images)
			.filter(([, image]) => image.digest)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([app, image]) => [app, pinnedRef(image.ref, image.digest!)]),
	);
}

/** `gkm compose`. */
export async function composeCommand(
	options: ComposeOptions,
	deps: Partial<ComposeDeps> = {},
): Promise<ComposeResult | undefined> {
	if (options.secrets && !options.destroy) {
		throw new ComposeSecretsNeedsDestroy();
	}
	if (options.destroy) {
		const flag = (
			[
				['down', '--down'],
				['build', '--build'],
				['pull', '--pull'],
				['push', '--push'],
				['check', '--check'],
				['tag', '--tag'],
			] as const
		).find(
			([key]) => options[key] !== undefined && options[key] !== false,
		)?.[1];
		if (flag) throw new ComposeDestroyConflict(flag);
		const { composeDestroyCommand } = await import('./destroy');
		await composeDestroyCommand({
			stage: options.stage,
			...(options.cwd ? { cwd: options.cwd } : {}),
			...(options.secrets ? { secrets: true } : {}),
			...(options.dryRun ? { dryRun: true } : {}),
			...(options.profile ? { profile: options.profile } : {}),
		});
		return undefined;
	}
	if (options.build && options.pull) throw new ComposeModeConflict();
	if (options.push && !options.build) throw new ComposePushNeedsBuild();
	if (options.check && !options.build) throw new StartupCheckNeedsBuild();
	const pulls = !options.build && (options.pull || options.tag !== undefined);
	if (options.digestsFile && !options.push && !pulls) {
		throw new ComposePinNeedsPull();
	}

	const cwd = resolve(options.cwd ?? process.cwd());
	// Read once, here, with the environment this command was run in: the
	// deploy below is handed it rather than loading the file again in its
	// sandbox, so a setting the config reads from the environment is the same
	// at every step.
	const loaded = await loadWorkspaceConfig(cwd);
	const { workspace } = loaded;
	const { stage } = options;
	// Refused before the stage's secrets are read.
	if (options.check) assertCheckable(workspace, stage, 'build');

	if (options.down) {
		const { composeStackRef } = await import('./destroy');
		const { ref, dir, server } = await composeStackRef(
			workspace,
			stage,
			options.profile,
		);
		const docker = deps.docker ?? dockerCompose;
		if (server) console.log(`→ ${sshTarget(server)} (docker over ssh)`);
		// Unregistered from the shared edge first, so it stops routing to the
		// stack before the stack stops — the server's, or this machine's for
		// a local stage that ran behind it. The edge keeps serving every other
		// stack — and keeps running.
		const edgeFile = join(dir, `${EDGE_PROJECT}.yml`);
		if (
			(server || existsSync(edgeFile)) &&
			(await removeEdgeRoutes(
				docker,
				edgeRef(edgeFile, { host: ref.host }),
				ref.project,
			))
		) {
			console.log(`🌐 Removed ${ref.project}'s routes from ${EDGE_PROJECT}.`);
		}
		await docker.down(ref);
		console.log(`🛑 Stopped ${ref.project}. Its volumes are kept.`);
		return undefined;
	}

	let finished: ComposeRun | undefined;
	const mode = options.build ? 'build' : options.pull ? 'pull' : undefined;
	const tag = options.tag ?? (options.pull ? 'latest' : undefined);

	// A pinned release: each image at the digest its push reported.
	const pin =
		options.digestsFile && pulls
			? {
					file: options.digestsFile,
					digests: parseDigests(
						options.digestsFile,
						await readFile(resolve(cwd, options.digestsFile), 'utf-8'),
					),
				}
			: undefined;

	const run = deploy({
		cwd,
		config: loaded.raw,
		stage,
		target: 'compose',
		// The target with this command's switches, in place of the built-in.
		targets: {
			compose: composeTarget({
				...deps,
				...(mode ? { mode } : {}),
				...(options.push ? { push: true } : {}),
				...(options.check ? { check: true } : {}),
				...(pin ? { pin } : {}),
				report: (done) => {
					finished = done;
				},
			}),
		},
		...(tag ? { tag } : {}),
		...(options.dryRun ? { dryRun: true } : {}),
		// A check, too, releases nothing: only what the build reads is
		// provisioned, and only when the stage has not made it yet.
		...(options.push || options.check ? { buildOnly: true } : {}),
		...(options.allowDevServices ? { allowDevServices: true } : {}),
		...(options.skipDns ? { skipDns: true } : {}),
		...(options.skipImageScan ? { skipImageScan: true } : {}),
		...(options.rotateKeys ? { rotateKeys: true } : {}),
		...(options.retireOldKeys ? { retireOldKeys: true } : {}),
		...(options.profile ? { profile: options.profile } : {}),
		...(options.project ? { project: options.project } : {}),
		logger: {
			info: (message) => console.log(message),
			warn: (message) => console.warn(message),
			error: (message) => console.error(message),
		},
	});
	const result = await run.result;
	if (!finished) return undefined;

	if (options.push && !options.dryRun) {
		const digests = pushedDigests(finished);
		console.log(`\n✅ Pushed ${Object.keys(digests).length} image(s):`);
		for (const [app, ref] of Object.entries(digests)) {
			console.log(`   ${app.padEnd(12)} ${ref}`);
		}
		if (options.digestsFile) {
			const file = resolve(cwd, options.digestsFile);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, `${JSON.stringify(digests, null, 2)}\n`);
			console.log(`\n📝 Wrote the digests to ${options.digestsFile}`);
		}
	}

	return {
		stack: finished.stack,
		files: finished.files,
		...(options.dryRun ? {} : { images: finished.images }),
		deploy: result,
	};
}

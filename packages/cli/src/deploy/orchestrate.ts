/**
 * The run around a target: what every deploy does whatever it deploys
 * through.
 *
 * It loads the workspace, resolves the target, works out the apps and the
 * identity, takes the stage's lock, and calls the target's phases in order,
 * reporting each as it starts, finishes or fails. Everything that is about
 * *where* the stage goes is the target's.
 */

import { dnsCredentials, stageDnsDomains } from '../compose/dns.js';
import { assertSitePasswords } from '../compose/sitePassword.js';
import { GkmError } from '../errors';
import {
	type ProviderOverrides,
	type StageProviders,
	stageProviders,
	withStageProviders,
} from '../providers/resolution.js';
import { type BoundSubscriber, discover } from '../reconcile/discover.js';
import { constructGlobs } from '../reconcile/workspace.js';
import { builtinTarget } from '../target/builtins';
import {
	parseTargetOptions,
	type ResolvedTarget,
	resolveTarget,
} from '../target/resolve';
import { deploySecrets, Redactor } from '../target/secrets';
import type {
	AnyDeployTarget,
	DeployPhaseContext,
	DeployTargetLogger,
} from '../target/types';
import { resolveStageTelemetry } from '../telemetry/config';
import { usesTelemetry } from '../telemetry/edges';
import { derivedApps } from '../workspace/derive.js';
import { getAppBuildOrder } from '../workspace/index.js';
import { assertDeployedStage } from '../workspace/stages.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import type { CredentialProvider } from './credentials';
import { DevServicesNeedServerTarget } from './devServices';
import { type DeployEvent, type DeployPhase, eventError } from './events';
import { applicationName, deployIdentity } from './identity.js';
import {
	buildTimeConstructs,
	PLANNED_BY_THE_DEPLOY,
	provisionResources,
} from './provision';
import { assertStageReady } from './readiness';
import {
	assertStateOutlivesRun,
	assertStateRoom,
	createStateStore,
} from './StateStore.js';
import type { DeployResult } from './types';

export { PLANNED_BY_THE_DEPLOY };

/** What a run deploys, once the workspace is loaded. */
export interface DeployRequest {
	/** Deployment stage (e.g., 'production', 'staging') */
	stage: string;
	/** Release tag (default: the deploy's timestamp); images add the stage. */
	tag?: string;
	/** Specific apps to deploy (default: all) */
	apps?: string[];
	/** The target to deploy through. Defaults to `deploy.default`. */
	target?: string;
	/** On a failed release, roll back every app rather than the failed ones. */
	atomic?: boolean;
	/**
	 * `--allow-dev-services`: a deployed stage runs the dev service for every
	 * bucket and mail it does not account for. Server targets only.
	 */
	allowDevServices?: boolean;
	/** `--skip-dns`: a server target writes and checks no host's DNS. */
	skipDns?: boolean;
	/** `--rotate-keys`: each provider issues its runtime keys a successor. */
	rotateKeys?: boolean;
	/** `--retire-old-keys`: delete a rotated-out key now. */
	retireOldKeys?: boolean;
	/** `--project`: the Google Cloud project for the stage's Google providers. */
	project?: string;
}

/**
 * What a run is handed by whoever started it: where its events go, where it
 * gets credentials, and whether it may change anything. Nothing in a run
 * reads a terminal or exits the process — that is its caller's business.
 */
export interface DeployContext {
	emit: (event: DeployEvent) => void;
	credentials: CredentialProvider;
	signal?: AbortSignal;
	/** Look everything up, create, build and push nothing. */
	dryRun: boolean;
	/**
	 * Validate and build — the target's images built, and pushed where it
	 * pushes them — and nothing else: nothing released, verified or recorded,
	 * and nothing provisioned but what a site's build reads that the stage
	 * has not made yet (under the stage's lock, only then). What a CI job
	 * runs before a server pulls.
	 */
	buildOnly?: boolean;
	/** The CLI's home, for the stage's keys. Defaults to `GKM_HOME`. */
	home?: string;
	/**
	 * `--profile`: the AWS profile for the stage's account — its secrets,
	 * state, providers, DNS and SNS, over `AWS_PROFILE`, exported keys and
	 * any profile in `gkm.config.ts`.
	 */
	profile?: string;
	/** Where spawned processes' output goes. Defaults to the terminal. */
	childOutput?: 'inherit' | 'stderr' | 'ignore';
	/**
	 * What backs each kind on this run, in place of what its constructs chose:
	 * by kind, `email` or a package's `@acme/newsletter`.
	 */
	providers?: ProviderOverrides;
	/** The host's own targets, which win over every other by the same name. */
	targets?: Record<string, AnyDeployTarget>;
	/**
	 * What the run masks in what it prints. `deploy()` passes the one its
	 * progress lines go through; a run without one masks only its events.
	 */
	redactor?: Redactor;
}

/** Apps were asked for by name that the workspace does not have. */
export class UnknownDeployApps extends GkmError {
	constructor(
		readonly apps: readonly string[],
		readonly available: readonly string[],
	) {
		super(
			`Unknown apps: ${apps.join(', ')}\n` +
				`Available apps: ${available.join(', ')}`,
		);
		this.name = 'UnknownDeployApps';
	}
}

/** Every app asked for deploys through some other target. */
export class NoDeployableApps extends GkmError {
	constructor(
		readonly stage: string,
		readonly target: string,
	) {
		super(
			`No apps to deploy through "${target}": every selected app deploys somewhere else. Pick the target with --target, or set each app's deploy in gkm.config.ts.`,
		);
		this.name = 'NoDeployableApps';
	}
}

/** A build-only run through a target with no build phase. */
export class TargetBuildsNothing extends GkmError {
	constructor(readonly target: string) {
		super(
			`"${target}" has no build phase, so a build-only run would do nothing. Deploy it in full, or build through a target that builds images (compose).`,
		);
		this.name = 'TargetBuildsNothing';
	}
}

/** A failed rollback, after the failure that called for it. */
export class RollbackFailed extends Error {
	constructor(
		readonly target: string,
		/** What failed first, and was being rolled back. */
		readonly failure: unknown,
		cause: unknown,
	) {
		super(
			`Deploying through "${target}" failed, and so did rolling it back: ${cause instanceof Error ? cause.message : String(cause)}. The stage may be part-released; deploy again, or roll it back by hand. The first failure: ${failure instanceof Error ? failure.message : String(failure)}`,
			{ cause },
		);
		this.name = 'RollbackFailed';
	}
}

/**
 * A release tag for a deploy given none: the moment it started. Each target
 * puts the stage on it for the images it builds (`stageTag`).
 */
export function generateTag(): string {
	return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/** Why an app that deploys through another target is left out. */
function elsewhere(target: string, stage: string): string {
	const instead = builtinTarget(target)?.instead?.(stage);
	if (instead) return `it deploys through "${target}" — ${instead}`;
	return `it deploys through "${target}" — run \`gkm deploy --target ${target} --stage ${stage}\``;
}

/**
 * Deploy a workspace's stage through its target.
 *
 * The engine under `deploy()` and `gkm deploy`. It never prompts and never
 * exits: credentials come from `ctx.credentials`, progress goes to
 * `ctx.emit` and to `output`, and every failure is thrown.
 *
 * @internal
 */
export async function runDeploy(
	source: NormalizedWorkspace | (() => Promise<NormalizedWorkspace>),
	request: DeployRequest,
	ctx: DeployContext,
): Promise<DeployResult> {
	const { stage } = request;
	const redactor = ctx.redactor ?? new Redactor();
	const emit = (event: DeployEvent) =>
		ctx.emit(
			event.type === 'log'
				? { ...event, message: redactor.redact(event.message) }
				: event,
		);

	/** Run one phase between its events. */
	const phase = async <T>(name: DeployPhase, body: () => Promise<T>) => {
		ctx.signal?.throwIfAborted();
		emit({ type: 'phase.started', phase: name });
		try {
			const value = await body();
			emit({ type: 'phase.finished', phase: name });
			return value;
		} catch (error) {
			emit({ type: 'phase.failed', phase: name, error: eventError(error) });
			throw error;
		}
	};

	ctx.signal?.throwIfAborted();
	emit({ type: 'phase.started', phase: 'validate' });

	let prepared: Prepared;
	try {
		prepared = await prepare(source, request, ctx, emit, redactor);
	} catch (error) {
		emit({ type: 'phase.failed', phase: 'validate', error: eventError(error) });
		throw error;
	}
	// Every later discovery of the run — a target's own — asks the constructs
	// for the same stage, with the same providers.
	return withStageProviders(prepared.providers, () =>
		runPrepared(prepared, request, ctx, emit, phase),
	);
}

/** A prepared run's phases, from what its providers create to its release. */
async function runPrepared(
	{ resolved, phaseCtx, store }: Prepared,
	request: DeployRequest,
	ctx: DeployContext,
	emit: (event: DeployEvent) => void,
	phase: <T>(name: DeployPhase, body: () => Promise<T>) => Promise<T>,
): Promise<DeployResult> {
	const { stage } = request;
	const { target } = resolved;

	// The stage's resources — what its providers create, and the keys they
	// write into its secrets — before any check reads those secrets, so a key
	// the deploy creates is never reported missing. A build-only run creates
	// nothing. The local stage runs only what it may provision
	// (`LOCAL_PROVIDER_RULES`): the rest are MinIO's and Mailpit's.
	const local = phaseCtx.stage === phaseCtx.workspace.stages.local;
	const resources = !ctx.buildOnly;
	const provision = async () => {
		try {
			// The token the stage's DNS records are written with, asked for
			// first: a deploy without it fails before anything is created or
			// started.
			if (!local && !request.skipDns && resolved.target.runtime === 'server') {
				await dnsCredentials(
					phaseCtx.stage,
					stageDnsDomains(
						phaseCtx.stage,
						phaseCtx.workspace.domains,
						phaseCtx.workspace.dns,
					),
					ctx.credentials,
				);
			}
			await provisionResources(phaseCtx, request, ctx, store);
		} catch (error) {
			emit({
				type: 'phase.failed',
				phase: 'validate',
				error: eventError(error),
			});
			throw error;
		}
	};

	// What a build reads that the stage's providers have not made yet: a
	// site's image inlines its public values, so a Maps browser key or a file
	// server's address must exist before it is built — and the deploy that
	// would make it runs after the build. Only those constructs, and only
	// when something is missing: a build that finds every key takes no lock,
	// so it never waits on a deploy of the stage.
	const provisionBuildReads = async () => {
		try {
			const ids = await buildTimeConstructs(
				phaseCtx,
				phaseCtx.apps.filter(
					(app) => !phaseCtx.skipped.some((s) => s.app === app),
				),
			);
			if (ids.length === 0) return;
			emit({
				type: 'log',
				level: 'info',
				message:
					`🔑 The build reads what ${ids.join(', ')} ` +
					`${ids.length === 1 ? 'is' : 'are'} backed by, and '${stage}' ` +
					`has not provisioned it yet: provisioning ${ids.length === 1 ? 'it' : 'them'} first`,
			});
			const flags = {
				only: ids,
				...(request.project ? { project: request.project } : {}),
			};
			if (ctx.dryRun) {
				await provisionResources(phaseCtx, flags, ctx, store);
				return;
			}
			assertStateOutlivesRun(phaseCtx.workspace, stage, 'compose');
			await assertStateRoom(store, stage);
			const held = await store.lock(stage, { operation: 'provision' });
			try {
				await provisionResources(phaseCtx, flags, ctx, store);
			} finally {
				await held.release();
			}
		} catch (error) {
			emit({
				type: 'phase.failed',
				phase: 'validate',
				error: eventError(error),
			});
			throw error;
		}
	};

	// A dry run takes no lock: it writes nothing a lock would protect, and it
	// should not stop a real deploy that starts while it is looking.
	if (ctx.dryRun) {
		if (ctx.buildOnly) await provisionBuildReads();
		if (resources) await provision();
		const run = await validate(phaseCtx, emit, () =>
			readyToDeploy(target, phaseCtx),
		);
		await phase('plan', () => target.plan(phaseCtx, run));
		return target.result(phaseCtx, run);
	}

	// Building changes no stage — nothing is released or recorded, and
	// nothing provisioned but what the build itself reads — so it takes no
	// lock unless it has to make one of those: a CI job building the next
	// release must not fail because a server is deploying the last one. Nor
	// is the stage asked whether it is ready to be deployed: an image carries
	// none of its runtime keys, and those are the deploy's to write.
	if (ctx.buildOnly) {
		if (!target.build) throw new TargetBuildsNothing(resolved.name);
		await provisionBuildReads();
		const run = await validate(phaseCtx, emit, () => target.validate(phaseCtx));
		await phase('build', () => target.build!(phaseCtx, run));
		return target.result(phaseCtx, run);
	}

	// One deploy of a stage at a time. Taken before the target generates,
	// provisions or records anything, and held until the run ends however it
	// ends. A second run of the stage — another CI job, a laptop — gets
	// `StateLocked` naming this one instead of racing it; a run killed with
	// the lock held is released with `gkm state:unlock`.
	let lock: Awaited<ReturnType<typeof store.lock>>;
	try {
		// A CI runner's disk is gone when the job ends; state kept on it is
		// lost with it, and the next run recreates every resource.
		assertStateOutlivesRun(phaseCtx.workspace, stage, 'deploy');
		lock = await store.lock(stage, { operation: 'deploy' });
	} catch (error) {
		emit({ type: 'phase.failed', phase: 'validate', error: eventError(error) });
		throw error;
	}

	try {
		// The state this run will write fits where it is kept — checked before
		// anything is created or started, not found out at the last write,
		// with the stack already running and nowhere to record it.
		try {
			await assertStateRoom(store, stage);
		} catch (error) {
			emit({
				type: 'phase.failed',
				phase: 'validate',
				error: eventError(error),
			});
			throw error;
		}
		if (resources) await provision();
		const run = await validate(phaseCtx, emit, () =>
			readyToDeploy(target, phaseCtx),
		);
		if (target.provision) {
			await phase('provision', () => target.provision!(phaseCtx, run));
		}
		if (target.build) {
			await phase('build', () => target.build!(phaseCtx, run));
		}

		let releasing: 'release' | 'verify' = 'release';
		try {
			await phase('release', () => target.release(phaseCtx, run));
			releasing = 'verify';
			if (target.verify) {
				await phase('verify', () => target.verify!(phaseCtx, run));
			}
		} catch (error) {
			// The caller stopping the run is not a release to undo.
			if (ctx.signal?.aborted || !target.capabilities.rollback) throw error;
			if (!target.rollback) throw error;
			try {
				await phase('rollback', () =>
					target.rollback!(phaseCtx, run, { phase: releasing, error }),
				);
			} catch (rollbackError) {
				throw new RollbackFailed(resolved.name, error, rollbackError);
			}
			throw error;
		}

		return await target.result(phaseCtx, run);
	} finally {
		await lock.release();
	}
}

/**
 * What a deploy validates: the stage ready to be deployed — every key it
 * needs, read as its providers left them — then what the target would run,
 * then whatever only the target checks. A build-only run validates the
 * target's run alone: it calls neither readiness check.
 */
async function readyToDeploy(
	target: AnyDeployTarget,
	phaseCtx: DeployPhaseContext<unknown>,
): Promise<unknown> {
	// The rules are a stack's, built from the stage's secrets: a target that
	// runs none — AWS — has its stage's keys from its own tool.
	if (target.runtime === 'server') await assertStageReady(phaseCtx);
	const run = await target.validate(phaseCtx);
	await target.ready?.(phaseCtx, run);
	return run;
}

/** `body`, then the run's `deploy.started`, inside the validate phase. */
async function validate(
	phaseCtx: DeployPhaseContext<unknown>,
	emit: (event: DeployEvent) => void,
	body: () => Promise<unknown>,
): Promise<unknown> {
	try {
		const run = await body();
		const skipped = new Set(phaseCtx.skipped.map((s) => s.app));
		emit({
			type: 'deploy.started',
			stage: phaseCtx.stage,
			target: phaseCtx.target,
			identity: phaseCtx.identity.key,
			tag: phaseCtx.tag,
			apps: phaseCtx.apps.filter((app) => !skipped.has(app)),
			dryRun: phaseCtx.dryRun,
		});
		emit({ type: 'phase.finished', phase: 'validate' });
		return run;
	} catch (error) {
		emit({ type: 'phase.failed', phase: 'validate', error: eventError(error) });
		throw error;
	}
}

interface Prepared {
	resolved: ResolvedTarget;
	phaseCtx: DeployPhaseContext<unknown>;
	store: Awaited<ReturnType<typeof createStateStore>>;
	/** What the run's constructs are asked for. */
	providers: StageProviders;
}

/** Everything the phases are handed, worked out before the first of them. */
async function prepare(
	source: NormalizedWorkspace | (() => Promise<NormalizedWorkspace>),
	request: DeployRequest,
	ctx: DeployContext,
	emit: (event: DeployEvent) => void,
	redactor: Redactor,
): Promise<Prepared> {
	const { stage } = request;
	const configured = typeof source === 'function' ? await source() : source;

	// Before anything is provisioned: a typo'd stage would otherwise create a
	// whole second environment under the wrong name. The local stage is left
	// to the target, which says whether it can run it.
	const local = stage === configured.stages.local;
	if (!local) assertDeployedStage(configured.stages, stage);

	// Before anything is discovered or derived: a target that cannot be found
	// — or a package that would not load — fails a deploy that has done
	// nothing yet.
	const targetName = request.target ?? configured.deploy?.default ?? 'dokploy';
	const resolved = await resolveTarget(targetName, {
		workspace: configured,
		stage,
		...(ctx.targets ? { host: ctx.targets } : {}),
	});
	if (local && !resolved.target.capabilities.localStage) {
		assertDeployedStage(configured.stages, stage);
	}
	const options = await parseTargetOptions(resolved);

	// Before anything is discovered: dev services asked of a target that runs
	// no containers fail a deploy that has done nothing.
	const allowDevServices = request.allowDevServices === true;
	if (allowDevServices && resolved.target.runtime === 'aws') {
		throw new DevServicesNeedServerTarget(targetName);
	}
	// What to deploy comes from the manifest.
	//
	// Discovered here rather than by the target, because the list of things
	// to deploy is the *declarations* — one `rest-api` is one server, one
	// `site` is one site — and the config only says how to run each. A project
	// that declares no surfaces keeps its configured apps, so adopting
	// constructs stays something you do a piece at a time.
	const providers = stageProviders(configured, stage, {
		...(ctx.providers ? { overrides: ctx.providers } : {}),
		...(ctx.home ? { home: ctx.home } : {}),
		...(ctx.profile ? { profile: ctx.profile } : {}),
	});
	const background: Record<string, string[]> = {};
	const subscribers: Record<string, BoundSubscriber[]> = {};
	const manifest = await discover({
		patterns: constructGlobs(configured),
		cwd: configured.root,
		background,
		subscribers,
		providers,
	});
	// Where the stage's telemetry goes, settled before anything is built: a
	// stage that uses a `Telemetry` node on a target that cannot choose for it
	// — AWS has no self-hosted provider — fails here, naming the config.
	resolveStageTelemetry({
		...(configured.deploy?.telemetry
			? { telemetry: configured.deploy.telemetry }
			: {}),
		stage,
		local,
		target: targetName,
		runtime: resolved.target.runtime,
		selfHosted: resolved.target.capabilities.selfHostedTelemetry === true,
		used: usesTelemetry(manifest),
	});

	const units = derivedApps(manifest, configured);
	const workspace: NormalizedWorkspace =
		Object.keys(units).length > 0 ? { ...configured, apps: units } : configured;

	// What every resource this deploy touches is named and claimed by —
	// resolved first, so a namespace that cannot be a name fails before
	// anything is built.
	const identity = deployIdentity(workspace, stage);
	const tag =
		request.tag ??
		(resolved.target.tag
			? await resolved.target.tag({ cwd: workspace.root, stage })
			: generateTag());

	// The apps asked for, in dependency order.
	const buildOrder = getAppBuildOrder(workspace);
	let selected = buildOrder;
	if (request.apps && request.apps.length > 0) {
		const unknown = request.apps.filter((name) => !workspace.apps[name]);
		if (unknown.length > 0) {
			throw new UnknownDeployApps(unknown, Object.keys(workspace.apps));
		}
		selected = buildOrder.filter((name) => request.apps!.includes(name));
	}

	const skipped: { app: string; reason: string }[] = [];
	const skip = (app: string, reason: string) => {
		skipped.push({ app, reason });
		emit({ type: 'app.skipped', app, reason });
	};

	// An app that names another target deploys there, in a run of its own.
	// One on the default follows the run, so `--target` moves the stage
	// without every app having to be told.
	const byDefault = configured.deploy?.default ?? 'dokploy';
	const apps = selected.filter((name) => {
		const own = workspace.apps[name]!.resolvedDeployTarget;
		const deploysThrough = own === byDefault ? targetName : own;
		if (deploysThrough === targetName) return true;
		skip(name, elsewhere(deploysThrough, stage));
		return false;
	});
	if (apps.length === 0) throw new NoDeployableApps(stage, targetName);

	// A site meant to be private on this stage, deployed through a target that
	// would serve it publicly, fails before anything is deployed.
	assertSitePasswords(configured, manifest, stage, apps, resolved.target.name);

	// The local stage's state is this machine's, always: it runs nothing
	// remote, so it never reads or writes the deployed stages' store — nor
	// needs that store's credentials.
	const store = await createStateStore({
		config: stage === workspace.stages.local ? undefined : workspace.state,
		workspaceRoot: workspace.root,
		workspaceName: workspace.name,
		namespace: workspace.deploy?.namespace,
		...(ctx.profile ? { profile: ctx.profile } : {}),
	});
	const secrets = await deploySecrets(workspace, stage, redactor, {
		...(ctx.home ? { home: ctx.home } : {}),
		...(ctx.profile ? { profile: ctx.profile } : {}),
	});

	const line =
		(level: 'info' | 'warn' | 'error') =>
		(message: string): void =>
			emit({ type: 'log', level, message });
	const logger: DeployTargetLogger = {
		info: line('info'),
		warn: line('warn'),
		error: line('error'),
	};

	const phaseCtx: DeployPhaseContext<unknown> = {
		target: targetName,
		cwd: workspace.root,
		stage,
		tag,
		tagGiven: request.tag !== undefined,
		apps,
		skipped,
		identity,
		workspace,
		manifest,
		background,
		subscribers,
		options,
		dryRun: ctx.dryRun,
		atomic: request.atomic ?? false,
		allowDevServices,
		...(request.skipDns ? { skipDns: true } : {}),
		credentials: ctx.credentials,
		...(ctx.profile ? { profile: ctx.profile } : {}),
		state: store,
		secrets,
		logger,
		signal: ctx.signal ?? new AbortController().signal,
		childOutput: ctx.childOutput ?? 'inherit',
		emit,
		skip,
		name: (resource) => applicationName(identity, resource),
	};

	return { resolved, phaseCtx, store, providers };
}

/**
 * The compose target's phases: a stage as one Docker Compose stack behind
 * Caddy — the local stage on this machine's Docker, a deployed stage on its
 * server's, driven over SSH (`compose/server.ts`) from wherever the deploy
 * runs.
 *
 * The order is the point of this file, and the rules it keeps are these:
 *
 * - A tag is checked before anything happens (`validate`). Every app's image
 *   is asked of the registry first; one missing image stops the run naming
 *   them all, and nothing is written, pulled or started.
 * - The databases exist before the apps do (`provision`). Postgres comes up
 *   alone, its databases, roles and grants are created, its migrations
 *   applied and its seeds run from this machine — through an SSH tunnel to a
 *   server's loopback — and only then do the apps
 *   start — so an app
 *   never boots against a schema that is not there yet.
 * - What a stage runs is recorded (`release`). Each app's image, the tag it
 *   was released under and the digest it resolved to are written to the
 *   stage's state, so "what is this stage running" has an exact answer.
 * - What was started answers (`verify`): each app is asked through Caddy,
 *   over HTTPS, with the certificate verified. Then each server-rendered site
 *   is warmed (`warmup.ts`): a page that fails to warm is said, never failed.
 *
 * Every image is built inside Docker from a pruned slice of the build root —
 * the same Dockerfiles `gkm docker` writes — so nothing is built on this
 * machine before the image build.
 *
 * Docker, the registry, Postgres and the health probe are
 * injected, so the rules are asserted without a daemon; the defaults are the
 * real ones.
 */

import { existsSync } from 'node:fs';
import {
	chmod,
	mkdir,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { hostname, userInfo } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { composeLiteral } from '@geekmidas/edge';
import {
	ensureLocalAuthority,
	ensureLocalCertificate,
	type LocalAuthorityPaths,
	localCertificateNames,
	readLocalAuthority,
} from '@geekmidas/edge/certificates/local';
import type { DnsProvider } from '@geekmidas/edge/dns';
import { EDGE_PROJECT, EDGE_SERVICE } from '@geekmidas/edge/proxy/traefik';
import type { ConstructManifest } from '@geekmidas/manifest';
import { stringify } from 'yaml';
import {
	BACKUPS_SERVICE,
	backupsRoleStatements,
	POSTGRES_SERVICE,
} from '../../backups/service';
import {
	type AcmeDnsClients,
	acmeDnsSecrets,
	acmeDnsZone,
	ensureEdgeAcmeKey,
	ensureEdgeDnsSecrets,
} from '../../compose/acmeDns';
import {
	type HostLookup,
	HostNotPointingAtServer,
	isLocalHost,
	isReservedStageKey,
	type PrunedDnsRecord,
	requiredServerAddress,
	SERVER_IPV4_KEY,
	serverAddressHint,
	stackHosts,
	stageDns,
	systemLookup,
} from '../../compose/dns';
import {
	type ComposeDocker,
	ComposePreStartBuildFailed,
	dockerCompose,
	type StackRef,
} from '../../compose/docker';
import {
	assertEdgeHostsFree,
	assertEdgePorts,
	edgePorts,
	edgeRef,
	ensureEdge,
	removeEdgeRoutes,
	writeEdgeRoutes,
} from '../../compose/edge';
import {
	assertImagesExist,
	type ImageDigests,
	pinImages,
	RegistryRequired,
} from '../../compose/images';
import {
	LOGS_EMAIL_KEY,
	LOGS_SERVICE,
	LogsPortTaken,
	logsAccess,
	type StackLogs,
} from '../../compose/logs';
import { LOGS_PORT } from '../../compose/logsConfig';
import {
	ensureOriginCertificate,
	type OriginCertificate,
	type OriginCertificateIssuer,
} from '../../compose/originCertificate';
import { ComposeTlsFileMissing } from '../../compose/proxy';
import { REDIS_SERVICE } from '../../compose/redis';
import { deployedStackSecrets } from '../../compose/secrets';
import {
	type ComposeServer,
	composeServer,
	dockerHost,
	type ServerAccess,
	sshAccess,
	sshTarget,
} from '../../compose/server';
import type { SiteAuth } from '../../compose/sitePassword';
import {
	type ComposeStack,
	composeProject,
	composeStack,
	envFile,
	LOG_ROTATION,
	LOOPBACK_SERVICES,
	replicaNames,
	type StackApp,
	type StackInput,
	stackDir,
	withCaddyConfigs,
	withLogsPort,
} from '../../compose/stack';
import { currentActor } from '../../deploy/actor.js';
import {
	dnsResourceKey,
	dnsResources,
	forgetDnsResource,
	recordDnsChanges,
} from '../../deploy/dnsResources.js';
import type { ResourceChange } from '../../deploy/events';
import { imageRef, stageTag } from '../../deploy/identity.js';
import { DeployJournal } from '../../deploy/journal';
import type { ResourceRecord } from '../../deploy/StateStore.js';
import {
	confirmPendingSubscriptions,
	PushSubscriptionsUnconfirmed,
	recordedPushSubscriptions,
	SUBSCRIPTION_TYPE,
	subscriptionKey,
} from '../../deploy/snsSubscriptions.js';
import {
	createComposeState,
	type DeployedImage,
	recordRelease,
} from '../../deploy/state.js';
import type { DeployResult } from '../../deploy/types';
import type { Route53DnsConfig } from '../../dns/providers';
import { imageScanOptions } from '../../docker/imageScan';
import { ensureDockerignore } from '../../docker/index.js';
import { fromBuildRoot, imageLayout } from '../../docker/layout.js';
import {
	findBuildRoot,
	nextPrerenderManifest,
} from '../../docker/templates.js';
import { GkmError } from '../../errors';
import { installedFrom } from '../../generators/drivers.js';
import {
	migrateAndSeed,
	migrateDatabases,
	plannedSeeds,
	SeedFailed,
	seedDatabases,
} from '../../migrate/databases.js';
import { stageProviders } from '../../providers/resolution.js';
import { appEnvKeys, workerEnvKeys } from '../../reconcile/apps.js';
import { bucketClient, pgClient } from '../../reconcile/clients.js';
import { primaryPortKey } from '../../reconcile/containers.js';
import {
	type BoundSubscriber,
	type ConstructSource,
	discover,
} from '../../reconcile/discover.js';
import { envFor, stageEnv } from '../../reconcile/env.js';
import { loadLocalCredentials } from '../../reconcile/localCredentials.js';
import {
	ensurePostgresLogin,
	LEGACY_LOCAL_LOGIN,
} from '../../reconcile/logins.js';
import {
	applyBuckets,
	applyLifecycles,
	applyNotifications,
	applyPolicies,
	applyPostgres,
	postgresStatements,
} from '../../reconcile/provision.js';
import { backendsOf, constructGlobs } from '../../reconcile/workspace.js';
import { runOutput } from '../../run';
import { toEmbeddableSecrets } from '../../secrets/storage.js';
import type { StageSecrets } from '../../secrets/types.js';
import type {
	DnsProvider as DnsProviderConfig,
	NormalizedWorkspace,
} from '../../workspace/types.js';
import {
	DeploySeedsFailed,
	reportDatabaseRuns,
	reportPlannedSeeds,
} from '../seeds';
import type { DeployPhaseContext } from '../types';
import {
	ComposeAppsUnhealthy,
	type EdgeFetch,
	edgeFetch,
	type HealthProbe,
	httpsProbe,
	isHealthy,
} from './health';
import {
	assertCheckable,
	CHECK_LOG_LINES,
	checkProject,
	StartupCheckFailed,
} from './startupCheck';
import {
	ensureTopicSubscriptions,
	recordedTopicSubscriptions,
	type TopicPush,
	topicPushes,
} from './topicSubscriptions';
import {
	NEXT_REVALIDATE_HEADER,
	nextPreviewModeId,
	WARMUP_MAX_URLS,
	warmSite,
} from './warmup';

/** Every phase's context: the compose target takes no options. */
export type ComposeContext = DeployPhaseContext<undefined>;

/** What the target needs from outside the process, so tests can stand in. */
export interface ComposeDeps {
	docker: ComposeDocker;
	/** The commit a build is tagged with. */
	revision: (root: string) => Promise<string>;
	/** The Postgres client provisioning and migrations connect through. */
	sql: typeof pgClient;
	/** The S3 client the stack's buckets are created through. */
	buckets: typeof bucketClient;
	/** Bring the stack's Postgres onto its superuser — see `logins.ts`. */
	logins: typeof ensurePostgresLogin;
	/** Apply the stage's migrations — `migrateDatabases` by default. */
	migrate: typeof migrateDatabases;
	/** Run the stage's seeds, after its migrations — `seedDatabases` by default. */
	seed: typeof seedDatabases;
	/** Ask one app, through the edge, whether it answers. */
	probe: HealthProbe;
	/**
	 * Ask the edge for a page — and, for a sitemap, its body — once the stack
	 * is healthy, to warm each server-rendered site. `edgeFetch` by default.
	 */
	fetch?: EdgeFetch;
	/** How many times each app is asked before it counts as down. */
	healthAttempts: number;
	/** How long to wait between two asks of one app. */
	healthIntervalMs: number;
	/** Where the edge's ports are read from (`GKM_COMPOSE_HTTPS_PORT`, …). */
	env: NodeJS.ProcessEnv;
	/**
	 * Resolves a public host to every address it has, for the DNS check —
	 * the system resolver by default.
	 */
	lookup?: HostLookup;
	/** The DNS provider for a `dns` domain — `createDnsProvider` by default. */
	dnsProviderFor?: (config: DnsProviderConfig) => Promise<DnsProvider | null>;
	/**
	 * A deployed stage's server, beyond its Docker engine: the SSH check
	 * before a deploy, and the tunnels its databases are reached through.
	 */
	server: ServerAccess;
	/**
	 * Once the stack is up, have SNS resend each pending subscription's
	 * confirmation and wait for it — `confirmPendingSubscriptions` by default.
	 */
	confirmSubscriptions?: typeof confirmPendingSubscriptions;
	/**
	 * The IAM and Route 53 clients the shared edge's DNS-challenge key is
	 * issued through, for a domain's Route 53 entry — the AWS SDK's own
	 * chain, with its `profile` and `region`, by default.
	 */
	acmeClients?: (config: Route53DnsConfig) => Promise<AcmeDnsClients>;
	/**
	 * What a CDN's origin certificate is issued through — Cloudflare's
	 * Origin CA, with the deploy's token, by default.
	 */
	originIssuer?: (token: string) => Promise<OriginCertificateIssuer>;
}

/** One app's image, as the stage runs it. */
export interface ComposeImage {
	ref: string;
	tag: string;
	digest?: string;
}

/** A compose deploy in progress: what `validate` found, and what follows. */
export interface ComposeRun {
	/** Build the images from this checkout, or pull the ones a tag names. */
	mode: 'build' | 'pull';
	/**
	 * Build and push the images, and nothing else (`--build --push`): no
	 * provisioning, no container started, nothing recorded.
	 */
	push: boolean;
	/**
	 * Start every image built here before anything is pushed (`--check`):
	 * on this machine, with the stage's own secrets and the stack's backing
	 * services, each answering its own health check — or the run fails,
	 * naming it, with its last log lines. Torn down either way.
	 */
	check: boolean;
	stack: ComposeStack;
	/**
	 * The deployed stage's server, whose Docker engine — over SSH — runs the
	 * stack. Absent for the local stage, and for a push, which builds here.
	 */
	server?: ComposeServer;
	/** The stack's directory, absolute: `.gkm/compose/<stage>`. */
	dir: string;
	ref: StackRef;
	/** The stage's secrets, with whatever a deployed stage generates once. */
	secrets: StageSecrets | null;
	/**
	 * The origin certificate the stage's CDN issued for the hosts it answers
	 * (`deploy.cdn`, `certificate: 'origin'`) — kept in the stage's secrets,
	 * served for those hosts alone. Set by `ready`.
	 */
	originCertificate?: OriginCertificate;
	/** The names of what was generated, written back in `provision`. */
	generated: string[];
	/** Each app's image as the stage's state last recorded it. */
	previous: Record<string, DeployedImage>;
	/** Every file written, absolute. */
	files: string[];
	/** Each app's image, once built or pulled. */
	images: Record<string, ComposeImage>;
	/** Every resource the run touched, or for a dry run would. */
	changes: ResourceChange[];
	/**
	 * The subscriptions `provision` makes for topics the stage set to SNS by
	 * hand — and the stack composed again once their ARNs are recorded. Until
	 * then {@link stack} hands those workers no subscriptions.
	 */
	topicSubscriptions?: {
		pushes: TopicPush[];
		recorded: Readonly<Record<string, ResourceRecord>> | undefined;
		restack: (arns: Record<string, Record<string, string>>) => ComposeStack;
	};
	/**
	 * Deletes the DNS records gkm wrote for hosts the stage no longer serves:
	 * found by `ready`, run by `verify` once the stack answers on its new ones.
	 */
	pruneDns?: () => Promise<PrunedDnsRecord[]>;
}

/** How a run gets its images, beyond what the tag implies. */
export interface ComposeRunOptions {
	/**
	 * Build or pull whatever the tag says. By default a given tag is pulled
	 * and no tag builds from the checkout.
	 */
	mode?: 'build' | 'pull';
	/** Push what was built, and start nothing (`--build --push`). */
	push?: boolean;
	/** Start what was built here first, and fail unless it is healthy. */
	check?: boolean;
	/** Run each pulled image at the digest a push reported for it. */
	pin?: { file: string; digests: ImageDigests };
}

/** `--push` without `--build`: there is nothing built here to push. */
export class ComposePushNeedsBuild extends GkmError {
	constructor() {
		super(
			'--push pushes the images this checkout builds, so it needs --build ' +
				'(and never --pull): gkm compose --stage <stage> --build --push --tag <tag>.',
		);
		this.name = 'ComposePushNeedsBuild';
	}
}

/** Digests to run by, on a run that pulls nothing. */
export class ComposePinNeedsPull extends GkmError {
	constructor() {
		super(
			'--digests-file pins the images a release pulls, so it needs --tag ' +
				'(or --pull) — or, with --build --push, it is where the pushed digests ' +
				'are written.',
		);
		this.name = 'ComposePinNeedsPull';
	}
}

/**
 * A site that pre-renders against its stage (`prerender: 'stage'`) whose
 * APIs do not answer, so it is not built: pages built without their data
 * would ship, and nothing at runtime could fill them.
 */
export class SitePrerenderApisDown extends GkmError {
	constructor(
		readonly site: string,
		/** Each API it depends on that did not answer, and what it got. */
		readonly apis: readonly { app: string; url: string; last: string }[],
		/**
		 * Which check failed: its container's health, through the edge on
		 * this deploy, or through the edge of the stage a push builds for.
		 */
		readonly via: 'docker' | 'edge' | 'push',
	) {
		const lines = apis
			.map(({ app, url, last }) =>
				via === 'docker'
					? `  - ${app}: Docker reports it ${last}`
					: `  - ${url}: ${last}`,
			)
			.join('\n');
		super(
			`'${site}' pre-renders from its stage's APIs (prerender: 'stage'), and ${apis.length === 1 ? 'this one does' : 'these do'} not answer, so it was not built:\n${lines}\n` +
				(via === 'push'
					? 'An image pushed for it is built against the stage as it runs now: deploy the stage first, then build and push the site.'
					: 'Fix the API and deploy again.'),
		);
		this.name = 'SitePrerenderApisDown';
	}
}

/** A build with no commit to tag its images with. */
export class NoGitRevision extends GkmError {
	constructor(readonly root: string) {
		super(
			`Images built here are tagged with the commit they were built from, ` +
				`and ${root} is not in a git repository with a commit. Commit, or ` +
				`pass --tag to name the images yourself.`,
		);
		this.name = 'NoGitRevision';
	}
}

/**
 * The project's own file merged over a stage's stack: `docker-compose.<stage>.yml`
 * at the workspace root. What the generated file cannot know — a port bound
 * to a tailnet address, another log driver — goes there, and is never
 * overwritten.
 */
export function stackOverrideFile(root: string, stage: string): string {
	return join(root, `docker-compose.${stage}.yml`);
}

/** The commit HEAD is at, short — and `-dirty` when the tree has changes. */
export async function gitRevision(root: string): Promise<string> {
	let sha: string;
	try {
		sha = (
			await runOutput('git', ['rev-parse', '--short', 'HEAD'], { cwd: root })
		).trim();
	} catch {
		throw new NoGitRevision(root);
	}
	if (!sha) throw new NoGitRevision(root);

	// An image built from uncommitted changes is not the commit's image, and a
	// tag that said it was would be the one thing worse than no tag.
	const status = await runOutput('git', ['status', '--porcelain'], {
		cwd: root,
	}).catch(() => '');
	return status.trim() ? `${sha}-dirty` : sha;
}

/**
 * The real ones. Each app is asked for three minutes before it counts as
 * down: a deployed stage's first ACME certificate can take that long.
 */
export const defaultDeps: ComposeDeps = {
	docker: dockerCompose,
	revision: gitRevision,
	sql: pgClient,
	buckets: bucketClient,
	logins: ensurePostgresLogin,
	migrate: migrateDatabases,
	seed: seedDatabases,
	probe: httpsProbe,
	fetch: edgeFetch,
	healthAttempts: 90,
	healthIntervalMs: 2_000,
	env: process.env,
	lookup: systemLookup,
	server: sshAccess,
};

// ============================================================================
// validate
// ============================================================================

/**
 * The stack the stage would run, and — for a tag — the registry's word that
 * every image it names exists. Nothing is written: a missing image stops the
 * run here, before a file, a secret or a container is touched.
 */
export async function validateCompose(
	ctx: ComposeContext,
	deps: ComposeDeps,
	options: ComposeRunOptions = {},
): Promise<ComposeRun> {
	const { workspace, stage, identity, tag } = ctx;
	const root = workspace.root;
	const mode = options.mode ?? (ctx.tagGiven ? 'pull' : 'build');
	const push = options.push === true;
	const check = options.check === true;
	if (push && mode !== 'build') throw new ComposePushNeedsBuild();
	if (check) assertCheckable(workspace, stage, mode);
	if (options.pin && mode !== 'pull') throw new ComposePinNeedsPull();

	// An image pushed or pulled with no registry is a Docker Hub name, which
	// is somebody else's. Refused before anything is discovered, built or
	// asked of a registry.
	const registry = workspace.deploy?.registry;
	if (!registry && (push || mode === 'pull')) {
		throw new RegistryRequired(
			push ? 'push' : 'pull',
			imageRef(
				identity,
				ctx.apps[0] ?? workspace.name,
				undefined,
				stageTag(tag, stage),
			),
		);
	}

	const background: Record<string, string[]> = {};
	const subscribers: Record<string, BoundSubscriber[]> = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: root,
		background,
		subscribers,
		providers: stageProviders(workspace, stage),
	});

	const { secrets, generated } = await stageSecrets(ctx, manifest);

	// What each app ran before this release, and the SNS subscriptions the
	// stage's providers made: a push changes no stage, so it reads neither.
	// A check changes no stage either.
	const recorded = push || check ? undefined : await ctx.state.read(stage);

	// Where and with what the images are built — only asked when they are.
	const layout = mode === 'build' ? imageLayout(workspace) : undefined;

	const input: StackInput = {
		workspace,
		manifest,
		background,
		subscribers,
		stage,
		identity,
		images: {
			mode,
			tag,
			...(registry ? { registry } : {}),
		},
		secrets,
		...(stage === workspace.stages.local
			? {
					localCredentials: (await loadLocalCredentials(workspace)).credentials,
				}
			: {}),
		allowDevServices: ctx.allowDevServices,
		ports: edgePorts(deps.env),
		...(layout ? { layout } : {}),
		...(check ? { startupCheck: true } : {}),
		// A checked image is started, so it reads the stage's env files.
		...(push && !check ? { buildOnly: true } : {}),
		// A site pre-rendered against the stage fetches its data afresh on
		// every run: this one's moment is part of its build's cache key.
		...(mode === 'build' ? { prerenderRun: new Date().toISOString() } : {}),
	};
	const recordedArns = recordedPushSubscriptions(recorded?.resources);

	// A topic the stage set to SNS by hand is subscribed by this deploy, in
	// `provision` — so until then the stack is composed to learn where SNS
	// pushes, and composed again with the ARNs once they are recorded.
	const planned =
		push || check
			? undefined
			: composeStack({ ...input, recordingSubscriptions: true });
	const pushes = planned ? topicPushes(planned, manifest) : [];
	const topics =
		planned &&
		(pushes.length > 0 ||
			recordedTopicSubscriptions(recorded?.resources).length > 0)
			? { pushes, recorded: recorded?.resources }
			: undefined;
	const composed =
		topics && planned
			? planned
			: composeStack({ ...input, pushSubscriptions: recordedArns });

	// A cache is reached over the Redis wire protocol, and the client is the
	// project's own dependency: a build without it fails deep inside Docker.
	if (mode === 'build') {
		assertRedisClient(workspace, composed, manifest);
	}

	// No image embeds the stage's secrets: a backend reads them at runtime
	// from its env file. Each stage still builds and tags its own images
	// (`stageTag`), so two stages built from one commit never share a tag.
	// A pinned release runs each image at the digest its push reported.
	const pinned = (unpinned: ComposeStack) =>
		options.pin
			? withPinnedImages(unpinned, options.pin.file, options.pin.digests)
			: unpinned;
	const stack = pinned(composed);
	for (const warning of stack.warnings) ctx.logger.warn(`⚠ ${warning}`);

	// A release is all of its images or none of them. A dry run asks nothing,
	// so it can be run without a registry login.
	if (mode === 'pull' && !ctx.dryRun) {
		await assertImagesExist(deps.docker, stageTag(tag, stage), [
			...stack.apps,
			...stack.workers,
			...stack.processors,
		]);
	}

	if (stack.redis && !stack.local) ctx.secrets.mask(stack.redis.password);

	// The log UI's root login and the header every backend signs in with:
	// secrets, unless they are the local stage's fixed ones.
	if (stack.logs && (!stack.local || stack.logs.passwordFromSecrets)) {
		ctx.secrets.mask(stack.logs.password);
		ctx.secrets.mask(stack.logs.appEnv.OTEL_EXPORTER_OTLP_HEADERS);
	}

	// Where the stack runs: a deployed stage on its server's engine, over
	// SSH — never this machine's. A push builds here and runs nothing.
	// A domain's stage names its address before anything else is said of
	// its server: it is the host SSH reaches too, unless config names one.
	if (!push && !check && !stack.local) {
		requiredServerAddress(stage, workspace.domains?.[stage], secrets?.custom);
		// The edge's key for the DNS challenge — a wildcard's, or the hosts a
		// CDN answers — where the stage supplies it: refused now, not once the
		// stack is half up.
		if (stack.proxy === 'traefik' && dnsChallenged(stack)) {
			const zone = acmeDnsZone(workspace, stage);
			if (zone) acmeDnsSecrets(zone, stage, secrets?.custom);
		}
	}
	const server =
		push || check
			? undefined
			: composeServer({
					stage,
					local: stack.local,
					config: workspace.deploy?.compose?.server,
					custom: secrets?.custom,
				});

	const dir = join(root, stackDir(stage));
	const override = stackOverrideFile(root, stage);
	const overrides = existsSync(override) ? [override] : [];
	if (overrides.length > 0) {
		ctx.logger.info(
			`🧩 Merging docker-compose.${stage}.yml over the generated stack`,
		);
	}
	// What each app ran before this release: its current release, by the same
	// record the Dokploy target keeps, so a rollback reads one shape for both.
	const previous = Object.fromEntries(
		Object.entries(recorded?.state.releases ?? {}).map(
			([name, releases]): [string, DeployedImage] => {
				const { ref, tag, digest } = releases.current;
				return [
					name,
					{ ref, ...(tag ? { tag } : {}), ...(digest ? { digest } : {}) },
				];
			},
		),
	);

	return {
		mode,
		push,
		check,
		stack,
		...(topics
			? {
					topicSubscriptions: {
						...topics,
						restack: (arns) => {
							const merged = { ...recordedArns };
							for (const [worker, own] of Object.entries(arns)) {
								merged[worker] = { ...merged[worker], ...own };
							}
							return pinned(
								composeStack({ ...input, pushSubscriptions: merged }),
							);
						},
					},
				}
			: {}),
		...(server ? { server } : {}),
		dir,
		ref: {
			// A check's stack is a project of its own: started beside the stage
			// — a laptop that runs it too — it never touches the stage's.
			project: check
				? checkProject(composeProject(identity))
				: composeProject(identity),
			file: join(dir, 'docker-compose.yml'),
			...(overrides.length > 0 ? { overrides } : {}),
			cwd: root,
			...(server ? { host: dockerHost(server) } : {}),
			output: ctx.childOutput,
			...imageScanOptions(ctx),
			signal: ctx.signal,
		},
		secrets,
		generated,
		previous,
		files: [],
		images: {},
		changes: [],
	};
}

// ============================================================================
// ready
// ============================================================================

/**
 * What only a compose deploy checks before it changes anything, once the
 * stage's own keys are: the stage's own certificate is there, and every
 * public host points at the stage's server — its records written where a
 * provider holds them, then confirmed — before Caddy or Traefik ask Let's
 * Encrypt for a certificate it could not issue. A build-only run never asks.
 */
export async function readyCompose(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack } = run;

	// Read when the stack starts; one that is not there stops the run here,
	// before anything is written or started.
	if (stack.tls) {
		const { certFile, keyFile, caFile } = stack.tls;
		for (const file of [certFile, keyFile, ...(caFile ? [caFile] : [])]) {
			if (!existsSync(file)) throw new ComposeTlsFileMissing(ctx.stage, file);
		}
	}

	// The CDN's origin certificate for the hosts it answers: the one the
	// stage keeps, or a new one from the CDN — before anything is written,
	// since the stack's files carry it.
	if (stack.cdn?.certificate === 'origin' && !buildsOnly(run)) {
		const issued = await ensureOriginCertificate({
			stage: ctx.stage,
			zone: stack.cdn.zone,
			hosts: stack.cdn.hosts,
			custom: run.secrets?.custom,
			credentials: ctx.credentials,
			keep: (values) => keepStageSecrets(ctx, run, values),
			...(ctx.dryRun ? { dryRun: true } : {}),
			log: (line) => ctx.logger.info(line),
			...(deps.originIssuer ? { issuer: deps.originIssuer } : {}),
		});
		if (issued) {
			ctx.secrets.mask(issued.key);
			run.originCertificate = issued;
		}
	}

	if (stack.local) {
		await edgeHostsFree(ctx, run, deps);
		return;
	}
	// The server answers before anything is written — a DNS record included.
	// A dry run changes nothing anywhere, and connects to nothing.
	if (run.server && !ctx.dryRun && !run.push) {
		await deps.server.check(run.server);
	}
	await edgeHostsFree(ctx, run, deps);
	await logsPortOnServer(ctx, run, deps);
	const prune = await stageHostsDns(
		ctx,
		deps,
		stackHosts(stack).filter((host) => !isLocalHost(host)),
		run.secrets?.custom,
		stack.wildcard?.host,
		stack.cdn?.hosts,
	);
	if (prune) run.pruneDns = prune;
}

/**
 * No host the stack routes through the shared edge is routed there by another
 * project — asked of the edge on the stage's engine before a record, a
 * secret, an image or a container is touched, so a clash fails the deploy
 * with nothing changed. Asked again as the routes are written
 * (`writeEdgeRoutes`), for an edge that was not running yet.
 */
async function edgeHostsFree(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack, ref } = run;
	if (ctx.dryRun || run.push) return;
	if (stack.proxy !== 'traefik' || !stack.traefik) return;
	await assertEdgeHostsFree(
		deps.docker,
		edgeRef(edgeFile(run), {
			...(ref.host ? { host: ref.host } : {}),
			...(ref.output ? { output: ref.output } : {}),
		}),
		stack.project,
		stack.traefik,
	);
}

/** How many ports past the first a stage's OpenObserve is tried on. */
const LOGS_PORT_TRIES = 100;

/**
 * The loopback port the stack's OpenObserve is published on, settled against
 * what every other stack on the server publishes — before anything is
 * written, so two stages on one machine cannot both take `5080` and fail at
 * `up`.
 *
 * - A port the stage named is refused when another project holds it.
 * - Otherwise the stack keeps the port it already publishes, or takes the
 *   first from the default up that no other project holds — and the stack,
 *   its tunnel line included, is moved onto it.
 *
 * Asked of the server's engine, so not on a dry run, a push, or the local
 * stage; nor for a log UI served through the edge, which publishes nothing.
 *
 * @throws {LogsPortTaken}
 */
async function logsPortOnServer(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const logs = run.stack.logs;
	if (!logs || logs.public || run.stack.local) return;
	if (ctx.dryRun || run.push || !run.server) return;

	const engine = run.ref.host ? { host: run.ref.host } : {};
	const project = run.ref.project;
	const holder = async (port: number) => {
		const others = (await deps.docker.publishers(engine, port)).filter(
			(held) => held.project !== project,
		);
		return others[0] && (others[0].project ?? others[0].container);
	};

	if (logs.portSet) {
		const taken = await holder(logs.port);
		if (taken) throw new LogsPortTaken(ctx.stage, logs.port, taken, true);
		return;
	}

	const kept = await deps.docker.published(
		engine,
		project,
		LOGS_SERVICE,
		LOGS_PORT,
	);
	let port = kept;
	if (port === undefined) {
		let taken: string | undefined;
		for (let next = logs.port; next < logs.port + LOGS_PORT_TRIES; next++) {
			taken = await holder(next);
			if (!taken) {
				port = next;
				break;
			}
		}
		if (port === undefined) {
			throw new LogsPortTaken(ctx.stage, logs.port, taken ?? '', false);
		}
	}
	if (port !== logs.port) {
		ctx.logger.info(
			kept === undefined
				? `📜 OpenObserve: ${logs.port} is another stack's on this server, so "${ctx.stage}" publishes ${port}`
				: `📜 OpenObserve: "${ctx.stage}" keeps ${port}, the port it already publishes`,
		);
		run.stack = withLogsPort(run.stack, port);
	}
}

/** A stack whose caches are in Redis, built for an app that has no client. */
export class RedisClientMissing extends GkmError {
	constructor(readonly apps: readonly string[]) {
		super(
			`The stack keeps every cache in Redis, and ${apps.join(', ')} ` +
				`${apps.length === 1 ? 'does' : 'do'} not depend on ioredis, the client ` +
				'the generated server reaches it with. Add it to the workspace: ' +
				'pnpm add ioredis',
		);
		this.name = 'RedisClientMissing';
	}
}

/**
 * Every backend and worker image whose process reaches a cache can resolve
 * `ioredis` — listed by its app or a directory above it, the way Node and
 * the image's install find it. A process that reaches no cache registers no
 * cache driver, so it needs no client.
 */
function assertRedisClient(
	workspace: NormalizedWorkspace,
	stack: ComposeStack,
	manifest: ConstructManifest,
): void {
	if (!stack.plan.resources.some((r) => r.kind === 'cache')) return;

	const cacheKeys = Object.values(manifest)
		.filter((d) => d.kind === 'cache')
		.flatMap((d) => d.provides ?? []);
	const reachesCache = (keys: Set<string> | undefined) =>
		cacheKeys.some((key) => keys?.has(key));

	const hosts = new Set([
		...stack.apps
			.filter(
				(app) =>
					(app.kind === 'rest-api' || app.kind === 'websocket-api') &&
					reachesCache(appEnvKeys(manifest, app.name)),
			)
			.map((a) => a.name),
		...stack.workers
			.filter((worker) => reachesCache(workerEnvKeys(manifest, worker.id)))
			.map((worker) => worker.host),
	]);
	const missing = [...hosts]
		.filter((name) => {
			const app = workspace.apps[name];
			return app && !installedFrom(join(workspace.root, app.path), 'ioredis');
		})
		.sort();
	if (missing.length > 0) throw new RedisClientMissing(missing);
}

/**
 * The deploy's DNS step, for a deployed stage: its server's address — required
 * where it serves a real domain — then its own hosts written through each
 * domain's provider in `dns` where they differ, read back from it, and
 * recorded in the stage's state; hosts no provider writes resolved with the
 * system resolver. A dry run prints the plan and writes nothing, and warns
 * rather than stops. Returns the prune of the records gkm wrote for hosts the
 * stage no longer serves — which a dry run prints there and then.
 *
 * @throws {ServerAddressMissing} when the stage has a domain and no address
 * @throws {ServerAddressInvalid} for a value that is not an address
 * @throws {HostNotPointingAtServer} when a host is not the server
 */
/**
 * The records the stack's DNS step weighs against its plan: every one gkm
 * wrote for the stage's hosts, and each a provider asked for on an earlier
 * deploy and not on this one — which the plan does not have either, so it is
 * pruned once the stack answers. One a provider asked for this run is not
 * the stack's to prune; nor is any provider's, when the providers did not
 * run.
 */
export function recordedForStack<
	R extends { fqdn: string; type: string; source?: string },
>(recorded: readonly R[], providerDns: readonly string[] | undefined): R[] {
	const asked = new Set(providerDns ?? []);
	return recorded.filter(
		(record) =>
			record.source !== 'provider' ||
			(providerDns !== undefined &&
				!asked.has(dnsResourceKey(record.fqdn, record.type))),
	);
}

async function stageHostsDns(
	ctx: ComposeContext,
	deps: ComposeDeps,
	hosts: readonly string[],
	custom: Readonly<Record<string, string>> | undefined,
	wildcard: string | undefined,
	/** The hosts the stage's CDN answers, written proxied. */
	proxied: readonly string[] | undefined,
): Promise<(() => Promise<PrunedDnsRecord[]>) | undefined> {
	const { workspace, stage } = ctx;
	const server = requiredServerAddress(
		stage,
		workspace.domains?.[stage],
		custom,
	);
	if (hosts.length === 0) return;
	if (ctx.skipDns) {
		ctx.logger.info(
			'🌐 DNS skipped (--skip-dns): no record is written or checked',
		);
		return;
	}
	if (!server) {
		ctx.logger.info(
			`🌐 DNS skipped: no ${SERVER_IPV4_KEY} in '${stage}''s secrets — ${serverAddressHint(stage)}`,
		);
		return;
	}
	const log = (line: string) => ctx.logger.info(line);
	if (workspace.dns) {
		log(
			`🌐 DNS for '${stage}' → ${server.ipv4}${server.ipv6 ? ` / ${server.ipv6}` : ''}${ctx.dryRun ? ' (dry run — nothing is written)' : ''}`,
		);
	}
	try {
		const stored = await ctx.state.read(stage);
		const result = await stageDns({
			stage,
			hosts,
			server,
			dns: workspace.dns,
			recorded: recordedForStack(
				dnsResources(stored?.resources ?? {}),
				ctx.providerDns,
			),
			...(wildcard ? { wildcard } : {}),
			...(proxied?.length ? { proxied } : {}),
			credentials: ctx.credentials,
			...(ctx.profile ? { profile: ctx.profile } : {}),
			log,
			lookup: deps.lookup ?? systemLookup,
			...(ctx.dryRun ? { dryRun: true } : {}),
			...(deps.dnsProviderFor ? { providerFor: deps.dnsProviderFor } : {}),
		});
		// What it wrote, kept in the stage's state; what it deleted, forgotten.
		if (!ctx.dryRun) {
			const journal = await DeployJournal.open(ctx.state, stage, () =>
				createComposeState(stage),
			);
			const providers = new Map(
				result.plan.domains.map((d) => [d.domain, d.provider]),
			);
			await recordDnsChanges(journal, result.changes, (domain) =>
				providers.get(domain),
			);
		}
		const parts = [
			result.confirmed.length > 0
				? `${result.confirmed.length} host${result.confirmed.length === 1 ? '' : 's'} confirmed by the DNS provider`
				: '',
			result.resolved.length > 0
				? `${result.resolved.length} host${result.resolved.length === 1 ? '' : 's'} resolve${result.resolved.length === 1 ? 's' : ''} to ${server.ipv4}`
				: '',
		].filter(Boolean);
		if (parts.length > 0) log(`🌐 ${parts.join(', ')}`);
		if (ctx.dryRun) {
			await result.prune();
			return undefined;
		}
		return result.recorded.stale.length > 0 ? result.prune : undefined;
	} catch (error) {
		if (ctx.dryRun && error instanceof HostNotPointingAtServer) {
			ctx.logger.warn(`⚠ ${error.message}`);
			return undefined;
		}
		throw error;
	}
}

/**
 * The records gkm wrote for hosts the stage no longer serves, deleted once it
 * answers on its new ones — and forgotten from its state, deleted or not:
 * none is gkm's to manage any more.
 */
async function pruneStageDns(
	ctx: ComposeContext,
	run: ComposeRun,
): Promise<void> {
	if (!run.pruneDns) return;
	const pruned = await run.pruneDns();
	const journal = await DeployJournal.open(ctx.state, ctx.stage, () =>
		createComposeState(ctx.stage),
	);
	for (const { record } of pruned) await forgetDnsResource(journal, record);
	const deleted = pruned.filter((p) => p.action === 'delete').length;
	if (deleted > 0) {
		ctx.logger.info(`🌐 ${deleted} record${deleted === 1 ? '' : 's'} deleted`);
	}
}

/**
 * The stage's secrets — and, for a deployed stage, everything it generates
 * once: its seed, and each declared secret and keyring. Kept only once the
 * run goes ahead (`provision`), so a dry run, or a tag that is not there,
 * leaves the stage's secrets as it found them.
 */
async function stageSecrets(
	ctx: ComposeContext,
	manifest: ConstructManifest,
): Promise<{ secrets: StageSecrets | null; generated: string[] }> {
	const stored = await ctx.secrets.read();
	if (ctx.stage === ctx.workspace.stages.local) {
		// The local stage's logins are this machine's, generated once with
		// `gkm dev`'s — not the stage's secrets.
		return { secrets: stored, generated: [] };
	}

	const { secrets, generated } = deployedStackSecrets(
		ctx.workspace,
		ctx.stage,
		stored,
		manifest,
	);
	// Read through the store they are masked; made up here, they are not yet.
	if (secrets.seed) ctx.secrets.mask(secrets.seed);
	for (const [key, value] of Object.entries(secrets.custom ?? {})) {
		if (!isReservedStageKey(key) && key !== LOGS_EMAIL_KEY) {
			ctx.secrets.mask(value);
		}
	}
	return { secrets, generated };
}

/**
 * The stack with each app's and worker's image pinned to the digest the file
 * names: the refs it is checked, pulled and recorded by, and the image each
 * compose service runs.
 */
function withPinnedImages(
	stack: ComposeStack,
	file: string,
	digests: ImageDigests,
): ComposeStack {
	const apps = pinImages(file, digests, stack.apps);
	const workers = pinImages(file, digests, stack.workers);
	const processors = pinImages(file, digests, stack.processors);
	const services = { ...stack.compose.services };
	for (const image of [...apps, ...workers, ...processors]) {
		services[image.name] = { ...services[image.name]!, image: image.ref };
	}
	return {
		...stack,
		apps,
		workers,
		processors,
		compose: { ...stack.compose, services },
	};
}

// ============================================================================
// plan (dry run)
// ============================================================================

/**
 * A dry run: the stack's files, written so they can be read, and what a real
 * run would do — no image is built or pulled, no container touched, nothing
 * recorded and no secret kept.
 */
export async function planCompose(
	ctx: ComposeContext,
	run: ComposeRun,
): Promise<void> {
	if (run.generated.length > 0) {
		ctx.logger.info(
			`🔑 "${ctx.stage}" has no ${run.generated.join(', ')} yet; this dry run used values it did not keep.`,
		);
	}
	run.files = await writeStack(
		ctx.cwd,
		run.dir,
		run.stack,
		run.originCertificate,
	);
	printPlan(ctx, run);

	// A push migrates and seeds nothing; a release runs every seed, every
	// time, so the list is the same whatever the database holds.
	if (!run.push && run.stack.infra.includes('postgres')) {
		reportPlannedSeeds(
			(
				await plannedSeeds({ root: ctx.workspace.root, manifest: ctx.manifest })
			).map(({ target, seeds }) => ({ folder: target.seeds, seeds })),
			(line) => ctx.logger.info(line),
		);
	}

	const planned = (change: ResourceChange) => {
		run.changes.push(change);
		ctx.emit({ type: 'resource.planned', ...change });
	};
	for (const service of run.push ? [] : run.stack.infra) {
		planned({
			key: `service:${service}`,
			resourceType: 'service',
			action: 'ensure',
		});
	}
	for (const app of run.stack.apps) {
		planned({
			key: `image:${app.name}`,
			resourceType: 'image',
			action: run.mode === 'build' ? 'build' : 'reuse',
			id: app.ref,
		});
		if (run.push) continue;
		planned({
			key: `service:${app.name}`,
			resourceType: 'service',
			action: run.previous[app.name] ? 'reuse' : 'create',
		});
	}
	for (const worker of [...run.stack.workers, ...run.stack.processors]) {
		planned({
			key: `image:${worker.name}`,
			resourceType: 'image',
			action: run.mode === 'build' ? 'build' : 'reuse',
			id: worker.ref,
		});
		if (run.push) continue;
		planned({
			key: `service:${worker.name}`,
			resourceType: 'service',
			action: run.previous[worker.name] ? 'reuse' : 'create',
		});
	}
	for (const push of run.topicSubscriptions?.pushes ?? []) {
		const key = subscriptionKey(push.worker, push.name);
		const id = run.topicSubscriptions?.recorded?.[key]?.id;
		planned({
			key,
			resourceType: SUBSCRIPTION_TYPE,
			action: id ? 'reuse' : 'create',
			...(id ? { id } : {}),
		});
	}
	if (!run.push) {
		planned({
			key:
				run.stack.proxy === 'caddy'
					? 'service:caddy'
					: `service:${EDGE_PROJECT}/${EDGE_SERVICE}`,
			resourceType: 'service',
			action: 'ensure',
		});
	}
}

/**
 * Keys written into the stage's secrets now, on top of what the store holds
 * — not at the end of the run, so a value the CDN hands over once is kept
 * the moment it exists — and into the run's copy, so a later write of it
 * keeps them too.
 */
async function keepStageSecrets(
	ctx: ComposeContext,
	run: ComposeRun,
	values: Record<string, string>,
): Promise<void> {
	const stored = (await ctx.secrets.read()) ?? run.secrets;
	if (!stored) throw new StageSecretsMissingForKeep(ctx.stage);
	await ctx.secrets.write({
		...stored,
		updatedAt: new Date().toISOString(),
		custom: { ...stored.custom, ...values },
	});
	if (run.secrets) {
		run.secrets = {
			...run.secrets,
			custom: { ...run.secrets.custom, ...values },
		};
	}
}

/** A deployed stage with no secrets to keep a value in. */
export class StageSecretsMissingForKeep extends GkmError {
	constructor(readonly stage: string) {
		super(
			`'${stage}' has no secrets yet to keep its CDN's origin certificate in. ` +
				`Set them up first: gkm secrets:init --stage ${stage}.`,
		);
		this.name = 'StageSecretsMissingForKeep';
	}
}

/**
 * Whether the shared edge gets any of the stack's certificates over the DNS
 * challenge: a wildcard site's, or the hosts a CDN answers.
 */
function dnsChallenged(stack: ComposeStack): boolean {
	return stack.wildcard?.tls === 'dns' || stack.cdn?.certificate === 'dns';
}

/**
 * The shared edge's key for the stage's wildcard certificate, through the
 * DNS provider holding the stage's domain — before the stack's routes ask
 * for the certificate. Route 53's is issued through IAM, allowed the DNS
 * challenge's record and nothing else; every other provider's is the
 * stage's own secrets, written into the edge.
 */
async function edgeAcmeKey(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { workspace, stage } = ctx;
	const zone = acmeDnsZone(workspace, stage);
	if (!zone) return;
	const edge = edgeRef(edgeFile(run), {
		...(run.ref.host ? { host: run.ref.host } : {}),
		...(run.ref.output ? { output: run.ref.output } : {}),
	});
	const log = (line: string) => ctx.logger.info(line);

	if (zone.provider !== 'route53') {
		await ensureEdgeDnsSecrets(deps.docker, {
			edge,
			zone,
			stage,
			custom: run.secrets?.custom,
			...(ctx.dryRun ? { dryRun: true } : {}),
			log,
		});
		return;
	}

	const { domain } = zone;
	const route53 = zone.config as Route53DnsConfig;
	// The edge is the server's: its key is named for the server, whichever
	// stage on it asked first.
	const server =
		requiredServerAddress(stage, domain, run.secrets?.custom)?.ipv4 ??
		run.server?.host ??
		'local';
	// `--profile` picks the account over the entry's own profile.
	const clients = await (deps.acmeClients ?? defaultAcmeClients)(
		ctx.profile ? { ...route53, profile: ctx.profile } : route53,
	);
	await ensureEdgeAcmeKey(deps.docker, {
		clients,
		edge,
		server,
		project: run.stack.project,
		domain,
		zone: zone.zone,
		...(route53.hostedZoneId ? { hostedZoneId: route53.hostedZoneId } : {}),
		...(ctx.dryRun ? { dryRun: true } : {}),
		log,
	});
}

/** IAM and Route 53 through the AWS SDK's own chain, or the entry's profile. */
async function defaultAcmeClients(
	config: Route53DnsConfig,
): Promise<AcmeDnsClients> {
	const [{ IAMClient }, { Route53Client }, { fromIni }] = await Promise.all([
		import('@aws-sdk/client-iam'),
		import('@aws-sdk/client-route-53'),
		import('@aws-sdk/credential-providers'),
	]);
	const options = {
		region: config.region ?? 'us-east-1',
		...(config.profile
			? { credentials: fromIni({ profile: config.profile }) }
			: {}),
	};
	return { iam: new IAMClient(options), route53: new Route53Client(options) };
}

// ============================================================================
// provision
// ============================================================================

/**
 * What the apps run on: the stage's generated secrets kept, the stack's files
 * written, its infrastructure started, and its databases, roles, grants and
 * migrations applied.
 */
export async function provisionCompose(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { ref } = run;
	// A push provisions nothing; its files are written where it builds.
	if (run.push) return;

	if (run.generated.length > 0 && run.secrets) {
		await ctx.secrets.write(run.secrets);
		ctx.logger.info(
			`🔑 Generated for "${ctx.stage}" (${ctx.secrets.store}): ${run.generated.join(', ')}`,
		);
	}

	// Nothing but the stack's own proxy may hold the edge's ports — checked
	// before a file is written or a container started. The stack's own Caddy,
	// from before a switch to the shared edge, is moved below instead.
	const ports = edgePorts(deps.env);
	const ownCaddy = await assertEdgePorts(deps.docker, {
		project: run.stack.project,
		proxy: run.stack.proxy,
		ports,
		engine: ref,
	});

	if (run.topicSubscriptions) {
		await subscribeTopics(ctx, run, deps);
	}

	const { stack } = run;
	run.files = await writeStack(ctx.cwd, run.dir, stack, run.originCertificate);
	printPlan(ctx, run);

	// The shared edge, and the network the stack's public services join —
	// before any of them, MinIO among them, is started.
	if (stack.proxy === 'traefik') {
		// Switched from its own Caddy: that Caddy goes as late as it can, just
		// before the edge takes its ports, so the stage is offline only while
		// the edge starts and the stack registers with it.
		if (ownCaddy) {
			ctx.logger.warn(
				`\n↪ Moving ${stack.project} from its own Caddy to the shared edge: ` +
					`removing ${ownCaddy.container}. Its hosts are offline until the ` +
					`edge is up and the stack is registered with it.`,
			);
			await deps.docker.remove(ref, stack.project, 'caddy');
		}
		ctx.logger.info(`\n🌐 Starting the shared edge (${EDGE_PROJECT})…`);
		run.files.push(
			...(await ensureEdge(deps.docker, {
				file: edgeFile(run),
				ports,
				...(ref.host ? { host: ref.host } : {}),
				logging: {
					driver: LOG_ROTATION.driver,
					options: { ...LOG_ROTATION.options },
				},
				...(ref.output ? { output: ref.output } : {}),
				...(ref.signal ? { signal: ref.signal } : {}),
			})),
		);
		applied(ctx, run, {
			key: `service:${EDGE_PROJECT}/${EDGE_SERVICE}`,
			resourceType: 'service',
			action: 'ensure',
			id: `${EDGE_PROJECT}/${EDGE_SERVICE}`,
			via: 'found',
		});
		if (dnsChallenged(stack)) await edgeAcmeKey(ctx, run, deps);
	}

	await buildInfrastructureImages(run, deps, [
		POSTGRES_SERVICE,
		BACKUPS_SERVICE,
	]);

	if (stack.infra.length > 0) {
		ctx.logger.info(`\n🗄️  Starting ${stack.infra.join(', ')}…`);
		await deps.docker.up(ref, stack.infra);
		for (const service of stack.infra) {
			applied(ctx, run, {
				key: `service:${service}`,
				resourceType: 'service',
				action: 'ensure',
				id: `${stack.project}/${service}`,
				via: Object.keys(run.previous).length > 0 ? 'recorded' : 'created',
			});
		}
	}

	// The buckets before the seeds: a seed that uploads one object writes it
	// to a bucket that has to exist.
	if (stack.storage && stack.infra.includes('minio')) {
		await prepareBuckets(ctx, run, deps);
	}
	if (stack.infra.includes('postgres')) {
		await prepareDatabases(ctx, run, deps);
	}
}

/**
 * Subscribe each topic subscriber SNS pushes to — for a topic the stage set
 * to SNS by hand — record the ARNs, and compose the stack again with them,
 * before a file is written.
 */
async function subscribeTopics(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { pushes, recorded, restack } = run.topicSubscriptions!;
	if (pushes.length > 0) {
		ctx.logger.info("\n📮 SNS subscriptions for the stage's own topics");
	}
	const arns = await ensureTopicSubscriptions({
		pushes,
		recorded,
		secrets: run.secrets?.custom ?? {},
		stage: ctx.stage,
		env: deps.env,
		...(ctx.profile ? { profile: ctx.profile } : {}),
		record: async (resource) => {
			await ctx.state.putResource(ctx.stage, resource);
			applied(ctx, run, {
				key: resource.key,
				resourceType: SUBSCRIPTION_TYPE,
				action: 'ensure',
				id: resource.id!,
				via:
					recorded?.[resource.key]?.id === resource.id ? 'recorded' : 'created',
			});
		},
		forget: async (key) => {
			await ctx.state.deleteResource(ctx.stage, key);
		},
		log: (line) => ctx.logger.info(line),
	});
	run.stack = restack(arns);
}

/**
 * Create each bucket the stack's MinIO serves, and the open paths of each
 * one a file server fronts — from this machine, on MinIO's loopback port,
 * the way `gkm dev` creates them.
 */
async function prepareBuckets(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const storage = run.stack.storage!;
	if (storage.buckets.length === 0) return;

	const tunnel = await reach(run, deps, 'minio', LOOPBACK_SERVICES.minio);
	let done: Awaited<ReturnType<typeof applyBuckets>>;
	try {
		const client = deps.buckets(tunnel.port, storage);
		done = [
			...(await applyBuckets(client, storage.buckets)),
			...(await applyPolicies(client, storage.policies)),
			...(await applyLifecycles(client, storage.lifecycles)),
			// Each watched bucket's events to the worker MinIO was started
			// pointing at — and none from a bucket no longer watched.
			...(await applyNotifications(
				client,
				storage.objects,
				new Set(storage.webhooks.map((hook) => hook.bucket)),
			)),
		];
	} finally {
		await tunnel.close();
	}
	const created = done.filter((entry) => entry.created).length;
	ctx.logger.info(
		`🪣  Buckets: ${storage.buckets.join(', ')}${created ? ` (${created} change(s))` : ''}`,
	);
}

/**
 * Create what the plan names in the stack's Postgres, migrate it, then run
 * its seeds — every one, every time, as each construct's owner.
 *
 * Every service the stack publishes on its loopback is reached, not only
 * Postgres: a seed runs project code, and project code that uploads a file
 * reaches the stack's MinIO as well.
 */
async function prepareDatabases(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	await reachLoopback(run, deps, (ports) =>
		applyStageDatabases(ctx, run, deps, ports),
	);
}

/**
 * Every service the stack publishes on its loopback, reached from this
 * machine for as long as `body` runs — each by its port key.
 */
async function reachLoopback(
	run: ComposeRun,
	deps: ComposeDeps,
	body: (ports: Record<string, number>) => Promise<void>,
): Promise<void> {
	const tunnels: { port: number; close: () => Promise<void> }[] = [];
	try {
		const ports: Record<string, number> = {};
		for (const [service, inside] of Object.entries(LOOPBACK_SERVICES)) {
			if (!run.stack.infra.includes(service)) continue;
			const tunnel = await reach(run, deps, service, inside);
			tunnels.push(tunnel);
			ports[primaryPortKey(service)] = tunnel.port;
		}
		await body(ports);
	} finally {
		await Promise.all(tunnels.map((tunnel) => tunnel.close()));
	}
}

/**
 * A port a stack's service publishes on its engine's loopback, reachable
 * from this machine: the published port itself on the local stage, and on a
 * server an SSH tunnel to it over the deploy's own login — so Postgres and
 * MinIO are never published beyond the server's loopback.
 *
 * Migrations and seeds run here, in this process, with the project's own
 * Kysely — the way `gkm migrate` runs them — through that port. No image
 * needs to carry them, and nothing is run on the server but the stack.
 */
async function reach(
	run: ComposeRun,
	deps: ComposeDeps,
	service: string,
	inside: number,
): Promise<{ port: number; close: () => Promise<void> }> {
	const published = await deps.docker.port(run.ref, service, inside);
	if (!run.server) return { port: published, close: async () => {} };
	return deps.server.tunnel(run.server, published);
}

async function applyStageDatabases(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	/** Each loopback service's port on this machine, by port key. */
	ports: Record<string, number>,
	/**
	 * Run the stage's seeds after its migrations. A check does not: its
	 * database is thrown away, and a seed may reach the stage's own services.
	 */
	seeds = true,
): Promise<void> {
	const { stack } = run;
	const workspace: NormalizedWorkspace = ctx.workspace;
	const port = ports[primaryPortKey('postgres')]!;

	// A stack an older gkm started made its superuser under the old fixed
	// name, with the password this stage derives; it is moved to the
	// superuser named now — the local stage's from the old fixed login too.
	const superuser = stack.credential.containers.postgres;
	const login = await deps.logins({
		port,
		login: superuser,
		legacy: [
			{ user: LEGACY_LOCAL_LOGIN.user, password: superuser.password },
			...(stack.local ? [LEGACY_LOCAL_LOGIN] : []),
		],
	});
	if (login.notice) ctx.logger.info(login.notice);

	const statements = [
		...postgresStatements(stack.plan, workspace.name, stack.credential.seed),
		// The backups service's own login: it reads, and writes nothing.
		...(stack.backups ? backupsRoleStatements(stack.backups) : []),
	];
	if (statements.length > 0) {
		// Said after, from what was applied: every statement checks first, so
		// on a stack that already has them nothing is created, and saying
		// "creating" there is wrong. Re-granted grants are not news either.
		const applied = await applyPostgres(
			deps.sql(port, login.login),
			statements,
		);
		const created = applied.filter((entry) => entry.created);
		ctx.logger.info(
			created.length > 0
				? `🗄️  Created ${created.map((entry) => entry.describe).join(', ')}`
				: '🗄️  Databases and roles already in place',
		);
	}

	// Migrations run here, with the project's own Kysely, the way `gkm
	// migrate` runs them — so the constructs themselves are needed, which
	// only an in-process discovery hands back.
	const sources: Record<string, ConstructSource> = {};
	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
		sources,
		providers: stageProviders(workspace, ctx.stage),
	});

	const resolved = envFor(stack.plan, {
		...stack.resolution,
		ports,
		credentials: {
			...stack.resolution.credentials,
			postgres: login.login,
		},
	});
	const env = stageEnv(
		run.secrets ? toEmbeddableSecrets(run.secrets) : {},
		resolved,
		{ explicit: stack.local ? undefined : run.secrets?.custom },
	);
	const options = { root: workspace.root, manifest, sources, env };
	const { migrations, seeds: seeded } = seeds
		? await migrateAndSeed(
				{ ...options, stage: ctx.stage, backends: backendsOf(workspace) },
				{
					migrate: deps.migrate,
					seed: async (input) => {
						try {
							return await deps.seed(input);
						} catch (error) {
							if (error instanceof SeedFailed) {
								throw new DeploySeedsFailed(
									ctx.stage,
									error.construct,
									error.seed,
									error,
								);
							}
							throw error;
						}
					},
				},
			)
		: { migrations: await deps.migrate(options), seeds: [] };

	reportDatabaseRuns(
		migrations.map(({ target, applied }) => ({
			construct: target.id,
			folder: target.migrations,
			applied,
		})),
		seeded.map(({ target, seeded }) => ({
			construct: target.id,
			folder: target.seeds,
			seeded,
		})),
		(line) => ctx.logger.info(line),
		(event) => ctx.emit(event),
	);
}

// ============================================================================
// build
// ============================================================================

/**
 * Each app's image: built from this checkout — inside Docker, every one of
 * them, from a pruned slice of the build root — or pulled at the tag. Nothing
 * live changes.
 */
export async function buildCompose(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack, ref } = run;
	const images = [...stack.apps, ...stack.workers, ...stack.processors];
	const apps = images.map((image) => image.app);

	// Nothing was provisioned, so nothing has written the files it builds from.
	if (buildsOnly(run)) {
		run.files = await writeStack(
			ctx.cwd,
			run.dir,
			stack,
			run.originCertificate,
		);
		printPlan(ctx, run);
	}

	// A site built against its stage: pushed or checked, against the one
	// already running, which has to answer before anything is built;
	// deployed, once `release` has its APIs up.
	const prerendered = prerenderedHere(run);
	if (buildsOnly(run)) await stageAnswers(ctx, run, deps, prerendered);
	const held = new Set(
		buildsOnly(run) ? [] : prerendered.map(({ app }) => app),
	);
	const now = images.filter((image) => !held.has(image.app));

	if (run.mode === 'build') {
		ctx.logger.info('\n🐳 Building images…');
		await buildStackImages(
			run,
			deps,
			now.map((image) => image.app),
		);
	} else {
		ctx.logger.info(`\n🐳 Pulling ${stageTag(ctx.tag, ctx.stage)}…`);
		await deps.docker.pull(ref, apps);
	}

	// Started before anything is pushed: the digest checked is the digest
	// pushed, and an image that cannot start is never pushed.
	if (run.check) await startupCheck(ctx, run, deps);

	if (run.push) ctx.logger.info('\n📤 Pushing images…');

	await recordBuilt(ctx, run, deps, now);
}

function buildStackImages(
	run: ComposeRun,
	deps: ComposeDeps,
	services: readonly string[],
): Promise<void> {
	const builds = services.flatMap((service) => {
		const build = run.stack.builds[service];
		return build ? [[service, build] as const] : [];
	});
	return builds.length
		? deps.docker.build(run.ref, Object.fromEntries(builds))
		: Promise.resolve();
}

/** Infrastructure images are prepared once, before the first stack startup. */
async function buildInfrastructureImages(
	run: ComposeRun,
	deps: ComposeDeps,
	services: readonly string[],
): Promise<void> {
	try {
		await buildStackImages(run, deps, services);
	} catch (error) {
		if (run.ref.signal?.aborted) throw error;
		throw new ComposePreStartBuildFailed(error);
	}
}

/**
 * Whether the run only builds — to push, or to check — so nothing is
 * provisioned, released or recorded, and no stage's server is reached.
 */
function buildsOnly(run: ComposeRun): boolean {
	return run.push || run.check;
}

/**
 * Each image's tag as it resolved — the registry's digest for a pushed or
 * pulled image, or, for one built here and never pushed, its content id —
 * in the run, and said.
 */
async function recordBuilt(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	images: readonly { app: string; ref: string; tag: string }[],
): Promise<void> {
	const { ref } = run;
	for (const image of images) {
		const digest = run.push
			? await deps.docker.push(ref, image.ref)
			: await deps.docker.digest(ref, image.ref);
		if (run.push) {
			ctx.logger.info(`   ${image.app.padEnd(12)} ${image.ref}@${digest}`);
		}
		run.images[image.app] = {
			ref: image.ref,
			tag: image.tag,
			...(digest ? { digest } : {}),
		};
		ctx.emit({
			type: 'artifact.built',
			app: image.app,
			imageRef: image.ref,
			...(digest ? { digest } : {}),
		});
		run.changes.push({
			key: `image:${image.app}`,
			resourceType: 'image',
			action: run.mode === 'build' ? 'build' : 'reuse',
			id: digest ?? image.ref,
		});
	}
}

// ============================================================================
// release
// ============================================================================

/**
 * The whole stack up — anything it no longer defines removed — and each
 * app's image recorded in the stage's state.
 */
export async function releaseCompose(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack, ref } = run;
	// A push starts nothing and records nothing: a stage runs what it pulls.
	if (run.push) return;

	// Registered with the shared edge before anything waits on health, so one
	// app that never turns healthy leaves the others routed: a route to an
	// app not up yet answers 502, which says more than no route at all. It is
	// also what lets an app whose own health check goes through the edge — a
	// site whose `/` calls its API at the API's public host — turn healthy.
	// A stack on its own Caddy leaves nothing behind there from a run on the
	// edge — the server's, or this machine's for a local stage that ran
	// behind it before (its directory still has the edge's file).
	const edge = edgeRef(edgeFile(run), {
		...(ref.host ? { host: ref.host } : {}),
		...(ref.output ? { output: ref.output } : {}),
	});
	if (stack.proxy === 'traefik' && stack.traefik) {
		const written = await writeEdgeRoutes(
			deps.docker,
			edge,
			stack.project,
			stack.traefik,
			await edgeCertificate(run.dir, stack),
			run.originCertificate,
		);
		ctx.logger.info(
			`🌐 Registered ${stack.routes.length} route(s) with ${EDGE_PROJECT}: ${written.at(-1)}`,
		);
	} else if (!stack.local || existsSync(edgeFile(run))) {
		await removeEdgeRoutes(deps.docker, edge, stack.project);
	}

	const prerendered = prerenderedHere(run);
	if (prerendered.length > 0) {
		await buildAgainstStage(ctx, run, deps, prerendered);
	}

	ctx.logger.info('\n🚀 Starting the stack…');
	// Caddy starts once its apps have, not once they are healthy, so its
	// routes are served whatever their health. `up --wait` still fails when
	// one never turns healthy: which ones is asked of Docker, and said once
	// the rest of the stack is released — never instead of releasing it.
	const down = await deps.docker.up(ref).then(
		() => [],
		(error: unknown) => unhealthyAfterUp(ctx, run, deps, error),
	);
	const isDown = new Set(down.map(({ app }) => app));

	await recordImages(ctx, run);

	for (const app of stack.apps) {
		if (isDown.has(app.name)) continue;
		const image = run.images[app.name];
		applied(ctx, run, {
			key: `service:${app.name}`,
			resourceType: 'service',
			action: 'ensure',
			id: `${stack.project}/${app.name}`,
			via: run.previous[app.name] ? 'recorded' : 'created',
		});
		ctx.emit({
			type: 'app.deployed',
			app: app.name,
			applicationId: `${stack.project}/${app.name}`,
			imageRef: image?.ref ?? app.ref,
			url: app.url,
		});
	}

	// A worker has no URL, so no `app.deployed`: its service, applied, is it —
	// nor has a processor unit, which answers on its file server's.
	for (const worker of [...stack.workers, ...stack.processors]) {
		if (isDown.has(worker.name)) continue;
		applied(ctx, run, {
			key: `service:${worker.name}`,
			resourceType: 'service',
			action: 'ensure',
			id: `${stack.project}/${worker.name}`,
			via: run.previous[worker.name] ? 'recorded' : 'created',
		});
	}

	ctx.logger.info(`\n✅ ${stack.project} is running:`);
	for (const app of stack.apps) {
		if (isDown.has(app.name)) continue;
		ctx.logger.info(
			`   ${app.name.padEnd(12)} ${app.url}${
				app.auth
					? `  🔒 user: ${app.auth.user}, password: gkm secrets:show --stage ${ctx.stage} --reveal → ${app.auth.key}`
					: ''
			}`,
		);
	}
	if (stack.mailInbox) {
		ctx.logger.info(`   ${'mail'.padEnd(12)} ${stack.mailInbox.url}  (inbox)`);
	}
	for (const worker of stack.workers) {
		if (isDown.has(worker.name)) continue;
		ctx.logger.info(`   ${worker.name.padEnd(12)} worker ${worker.id}`);
	}
	for (const unit of stack.processors) {
		if (isDown.has(unit.name)) continue;
		ctx.logger.info(`   ${unit.name.padEnd(12)} processors of ${unit.id}`);
	}
	if (stack.authority) {
		ctx.logger.info(
			`\n🔐 Certificates are from gkm's local CA ("gkm trust" trusts it here): NODE_EXTRA_CA_CERTS=${stack.authority.certFile}`,
		);
	} else if (stack.local && stack.tls) {
		ctx.logger.info(
			stack.tls.caFile
				? `\n🔐 Certificates are the stage's own (deploy.compose.tls), from the CA in ${stack.tls.caFile}: NODE_EXTRA_CA_CERTS=${stack.tls.caFile}`
				: `\n🔐 Certificates are the stage's own (deploy.compose.tls): ${stack.tls.certFile}. Set its caFile to the root it chains to, so gkm and the stack's containers trust it.`,
		);
	}

	if (down.length > 0) {
		throw new ComposeAppsUnhealthy(stack.project, down, stack.proxy, 'docker');
	}
}

/**
 * After `up --wait` failed: each app's and worker's service that is not
 * healthy once its health settles — waited on while it is still starting,
 * as `--wait` stops at the first that is not. None means the failure was not
 * health's, and it is thrown as it was.
 */
async function unhealthyAfterUp(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	error: unknown,
	/** Services not started, so not asked. */
	except: ReadonlySet<string> = new Set(),
): Promise<{ app: string; url: string; last: string }[]> {
	const services = imageServices(run.stack).filter(
		(service) => !except.has(service),
	);
	const down = await notHealthy(ctx, run, deps, services);
	if (down.length === 0) throw error;

	ctx.logger.warn(
		`\n⚠️  ${down.map(({ app }) => app).join(', ')} did not turn healthy; the rest of the stack is released and routed.`,
	);
	return down;
}

/** Every service of the stack that runs one of its images: apps, workers, processors. */
function imageServices(stack: ComposeStack): string[] {
	return [
		...stack.apps.flatMap(replicaNames),
		...stack.workers.map((worker) => worker.name),
		...stack.processors.map((unit) => unit.name),
	];
}

/**
 * Each of `services` that is not healthy once its health settles — waited on
 * while it is still starting, as `--wait` stops at the first that is not.
 */
async function notHealthy(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	services: readonly string[],
): Promise<{ app: string; url: string; last: string }[]> {
	const settled = await Promise.all(
		services.map(async (service) => {
			let last: string | undefined;
			for (let attempt = 1; attempt <= deps.healthAttempts; attempt++) {
				ctx.signal.throwIfAborted();
				last = await deps.docker
					.health(run.ref, service)
					.catch(() => undefined);
				if (last !== 'starting') break;
				if (attempt < deps.healthAttempts) {
					await new Promise((resolve) =>
						setTimeout(resolve, deps.healthIntervalMs),
					);
				}
			}
			return { app: service, url: `docker:${service}`, last };
		}),
	);
	return settled
		.filter(({ last }) => last !== 'healthy')
		.map(({ app, url, last }) => ({ app, url, last: last ?? 'not running' }));
}

/**
 * The startup check (`--check`, see `startupCheck.ts`): every image built
 * here started on this machine, as its own compose project, with the stage's
 * secrets and the stack's backing services — migrated, not seeded — and
 * each one healthy by its own check. One that is not fails the run, named,
 * with its last log lines. The project is removed, volumes and all, however
 * it ends.
 */
async function startupCheck(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack, ref } = run;
	const services = imageServices(stack);
	ctx.logger.info(
		`\n🩺 Starting ${services.length} image(s) with ${ctx.stage}'s secrets, before anything is pushed…`,
	);
	try {
		// The stack's public services join the shared edge's network, which a
		// CI runner does not have. Nothing routes to them on it.
		for (const network of Object.values(stack.compose.networks ?? {})) {
			if (network.external) {
				await deps.docker.ensureNetwork(ref, network.name);
			}
		}
		await buildInfrastructureImages(run, deps, [POSTGRES_SERVICE]);
		if (stack.infra.length > 0) {
			ctx.logger.info(`🗄️  Starting ${stack.infra.join(', ')}…`);
			await deps.docker.up(ref, stack.infra);
		}
		if (stack.storage && stack.infra.includes('minio')) {
			await prepareBuckets(ctx, run, deps);
		}
		if (stack.infra.includes('postgres')) {
			await reachLoopback(run, deps, (ports) =>
				applyStageDatabases(ctx, run, deps, ports, false),
			);
		}

		const down = await deps.docker.up(ref, services).then(
			() => [],
			async (error: unknown) => {
				const found = await notHealthy(ctx, run, deps, services);
				if (found.length === 0) throw error;
				return found;
			},
		);
		if (down.length > 0) {
			const failed = await Promise.all(
				down.map(async ({ app, last }) => ({
					app,
					last,
					logs: await deps.docker
						.logs(ref, app, CHECK_LOG_LINES)
						.catch(() => ''),
				})),
			);
			throw new StartupCheckFailed(ctx.stage, failed);
		}
	} finally {
		await deps.docker.down(ref, { volumes: true }).catch((error: unknown) => {
			ctx.logger.warn(
				`⚠️  Could not remove the check's stack (${ref.project}): ${error instanceof Error ? error.message : String(error)}. Remove it with \`docker compose -p ${ref.project} down --volumes\`.`,
			);
		});
	}
	ctx.logger.info(
		`✅ Every image started with ${ctx.stage}'s secrets and passed its health check.`,
	);
}

/**
 * Where a check through the edge connects: this machine for the local stage,
 * a deployed stage's server on its published port — or, for a push, which
 * has no server, wherever the host resolves.
 */
function edgeTarget(
	run: ComposeRun,
	deps: ComposeDeps,
): { connectTo: string; connectPort?: number } | undefined {
	if (run.stack.local) return { connectTo: '127.0.0.1' };
	if (run.server) {
		return {
			connectTo: run.server.host,
			connectPort: edgePorts(deps.env).https,
		};
	}
	return undefined;
}

/**
 * The sites this run builds against their stage's running APIs
 * (`prerender: 'stage'`). None for a run that pulls: a pulled image was built
 * against the stage when it was pushed.
 */
function prerenderedHere(run: ComposeRun): StackApp[] {
	if (run.mode !== 'build') return [];
	return run.stack.apps.filter((app) => app.prerender && app.build);
}

/**
 * A site that pre-renders against its stage, built once its APIs answer:
 * every service of the stack started but those sites — `up --wait`, so each
 * is healthy by its own check — then each API the site depends on asked
 * through the edge, as a browser reaches it, and only then the site built.
 * The full `up` that follows starts it.
 */
async function buildAgainstStage(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	sites: readonly StackApp[],
): Promise<void> {
	const { stack, ref } = run;
	const held = new Set(sites.flatMap(replicaNames));
	const services = Object.keys(stack.compose.services).filter(
		(service) => !held.has(service),
	);

	ctx.logger.info(
		`\n🚀 Starting the stack, but ${listNames(sites)}, built once its APIs answer…`,
	);
	const down = await deps.docker.up(ref, services).then(
		() => [],
		(error: unknown) => unhealthyAfterUp(ctx, run, deps, error, held),
	);
	for (const site of sites) {
		const against = new Set(site.prerender?.against);
		const blocking = down.filter(({ app }) => against.has(app));
		if (blocking.length > 0) {
			throw new SitePrerenderApisDown(site.name, blocking, 'docker');
		}
	}

	await stageAnswers(ctx, run, deps, sites);

	ctx.logger.info(
		`\n🐳 Building ${listNames(sites)} against the stage's APIs…`,
	);
	await buildStackImages(
		run,
		deps,
		sites.map((site) => site.app),
	);
	await recordBuilt(ctx, run, deps, sites);
}

/** `web` — or `docs and web`. */
function listNames(apps: readonly { name: string }[]): string {
	const names = apps.map(({ name }) => name);
	return names.length > 1
		? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
		: (names[0] ?? '');
}

/**
 * Each API a site pre-rendered against its stage depends on, asked through
 * the edge as `verify` asks it — the address the site's build fetches from.
 * Any that does not answer fails the run before the site is built: a build
 * that cannot reach them bakes in pages without their data.
 */
async function stageAnswers(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	sites: readonly StackApp[],
): Promise<void> {
	const { stack } = run;
	const names = new Set(sites.flatMap((site) => site.prerender?.against ?? []));
	const apps = stack.apps.filter((app) => names.has(app.name));
	if (apps.length === 0) return;

	ctx.logger.info(
		`\n🩺 Checking the APIs ${listNames(sites)} ${sites.length > 1 ? 'pre-render' : 'pre-renders'} from…`,
	);
	const ca = await verifyAuthority(stack);
	const edge = edgeTarget(run, deps);
	const results = await Promise.all(
		apps.map((app) =>
			// A wildcard site has no one host: its container says, where it runs.
			app.id === stack.wildcard?.site && !buildsOnly(run)
				? checkContainer(ctx, run, deps, app.name)
				: checkApp(ctx, app, deps, { ca, edge }),
		),
	);
	const down = new Map(
		results.filter((r) => !r.healthy).map((r) => [r.app, r] as const),
	);
	for (const site of sites) {
		const blocking = (site.prerender?.against ?? []).flatMap((name) => {
			const result = down.get(name);
			return result ? [result] : [];
		});
		if (blocking.length > 0) {
			throw new SitePrerenderApisDown(
				site.name,
				blocking,
				buildsOnly(run) ? 'push' : 'edge',
			);
		}
	}
}

/**
 * Each app's image in the stage's state — the same `images` a Dokploy deploy
 * records: the ref it runs, the tag it was released under, and the digest
 * the tag resolved to.
 */
async function recordImages(
	ctx: ComposeContext,
	run: ComposeRun,
): Promise<void> {
	const journal = await DeployJournal.open(ctx.state, ctx.stage, () =>
		createComposeState(ctx.stage),
	);
	const by = currentActor();
	for (const app of [
		...run.stack.apps,
		...run.stack.workers,
		...run.stack.processors,
	]) {
		const image = run.images[app.app] ?? { ref: app.ref, tag: app.tag };
		recordRelease(journal.state, app.app, image, by);
	}
	journal.state.identity = ctx.identity.key;
	await journal.save();
}

// ============================================================================
// verify
// ============================================================================

/**
 * Each app asked through Caddy, over HTTPS, the certificate verified: an API
 * at `/health`, a site at `/`. On the local stage the edge is this machine and
 * its certificate is from gkm's local CA, so that root is the one trusted and
 * the request goes to 127.0.0.1.
 */
export async function verifyCompose(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const { stack } = run;
	if (run.push) return;
	const ca = await verifyAuthority(stack);

	ctx.logger.info(
		`\n🩺 Checking each app through ${stack.proxy === 'caddy' ? 'Caddy' : 'the shared edge'}…`,
	);
	// The local stage's edge is this machine; a deployed stage's is its
	// server. Either is asked directly, on its published port, with each host
	// as SNI and Host: what is checked is its routing and its certificate,
	// whatever DNS — or a record not yet propagated — says.
	const edge = edgeTarget(run, deps);
	// A wildcard site has no one host to ask: each tenant's is the app's to
	// answer, and an unknown one may get no certificate. Its container's own
	// health check is the answer, as a worker's is.
	const results = await Promise.all(
		stack.apps.map((app) =>
			app.id === stack.wildcard?.site
				? checkContainer(ctx, run, deps, app.name)
				: checkApp(ctx, app, deps, { ca, edge }),
		),
	);

	// A worker has no route through the edge: its own health check, as Docker
	// reports it, is the answer.
	results.push(
		...(await Promise.all(
			[...stack.workers, ...stack.processors].map((worker) =>
				checkContainer(ctx, run, deps, worker.name),
			),
		)),
	);
	if (stack.logs) {
		results.push(await checkContainer(ctx, run, deps, LOGS_SERVICE));
	}

	const down = results
		.filter((result) => !result.healthy)
		.map(({ app, url, last }) => ({ app, url, last }));
	if (down.length > 0) {
		throw new ComposeAppsUnhealthy(stack.project, down, stack.proxy);
	}
	await pruneStageDns(ctx, run);

	await confirmSubscriptions(ctx, run, deps);

	await warmSites(ctx, run, deps, { ca, edge });

	if (stack.logs) reportLogs(ctx, stack.logs, stack.local, run.server);
}

/**
 * Each server-rendered site (`next`, `tanstack`) asked for its sitemap, its
 * `/` and every page the sitemap lists, through the edge as `checkApp` asks
 * it — see `warmup.ts`. Its image was built with no API reachable, so each
 * page renders on its first request: this is that request, made before any
 * visitor's. A Next site is asked with its on-demand revalidation header,
 * so a page its build cached (empty) is rendered again from the deployed
 * APIs rather than served from that cache.
 *
 * Only ever said, never failed on: every app is already healthy, and a page
 * that did not warm renders on the next request for it.
 */
async function warmSites(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	options: {
		ca: string | undefined;
		edge?: { connectTo: string; connectPort?: number };
	},
): Promise<void> {
	const { stack } = run;
	const sites = stack.apps.filter(
		(app) =>
			app.kind === 'site' &&
			(app.variant === 'next' || app.variant === 'tanstack'),
	);
	if (sites.length === 0) return;

	ctx.logger.info('\n🔥 Warming each server-rendered site…');
	for (const app of sites) {
		if (app.id === stack.wildcard?.site) {
			ctx.logger.info(
				`   – ${app.name.padEnd(12)} serves every subdomain: there is no one host to warm, so it is skipped`,
			);
			continue;
		}
		try {
			const headers =
				app.variant === 'next' ? await forceRender(ctx, run, deps, app) : {};
			const { warmed, cached, warnings, leftOut } = await warmSite({
				url: app.url,
				fetch: deps.fetch ?? edgeFetch,
				headers,
				edge: {
					...(options.ca ? { ca: options.ca } : {}),
					...(app.auth ? { authorization: basicAuthorization(app.auth) } : {}),
					...options.edge,
					signal: ctx.signal,
				},
			});
			const said = `warmed ${warmed.length} page(s)${
				cached.length > 0
					? `, ${cached.length} served from the build cache`
					: ''
			}${warnings.length > 0 ? `, ${warnings.length} warning(s)` : ''}`;
			if (warnings.length === 0) {
				ctx.logger.info(
					`   ✓ ${app.name.padEnd(12)} ${said}${cached.length > 0 ? `: ${listed(cached)}` : ''}`,
				);
			} else {
				ctx.logger.warn(`   ⚠ ${app.name.padEnd(12)} ${said}:`);
				for (const { url, reason } of warnings) {
					ctx.logger.warn(`       ${url}: ${reason}`);
				}
				if (cached.length > 0) {
					ctx.logger.warn(
						`       served from the build cache: ${listed(cached)}`,
					);
				}
			}
			if (leftOut > 0) {
				ctx.logger.info(
					`       ${leftOut} more page(s) in its sitemap were not asked: at most ${WARMUP_MAX_URLS} are warmed per site`,
				);
			}
		} catch (error) {
			if (ctx.signal.aborted) throw error;
			ctx.logger.warn(
				`   ⚠ ${app.name.padEnd(12)} not warmed: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
}

/** The most pages a summary names; the rest are counted. */
const LISTED_PAGES = 10;

/** Pages by path, `/about`, the first {@link LISTED_PAGES} of them. */
function listed(urls: readonly string[]): string {
	const paths = urls.map((url) => {
		const { pathname, search } = new URL(url);
		return `${pathname}${search}`;
	});
	const shown = paths.slice(0, LISTED_PAGES).join(', ');
	return paths.length > LISTED_PAGES
		? `${shown} and ${paths.length - LISTED_PAGES} more`
		: shown;
}

/**
 * The header that has a Next site render each warmed page whatever its
 * cache says: `x-prerender-revalidate` with the preview-mode id of the image
 * running — read in its container, through the stack's Docker engine, at
 * the path the generated Dockerfile puts the standalone output at. Where the
 * id cannot be read, said once, and the site is warmed with plain requests.
 */
async function forceRender(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	app: { name: string; path: string },
): Promise<Record<string, string>> {
	let reason: string;
	try {
		const root = ctx.workspace.root;
		const gkmRoot = relative(findBuildRoot(root), root) || '.';
		const manifest = nextPrerenderManifest(
			fromBuildRoot({ gkmRoot }, app.path),
		);
		const lookup = await nextPreviewModeId(
			(command) => deps.docker.exec(run.ref, app.name, command),
			manifest,
		);
		if ('id' in lookup) return { [NEXT_REVALIDATE_HEADER]: lookup.id };
		reason = lookup.reason;
	} catch (error) {
		if (ctx.signal.aborted) throw error;
		reason = error instanceof Error ? error.message : String(error);
	}
	ctx.logger.warn(
		`   ⚠ ${app.name.padEnd(12)} can't force ISR pages to render: ${reason}. Warming with plain requests; a page Next cached at build is served from that cache until its revalidate window ends.`,
	);
	return {};
}

/**
 * The SNS subscriptions the stage's providers made before the workers were
 * up: each still pending is subscribed again, so SNS resends its
 * confirmation to a worker now there to answer it, and waited on. One still
 * pending after that is said, not failed on — every app is healthy, and
 * rolling them back would not confirm it.
 */
async function confirmSubscriptions(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
): Promise<void> {
	const stored = await ctx.state.read(ctx.stage);
	const confirm = deps.confirmSubscriptions ?? confirmPendingSubscriptions;
	const left = await confirm({
		workspace: ctx.workspace,
		stage: ctx.stage,
		secrets: run.secrets?.custom ?? {},
		resources: stored?.resources,
		env: deps.env,
		...(ctx.profile ? { profile: ctx.profile } : {}),
		log: (line) => ctx.logger.info(line),
		record: async (record) => {
			const { updatedAt: _, updatedBy: __, ...input } = record;
			await ctx.state.putResource(ctx.stage, input);
		},
	});
	if (left.length > 0) {
		ctx.logger.warn(`⚠ ${new PushSubscriptionsUnconfirmed(left).message}`);
	}
}

/**
 * A container's own health check, as Docker reports it: a worker's, which
 * has no route through the edge, and OpenObserve's — by default it has no
 * host there, and served publicly it answers only the addresses it allows,
 * which need not include this one.
 */
async function checkContainer(
	ctx: ComposeContext,
	run: ComposeRun,
	deps: ComposeDeps,
	service: string,
): Promise<{ app: string; url: string; last: string; healthy: boolean }> {
	const url = `docker:${service}`;
	let last = 'not asked';

	for (let attempt = 1; attempt <= deps.healthAttempts; attempt++) {
		ctx.signal.throwIfAborted();
		const health = await deps.docker
			.health(run.ref, service)
			.catch((error: unknown) =>
				error instanceof Error ? error.message : String(error),
			);
		last = health ?? 'not running';
		const healthy = health === 'healthy';
		ctx.emit({
			type: 'health.checked',
			app: service,
			url,
			healthy,
			attempt,
		});
		if (healthy) {
			ctx.logger.info(`   ✓ ${service.padEnd(12)} ${url} (${last})`);
			return { app: service, url, last, healthy };
		}
		if (attempt < deps.healthAttempts) {
			await new Promise((resolve) =>
				setTimeout(resolve, deps.healthIntervalMs),
			);
		}
	}

	ctx.logger.warn(`   ✗ ${service.padEnd(12)} ${url} (${last})`);
	return { app: service, url, last, healthy: false };
}

/** A login, as the `Authorization` header that carries it. */
function basicAuthorization(auth: SiteAuth): string {
	return `Basic ${Buffer.from(`${auth.user}:${auth.password}`).toString('base64')}`;
}

/** How to open the logs, printed — and as an event, for a headless caller. */
function reportLogs(
	ctx: ComposeContext,
	logs: StackLogs,
	local: boolean,
	server: ComposeServer | undefined,
): void {
	const lines = logsAccess(logs, {
		stage: ctx.stage,
		local,
		user: server?.user ?? currentUser(),
		hostname: server?.host ?? hostname(),
		...(server ? { known: true } : {}),
	});
	ctx.logger.info(`\n${lines.join('\n')}`);
	ctx.emit({
		type: 'logs.ready',
		service: LOGS_SERVICE,
		access: logs.public ? 'public' : 'tunnel',
		url: logs.url,
		...(logs.public ? { allow: [...logs.public.allow] } : { port: logs.port }),
		email: logs.email,
	});
}

/** This machine's user — a guess at who would SSH in. */
function currentUser(): string {
	try {
		return userInfo().username;
	} catch {
		return process.env.USER ?? 'user';
	}
}

async function checkApp(
	ctx: ComposeContext,
	app: StackApp,
	deps: ComposeDeps,
	options: {
		ca: string | undefined;
		edge?: { connectTo: string; connectPort?: number };
	},
): Promise<{ app: string; url: string; last: string; healthy: boolean }> {
	// A WebSocket surface answers its health over plain HTTPS on its host.
	const url = `${app.url.replace(/^ws/, 'http')}${app.kind === 'site' ? '/' : '/health'}`;
	let last = 'not asked';

	for (let attempt = 1; attempt <= deps.healthAttempts; attempt++) {
		ctx.signal.throwIfAborted();
		let status: number | undefined;
		try {
			status = await deps.probe({
				url,
				...(options.ca ? { ca: options.ca } : {}),
				...(app.auth ? { authorization: basicAuthorization(app.auth) } : {}),
				...options.edge,
				timeoutMs: 10_000,
				signal: ctx.signal,
			});
			last = `HTTP ${status}`;
		} catch (error) {
			last = error instanceof Error ? error.message : String(error);
		}

		const healthy = status !== undefined && isHealthy(status);
		ctx.emit({
			type: 'health.checked',
			app: app.name,
			url,
			healthy,
			...(status !== undefined ? { status } : {}),
			attempt,
		});
		if (healthy) {
			ctx.logger.info(`   ✓ ${app.name.padEnd(12)} ${url} (${last})`);
			return { app: app.name, url, last, healthy };
		}
		if (attempt < deps.healthAttempts) {
			await new Promise((resolve) =>
				setTimeout(resolve, deps.healthIntervalMs),
			);
		}
	}

	ctx.logger.warn(`   ✗ ${app.name.padEnd(12)} ${url} (${last})`);
	return { app: app.name, url, last, healthy: false };
}

// ============================================================================
// result
// ============================================================================

export function composeResult(
	ctx: ComposeContext,
	run: ComposeRun,
): DeployResult {
	const apps = [
		...run.stack.apps.map((app) => {
			const image = run.images[app.name];
			return {
				appName: app.name,
				type: app.kind === 'site' ? ('web' as const) : ('backend' as const),
				success: !ctx.dryRun,
				applicationId: `${run.stack.project}/${app.name}`,
				imageRef: image?.ref ?? app.ref,
				...(image?.digest ? { digest: image.digest } : {}),
				url: app.url,
			};
		}),
		...[...run.stack.workers, ...run.stack.processors].map((worker) => {
			const image = run.images[worker.name];
			return {
				appName: worker.name,
				type: 'backend' as const,
				success: !ctx.dryRun,
				applicationId: `${run.stack.project}/${worker.name}`,
				imageRef: image?.ref ?? worker.ref,
				...(image?.digest ? { digest: image.digest } : {}),
			};
		}),
	];
	return {
		apps,
		projectId: run.stack.project,
		successCount: ctx.dryRun ? 0 : apps.length,
		failedCount: 0,
		stage: ctx.stage,
		identity: ctx.identity.key,
		tag: stageTag(ctx.tag, ctx.stage),
		dryRun: ctx.dryRun,
		environmentId: '',
		skipped: [...ctx.skipped],
		urls: Object.fromEntries(run.stack.apps.map((app) => [app.name, app.url])),
		changes: run.changes,
	};
}

// ============================================================================
// Files
// ============================================================================

/** The shared edge's compose file, as this machine hands it to compose. */
function edgeFile(run: ComposeRun): string {
	return join(run.dir, `${EDGE_PROJECT}.yml`);
}

function applied(
	ctx: ComposeContext,
	run: ComposeRun,
	change: ResourceChange & {
		id: string;
		via: 'recorded' | 'resumed' | 'found' | 'created';
	},
): void {
	const { via, ...rest } = change;
	run.changes.push(rest);
	ctx.emit({ type: 'resource.applied', ...rest, via });
}

/**
 * The root the check after a start trusts, PEM: gkm's on the local stage that
 * set no certificate of its own, and otherwise the one the stage's own names
 * (`deploy.compose.tls.<stage>.caFile`). Undefined — Node's own roots, and
 * `NODE_EXTRA_CA_CERTS` — for a certificate that names none: a public CA's.
 */
export async function verifyAuthority(
	stack: Pick<ComposeStack, 'authority' | 'tls'>,
): Promise<string | undefined> {
	if (stack.authority) return (await readLocalAuthority(stack.authority)).cert;
	if (stack.tls?.caFile) return readFile(stack.tls.caFile, 'utf-8');
	return undefined;
}

/**
 * The certificate the stack's proxy serves, PEM: the stage's own where it set
 * one, the one gkm's local CA issued the local stage otherwise, and none — a
 * deployed stage's comes from Let's Encrypt — when neither.
 */
async function edgeCertificate(
	dir: string,
	stack: ComposeStack,
): Promise<{ cert: string; key: string } | undefined> {
	if (stack.tls) {
		return {
			cert: await readFile(stack.tls.certFile, 'utf-8'),
			key: await readFile(stack.tls.keyFile, 'utf-8'),
		};
	}
	if (stack.authority) {
		return localEdgeCertificate(dir, stack, stack.authority);
	}
	return undefined;
}

/** Where the local stage's edge certificate is kept, between runs. */
export const LOCAL_EDGE_CERTIFICATE = 'local-edge.pem';

/**
 * The local stage's edge certificate, from gkm's local CA: the one kept in
 * the stack's directory while it still covers every host, so an unchanged
 * stack does not recreate its Caddy for a new certificate each run.
 */
async function localEdgeCertificate(
	dir: string,
	stack: ComposeStack,
	authority: LocalAuthorityPaths,
): Promise<{ cert: string; key: string }> {
	const { cert, key } = await ensureLocalCertificate(
		await ensureLocalAuthority(authority),
		localCertificateNames(stack.resolution.project ?? '', stackHosts(stack)),
		join(dir, LOCAL_EDGE_CERTIFICATE),
	);
	return { cert, key };
}

/** Write the stack's files: owner-only, since the env files hold secrets. */
async function writeStack(
	root: string,
	dir: string,
	stack: ComposeStack,
	/** The CDN's origin certificate, which the stack's Caddy serves inline. */
	origin?: OriginCertificate,
): Promise<string[]> {
	await mkdir(dir, { recursive: true, mode: 0o700 });
	await chmod(dir, 0o700);

	const files: string[] = [];
	const write = async (path: string, content: string, mode = 0o644) => {
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content, { mode });
		await chmod(path, mode);
		files.push(path);
	};

	// Caddy's files go inline, in the compose file: nothing the stack runs
	// mounts a path on this machine, so the same file runs on a server's
	// engine over SSH. With the stage's own key in it, it is owner-only.
	// Behind the shared edge, the certificate is written into the edge as the
	// stack registers with it (`writeEdgeRoutes`); the local stage's is still
	// issued here, kept beside the stack between runs.
	const issued = await edgeCertificate(dir, stack);
	const tls = stack.proxy === 'caddy' ? issued : undefined;
	const originTls = stack.proxy === 'caddy' ? origin : undefined;
	const compose =
		stack.caddyfile !== undefined
			? withCaddyConfigs(stack.compose, {
					caddyfile: stack.caddyfile,
					...(tls ? { tls } : {}),
					...(originTls ? { origin: originTls } : {}),
				})
			: stack.compose;
	await write(
		join(dir, 'docker-compose.yml'),
		composeYaml(stack, compose),
		tls || originTls ? 0o600 : 0o644,
	);
	// For reading: the proxy's configuration — the stack's own Caddy's, or a
	// copy of what the stack registers with the shared edge. The other is
	// removed, so the directory never shows a proxy the stack does not use.
	if (stack.caddyfile !== undefined) {
		await write(join(dir, 'Caddyfile'), stack.caddyfile);
		await rm(join(dir, 'traefik.yml'), { force: true });
	} else {
		await rm(join(dir, 'Caddyfile'), { force: true });
	}
	if (stack.traefik !== undefined) {
		await write(join(dir, 'traefik.yml'), stack.traefik);
	}
	// The copy of the stage's certificate an older gkm mounted from here.
	await rm(join(dir, 'tls'), { recursive: true, force: true });
	// Env files stay on this machine: compose reads each one here and sends
	// its values in the call that creates the container — on a server's
	// engine too, where no secret is ever written as a file.
	for (const app of [...stack.apps, ...stack.workers, ...stack.processors]) {
		if (app.env)
			await write(join(dir, `${app.name}.env`), envFile(app.env), 0o600);
	}
	// A stack that only builds reads no env file, so none is written.
	if (stack.logs && stack.compose.services[LOGS_SERVICE]?.env_file) {
		await write(
			join(dir, `${LOGS_SERVICE}.env`),
			envFile(stack.logs.env),
			0o600,
		);
	}
	if (stack.redis && stack.compose.services[REDIS_SERVICE]?.env_file) {
		await write(
			join(dir, `${REDIS_SERVICE}.env`),
			envFile(stack.redis.env),
			0o600,
		);
	}
	// The backups image's build context, and its key — read from its own env
	// file like any app's, never from the host.
	if (stack.backups) {
		for (const [name, content] of Object.entries(stack.backups.files)) {
			await write(join(dir, BACKUPS_SERVICE, name), content);
		}
		if (stack.compose.services[BACKUPS_SERVICE]?.env_file) {
			await write(
				join(dir, `${BACKUPS_SERVICE}.env`),
				envFile(stack.backups.env),
				0o600,
			);
		}
	} else {
		await rm(join(dir, BACKUPS_SERVICE), { recursive: true, force: true });
		await rm(join(dir, `${BACKUPS_SERVICE}.env`), { force: true });
	}
	// Point-in-time recovery: Postgres's own build context, and WAL-G's key.
	const pitr = stack.backups?.pitr;
	if (pitr) {
		for (const [name, content] of Object.entries(pitr.postgres.files)) {
			await write(join(dir, POSTGRES_SERVICE, name), content);
		}
		if (stack.compose.services[POSTGRES_SERVICE]?.env_file) {
			await write(
				join(dir, `${POSTGRES_SERVICE}.env`),
				envFile(pitr.postgres.env),
				0o600,
			);
		}
	} else {
		await rm(join(dir, POSTGRES_SERVICE), { recursive: true, force: true });
		await rm(join(dir, `${POSTGRES_SERVICE}.env`), { force: true });
	}
	// Images no longer embed a stage's credentials. The ciphertexts an older
	// gkm left beside the compose file for them to embed are removed.
	for (const entry of await readdir(dir)) {
		if (entry.endsWith('.credentials')) await rm(join(dir, entry));
	}
	for (const [path, content] of Object.entries(stack.dockerfiles)) {
		await write(join(root, path), content);
	}

	// The build context is the build root, and the env files are under it:
	// its ignore file is what keeps a stage's secrets out of every image's
	// context.
	await ensureDockerignore(findBuildRoot(root));

	return files;
}

function composeYaml(
	stack: ComposeStack,
	compose: ComposeStack['compose'],
): string {
	const stage = ` --stage ${stack.stage}`;
	return `# Generated by gkm compose from the construct manifest — do not edit.
# The ${stack.stage} stage's APIs and sites behind ${stack.proxy === 'caddy' ? 'one Caddy' : `the shared Traefik edge (${EDGE_PROJECT})`}, and its workers.
# Each backend and worker reads exactly the keys in its own env file beside
# this one.
#
#   gkm compose${stage}          start or update it
#   gkm compose${stage} --down   stop it
${stringify(composeLiterals(compose), { lineWidth: 0, aliasDuplicateObjects: false })}`;
}

/**
 * The stack with each inline config's content escaped for compose, which
 * would otherwise read every `$` in it — a bcrypt hash's in the Caddyfile — as
 * a variable. Done here, where the file is written, so no inline file escapes
 * it: the stack itself holds each file as the container is to read it.
 */
function composeLiterals(
	compose: ComposeStack['compose'],
): ComposeStack['compose'] {
	if (!compose.configs) return compose;
	return {
		...compose,
		configs: Object.fromEntries(
			Object.entries(compose.configs).map(([name, { content }]) => [
				name,
				{ content: composeLiteral(content) },
			]),
		),
	};
}

function printPlan(ctx: ComposeContext, run: ComposeRun): void {
	const { stack, mode, files } = run;
	ctx.logger.info(`\n🧱 ${stack.project} — stage ${stack.stage}`);
	if (run.server) {
		ctx.logger.info(`   → ${sshTarget(run.server)} (docker over ssh)`);
	}
	for (const app of stack.apps) {
		ctx.logger.info(
			`   ${app.name.padEnd(12)} ${app.url.padEnd(40)} ${mode} ${app.ref}`,
		);
	}
	for (const worker of stack.workers) {
		ctx.logger.info(
			`   ${worker.name.padEnd(12)} ${`worker ${worker.id} (no route)`.padEnd(40)} ${mode} ${worker.ref}`,
		);
	}
	for (const unit of stack.processors) {
		ctx.logger.info(
			`   ${unit.name.padEnd(12)} ${`processors of ${unit.id}`.padEnd(40)} ${mode} ${unit.ref}`,
		);
	}
	if (stack.infra.length > 0) {
		ctx.logger.info(`   infrastructure: ${stack.infra.join(', ')}`);
	}
	if (stack.backups) {
		ctx.logger.info(
			`   ${BACKUPS_SERVICE.padEnd(12)} ${stack.backups.databases.map((d) => d.file).join(', ')} — ${stack.backups.backups.describe}, to ${stack.backups.prefix}/`,
		);
		if (stack.backups.pitr) {
			ctx.logger.info(
				`   ${''.padEnd(12)} ${stack.backups.pitr.pitr.describe}, to ${stack.backups.pitr.prefix}/`,
			);
		}
	}
	ctx.logger.info(
		`\n📝 Wrote ${files.length} file(s) under ${stackDir(stack.stage)}/`,
	);
}

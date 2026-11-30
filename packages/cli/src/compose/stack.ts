/**
 * The stack a workspace runs as for one stage — pure.
 *
 * Everything `gkm compose` writes is decided here, as data: the compose file,
 * the Caddyfile, one env file per process that reads one — each backend,
 * worker and site that runs a server — and the image each app runs. The
 * command around it reads the workspace, asks the registry, writes the files
 * and starts Docker; none of those decide anything, so all of it can be
 * asserted without a daemon.
 *
 * The values come from the same derivations every other target uses. The
 * plan is reconcile's `planFor`, the keys a process reads are
 * `processEnvKeys` — the rule `gkm dev` and `gkm exec` apply — and every URL
 * is `envFor`'s, with each app at its public address: a browser and a sibling
 * service reach an API by the same name, through the edge.
 */

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
	type LocalAuthorityPaths,
	localAuthorityPaths,
} from '@geekmidas/edge/certificates/local';
import {
	CADDY_ORIGIN_CERTIFICATE,
	CADDY_TLS_DIR,
	edgeCaddyfile,
} from '@geekmidas/edge/proxy/caddy';
import {
	ACME_DNS_CHALLENGES,
	EDGE_NETWORK,
	edgeAlias,
	edgeCertificatePaths,
	edgeOriginCertificatePaths,
	traefikDynamicFile,
} from '@geekmidas/edge/proxy/traefik';
import {
	type ComposeProxy,
	EDGE_LIMITS,
	type EdgeRoute,
	type EdgeRouteCertificate,
	type EdgeTls,
	type EdgeWildcard,
	NOFILE,
	routeHosts,
} from '@geekmidas/edge/routes';
import {
	type ConstructManifest,
	EDGE_TOKEN_KEY,
	inboxDomain,
	isWildcardSite,
	MAPS_ROLES,
	mapsRoleOf,
	providedKeyFor,
	provisionOrder,
	type SiteDeclaration,
	type WebSocketEdgeLimits,
	WILDCARD_SUBDOMAIN,
} from '@geekmidas/manifest';
import { stageBackups } from '../backups/config.js';
import {
	BACKUPS_SERVICE,
	backupsService,
	type StackBackups,
	stackBackups,
	withArchiving,
} from '../backups/service.js';
import {
	type ProcessorUnit,
	processorUnits,
	type WorkerUnit,
	workerUnits,
} from '../build/workers.js';
import {
	type DevServiceUse,
	devServicesUsed,
	type ExternalServices,
	externalServices,
	type ServiceDeclaration,
	stageServiceDeclarations,
	suppliedOnly,
} from '../deploy/devServices.js';
import { isMainFrontendApp, resolveHost } from '../deploy/domain.js';
import { type DeployIdentity, imageRef, stageTag } from '../deploy/identity.js';
import { nextBuildValues, nextRuntimeValues } from '../deploy/nextRelease.js';
import { validateImageRef } from '../docker/imageRef.js';
import {
	appDockerfile,
	processorDockerfile,
	workerDockerfile,
} from '../docker/index.js';
import { composeBuildPaths, type ImageLayout } from '../docker/layout.js';
import {
	LOCAL_CA_BUILD_SECRET,
	PRERENDER_RUN_ARG,
	PROCESSOR_PORT,
	TURBO_VERSION,
	WORKER_PORT,
} from '../docker/templates.js';
import { GkmError } from '../errors';
import {
	objectsRoute,
	SNS_SUBSCRIPTIONS_KEY,
	subscriberRoute,
} from '../generators/subscriberRoute.js';
import { gkmHome } from '../home';
import { stageProvider } from '../providers/config.js';
import { provisionHint, stageProviderNotes } from '../providers/notes.js';
import {
	ORIGIN_VERIFY_HEADER,
	originSecretKey,
	processorOriginHost,
} from '../providers/processorOrigin.js';
import { servesOnCdn } from '../providers/s3/config.js';
import { plannedSignedOrigin } from '../providers/s3/plannedOrigin.js';
import { networkEnv, processEnvKeys } from '../reconcile/apps.js';
import { type ComposeService, composeFor } from '../reconcile/compose.js';
import { DEFAULT_IMAGES, portKeys } from '../reconcile/containers.js';
import type { BoundSubscriber } from '../reconcile/discover.js';
import { EMULATOR_ACCESS_KEY_ID } from '../reconcile/emulator.js';
import { type EnvOptions, localRolePassword } from '../reconcile/env.js';
import {
	INBOX_RELAY_TOKEN_KEY,
	inboxRelayWorker,
	inboxWebhookUrl,
} from '../reconcile/inboxRelay.js';
import {
	type ContainerCredentials,
	LOCAL_RABBITMQ_USER,
	type LocalCredentials,
	postgresSuperuser,
} from '../reconcile/localCredentials.js';
import {
	mapsHolders,
	mapsValue,
	storedMapsKey,
} from '../reconcile/mapsKeys.js';
import {
	minioWebhookEnv,
	type ObjectWebhook,
	watchedBuckets,
} from '../reconcile/objectEvents.js';
import { type Plan, type PlannedResource, planFor } from '../reconcile/plan.js';
import { bucketLifecycles, bucketPolicies } from '../reconcile/provision.js';
import {
	hostFor,
	hostsFor,
	LOCAL_TLD,
	type ResourceHosts,
} from '../reconcile/routes.js';
import { signedOrigins } from '../reconcile/signedOrigins.js';
import type { StageSecrets } from '../secrets/types.js';
import { NoDomainForStage } from '../target/dokploy/domain.js';
import {
	otlpTelemetryEnv,
	type ResolvedTelemetry,
	resolveStageTelemetry,
	telemetryEnv,
} from '../telemetry/config.js';
import {
	isTelemetryKey,
	scopeTelemetryEnv,
	stackTelemetry,
	telemetryOf,
	usesTelemetry,
} from '../telemetry/edges.js';
import { DEFAULT_EVENTS } from '../types.js';
import { appKey } from '../workspace/derive.js';
import { fileServerHost } from '../workspace/fileServerLabel.js';
import type {
	ComposeTlsConfig,
	NormalizedAppConfig,
	NormalizedWorkspace,
	S3ObjectsConfig,
} from '../workspace/types.js';
import { acmeDnsZone } from './acmeDns.js';
import {
	type CdnCertificate,
	CdnCertificateUnavailable,
	type CdnProvider,
	stageCdn,
} from './cdn.js';
import { isReservedStageKey } from './dnsConfig.js';
import type { AppImage } from './images.js';
import {
	LOGS_SERVICE,
	logsOnPort,
	logsPorts,
	logsService,
	type StackLogs,
	stackLogs,
} from './logs.js';
import { LOGS_PORT } from './logsConfig.js';
import { certificateFor, proxyFor } from './proxy.js';
import {
	REDIS_SERVICE,
	redisService,
	STACK_CACHE,
	type StackRedis,
	stackRedis,
} from './redis.js';
import {
	OFFLINE_BUILD_ADDRESS,
	offlineBuildHosts,
	publicBuildValues,
	runsServer,
} from './siteBuild.js';
import { type SiteAuth, siteAuth, sitePasswordKey } from './sitePassword.js';

/** Where a stack's files are written, relative to the workspace root. */
export function stackDir(stage: string): string {
	return `.gkm/compose/${stage}`;
}

/**
 * The compose project a stage's stack runs as.
 *
 * The deploy identity's scope, so two workspaces with one name in different
 * namespaces never share containers or volumes — and the stage, so a
 * machine can run two stages side by side.
 */
export function composeProject(identity: DeployIdentity): string {
	return `${identity.scope}-${identity.stage}`;
}

/**
 * Containers this target does not run.
 *
 * The AWS emulator never applies: a stack is a server target, whose events
 * are pg-boss. Reconcile's Caddy fronts `gkm dev`'s host processes; the stack
 * brings its own edge.
 *
 * MinIO and Mailpit run on the local stage always, and on a deployed stage
 * only where `--allow-dev-services` allowed them and its secrets configure no
 * real bucket or mail server — see `devServices.ts`.
 */
const NOT_RUN: Readonly<Record<string, true>> = {
	localstack: true,
	caddy: true,
};

/** The kinds a deployed stage takes from its secrets, or a dev service. */
const SERVICE_KINDS: Readonly<Record<string, ServiceDeclaration['kind']>> = {
	email: 'email',
	objects: 'objects',
	'file-server': 'file-server',
};

/** The region MinIO is addressed with. It has no regions; the SDK wants one. */
const MINIO_REGION = 'us-east-1';

/** The S3 client's credentials, read beside a bucket's URL when it has them. */
const STORAGE_KEYS = [
	'AWS_ACCESS_KEY_ID',
	'AWS_SECRET_ACCESS_KEY',
	'AWS_REGION',
] as const;

/**
 * Every service's Docker logs, rotated. The json-file driver keeps a
 * container's output in one file that grows until the disk is full — on a
 * small server, in weeks. Three files of 10 MB each per container is enough
 * to see what happened and never fills anything. A project's own override
 * file that sets `logging` wins over it.
 */
export const LOG_ROTATION = {
	driver: 'json-file',
	options: { 'max-size': '10m', 'max-file': '3' },
} as const;

/** Each image's build, where the stack builds rather than pulls. */
export interface AppBuild {
	/** Where the Dockerfile is written, relative to the workspace root. */
	dockerfile: string;
	/** A site's public URLs, inlined by its bundler. */
	args?: Record<string, string>;
	/**
	 * A site's own hosts and its edges', refused for the length of its build —
	 * see {@link offlineBuildHosts}.
	 */
	offlineHosts?: string[];
}

/** One app in the stack. */
export interface StackApp extends AppImage {
	/** Its compose service name — the app key, `api`. */
	name: string;
	/** The construct it serves. */
	id: string;
	kind: 'rest-api' | 'websocket-api' | 'site';
	/**
	 * A site's framework — whether its pages are rendered by a server (`next`,
	 * `tanstack`) or built once as files (`static`). Absent for a backend.
	 */
	variant?: SiteDeclaration['variant'];
	/**
	 * How many containers serve it, each an upstream of its route: `api`,
	 * then `api-2`, `api-3`. One, but for a surface that asked for more.
	 */
	replicas: number;
	/** Its directory, relative to the workspace root. */
	path: string;
	port: number;
	/** The host the edge answers it on — canonical: its `<ID>_URL`'s. */
	host: string;
	/** More hosts the edge answers it on, as `host`: its `aliases`. */
	aliases?: string[];
	/** Hosts the edge redirects to `host`, permanently: a site's `redirects`. */
	redirects?: string[];
	/** `https://<host>` — with the edge's port where it is not 443. */
	url: string;
	build?: AppBuild;
	/**
	 * Whether it reads an environment at runtime: every backend, and a site
	 * that runs a server (`runsServer`). A static site is a bundle.
	 */
	runtime: boolean;
	/**
	 * Exactly the keys it reads at runtime (`processEnvKeys`). Absent for a
	 * static site.
	 */
	env?: Record<string, string>;
	/** The login the edge asks for, where the site is behind a password. */
	auth?: SiteAuth;
	/**
	 * A site that pre-renders against its stage (`prerender: 'stage'`): the
	 * apps of the stack its `.dependsOn()` names, by compose service name —
	 * what has to answer, healthy, before its image is built.
	 */
	prerender?: { against: string[] };
	/** A WebSocket surface's per-address limits, which its route enforces. */
	limits?: WebSocketEdgeLimits;
}

/**
 * A Worker in the stack: its crons, queue consumers and subscribers in a
 * container of their own. Nothing is published, and nothing routes to it
 * unless SNS pushes to one of its subscribers — then the edge answers it on
 * a host of its own, on exactly those subscribers' routes.
 */
export interface StackWorker extends AppImage {
	/** Its compose service name — `jobs`. */
	name: string;
	/** The Worker construct. */
	id: string;
	/** The app whose build writes its entry, which its image is built from. */
	host: string;
	/** Where its health check answers, inside the container. */
	port: number;
	build?: AppBuild;
	/** Exactly the keys the worker's constructs read. */
	env?: Record<string, string>;
	/** Where SNS pushes to it, when it pushes to any of its subscribers. */
	push?: WorkerPush;
}

/** A worker's public face: the routes SNS pushes its subscribers' messages to. */
export interface WorkerPush {
	/** e.g. `jobs.example.com` */
	host: string;
	/** `https://<host>` — what each route is subscribed under. */
	url: string;
	/** Each pushed subscriber's route, and nothing else the worker serves. */
	paths: string[];
	/**
	 * Each pushed subscriber: its export, the key of the SNS connection its
	 * deliveries come from, and the URL the deploy subscribes for it.
	 */
	subscribers: PushedSubscriber[];
}

/** One subscriber SNS pushes to, as the deploy subscribes it. */
export interface PushedSubscriber {
	/** Its export — what its subscription ARN is recorded under. */
	name: string;
	/**
	 * The env key of the SNS connection it is delivered from — its topic's
	 * publisher string, or its bucket's events string.
	 */
	connectionKey: string;
	/** `https://<host>/__gkm/subscribers/<name>` */
	endpoint: string;
	/**
	 * The event types a topic subscriber names — its subscription's filter.
	 * Absent for a bucket's subscriber.
	 */
	events?: readonly string[];
}

/**
 * A file server's processors in the stack: one container answering each of
 * their patterns, built from the app whose build writes their entry.
 *
 * Reached on the file server's own host when the stack's MinIO serves it —
 * its patterns sent here, every other path to the bucket — or, when a CDN
 * serves the bucket, on a host of its own that only the CDN may call.
 */
export interface StackProcessor extends AppImage {
	/** Its compose service name — `assets-processors`. */
	name: string;
	/** The file server's surface it answers on, `AssetsServer`. */
	id: string;
	/** The app whose build writes its entry, which its image is built from. */
	host: string;
	port: number;
	/** Its processors' prefixes — `/i/` — the paths the edge sends it. */
	prefixes: string[];
	/**
	 * Where a CDN reaches it, when the bucket is served by one: its host, and
	 * the header value the CDN adds, without which the edge refuses.
	 */
	origin?: { host: string; secret: string };
	build?: AppBuild;
	/** Exactly the keys its processors read. */
	env?: Record<string, string>;
}

/** A CDN serves the bucket, and the secret it sends the processors is not in the stage. */
export class ProcessorOriginSecretMissing extends GkmError {
	constructor(
		readonly fileServer: string,
		readonly key: string,
		readonly stage: string,
	) {
		super(
			`'${fileServer}' has processors, and its bucket is not the stack's MinIO, ` +
				`so they are reached through the CDN in front of it — which sends ` +
				`${key}, and stage '${stage}' has none. It is written by the deploy ` +
				`that creates the CDN (\`deploy.objects.${stage}\` on s3, cdn on): run ` +
				`gkm deploy --stage ${stage}.`,
		);
		this.name = 'ProcessorOriginSecretMissing';
	}
}

/**
 * A mobile app, as a stage builds it: nothing in the stack runs it — EAS
 * builds it and the stores ship it — but its build reads the stage's
 * public values, resolved here the way a site's build args are.
 */
export interface StackMobileApp {
	/** Its app key — `app`. */
	name: string;
	/** The `MobileApp` construct. */
	id: string;
	/**
	 * What its build reads, for this stage: its scheme, its edges' public
	 * URLs under `EXPO_PUBLIC_`, and every stage secret already named so.
	 */
	values: Record<string, string>;
}

/** A service as the stack's compose file defines it. */
export interface StackService {
	image: string;
	build?: {
		context: string;
		dockerfile: string;
		args?: Record<string, string>;
		/** `host:address` lines for the build's own `/etc/hosts`. */
		extra_hosts?: string[];
		/** Top-level {@link StackFile.secrets} the build may mount. */
		secrets?: string[];
	};
	/** `build` for an image built on the server and never pulled. */
	pull_policy?: 'build';
	restart?: string;
	command?: string | string[];
	env_file?: { path: string; format: 'raw' }[];
	environment?: Record<string, string>;
	ports?: string[];
	volumes?: string[];
	/** Names resolved to an address of the container's choosing — the host's. */
	extra_hosts?: string[];
	/** Files handed to the container inline — see {@link withCaddyConfigs}. */
	configs?: { source: string; target: string; mode?: number }[];
	labels?: Record<string, string>;
	/** Per-container kernel settings — namespaced ones only. */
	sysctls?: Record<string, string>;
	ulimits?: Record<string, { soft: number; hard: number }>;
	depends_on?: Record<
		string,
		{ condition: 'service_healthy' | 'service_started' }
	>;
	healthcheck?: ComposeService['healthcheck'];
	/**
	 * Behind the shared edge, a public service is on the stack's own network
	 * and the edge's, by an alias unique on both.
	 */
	networks?: Record<string, { aliases: string[] }>;
	logging?: {
		driver: string;
		options: Record<string, string>;
	};
}

export interface StackFile {
	name: string;
	services: Record<string, StackService>;
	volumes: Record<string, Record<string, never>>;
	/** The shared edge's network, which the stack joins but never creates. */
	networks?: Record<string, { name: string; external: true }>;
	/** Files the stack's containers are handed, by content. */
	configs?: Record<string, { content: string }>;
	/** Files a build mounts as a secret, from this machine. */
	secrets?: Record<string, { file: string }>;
}

/**
 * The stack with Caddy's files inline: its Caddyfile and, where the stage has
 * one, its own certificate — `configs` with their `content`, which compose
 * copies into the container through the engine's API. Nothing is mounted from
 * a path, so the stack runs the same on a server's engine, over SSH, as on
 * this machine's. Their hash is a label: a changed file is a changed service,
 * which `up` recreates (compose does not, for a config's content alone).
 */
export function withCaddyConfigs(
	compose: StackFile,
	files: {
		caddyfile: string;
		tls?: { cert: string; key: string };
		/** The CDN's origin certificate, for the hosts it answers. */
		origin?: { cert: string; key: string };
	},
): StackFile {
	const caddy = compose.services.caddy;
	if (!caddy) return compose;
	const configs: Record<string, { content: string }> = {
		caddyfile: { content: files.caddyfile },
		...(files.tls
			? {
					'tls-cert': { content: files.tls.cert },
					'tls-key': { content: files.tls.key },
				}
			: {}),
		...(files.origin
			? {
					'tls-origin-cert': { content: files.origin.cert },
					'tls-origin-key': { content: files.origin.key },
				}
			: {}),
	};
	const hash = createHash('sha256');
	for (const [name, { content }] of Object.entries(configs)) {
		hash.update(`${name}\0${content}\0`);
	}
	return {
		...compose,
		services: {
			...compose.services,
			caddy: {
				...caddy,
				configs: [
					{ source: 'caddyfile', target: '/etc/caddy/Caddyfile' },
					...(files.tls
						? [
								{ source: 'tls-cert', target: `${CADDY_TLS_DIR}/cert.pem` },
								{
									source: 'tls-key',
									target: `${CADDY_TLS_DIR}/key.pem`,
									mode: 0o400,
								},
							]
						: []),
					...(files.origin
						? [
								{
									source: 'tls-origin-cert',
									target: CADDY_ORIGIN_CERTIFICATE.certFile,
								},
								{
									source: 'tls-origin-key',
									target: CADDY_ORIGIN_CERTIFICATE.keyFile,
									mode: 0o400,
								},
							]
						: []),
				],
				labels: {
					...caddy.labels,
					'dev.geekmidas.caddy.config': hash.digest('hex').slice(0, 16),
				},
			},
		},
		configs: { ...compose.configs, ...configs },
	};
}

export interface ComposeStack {
	project: string;
	stage: string;
	/**
	 * The project's local stage, served with the certificate gkm's local
	 * authority issues — see {@link ComposeStack.authority} — unless it set
	 * its own.
	 */
	local: boolean;
	/**
	 * The local stage's certificate authority: gkm's, on this machine — absent
	 * when the stage set its own certificate (`deploy.compose.tls`). Its root
	 * is what every app container trusts and the verify step checks against,
	 * and it issues the edge's certificate as the stack is written.
	 */
	authority?: LocalAuthorityPaths;
	apps: StackApp[];
	/** Each Worker with background work, in a container of its own. */
	workers: StackWorker[];
	/** Each file server's processors, in a container of their own. */
	processors: StackProcessor[];
	/** Each mobile app, and what its build reads for this stage. */
	mobileApps: StackMobileApp[];
	/** The infrastructure containers, by compose service name. */
	infra: string[];
	compose: StackFile;
	/**
	 * What serves the stack: its own Caddy, or the machine's shared Traefik
	 * edge (`deploy.compose.proxy` — see `proxyFor`).
	 */
	proxy: ComposeProxy;
	/** Every public host and what answers it — what either proxy renders. */
	routes: EdgeRoute[];
	/**
	 * A deployed stage's wildcard site: its id, the `*.<domain>` host its
	 * one DNS record is written for, and where its certificate comes from —
	 * `dns` when the deploy has to give the shared edge its DNS provider's key.
	 */
	wildcard?: {
		site: string;
		host: string;
		tls: EdgeWildcard['tls']['kind'];
	};
	/**
	 * A deployed stage's CDN (`deploy.cdn`): which one, the zone it is in,
	 * the hosts it answers — every host a site answers on, a wildcard site's
	 * `*.<domain>` among them — and where the server's certificate for them
	 * comes from: an `origin` certificate the deploy has the CDN issue, the
	 * `dns` challenge (the deploy gives the shared edge its DNS provider's
	 * key), or the `stage`'s own (`deploy.compose.tls`).
	 */
	cdn?: {
		provider: CdnProvider;
		zone: string;
		hosts: string[];
		certificate: CdnCertificate | 'stage';
	};
	/** The stack's own Caddy's configuration — with `proxy: 'caddy'`. */
	caddyfile?: string;
	/**
	 * What the stack registers with the shared edge — with `proxy:
	 * 'traefik'`: the dynamic configuration file written to its directory.
	 */
	traefik?: string;
	/**
	 * The stage's own certificate and key, on this machine
	 * (`deploy.compose.tls`) — copied to where the proxy reads it — and the
	 * root it chains to, where it named one.
	 */
	tls?: ComposeTlsConfig;
	/** Generated Dockerfiles, by path relative to the workspace root. */
	dockerfiles: Record<string, string>;
	/** The plan the stack was derived from — what provisioning creates. */
	plan: Plan;
	/** The containers' logins, and the seed role passwords take. */
	credential: StackCredential;
	/**
	 * What the stack resolves its values with, but the ports: its logins, its
	 * seed, and each app's and file server's public address.
	 *
	 * What runs on this machine against the stack — its migrations and seeds
	 * — resolves with the same (`stageEnv`), on the ports it reaches each of
	 * {@link LOOPBACK_SERVICES} by, so a seed sees the keys `gkm seed` would
	 * hand it and the addresses the stack's apps are given.
	 */
	resolution: Omit<EnvOptions, 'ports'>;
	/**
	 * The stack's MinIO, where it runs one: its root credential — what the
	 * backends sign with — and the buckets and open paths provisioning
	 * creates in it.
	 */
	storage?: StackStorage;
	/** The dev services a deployed stage runs (`--allow-dev-services`). */
	devServices: DevServiceUse[];
	/**
	 * The stack's OpenObserve, when the stage's telemetry is self-hosted —
	 * every process with a `Telemetry` edge sends its logs and traces to it.
	 */
	logs?: StackLogs;
	/** Where the stage's telemetry goes, when any process uses it. */
	telemetry?: ResolvedTelemetry;
	/**
	 * The stack's Redis, where a declared cache lives in it — every cache
	 * whose URL the stage's secrets do not set.
	 */
	redis?: StackRedis;
	/**
	 * The stage's backups, where it is deployed, runs Postgres and has not
	 * set `deploy.backups.<stage>: false`.
	 */
	backups?: StackBackups;
	/**
	 * The stack's Mailpit inbox, on the local stage where it runs Mailpit:
	 * its web UI, routed through the edge at `mail.<project>.localhost`. A
	 * deployed stage never has one — a dev service's Mailpit stays internal.
	 */
	mailInbox?: StackMailInbox;
	/**
	 * What the stack resolved and says without refusing it: a file server's
	 * stored address that its stage's domain disagrees with. Printed by
	 * whatever composed it.
	 */
	warnings: string[];
}

/** The local stage's Mailpit inbox, as the edge serves it. */
export interface StackMailInbox {
	/** `mail.<project>.localhost` */
	host: string;
	/** What a browser opens, with the edge's port when it is not 443. */
	url: string;
}

/** The label the local stage's Mailpit inbox answers on. */
export const MAIL_INBOX_LABEL = 'mail';

/** Mailpit's web UI and API, inside the stack's network. */
const MAILPIT_WEB_PORT = 8025;

/** An app of the local stage on the host its Mailpit inbox is served at. */
export class MailInboxHostTaken extends GkmError {
	constructor(
		readonly host: string,
		readonly app: string,
	) {
		super(
			`'${app}' answers on ${host}, which the local stage serves its Mailpit ` +
				`inbox at. Give '${app}' another subdomain — '${MAIL_INBOX_LABEL}' is ` +
				`reserved for the inbox on the local stage.`,
		);
		this.name = 'MailInboxHostTaken';
	}
}

/**
 * The services a stack publishes on its engine's loopback, and the port each
 * answers on inside — what gkm reaches from this machine to provision the
 * stack and run its migrations and seeds. Everything else is reached only on
 * the stack's network.
 */
export const LOOPBACK_SERVICES = {
	postgres: 5432,
	minio: 9000,
} as const satisfies Record<string, number>;

/** What a stack's containers run with, and what its role passwords take. */
export interface StackCredential {
	containers: ContainerCredentials;
	seed: string;
}

/** The local stage's stack, without the logins `gkm dev` generates. */
export class LocalCredentialsMissing extends GkmError {
	constructor(readonly stage: string) {
		super(
			`The local stage '${stage}' runs with this machine's generated logins, and none were passed. Load them with loadLocalCredentials(workspace) and pass them as localCredentials.`,
		);
		this.name = 'LocalCredentialsMissing';
	}
}

/**
 * A deployed stage's container logins, derived from its seed like its role
 * passwords — so every deploy of the stage computes the same ones, and no one
 * reading the repo can.
 */
export function derivedCredentials(
	project: string,
	plan: Plan,
	seed: string,
): ContainerCredentials {
	const derive = (purpose: string) =>
		localRolePassword(project, plan, purpose, seed);
	return {
		postgres: { user: postgresSuperuser(project), password: derive('master') },
		minio: { user: `${project}-minio`, password: derive('minio') },
		rabbitmq: { user: LOCAL_RABBITMQ_USER, password: derive('rabbitmq') },
		redis: { password: derive('redis') },
		cacheToken: derive('cache-token'),
		emulator: {
			accessKeyId: EMULATOR_ACCESS_KEY_ID,
			secretAccessKey: derive('emulator'),
		},
		// Never read: a deployed stage's OpenObserve signs in with the root
		// login its secrets hold (`stackLogs`), and the stack hands each process
		// its telemetry keys from that, not from the derivation.
		logs: { email: `admin@${project}`, password: derive('logs') },
	};
}

/** The stack's MinIO, and what is created in it. */
export interface StackStorage {
	user: string;
	password: string;
	/** Each bucket's stage-scoped name. */
	buckets: string[];
	/** The open paths of each served bucket. */
	policies: { bucket: string; open: string[] }[];
	/**
	 * Each bucket by construct id and name, and which of them post their
	 * events to a worker — the notifications gkm writes once MinIO runs.
	 */
	objects: { id: string; name: string }[];
	/** Where MinIO posts each watched bucket's events: on the stack's network. */
	webhooks: ObjectWebhook[];
	/** How long each bucket keeps what is under each prefix. */
	lifecycles: { bucket: string; expire: Readonly<Record<string, number>> }[];
}

export interface StackInput {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	/**
	 * Each Worker's crons', queues' and subscribers' files, from discovery —
	 * which workers run, and which app each is built from.
	 */
	background?: Readonly<Record<string, readonly string[]>>;
	/**
	 * Each Worker's topic subscribers, from discovery — which of them SNS
	 * pushes to decides whether the worker answers on a host of its own.
	 */
	subscribers?: Readonly<Record<string, readonly BoundSubscriber[]>>;
	/**
	 * The SNS subscriptions the deploy made for each worker's pushed
	 * subscribers — worker id → subscriber export → subscription ARN — handed
	 * to the worker as `GKM_SNS_SUBSCRIPTIONS`. A pushed subscriber without
	 * one fails the stack: the worker would mount no route for it.
	 */
	pushSubscriptions?: Readonly<
		Record<string, Readonly<Record<string, string>>>
	>;
	/**
	 * Composed before the deploy has made the subscriptions it is about to
	 * record — to learn where SNS pushes, and with what. No worker is handed
	 * `GKM_SNS_SUBSCRIPTIONS`, so a pushed subscriber without an ARN is not
	 * refused: this stack is read, never run.
	 */
	recordingSubscriptions?: boolean;
	stage: string;
	identity: DeployIdentity;
	images: {
		mode: 'build' | 'pull';
		/**
		 * A release tag, or — building — the commit. Each image carries it with
		 * the stage on (`stageTag`).
		 */
		tag: string;
		registry?: string;
	};
	/** The stage's secrets — set by hand, and what a deployed stage generated. */
	secrets?: StageSecrets | null;
	/**
	 * This machine's generated local logins — required for the local stage,
	 * which runs with the same ones `gkm dev` does. See `localCredentials.ts`.
	 */
	localCredentials?: LocalCredentials;
	/**
	 * gkm's local certificate authority, for the local stage: the CLI's
	 * home's when not given.
	 */
	localAuthority?: LocalAuthorityPaths;
	/**
	 * `--allow-dev-services`: a deployed stage runs the dev service for every
	 * bucket and mail it does not account for. The local stage runs both
	 * regardless.
	 */
	allowDevServices?: boolean;
	/** The edge's published ports. 443 and 80 by default. */
	ports?: {
		https?: number;
		http?: number;
		/** The local stage's OpenObserve port — see `LOGS_PORT_ENV` (`compose/edge.ts`). */
		logs?: number;
	};
	/**
	 * The stack only builds its images, to push them (`--build --push`): no
	 * backend's or worker's runtime environment is resolved and no service
	 * reads an env file, so building needs none of the stage's backend
	 * secrets. A site's build args — its public URLs — are still resolved.
	 */
	buildOnly?: boolean;
	/**
	 * What names this deploy to a site that pre-renders against its stage —
	 * its build's `GKM_PRERENDER_RUN`, so the layer that fetches the stage's
	 * data is built again on every deploy rather than served from cache.
	 */
	prerenderRun?: string;
	/**
	 * For builds: where the images are built from and with what — the build
	 * root, its package manager and turbo. The workspace's root, with pnpm,
	 * when not given.
	 */
	layout?: ImageLayout;
}

/**
 * A value only the stage's secrets can hold, and they do not. With `hint`,
 * a provider on the stage makes it — and the hint names the command that
 * does (`provisionHint`) — rather than it being yours to set.
 */
export class StageSecretMissing extends GkmError {
	constructor(
		readonly app: string,
		readonly key: string,
		readonly stage: string,
		readonly hint?: string,
	) {
		super(
			`'${app}' reads ${key}, and the stage '${stage}' has none. ` +
				(hint
					? `${hint}.`
					: `Nothing in the stack can derive it; set it in the stage's ` +
						`secrets: gkm secrets:set ${key} '…' --stage ${stage}`),
		);
		this.name = 'StageSecretMissing';
	}
}

/** Where a deployed inbox's values come from: the stage's domain, and its secrets. */
export interface DeployedInboxSources {
	/** Who reads them, named in the error when one is missing. */
	reader: string;
	stage: string;
	domain: string | undefined;
	/** The stage's secrets, where the inbox's provider wrote its keys. */
	secrets: Readonly<Record<string, string>>;
	/** What creates a missing key, when a provider does (`provisionHint`). */
	hint?: string;
}

/**
 * One key of a deployed inbox — the one rule every target reads it by.
 *
 * Its domain is the one mail is addressed to: the stage's, or a fixed
 * `subdomain` of it ({@link inboxDomain}). Everything else (where
 * its raw messages are read, its topic's publisher string) is what its
 * provider made and wrote to the stage's secrets; nothing can derive it.
 *
 * @throws {NoDomainForStage} for its domain when the stage has none.
 * @throws {StageSecretMissing} when the provider has not written the key.
 */
export function deployedInboxValue(
	inbox: { id: string; subdomain?: string },
	key: string,
	sources: DeployedInboxSources,
): string {
	if (key === providedKeyFor(inbox.id, 'inbox', 'domain')) {
		if (!sources.domain) throw new NoDomainForStage(sources.stage);
		return inboxDomain(inbox, sources.domain);
	}
	const value = sources.secrets[key];
	if (value === undefined) {
		throw new StageSecretMissing(
			sources.reader,
			key,
			sources.stage,
			sources.hint,
		);
	}
	return value;
}

/**
 * Every deployed inbox's keys, and its topic's publisher string, by key: what
 * a target that provisions nothing of the inbox's (SST) is handed, read by
 * {@link deployedInboxValue} as the compose stack reads each.
 */
export function deployedInboxEnv(
	manifest: ConstructManifest,
	sources: DeployedInboxSources,
): Record<string, string> {
	const env: Record<string, string> = {};
	for (const declaration of Object.values(manifest)) {
		if (declaration.kind !== 'inbox') continue;
		const keys = [
			...(declaration.provides ?? []),
			providedKeyFor(declaration.topic, 'topic', 'publisherConnectionString'),
		];
		for (const key of keys) {
			env[key] = deployedInboxValue(declaration, key, sources);
		}
	}
	return env;
}

/** A deployed stage's secrets with no seed to derive its passwords from. */
export class StageSeedMissing extends GkmError {
	constructor(readonly stage: string) {
		super(
			`The stage '${stage}' has no seed in its secrets, and a deployed stage's ` +
				`database passwords are derived from it. Run gkm compose --stage ${stage} ` +
				`without --dry-run once, or gkm deploy, to generate it.`,
		);
		this.name = 'StageSeedMissing';
	}
}

/** A workspace with no API and no site to run. */
export class NothingToCompose extends GkmError {
	constructor(readonly root: string) {
		super(
			`${root} declares no RestApi, no site and no Worker with work to do, ` +
				`so a stack would run nothing. Mobile apps ship through their own ` +
				`toolchain.`,
		);
		this.name = 'NothingToCompose';
	}
}

/** A value that cannot be written to an env file a line at a time. */
export class EnvValueMultiline extends GkmError {
	constructor(
		readonly app: string,
		readonly key: string,
	) {
		super(
			`${key} for '${app}' spans more than one line, and an env file holds ` +
				`one value per line. Store it on one line — base64, or JSON — and ` +
				`decode it where it is read.`,
		);
		this.name = 'EnvValueMultiline';
	}
}

/** The services a stack's apps wait on. */
const HEALTHY = { condition: 'service_healthy' } as const;

/**
 * What Caddy waits on of each app: that it started, never that it is
 * healthy. Its routes are served whatever an app's health — Caddy's own
 * upstream health checks take one out of rotation — so one app that never
 * turns healthy leaves the others routed, and a site whose health check goes
 * through the edge can turn healthy at all.
 */
const STARTED = { condition: 'service_started' } as const;

/**
 * An app's health check: its own server, asked on 127.0.0.1 — not
 * `localhost`, which resolves to `::1` first in an Alpine container while a
 * server may listen on IPv4 alone.
 */
function probe(port: number, path: string): StackService['healthcheck'] {
	return {
		test: [
			'CMD',
			'wget',
			'-q',
			'-O',
			'/dev/null',
			`http://127.0.0.1:${port}${path}`,
		],
		interval: '5s',
		timeout: '3s',
		retries: 20,
		start_period: '10s',
	};
}

/**
 * What a stage's stack provisions: reconcile's plan, with a server target's
 * backends whatever `deploy.default` says — the stack is one machine running
 * containers, so events are pg-boss beside the declared database, and every
 * cache, one declared from that database included, is in the stack's own
 * Redis.
 */
export function stackPlan(
	workspace: Pick<
		NormalizedWorkspace,
		'stages' | 'protectedSubdomains' | 'domains'
	>,
	manifest: ConstructManifest,
	stage: string,
): Plan {
	// A stage whose domain sits under this one's is a label of it no tenant
	// may take: `staging`, beside every app's own and the configured names.
	const protectedSubdomains = [
		...(workspace.protectedSubdomains ?? []),
		...nestedStageLabels(workspace.domains, stage),
	];
	return planFor(manifest, stage, provisionOrder(manifest), {
		localStage: workspace.stages.local,
		...(protectedSubdomains.length > 0 ? { protectedSubdomains } : {}),
		events: DEFAULT_EVENTS.server,
		cache: STACK_CACHE,
		// The stack brings its own edge; reconcile's would front the host.
		edge: false,
	});
}

/** The stack for one stage. */
export function composeStack(input: StackInput): ComposeStack {
	const { workspace, manifest, stage, identity } = input;
	const local = stage === workspace.stages.local;
	const project = composeProject(identity);
	const custom = input.secrets?.custom ?? {};
	const https = input.ports?.https ?? 443;
	const http = input.ports?.http ?? 80;
	const proxy = proxyFor(workspace.deploy?.compose, stage);
	const certificate = certificateFor(
		workspace.deploy?.compose,
		stage,
		workspace.root,
	);

	// A server target's backends, whatever `deploy.default` says: the stack is
	// one machine running containers, so events are pg-boss beside the
	// declared database — and every cache, one declared from that database
	// included, is in the stack's own Redis.
	const plan = stackPlan(workspace, manifest, stage);
	const byId = new Map(plan.resources.map((r) => [r.id, r]));

	// The local stage's logins are the ones `gkm dev` generated for this
	// machine, so the two run their containers with the same; a deployed
	// stage's are derived from its seed.
	if (local && !input.localCredentials) {
		throw new LocalCredentialsMissing(stage);
	}
	const seed = local ? input.localCredentials!.seed : input.secrets?.seed;
	if (!seed) throw new StageSeedMissing(stage);
	const containers: ContainerCredentials = local
		? input.localCredentials!
		: derivedCredentials(workspace.name, plan, seed);
	const credential: StackCredential = {
		containers: {
			...containers,
			// The stage's own key pair, where it set one, is what MinIO runs as.
			minio: {
				user: custom.AWS_ACCESS_KEY_ID ?? containers.minio.user,
				password: custom.AWS_SECRET_ACCESS_KEY ?? containers.minio.password,
			},
		},
		seed,
	};

	const apps = stackApps(workspace, manifest, plan, {
		local,
		stage,
		https,
		identity,
		images: input.images,
	});
	const workers = stackWorkers(
		workerUnits(workspace, manifest, input.background ?? {}),
		{ stage, identity, images: input.images },
	);
	const processors = stackProcessors(processorUnits(workspace, manifest), {
		manifest,
		stage,
		identity,
		images: input.images,
	});
	if (apps.length === 0 && workers.length === 0 && processors.length === 0) {
		throw new NothingToCompose(workspace.root);
	}

	// Which construct each key belongs to, so a key is resolved by what it is
	// rather than by its spelling.
	const owners = new Map<string, PlannedResource>();
	for (const resource of plan.resources) {
		owners.set(resource.envKey, resource);
		if (resource.kind === 'email') {
			owners.set(providedKeyFor(resource.id, resource.kind, 'from'), resource);
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'inboxUrl'),
				resource,
			);
		}
		// A bucket's signed origin is its own: derived from its connection,
		// wherever that resolved — never the stack's MinIO for a bucket on S3.
		if (resource.kind === 'objects') {
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'signedOrigin'),
				resource,
			);
		}
		// The CDN in front of a file server is the file server's, though it
		// never declares it: only a deploy that put one there writes it.
		if (resource.kind === 'file-server') {
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'cdnDistributionId'),
				resource,
			);
		}
		if (resource.kind === 'external-api') {
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'credentials'),
				resource,
			);
		}
		if (resource.kind === 'inbox') {
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'domain'),
				resource,
			);
		}
		if (resource.kind === 'websocket-api') {
			owners.set(
				providedKeyFor(resource.id, resource.kind, 'publisherConnectionString'),
				resource,
			);
		}
		// Every key a `Maps` construct hands out is its own, whichever role.
		if (resource.kind === 'maps') {
			for (const role of MAPS_ROLES) {
				owners.set(providedKeyFor(resource.id, resource.kind, role), resource);
			}
		}
	}

	const domain = workspace.domains?.[stage];

	// Who holds which Maps key: what each caller's own is read for.
	const mapsHeld = new Set(
		mapsHolders(manifest).map((h) => `${h.maps}:${h.role}:${h.caller}`),
	);

	// Where the stage's telemetry goes, when a process uses a `Telemetry`
	// node: the local stage always to OpenObserve, a deployed one where
	// `deploy.telemetry` says — and OpenObserve when it says nothing.
	const telemetry = resolveStageTelemetry({
		...(workspace.deploy?.telemetry
			? { telemetry: workspace.deploy.telemetry }
			: {}),
		stage,
		local,
		target: 'compose',
		runtime: 'server',
		selfHosted: true,
		used: usesTelemetry(manifest),
	});

	// The log UI, when the stage's telemetry is self-hosted: its root login,
	// how it is reached, and what each process with the edge is handed to send
	// to it.
	const logsBase =
		telemetry?.provider === 'self-hosted'
			? stackLogs({
					config:
						local && input.ports?.logs
							? { ...telemetry.selfHosted, port: input.ports.logs }
							: telemetry.selfHosted,
					stage,
					local,
					project: workspace.name,
					...(domain ? { domain } : {}),
					telemetry: stackTelemetry(manifest),
					custom,
					https,
					...(local ? { localLogin: input.localCredentials!.logs } : {}),
				})
			: undefined;

	// Mail and storage: the local stage runs Mailpit and MinIO for all of it.
	// A deployed stage takes each from its secrets — or, where allowed, from a
	// dev service. Only decided here: whether the stage lacks a key is the
	// deploy's readiness check's to say, once, and a build asks no such thing.
	const services: ExternalServices = local
		? {
				missing: [],
				minio: plan.resources
					.filter((r) => r.kind === 'objects')
					.map((r) => r.id),
				// Mailpit receives for an inbox as it sends for mail.
				mailpit: plan.resources
					.filter((r) => r.kind === 'email' || r.kind === 'inbox')
					.map((r) => r.id),
			}
		: externalServices({
				stage,
				declarations: stageServiceDeclarations({
					manifest,
				}),
				supplied: custom,
				allow: input.allowDevServices === true,
				...(domain ? { domain } : {}),
				providers: stageProviderNotes(workspace, stage),
			});

	// The caches: in the stack's Redis, unless the stage set a cache's URL —
	// a managed Redis — and with every one set, there is no Redis to run.
	const redis = stackRedis({
		plan,
		stage,
		local,
		custom,
		...(local ? { localPassword: input.localCredentials!.redis.password } : {}),
	});

	const infra = [
		...plan.containers
			.filter((c) => !NOT_RUN[c])
			// Run as the stack's own, below, with the stage's login.
			.filter((c) => c !== LOGS_SERVICE)
			.filter((c) => c !== 'minio' || services.minio.length > 0)
			.filter((c) => c !== 'mailpit' || services.mailpit.length > 0)
			.filter((c) => c !== REDIS_SERVICE || redis !== undefined),
		...(logsBase ? [LOGS_SERVICE] : []),
	].sort();

	// The local stage's inbox: Mailpit's web UI on a host of the edge's, as
	// the apps are — `mail.<project>.localhost` — so a link a stack mails
	// can be opened and followed. Never on a deployed stage, where a dev
	// service's Mailpit stays internal.
	const mailInbox: StackMailInbox | undefined =
		local && infra.includes('mailpit')
			? (() => {
					const host = [MAIL_INBOX_LABEL, workspace.name, LOCAL_TLD]
						.filter(Boolean)
						.join('.');
					return {
						host,
						url: `https://${host}${https !== 443 ? `:${https}` : ''}`,
					};
				})()
			: undefined;

	// The stack's MinIO signs with the stage's own key pair where it set one,
	// and otherwise with the stage's login: the local one `gkm dev` generated,
	// or — deployed — one derived from the stage's seed.
	const storage: StackStorage | undefined = infra.includes('minio')
		? (() => {
				const buckets = services.minio
					.map((id) => byId.get(id)?.name)
					.filter((name): name is string => Boolean(name))
					.sort();
				return {
					...credential.containers.minio,
					buckets,
					policies: bucketPolicies(plan).filter((p) =>
						buckets.includes(p.bucket),
					),
					objects: services.minio
						.map((id) => ({ id, name: byId.get(id)?.name }))
						.filter((b): b is { id: string; name: string } => Boolean(b.name))
						.sort((a, b) => a.name.localeCompare(b.name)),
					// Filled once each worker's environment is resolved, below.
					webhooks: [],
					lifecycles: bucketLifecycles(plan).filter((l) =>
						buckets.includes(l.bucket),
					),
				};
			})()
		: undefined;

	// A bucket's events keys, so they resolve by where the bucket lives.
	const bucketEventKeys = new Map<string, string>();
	for (const resource of plan.resources) {
		if (resource.kind !== 'objects') continue;
		bucketEventKeys.set(
			providedKeyFor(resource.id, resource.kind, 'eventsConnectionString'),
			resource.id,
		);
		bucketEventKeys.set(
			providedKeyFor(resource.id, resource.kind, 'eventsToken'),
			resource.id,
		);
	}

	// Each file server over the stack's MinIO, at a host of its own on the
	// edge — the shape it has deployed: a domain serving a bucket.
	const fileServers = new Map<string, { url: string; route: EdgeRoute }>();
	if (storage) {
		for (const resource of plan.resources) {
			if (resource.kind !== 'file-server' || !resource.of) continue;
			if (!services.minio.includes(resource.of)) continue;
			if (custom[resource.envKey] !== undefined) continue;
			const bucket = byId.get(resource.of);
			if (!bucket) continue;

			let host: string;
			if (local) {
				host = hostFor(resource, workspace.name);
			} else {
				if (!domain) throw new NoDomainForStage(stage);
				host = fileServerHost(resource.id, domain);
			}
			fileServers.set(resource.id, {
				url: `https://${host}${local && https !== 443 ? `:${https}` : ''}`,
				route: {
					name: `files-${appKey(resource.id)}`,
					host,
					upstreams: [{ service: 'minio', port: 9000 }],
					streaming: false,
					prefix: `/${bucket.name}`,
				},
			});
		}
	}

	// What the stack says, without stopping, about a value it resolved.
	const warnings: string[] = [];

	// Where each file server answers on this stage. Derived wherever the
	// stage's domain decides it — the stack's MinIO, or the CDN the s3
	// provider puts in front of a bucket at the same host — so an image built
	// ahead of the deploy that rewrites the stored copy (a domain change)
	// inlines the domain it is built for. Otherwise it is what the stage
	// stores: an address set by hand, or a bucket's own endpoint.
	const objectsProvider = stageProvider(workspace, 'objects', stage);
	const onCdn =
		objectsProvider.mode === 'provider' &&
		objectsProvider.name === 's3' &&
		servesOnCdn(objectsProvider.config as S3ObjectsConfig);
	// Where each bucket the s3 provider has not created yet will sign its
	// links: a site or mobile build inlines it, and a protected stage is built
	// on every push, before the release that first deploys it writes the
	// connection the origin is otherwise derived from.
	const plannedOrigins = new Map<string, string>();
	if (
		!local &&
		objectsProvider.mode === 'provider' &&
		objectsProvider.name === 's3'
	) {
		for (const resource of plan.resources) {
			if (resource.kind !== 'objects') continue;
			if (services.minio.includes(resource.id)) continue;
			const connection = providedKeyFor(
				resource.id,
				'objects',
				'connectionString',
			);
			if (custom[connection] !== undefined) continue;
			const origin = plannedSignedOrigin({
				workspace,
				stage,
				scope: identity.scope,
				config: objectsProvider.config as S3ObjectsConfig,
				bucket: resource.id,
			});
			if (origin) {
				plannedOrigins.set(
					providedKeyFor(resource.id, 'objects', 'signedOrigin'),
					origin,
				);
			}
		}
	}
	const fileServerUrls = new Map<string, string>();
	for (const resource of plan.resources) {
		if (resource.kind !== 'file-server') continue;
		const key = resource.envKey;
		const stored = custom[key];
		const inMinio = Boolean(
			resource.of && services.minio.includes(resource.of),
		);
		const derived =
			fileServers.get(resource.id)?.url ??
			(!local && domain
				? `https://${fileServerHost(resource.id, domain)}`
				: undefined);

		if (onCdn && !inMinio && derived) {
			fileServerUrls.set(resource.id, derived);
			if (stored !== undefined && stored !== derived) {
				warnings.push(
					`${key} is stored as ${stored}, and '${resource.id}' answers on ` +
						`${derived} — its CDN on the stage's domain. The stack is built ` +
						`and run with ${derived}; the deploy rewrites the stored copy.`,
				);
			}
			continue;
		}
		if (stored !== undefined) {
			fileServerUrls.set(resource.id, stored);
			// Set by hand — an external file server, or one over the stack's
			// MinIO — and kept. Said when the stage's domain gives another,
			// which is what a previous domain's address looks like.
			const byHand = inMinio || objectsProvider.mode === 'external';
			if (byHand && derived && stored !== derived) {
				warnings.push(
					`${key} is set by hand to ${stored}, and kept. On the stage's ` +
						`domain '${resource.id}' would answer on ${derived}; if ${stored} ` +
						`is a previous domain's, set it again: gkm secrets:set ${key} ` +
						`'${derived}' --stage ${stage}`,
				);
			}
			continue;
		}
		const served = fileServers.get(resource.id)?.url;
		if (served) fileServerUrls.set(resource.id, served);
	}

	// Behind the shared edge, the services it routes to are on a network
	// every stack's public services share, where a bare name — `api` — would
	// be answered by each stack's. They are reached, from the edge and from
	// inside the stack alike, by an alias prefixed with the project.
	const edgeServices = new Set(
		proxy === 'traefik'
			? [
					...apps.flatMap(replicaNames),
					...(fileServers.size > 0 ? ['minio'] : []),
					...(logsBase?.host && logsBase.public ? [LOGS_SERVICE] : []),
					...(mailInbox ? ['mailpit'] : []),
				]
			: [],
	);
	const hostOf = (service: string) =>
		edgeServices.has(service) ? edgeAlias(project, service) : service;
	const logs: StackLogs | undefined = logsBase && {
		...logsBase,
		appEnv: {
			...logsBase.appEnv,
			OTEL_EXPORTER_OTLP_ENDPOINT:
				logsBase.appEnv.OTEL_EXPORTER_OTLP_ENDPOINT.replace(
					`//${LOGS_SERVICE}:`,
					`//${hostOf(LOGS_SERVICE)}:`,
				),
		},
	};

	// Every key the stage resolves, with each app at its public address — what
	// a browser is handed, what an app says it is, and what one app calls
	// another on: through the edge, as it does deployed.
	const derivation = {
		project: workspace.name,
		credentials: credential.containers,
		seed: credential.seed,
		// Mailpit on a deployed stage sends as the stage's domain.
		...(!local && domain ? { mailDomain: domain } : {}),
		// Each watched bucket in the stack's MinIO, whose events it posts to a
		// worker to relay onto the stack's broker.
		relayedBuckets: [
			...watchedBuckets(manifest, input.subscribers ?? {}).keys(),
		].filter((bucket) => services.minio.includes(bucket)),
	};
	const publicAddresses = Object.fromEntries(
		apps.map((app) => [app.id, app.url]),
	);
	// Where each app also answers — its aliases, at the edge's port as its
	// own address is — so a surface trusts a site on every host it serves.
	const aliasAddresses = Object.fromEntries(
		apps.map((app) => [
			app.id,
			(app.aliases ?? []).map(
				(alias) =>
					`https://${alias}${local && https !== 443 ? `:${https}` : ''}`,
			),
		]),
	);
	const outside = networkEnv(
		plan,
		{ ...derivation, addresses: publicAddresses, aliasAddresses },
		hostOf,
	);

	/**
	 * What a key resolves to for one app, from the stage's secrets where only
	 * they can hold it, and the derivations otherwise.
	 */
	const valueFor = (
		app: Pick<StackApp, 'name' | 'id' | 'kind'>,
		key: string,
		owner: PlannedResource | undefined,
	): string | undefined => {
		// The server's address is gkm's own: never in an app's environment.
		if (isReservedStageKey(key)) return undefined;
		// A bucket's events: relayed onto the stack's broker when the bucket is
		// in the stack's MinIO, and otherwise wherever the stage says — a topic
		// the storage publishes to — or nowhere.
		const watching = bucketEventKeys.get(key);
		if (watching) {
			if (custom[key] !== undefined) return custom[key];
			return services.minio.includes(watching) ? outside[key] : undefined;
		}
		// An inbox: locally, Mailpit's API and the project's local domain, as
		// `gkm dev` resolves them. Deployed, where its raw messages are read —
		// the bucket its provider made and wrote to the stage's secrets — and
		// the stage's domain, which mail is addressed to.
		if (owner?.kind === 'inbox') {
			if (local) return outside[key];
			const hint = provisionHint(workspace, 'inbox', stage, owner.id);
			return deployedInboxValue({ id: owner.id, ...owner.inbox }, key, {
				reader: app.name,
				stage,
				domain,
				secrets: custom,
				...(hint ? { hint } : {}),
			});
		}
		// A deployed stage has no inbox: Mailpit runs only locally — not for a
		// backend, a site's bundle or a phone.
		if (!local && owner?.kind === 'email' && key.endsWith('_INBOX_URL')) {
			return undefined;
		}
		// Mail and storage: what the stage set — a real server, a real bucket —
		// and otherwise the dev service it runs, which `services` has already
		// checked it may.
		if (owner && SERVICE_KINDS[owner.kind]) {
			// The distribution the s3 provider put in front of a file server, as
			// it wrote it — none for one over the stack's MinIO, or a stage
			// serving from the bucket's own endpoint: there is no cache to clear.
			if (
				owner.kind === 'file-server' &&
				key === providedKeyFor(owner.id, owner.kind, 'cdnDistributionId')
			) {
				const inMinio = Boolean(owner.of && services.minio.includes(owner.of));
				return onCdn && !inMinio ? custom[key] : undefined;
			}
			// A file server's address is decided once, above, for every process
			// and every site's build alike.
			if (owner.kind === 'file-server') return fileServerUrls.get(owner.id);
			if (custom[key] !== undefined) return custom[key];
			if (owner.kind === 'objects') {
				const origin = providedKeyFor(owner.id, owner.kind, 'signedOrigin');
				if (key === origin) {
					return signedOrigins([owner.id], (k) => valueFor(app, k, owner))[key];
				}
				// The stack's MinIO serves only the buckets it was given: one on a
				// provider is what the provider wrote, or nothing yet.
				if (!services.minio.includes(owner.id)) return undefined;
			}
			return outside[key];
		}

		// A Maps key is its caller's own: the one the stage keeps for it, under
		// the role's name it reads.
		const mapsRole =
			owner?.kind === 'maps' ? mapsRoleOf(owner.id, key) : undefined;
		if (owner && mapsRole) {
			const holder = { maps: owner.id, role: mapsRole, caller: app.id };
			// A phone's key for a platform its app does not declare: none.
			if (!mapsHeld.has(`${owner.id}:${mapsRole}:${app.id}`)) {
				return undefined;
			}
			const value = mapsValue(custom, holder);
			if (value === undefined) {
				throw new StageSecretMissing(
					app.name,
					storedMapsKey(holder),
					stage,
					provisionHint(workspace, 'maps', stage, owner.id),
				);
			}
			return value;
		}

		// Supplied by somebody: a third party's credentials, and — deployed —
		// the secrets the stage generated.
		if (owner && suppliedOnly(owner.kind, owner.id, key, local)) {
			const value = custom[key];
			if (value === undefined) {
				throw new StageSecretMissing(app.name, key, stage);
			}
			return value;
		}

		// Set by hand wins over derived: it is the stage saying what it is.
		if (custom[key] !== undefined) return custom[key];

		// A cache, in the stack's Redis, by its name on the network — and a
		// WebSocket surface's publisher, on its pub/sub.
		if (owner?.kind === 'cache') return redis?.urls[key];
		if (
			owner?.kind === 'websocket-api' &&
			key === providedKeyFor(owner.id, owner.kind, 'publisherConnectionString')
		) {
			return redis?.urls[key];
		}

		// A surface's or a site's address is its public one for every process
		// — a backend, a worker, a site's server — as `gkm dev` hands it.
		return outside[key];
	};

	// What the stage resolves for its `Telemetry` node, before a process is
	// named: the stack's OpenObserve, or the provider `deploy.telemetry` names.
	const telemetryValues: Record<string, string> | undefined = logs
		? telemetryEnv(
				{
					endpoint: logs.appEnv.OTEL_EXPORTER_OTLP_ENDPOINT,
					headers: logs.appEnv.OTEL_EXPORTER_OTLP_HEADERS,
				},
				telemetry?.sampleRate ?? 1,
			)
		: telemetry?.provider === 'otlp'
			? otlpTelemetryEnv(telemetry)
			: undefined;

	/** Each key one backend process reads, resolved for this stage. */
	const valuesFor = (
		app: Pick<StackApp, 'name' | 'id' | 'kind'>,
		keys: ReadonlySet<string>,
	): Record<string, string> => {
		const values: Record<string, string> = {};
		for (const key of [...keys].sort()) {
			// The node's keys are the stage's telemetry, added per process.
			if (isTelemetryKey(key)) continue;
			const owner = owners.get(key) ?? storageOwner(key, plan);
			if ((STORAGE_KEYS as readonly string[]).includes(key)) {
				// The stage's own key pair where it set one — an external bucket
				// signs with it — and otherwise the stack's MinIO's.
				const value = custom[key] ?? storageValue(key, storage);
				if (value !== undefined) values[key] = value;
				continue;
			}

			const value = valueFor(app, key, owner);
			if (value !== undefined) values[key] = value;
		}
		return values;
	};

	// The stage's own keys — set by hand, read with `get('X')` — which every
	// process is handed, as `gkm dev` hands them (`processEnvKeys`).
	const stageKeys = Object.keys(custom);

	for (const app of apps) {
		const site = manifest[app.id];
		if (site?.kind === 'site') {
			const args = publicBuildValues(
				site,
				manifest,
				(key) => valueFor(app, key, owners.get(key)) ?? plannedOrigins.get(key),
				custom,
				// Built here for a deployed stage, an image that cannot say where
				// its pages load files from is refused — not shipped without it.
				{ stage, requireFileOrigins: !local && app.build !== undefined },
			);
			if (app.prerender && input.prerenderRun) {
				args[PRERENDER_RUN_ARG] = input.prerenderRun;
			}
			// A Next build is tagged with its release — the image's tag — and
			// made with the stage's server actions key.
			Object.assign(
				args,
				nextBuildValues(site, stageTag(input.images.tag, stage), custom),
			);
			if (app.build && Object.keys(args).length > 0) app.build.args = args;
			// The build runs before the stack does: none of these answers yet.
			const offline = offlineBuildHosts(site, manifest, (key) =>
				valueFor(app, key, owners.get(key)),
			);
			if (app.build && offline.length > 0) app.build.offlineHosts = offline;
			// A static bundle reads nothing at runtime. A site that runs a server
			// — Next, TanStack Start — reads its edges and the stage's secrets
			// on it, as a backend does; its public values stay build arguments.
			if (!app.runtime) continue;
		}
		// Built to be pushed, an image is every stage's: what it reads at
		// runtime is the deploy's business, not the build's.
		if (input.buildOnly) continue;

		const keys =
			processEnvKeys(manifest, { app: app.name }, stageKeys) ?? new Set();
		const values = valuesFor(app, keys);

		// Telemetry: the stage's, to a backend with an edge to the node. A
		// site's server gets none — the exporter is the API's.
		app.env = {
			...scopeTelemetryEnv(values, {
				uses:
					app.kind !== 'site' && telemetryOf(manifest, app.id) !== undefined,
				serviceName: app.name,
				...(telemetryValues ? { telemetry: telemetryValues } : {}),
			}),
			// The key its build was made with, on a Next site's server alone.
			...(site?.kind === 'site' ? nextRuntimeValues(site, custom) : {}),
			NODE_ENV: 'production',
			PORT: String(app.port),
			STAGE: stage,
		};

		for (const [key, value] of Object.entries(app.env)) {
			if (/[\r\n]/.test(value)) throw new EnvValueMultiline(app.name, key);
		}
	}

	// A mobile app runs on a phone, which has only the public addresses — as
	// a browser does — so its values resolve as a site's do.
	const mobileApps: StackMobileApp[] = [];
	for (const declaration of Object.values(manifest)) {
		if (declaration.kind !== 'mobile-app') continue;
		const app = {
			name: appKey(declaration.id),
			id: declaration.id,
			kind: 'site' as const,
		};
		mobileApps.push({
			name: app.name,
			id: app.id,
			values: publicBuildValues(
				declaration,
				manifest,
				(key) => valueFor(app, key, owners.get(key)) ?? plannedOrigins.get(key),
				custom,
				{ stage },
			),
		});
	}

	// A worker reaches every surface at its public address: it is never one,
	// so no address is its own — unless SNS pushes to it.
	for (const worker of input.buildOnly ? [] : workers) {
		const keys =
			processEnvKeys(manifest, { workers: [worker.id] }, stageKeys) ??
			new Set();
		const resolved = valuesFor(
			{ name: worker.name, id: worker.id, kind: 'rest-api' },
			keys,
		);
		const push = local
			? undefined
			: workerPush(worker, input.subscribers?.[worker.id] ?? [], resolved, {
					stage,
					...(domain ? { domain } : {}),
				});
		if (push) {
			worker.push = push;
			if (proxy === 'traefik') edgeServices.add(worker.name);
		}
		worker.env = {
			...scopeTelemetryEnv(resolved, {
				uses: telemetryOf(manifest, worker.id) !== undefined,
				serviceName: worker.name,
				...(telemetryValues ? { telemetry: telemetryValues } : {}),
			}),
			...(push && !input.recordingSubscriptions
				? {
						[SNS_SUBSCRIPTIONS_KEY]: recordedSubscriptions(
							worker,
							push,
							input.pushSubscriptions?.[worker.id],
						),
					}
				: {}),
			NODE_ENV: 'production',
			PORT: String(worker.port),
			STAGE: stage,
		};
		for (const [key, value] of Object.entries(worker.env)) {
			if (/[\r\n]/.test(value)) throw new EnvValueMultiline(worker.name, key);
		}
	}

	// Each file server's processors: on its own host when the stack's MinIO
	// serves it — their patterns to their container, every other path to the
	// bucket — and otherwise on a host the CDN in front of the bucket reaches,
	// with the secret it sends.
	for (const unit of processors) {
		const served = fileServers.get(unit.id);
		if (served) {
			served.route = {
				...served.route,
				handlers: [
					{
						name: unit.name,
						prefixes: unit.prefixes,
						upstreams: [{ service: unit.name, port: unit.port }],
					},
				],
			};
		} else if (!local && !input.buildOnly) {
			if (!domain) throw new NoDomainForStage(stage);
			const key = originSecretKey(unit.id);
			const secret = custom[key];
			if (!secret) throw new ProcessorOriginSecretMissing(unit.id, key, stage);
			unit.origin = { host: processorOriginHost(unit.id, domain), secret };
		}
		if (proxy === 'traefik' && (served || unit.origin)) {
			edgeServices.add(unit.name);
		}

		if (input.buildOnly) continue;
		const keys =
			processEnvKeys(manifest, { processors: [unit.id] }, stageKeys) ??
			new Set();
		unit.env = {
			// Telemetry: the stage's, when the file server has an edge to the node.
			...scopeTelemetryEnv(
				valuesFor({ name: unit.name, id: unit.id, kind: 'rest-api' }, keys),
				{
					uses: telemetryOf(manifest, unit.id) !== undefined,
					serviceName: unit.name,
					...(telemetryValues ? { telemetry: telemetryValues } : {}),
				},
			),
			NODE_ENV: 'production',
			PORT: String(unit.port),
			STAGE: stage,
		};
		for (const [key, value] of Object.entries(unit.env)) {
			if (/[\r\n]/.test(value)) throw new EnvValueMultiline(unit.name, key);
		}
	}

	// Each watched bucket in the stack's MinIO posts its events to the worker
	// that runs one of its subscribers, across the stack's network — with the
	// token that worker was handed, so the two cannot disagree. Not where its
	// events come from SNS: then the storage publishes them itself.
	if (storage && !input.buildOnly) {
		const watched = watchedBuckets(manifest, input.subscribers ?? {});
		for (const [bucket, workerId] of watched) {
			if (!services.minio.includes(bucket)) continue;
			const worker = workers.find((w) => w.id === workerId);
			const relay =
				worker?.env?.[
					providedKeyFor(bucket, 'objects', 'eventsConnectionString')
				];
			const token =
				worker?.env?.[providedKeyFor(bucket, 'objects', 'eventsToken')];
			if (!worker || !relay || relay.startsWith('sns:') || !token) continue;
			storage.webhooks.push({
				bucket,
				endpoint: `http://${hostOf(worker.name)}:${worker.port}${objectsRoute(bucket)}`,
				token,
			});
		}
	}

	// Mailpit posts what an inbox receives to the worker that runs every
	// inbox subscriber, across the stack's network, with the token that worker
	// was handed. Locally only: deployed, SES publishes to the inbox's topic.
	let inboxRelay: string | undefined;
	if (local && infra.includes('mailpit') && !input.buildOnly) {
		const relayId = inboxRelayWorker(manifest, input.subscribers ?? {});
		const relay = workers.find((w) => w.id === relayId);
		const token = relay?.env?.[INBOX_RELAY_TOKEN_KEY];
		if (relay && token) {
			inboxRelay = inboxWebhookUrl(
				`http://${hostOf(relay.name)}:${relay.port}`,
				token,
			);
		}
	}

	// The stage's certificate, as the proxy's container reads it: its own,
	// where it set one — any stage, either proxy — and otherwise, on the
	// local stage, the one gkm's local CA issues as the stack is written. A
	// deployed stage without one asks Let's Encrypt.
	const tls: EdgeTls =
		certificate || local
			? {
					kind: 'files',
					...(proxy === 'caddy'
						? {
								certFile: `${CADDY_TLS_DIR}/cert.pem`,
								keyFile: `${CADDY_TLS_DIR}/key.pem`,
							}
						: edgeCertificatePaths(project)),
				}
			: { kind: 'acme' };
	// gkm's local CA: the local stage's issuer, unless it set its own.
	const authority =
		local && !certificate
			? (input.localAuthority ?? localAuthorityPaths(gkmHome()))
			: undefined;
	// The root the stage's certificate chains to, on this machine: gkm's, or
	// the one its own certificate names. What the local stack's containers
	// trust for the stage's public hosts.
	const root = authority?.certFile ?? certificate?.caFile;

	// The stage's backups: a deployed stage with Postgres, unless it said
	// `false`. A stack that only builds runs nothing, so has none.
	const backupsChoice = input.buildOnly
		? undefined
		: stageBackups(workspace, manifest, stage);
	const backups =
		backupsChoice?.mode === 'on' && infra.includes('postgres')
			? stackBackups({
					workspace,
					stage,
					project,
					plan,
					backups: backupsChoice.backups,
					custom,
					seed,
					superuser: credential.containers.postgres,
					...(telemetryValues ? { telemetry: telemetryValues } : {}),
				})
			: undefined;

	// The sites behind a password on this stage, each with its login.
	if (!local) {
		for (const app of apps) {
			const site = manifest[app.id];
			if (site?.kind !== 'site') continue;
			const key = sitePasswordKey(manifest, site, stage);
			if (key) app.auth = siteAuth(stage, key, custom);
		}
	}

	// The wildcard site's tenants, on a deployed stage: every label under
	// the domain nothing else answers, and where their certificate comes from.
	const wildcard = local
		? undefined
		: stackWildcard(apps, {
				manifest,
				byId,
				workspace,
				stage,
				proxy,
				certificate: certificate !== undefined,
				hostOf,
			});

	// The CDN in front of the stage's sites. A host it answers resolves to
	// the CDN, which Let's Encrypt's HTTP challenge does not reliably pass
	// through: without a certificate of the stage's own, the shared edge
	// gets each site's over the DNS challenge, through the same provider.
	const cdn = local || input.buildOnly ? undefined : stageCdn(workspace, stage);
	if (cdn?.certificate === 'dns' && !certificate && proxy !== 'traefik') {
		throw new CdnCertificateUnavailable(stage);
	}
	// What a site route is certified with behind it, where it is not the
	// stage's own certificate: the origin certificate, as the proxy reads
	// it, or the DNS challenge through the CDN's DNS.
	const cdnCertificate: EdgeRouteCertificate | undefined =
		!cdn || certificate
			? undefined
			: cdn.certificate === 'dns'
				? { kind: 'dns', provider: cdn.provider }
				: {
						kind: 'files',
						...(proxy === 'caddy'
							? CADDY_ORIGIN_CERTIFICATE
							: edgeOriginCertificatePaths(project)),
					};

	// One route per public host — the data both proxies render.
	const routes: EdgeRoute[] = [
		...apps.map(
			(app): EdgeRoute => ({
				name: app.name,
				host: app.host,
				...(app.aliases?.length ? { aliases: app.aliases } : {}),
				...(app.redirects?.length
					? {
							// Only a site has redirects, so its URL is the https origin.
							redirects: { hosts: app.redirects, to: app.url },
						}
					: {}),
				...(wildcard?.site === app.id ? { wildcard: wildcard.edge } : {}),
				...(cdnCertificate && app.kind === 'site'
					? { certificate: cdnCertificate }
					: {}),
				upstreams: replicaNames(app).map((service) => ({
					service,
					port: app.port,
				})),
				streaming: true,
				...(app.auth
					? { auth: { user: app.auth.user, hash: app.auth.hash } }
					: {}),
				...(app.limits ? { limits: app.limits } : {}),
				health: app.kind === 'site' ? '/' : '/health',
			}),
		),
		...[...fileServers.values()].map(({ route }) => route),
		...processors.flatMap(({ name, port, prefixes, origin }): EdgeRoute[] =>
			origin
				? [
						{
							name,
							host: origin.host,
							upstreams: [{ service: name, port }],
							streaming: false,
							prefixes,
							requireHeader: {
								name: ORIGIN_VERIFY_HEADER,
								value: origin.secret,
							},
							health: '/health',
						},
					]
				: [],
		),
		...workers.flatMap(({ name, port, push }): EdgeRoute[] =>
			push
				? [
						{
							name,
							host: push.host,
							upstreams: [{ service: name, port }],
							streaming: false,
							paths: push.paths,
							health: '/health',
						},
					]
				: [],
		),
		...(logs?.host && logs.public
			? [
					{
						name: LOGS_SERVICE,
						host: logs.host,
						upstreams: [{ service: LOGS_SERVICE, port: LOGS_PORT }],
						streaming: true,
						allow: logs.public.allow,
					},
				]
			: []),
	];
	if (mailInbox) {
		// Before every other route is checked against every other, so an app
		// on the inbox's host is told what the host is for.
		const taken = routes.find((route) =>
			routeHosts(route).includes(mailInbox.host),
		);
		if (taken) throw new MailInboxHostTaken(mailInbox.host, taken.name);
		routes.push({
			name: 'mailpit',
			host: mailInbox.host,
			upstreams: [{ service: 'mailpit', port: MAILPIT_WEB_PORT }],
			// Its UI follows new mail live, over a websocket.
			streaming: true,
		});
	}
	assertHostsUnique(routes);
	const layout = input.layout ?? defaultLayout(workspace.root);
	const compose = stackFile({
		project,
		plan,
		infra,
		apps,
		workers,
		processors,
		credentials: credential.containers,
		...(storage ? { storage } : {}),
		...(inboxRelay ? { inboxRelay } : {}),
		...(logs ? { logs } : {}),
		...(redis ? { redis } : {}),
		...(backups ? { backups } : {}),
		https,
		http,
		composeDir: join(workspace.root, stackDir(stage)),
		buildRoot: layout.buildRoot,
		workspaceRoot: workspace.root,
		envFiles: !input.buildOnly,
		proxy,
		edge: new Map(
			[...edgeServices].map((service) => [service, hostOf(service)]),
		),
		// The local stage's own public hosts, which a container's own loopback
		// would answer, and the root their certificate chains to.
		...(local
			? {
					localEdge: {
						hosts: stackPublicHosts(routes),
						...(root ? { authority: root } : {}),
					},
				}
			: {}),
	});

	const dockerfiles: Record<string, string> = {};
	for (const app of apps) {
		if (!app.build) continue;
		// The same Dockerfile `gkm docker` writes: the image is built inside
		// Docker from a pruned slice of the build root, and nothing is built
		// here first.
		dockerfiles[app.build.dockerfile] = appDockerfile(
			app.name,
			workspace.apps[app.name]!,
			{
				layout,
				workspaceRoot: workspace.root,
				apps: workspace.apps,
				manifest,
				cache: STACK_CACHE,
				// A site's clients trace at this stage's sample rate.
				workspace,
				stage,
				// Every build argument the site is handed, declared, or the
				// build drops it — but the run it is pre-rendered for, which
				// its Dockerfile declares itself.
				...(app.kind === 'site' && app.build.args
					? {
							publicUrlArgs: Object.keys(app.build.args).filter(
								(key) => key !== PRERENDER_RUN_ARG,
							),
						}
					: {}),
			},
		);
	}
	for (const worker of workers) {
		if (!worker.build) continue;
		dockerfiles[worker.build.dockerfile] = workerDockerfile(
			{ id: worker.id, name: worker.name, app: worker.host },
			workspace.apps[worker.host]!,
			{
				layout,
				workspaceRoot: workspace.root,
				manifest,
				cache: STACK_CACHE,
			},
		);
	}
	for (const unit of processors) {
		if (!unit.build) continue;
		dockerfiles[unit.build.dockerfile] = processorDockerfile(
			{ id: unit.id, name: unit.name, app: unit.host },
			workspace.apps[unit.host]!,
			{
				layout,
				workspaceRoot: workspace.root,
				manifest,
				cache: STACK_CACHE,
			},
		);
	}

	return {
		project,
		stage,
		local,
		...(authority ? { authority } : {}),
		apps,
		workers,
		processors,
		mobileApps,
		infra,
		compose,
		proxy,
		routes,
		...(wildcard
			? {
					wildcard: {
						site: wildcard.site,
						host: `*.${wildcard.edge.domain}`,
						tls: wildcard.edge.tls.kind,
					},
				}
			: {}),
		...(cdn
			? {
					cdn: {
						provider: cdn.provider,
						zone: cdn.zone,
						certificate: certificate ? 'stage' : cdn.certificate,
						hosts: apps
							.filter((app) => app.kind === 'site')
							.flatMap((app) => {
								const route = routes.find((r) => r.name === app.name);
								return route ? routeHosts(route) : [];
							})
							.map((host) => host.toLowerCase()),
					},
				}
			: {}),
		...(proxy === 'caddy'
			? {
					caddyfile: edgeCaddyfile(routes, {
						tls,
						edgeToken: outside[EDGE_TOKEN_KEY],
						...(local ? { redirects: false } : {}),
					}),
				}
			: {
					traefik: traefikDynamicFile(routes, {
						project,
						tls,
						edgeToken: outside[EDGE_TOKEN_KEY],
					}),
				}),
		...(certificate ? { tls: certificate } : {}),
		dockerfiles,
		plan,
		credential,
		resolution: {
			...derivation,
			// A file server at its address, as the apps are handed it.
			addresses: {
				...publicAddresses,
				...Object.fromEntries(fileServerUrls),
			},
		},
		...(storage ? { storage } : {}),
		devServices: local ? [] : devServicesUsed(services),
		...(logs ? { logs } : {}),
		...(telemetry ? { telemetry } : {}),
		...(redis ? { redis } : {}),
		...(backups ? { backups } : {}),
		...(mailInbox ? { mailInbox } : {}),
		warnings,
	};
}

/** The stack's MinIO's value for one of the S3 client's keys. */
function storageValue(
	key: string,
	storage: StackStorage | undefined,
): string | undefined {
	if (!storage) return undefined;
	if (key === 'AWS_ACCESS_KEY_ID') return storage.user;
	if (key === 'AWS_SECRET_ACCESS_KEY') return storage.password;
	if (key === 'AWS_REGION') return MINIO_REGION;
	return undefined;
}

/** Which bucket an S3 credential key belongs to — the first one declared. */
function storageOwner(key: string, plan: Plan): PlannedResource | undefined {
	if (!(STORAGE_KEYS as readonly string[]).includes(key)) return undefined;
	return plan.resources.find((r) => r.kind === 'objects');
}

/** The apps a stack runs: every API and every site, at its stage address. */
function stackApps(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	plan: Plan,
	options: {
		local: boolean;
		stage: string;
		https: number;
		identity: DeployIdentity;
		images: StackInput['images'];
	},
): StackApp[] {
	const apps: StackApp[] = [];
	const resources = new Map(plan.resources.map((r) => [r.id, r]));

	for (const [id, declaration] of Object.entries(manifest)) {
		if (
			declaration.kind !== 'rest-api' &&
			declaration.kind !== 'websocket-api' &&
			declaration.kind !== 'site'
		)
			continue;

		const name = appKey(id);
		const app = workspace.apps[name];
		const resource = resources.get(id);
		if (!app || !resource || !app.port) continue;

		const { host, aliases, redirects } = appHosts(
			name,
			app,
			workspace,
			resource,
			options,
		);
		const site = declaration.kind === 'site';
		const { ref, tag } = stackImage(name, options);

		apps.push({
			app: name,
			name,
			id,
			kind: declaration.kind,
			...(declaration.kind === 'site' ? { variant: declaration.variant } : {}),
			replicas:
				declaration.kind === 'websocket-api' ? (declaration.replicas ?? 1) : 1,
			...(declaration.kind === 'websocket-api' && declaration.limits
				? { limits: declaration.limits }
				: {}),
			runtime: !site || runsServer(declaration),
			path: app.path,
			port: app.port,
			host,
			...(aliases.length ? { aliases } : {}),
			...(redirects.length ? { redirects } : {}),
			url: `${declaration.kind === 'websocket-api' ? 'wss' : 'https'}://${host}${options.local && options.https !== 443 ? `:${options.https}` : ''}`,
			ref,
			tag,
			...(options.images.mode === 'build'
				? {
						build: {
							dockerfile: `${stackDir(options.stage)}/Dockerfile.${name}`,
						},
					}
				: {}),
		});
	}

	// A site built against its stage waits on each app its edges name.
	const byId = new Map(apps.map((app) => [app.id, app.name]));
	for (const app of apps) {
		const declaration = manifest[app.id];
		if (declaration?.kind !== 'site' || declaration.prerender !== 'stage') {
			continue;
		}
		const against = declaration.dependencies
			.map(({ target }) => byId.get(target))
			.filter((name): name is string => !!name && name !== app.name);
		app.prerender = { against: [...new Set(against)].sort() };
	}

	return apps.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Where SNS pushes to a worker on a deployed stage, or nothing when it pushes
 * to none of its subscribers.
 *
 * A subscriber is pushed to when the connection string its deliveries come
 * from — its topic's, or its bucket's events — as this stage resolved it for
 * the worker, is an SNS one — the same test the worker's own
 * startup makes, so the edge exposes a route exactly when the worker mounts
 * it. Each such route, and nothing else the worker serves, answers on
 * `<worker>.<domain>`.
 */
export function workerPush(
	worker: Pick<StackWorker, 'name'>,
	subscribers: readonly BoundSubscriber[],
	env: Readonly<Record<string, string>>,
	options: { stage: string; domain?: string },
): WorkerPush | undefined {
	const pushed = subscribers
		.filter(({ connectionKey }) => env[connectionKey]?.startsWith('sns:'))
		.filter(
			(subscriber, index, all) =>
				all.findIndex((s) => s.name === subscriber.name) === index,
		)
		.sort((a, b) => a.name.localeCompare(b.name));
	if (pushed.length === 0) return undefined;
	if (!options.domain) throw new NoDomainForStage(options.stage);

	const host = `${worker.name}.${options.domain}`;
	const url = `https://${host}`;
	return {
		host,
		url,
		paths: pushed.map(({ name }) => subscriberRoute(name)),
		subscribers: pushed.map(({ name, connectionKey, events }) => ({
			name,
			connectionKey,
			endpoint: `${url}${subscriberRoute(name)}`,
			...(events ? { events } : {}),
		})),
	};
}

/** A pushed subscriber the deploy recorded no SNS subscription for. */
export class PushSubscriptionMissing extends GkmError {
	constructor(
		readonly worker: string,
		readonly subscriber: string,
	) {
		super(
			`SNS pushes to '${subscriber}' on the worker '${worker}', and the ` +
				`deploy recorded no subscription for it, so the worker would mount ` +
				`no route and SNS would deliver nowhere. Deploy the stage, which ` +
				`subscribes each pushed subscriber and records its ARN.`,
		);
		this.name = 'PushSubscriptionMissing';
	}
}

/**
 * The worker's `GKM_SNS_SUBSCRIPTIONS`: each pushed subscriber's recorded
 * subscription ARN, and nothing for a subscriber it does not run.
 *
 * @throws {PushSubscriptionMissing} when one has none
 */
function recordedSubscriptions(
	worker: Pick<StackWorker, 'name'>,
	push: WorkerPush,
	recorded: Readonly<Record<string, string>> = {},
): string {
	const arns: Record<string, string> = {};
	for (const { name } of push.subscribers) {
		const arn = recorded[name];
		if (!arn) throw new PushSubscriptionMissing(worker.name, name);
		arns[name] = arn;
	}
	return JSON.stringify(arns);
}

/**
 * A wildcard site on a deployed stage with nowhere to get a certificate for
 * its tenants' hosts from. Let's Encrypt issues a wildcard certificate only
 * over the DNS challenge, so the stage either brings its own or gives the
 * proxy a way to get one. On the stack's own Caddy that is a certificate per
 * host on demand, and only there is the site's `hosts` route required: the
 * one place the rule lives.
 */
export class WildcardSiteCertificateMissing extends GkmError {
	constructor(
		readonly site: string,
		readonly stage: string,
		readonly proxy: ComposeProxy,
		readonly domain: string,
	) {
		super(
			proxy === 'traefik'
				? `'${site}' answers on every subdomain of ${domain}, and '${stage}' ` +
						`has no certificate for them. Set deploy.compose.tls for ` +
						`'${stage}' to a *.${domain} certificate, or manage ${domain} ` +
						`with dns: { '<root domain>': { provider: ${Object.keys(
							ACME_DNS_CHALLENGES,
						)
							.map((p) => `'${p}'`)
							.join(' | ')} } } so the shared edge gets one over the ` +
						`DNS challenge.`
				: `'${site}' answers on every subdomain of ${domain}, and '${stage}' ` +
						`has no certificate for them. Set deploy.compose.tls for ` +
						`'${stage}' to a *.${domain} certificate, or let Caddy get ` +
						`one per tenant on demand by giving the site \`hosts\` — ` +
						`\`hosts: { surface: api, path: '/tenants/hosts' }\`, a GET ` +
						`route answering 200 for a tenant. On-demand certificates ` +
						`need it: Caddy asks it before issuing one, so no request ` +
						`can make it get certificates for hosts that are no tenant.`,
		);
		this.name = 'WildcardSiteCertificateMissing';
	}
}

/**
 * A deployed stage's wildcard site, as its edge serves it: the labels it
 * never takes, and its certificate — the stage's own (`deploy.compose.tls`)
 * first; then, on the shared Traefik edge, a `*.<domain>` one over the DNS
 * challenge when a provider the edge can answer it through manages the
 * domain (`ACME_DNS_CHALLENGES`); on the stack's own Caddy, one
 * per host on demand, asked of the site's `hosts` route. That last is the
 * only certificate that needs `hosts`: behind a wildcard one every label but
 * the protected ones reaches the site, and the app answers an unknown tenant.
 *
 * @throws {WildcardSiteCertificateMissing} when neither applies
 */
function stackWildcard(
	apps: readonly StackApp[],
	options: {
		manifest: ConstructManifest;
		byId: ReadonlyMap<string, PlannedResource>;
		workspace: NormalizedWorkspace;
		stage: string;
		proxy: ComposeProxy;
		certificate: boolean;
		hostOf: (service: string) => string;
	},
): { site: string; edge: EdgeWildcard } | undefined {
	const { manifest, workspace, stage, proxy } = options;
	const app = apps.find((a) => isWildcardSite(manifest[a.id]));
	if (!app) return undefined;
	const declaration = manifest[app.id];
	if (!isWildcardSite(declaration)) return undefined;

	const domain = workspace.domains?.[stage];
	if (!domain) throw new NoDomainForStage(stage);
	const except = options.byId.get(app.id)?.protectedSubdomains ?? [];

	const tls = ((): EdgeWildcard['tls'] => {
		if (options.certificate) return { kind: 'stage' };
		if (proxy === 'traefik') {
			const zone = acmeDnsZone(workspace, stage);
			if (zone) return { kind: 'dns', provider: zone.provider };
		} else if (declaration.hosts) {
			const surface = apps.find((a) => a.id === declaration.hosts?.surface);
			if (surface) {
				return {
					kind: 'on-demand',
					ask: `http://${options.hostOf(surface.name)}:${surface.port}${declaration.hosts.path}`,
				};
			}
		}
		throw new WildcardSiteCertificateMissing(app.id, stage, proxy, domain);
	})();

	return { site: app.id, edge: { domain, except, tls } };
}

/**
 * The first label under `stage`'s domain of every other stage's domain that
 * sits beneath it — `staging` for `staging.example.com` (or
 * `a.staging.example.com`) under `example.com`.
 */
export function nestedStageLabels(
	domains: NormalizedWorkspace['domains'],
	stage: string,
): string[] {
	const own = domains?.[stage]?.toLowerCase();
	if (!own) return [];
	const labels = new Set<string>();
	for (const [other, domain] of Object.entries(domains ?? {})) {
		if (other === stage || !domain) continue;
		const lower = domain.toLowerCase();
		if (!lower.endsWith(`.${own}`)) continue;
		const rest = lower.slice(0, -(own.length + 1)).split('.');
		labels.add(rest.at(-1)!);
	}
	return [...labels].sort();
}

/** Two constructs the edge would answer on one host. */
export class EdgeHostTaken extends GkmError {
	constructor(
		readonly host: string,
		readonly first: string,
		readonly second: string,
	) {
		super(
			`'${first}' and '${second}' would both answer on ${host}, and the ` +
				`edge can send a host to only one of them. Give one a subdomain of ` +
				`its own, or rename it.`,
		);
		this.name = 'EdgeHostTaken';
	}
}

/**
 * Refuse a stack where one host would be routed to two services — every
 * host of every route, its aliases and redirects included.
 */
function assertHostsUnique(routes: readonly EdgeRoute[]): void {
	const claimed = new Map<string, string>();
	for (const route of routes) {
		for (const host of routeHosts(route)) {
			const first = claimed.get(host);
			if (first !== undefined && first !== route.name) {
				throw new EdgeHostTaken(host, first, route.name);
			}
			claimed.set(host, route.name);
		}
	}
}

/**
 * The image an app, worker or processor runs on the stage: the release's tag
 * with the stage on it (`stageTag`), as every target names its images.
 */
function stackImage(
	name: string,
	options: {
		stage: string;
		identity: DeployIdentity;
		images: StackInput['images'];
	},
): Pick<AppImage, 'ref' | 'tag'> {
	const tag = stageTag(options.images.tag, options.stage);
	return {
		ref: validateImageRef(
			imageRef(options.identity, name, options.images.registry, tag),
		),
		tag,
	};
}

/** Each processor unit's image, and where it is built from. */
function stackProcessors(
	units: readonly ProcessorUnit[],
	options: {
		manifest: ConstructManifest;
		stage: string;
		identity: DeployIdentity;
		images: StackInput['images'];
	},
): StackProcessor[] {
	return units.map((unit) => {
		const server = options.manifest[unit.id];
		const processors =
			server?.kind === 'file-server' ? (server.processors ?? []) : [];
		return {
			app: unit.name,
			name: unit.name,
			id: unit.id,
			host: unit.app,
			port: PROCESSOR_PORT,
			prefixes: [...new Set(processors.map((p) => p.prefix))].sort(),
			...stackImage(unit.name, options),
			...(options.images.mode === 'build'
				? {
						build: {
							dockerfile: `${stackDir(options.stage)}/Dockerfile.${unit.name}`,
						},
					}
				: {}),
		};
	});
}

/** Each worker's image, and where it is built from. */
function stackWorkers(
	units: readonly WorkerUnit[],
	options: {
		stage: string;
		identity: DeployIdentity;
		images: StackInput['images'];
	},
): StackWorker[] {
	return units.map((unit) => ({
		app: unit.name,
		name: unit.name,
		id: unit.id,
		host: unit.app,
		port: WORKER_PORT,
		...stackImage(unit.name, options),
		...(options.images.mode === 'build'
			? {
					build: {
						dockerfile: `${stackDir(options.stage)}/Dockerfile.${unit.name}`,
					},
				}
			: {}),
	}));
}

/**
 * Where the construct `id`'s app answers on `stage` — the host its
 * `<ID>_URL` is built on, the stack's own answer: the local edge's
 * `*.localhost` name for the local stage, the stage's domain for any other.
 * What a provider asks when it restricts something to an app's host.
 *
 * @throws {NoDomainForStage} for a deployed stage with no domain for it
 */
export function appHostOn(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	id: string,
): string | undefined {
	const name = appKey(id);
	const app = workspace.apps[name];
	const resource = stackPlan(workspace, manifest, stage).resources.find(
		(r) => r.id === id,
	);
	if (!app || !resource) return undefined;
	return appHosts(name, app, workspace, resource, {
		local: stage === workspace.stages.local,
		stage,
	}).host;
}

/**
 * The hosts an app answers on for a stage: the `gkm dev` edge's
 * `*.localhost` names for the local stage (`hostsFor`), and the stage's
 * domain — by the same rule a deploy follows — for any other. Its aliases
 * and redirects are labels under the stage's domain, as its own is.
 */
function appHosts(
	name: string,
	app: NormalizedAppConfig,
	workspace: NormalizedWorkspace,
	resource: PlannedResource,
	options: { local: boolean; stage: string },
): ResourceHosts {
	if (options.local) return hostsFor(resource, workspace.name);
	const domain = workspace.domains?.[options.stage];
	// Every label under the stage's domain, never the domain itself: a
	// wildcard site is no stage's root, whatever else the project has.
	if (resource.subdomain === WILDCARD_SUBDOMAIN) {
		if (!domain) throw new NoDomainForStage(options.stage);
		return {
			host: `${WILDCARD_SUBDOMAIN}.${domain}`,
			aliases: [],
			redirects: [],
		};
	}

	const host = resolveHost(
		name,
		app,
		options.stage,
		workspace.domains,
		isMainFrontendApp(name, app, workspace.apps),
	);
	const under = (label: string) => {
		if (!domain) throw new NoDomainForStage(options.stage);
		return `${label}.${domain}`;
	};
	return {
		host,
		aliases: (resource.aliases ?? []).map(under),
		redirects: (resource.redirects ?? []).map(under),
	};
}

/** An app's compose services, one per replica: `api`, `api-2`, `api-3`. */
export function replicaNames(
	app: Pick<StackApp, 'name' | 'replicas'>,
): string[] {
	return [
		app.name,
		...Array.from(
			{ length: app.replicas - 1 },
			(_, i) => `${app.name}-${i + 2}`,
		),
	];
}

/** Where an app container reads gkm's root certificate: mounted read-only. */
export const LOCAL_CA_IN_CONTAINER = '/etc/gkm/local-ca.pem';

/**
 * The local stage's public hosts a container can be pointed at: every
 * route's but a wildcard's, which no host entry can name.
 */
function stackPublicHosts(routes: readonly EdgeRoute[]): string[] {
	return [...new Set(routes.flatMap(routeHosts))]
		.filter((host) => !host.startsWith('*.'))
		.sort();
}

/**
 * What a local stack's container needs to call the stage's own public hosts —
 * `https://api.<project>.localhost`, which a site's server-side code is
 * handed because a browser is.
 *
 * Inside a container `*.localhost` is its own loopback, so each host is
 * resolved to the host's gateway, where the edge — the stack's Caddy, or the
 * shared Traefik edge — publishes its ports. Not a network alias on the edge:
 * the address may carry the edge's published port
 * (`https://api.shop.localhost:8443`), which only the host answers on. And the
 * container trusts the root the edge's certificate chains to — gkm's, or the
 * one the stage's own certificate names — its public certificate, never a
 * key, mounted read-only.
 */
export function localEdgeAccess(edge: {
	hosts: readonly string[];
	authority?: string;
}): {
	extra_hosts: string[];
	volumes: string[];
	environment: Record<string, string>;
} {
	return {
		extra_hosts: edge.hosts.map((host) => `${host}:host-gateway`),
		volumes: edge.authority
			? [`${edge.authority}:${LOCAL_CA_IN_CONTAINER}:ro`]
			: [],
		environment: edge.authority
			? { NODE_EXTRA_CA_CERTS: LOCAL_CA_IN_CONTAINER }
			: {},
	};
}

/**
 * What the build of a site that pre-renders against its stage needs to reach
 * the stage's public hosts. A deployed stage's resolve and are trusted as
 * anywhere. The local stage's are `*.localhost` — the build's own loopback —
 * so each is pointed at the host's gateway, where the edge publishes its
 * ports, and the build is handed the root the edge's certificate chains to,
 * as {@link localEdgeAccess} hands a container both.
 *
 * Not the stack's network: BuildKit builds on none but its own.
 */
function prerenderBuildAccess(edge?: {
	hosts: readonly string[];
	authority?: string;
}): { extra_hosts?: string[]; secrets?: string[] } {
	if (!edge) return {};
	const { extra_hosts } = localEdgeAccess(edge);
	return {
		...(extra_hosts.length ? { extra_hosts } : {}),
		...(edge.authority ? { secrets: [LOCAL_CA_BUILD_SECRET] } : {}),
	};
}

/** The compose document: the infrastructure, the apps, and the edge. */
function stackFile(options: {
	project: string;
	plan: Plan;
	infra: readonly string[];
	apps: readonly StackApp[];
	workers: readonly StackWorker[];
	processors: readonly StackProcessor[];
	credentials: ContainerCredentials;
	storage?: StackStorage;
	/** Mailpit's webhook: the inbox relay worker on the stack's network. */
	inboxRelay?: string;
	logs?: StackLogs;
	redis?: StackRedis;
	backups?: StackBackups;
	https: number;
	http: number;
	composeDir: string;
	buildRoot: string;
	workspaceRoot: string;
	/** Whether services read env files — not in a stack that only builds. */
	envFiles: boolean;
	proxy: ComposeProxy;
	/** Behind the shared edge: each service it routes to, and its alias. */
	edge: ReadonlyMap<string, string>;
	/**
	 * The local stage: its public hosts, and the root its certificate chains
	 * to on this machine — see {@link localEdgeAccess}.
	 */
	localEdge?: { hosts: readonly string[]; authority?: string };
}): StackFile {
	const { project, plan, apps } = options;
	// What reconcile defines; OpenObserve is the stack's own.
	const infra = options.infra.filter((name) => name !== LOGS_SERVICE);

	// Reconcile's definitions — images, health checks, volumes — with nothing
	// published to the host. Ports are allocation's business there; here the
	// edge is the only way in.
	const derived = composeFor(
		{ ...plan, containers: [...infra] },
		{
			project,
			ports: Object.fromEntries(
				portKeys(infra, plan.fakes).map((key) => [key, 0]),
			),
			credentials: options.credentials,
		},
	);

	const services: Record<string, StackService> = {};
	const volumes: Record<string, Record<string, never>> = {
		...derived.volumes,
		...(options.proxy === 'caddy'
			? { 'caddy-data': {}, 'caddy-config': {} }
			: {}),
		...(options.logs ? { 'openobserve-data': {} } : {}),
	};

	for (const name of infra) {
		const {
			ports: _ports,
			depends_on,
			profiles: _profiles,
			...service
		} = derived.services[name]!;
		services[name] = {
			...service,
			...(depends_on?.length
				? {
						depends_on: Object.fromEntries(
							depends_on.map((dep) => [dep, HEALTHY]),
						),
					}
				: {}),
		};
	}

	const postgres = services.postgres;
	if (postgres) {
		// Loopback only, on a port Docker picks: gkm creates the databases and
		// roles and runs the migrations from this machine, and nothing else
		// should reach the database from outside the stack.
		postgres.ports = [`127.0.0.1::${LOOPBACK_SERVICES.postgres}`];
		// Point-in-time recovery: built with WAL-G, archiving its WAL.
		if (options.backups?.pitr) {
			services.postgres = withArchiving(
				postgres,
				options.backups.pitr,
				options.envFiles,
			);
		}
	}

	const minio = services.minio;
	if (minio && options.storage) {
		minio.environment = {
			...minio.environment,
			MINIO_ROOT_USER: options.storage.user,
			MINIO_ROOT_PASSWORD: options.storage.password,
			// Where each watched bucket's events are posted: a worker, on the
			// stack's network. In the environment, so a change recreates MinIO.
			...minioWebhookEnv(options.storage.webhooks),
		};
		// Loopback only, like Postgres: gkm creates the buckets and their
		// policies from this machine. The apps reach it on the network, and a
		// browser through a file server's host on the edge.
		minio.ports = [`127.0.0.1::${LOOPBACK_SERVICES.minio}`];
	}

	const mailpit = services.mailpit;
	if (mailpit && options.inboxRelay) {
		mailpit.environment = {
			...mailpit.environment,
			MP_WEBHOOK_URL: options.inboxRelay,
		};
	}

	// Its own definition rather than reconcile's: `gkm dev`'s Redis is an
	// open, unbounded scratch store; this one is a production cache.
	if (services[REDIS_SERVICE] && options.redis) {
		services[REDIS_SERVICE] = redisService(options.redis);
	}

	// Started with the infrastructure, but nothing waits on it: an app whose
	// telemetry cannot be delivered still serves.
	if (options.logs) services[LOGS_SERVICE] = logsService(options.logs);

	// The stage's backups: on the stack's network, from nothing on the host.
	if (options.backups) {
		services[BACKUPS_SERVICE] = backupsService(
			options.backups,
			options.envFiles,
		);
	}

	for (const app of apps) {
		const definition: StackService = {
			image: app.ref,
			...(app.build
				? {
						build: {
							...composeBuildPaths({
								composeDir: options.composeDir,
								buildRoot: options.buildRoot,
								workspaceRoot: options.workspaceRoot,
								dockerfile: app.build.dockerfile,
							}),
							...(app.build.args ? { args: app.build.args } : {}),
							...(app.build.offlineHosts
								? {
										extra_hosts: app.build.offlineHosts.map(
											(host) => `${host}:${OFFLINE_BUILD_ADDRESS}`,
										),
									}
								: {}),
							// Built once its APIs answer, it reaches them as the stack's
							// containers do — see `prerenderBuildAccess`.
							...(app.prerender ? prerenderBuildAccess(options.localEdge) : {}),
						},
					}
				: {}),
			restart: 'unless-stopped',
			// A static site is a bundle and reads nothing at runtime; a backend,
			// and a site that runs a server, reads exactly the keys in its own
			// file. Only a backend waits on the stack's services.
			...(app.runtime
				? {
						env_file: [{ path: `./${app.name}.env`, format: 'raw' as const }],
					}
				: {}),
			...(app.kind !== 'site' && infra.length
				? {
						depends_on: Object.fromEntries(
							infra.map((name) => [name, HEALTHY]),
						),
					}
				: {}),
			healthcheck: probe(app.port, app.kind === 'site' ? '/' : '/health'),
			// Every socket is a descriptor, and Docker's default soft limit is
			// 1024 wherever the engine was not told otherwise.
			...(app.kind === 'websocket-api' ? { ulimits: { nofile: NOFILE } } : {}),
		};
		// Each replica the same service under its own name: one image, one
		// env file, and an upstream each.
		for (const name of replicaNames(app)) services[name] = { ...definition };
	}

	// A worker or a processor unit: no published port — its health check is
	// Docker's, and the edge reaches it only on the paths it routes there.
	for (const worker of [...options.workers, ...options.processors]) {
		services[worker.name] = {
			image: worker.ref,
			...(worker.build
				? {
						build: composeBuildPaths({
							composeDir: options.composeDir,
							buildRoot: options.buildRoot,
							workspaceRoot: options.workspaceRoot,
							dockerfile: worker.build.dockerfile,
						}),
					}
				: {}),
			restart: 'unless-stopped',
			env_file: [{ path: `./${worker.name}.env`, format: 'raw' as const }],
			...(infra.length
				? {
						depends_on: Object.fromEntries(
							infra.map((name) => [name, HEALTHY]),
						),
					}
				: {}),
			healthcheck: probe(worker.port, '/health'),
		};
	}

	// Every container that runs the stage's code reaches its public hosts as
	// a browser does — through the edge, trusting gkm's root.
	if (options.localEdge) {
		const access = localEdgeAccess(options.localEdge);
		for (const name of [
			...apps.flatMap(replicaNames),
			...options.workers.map((w) => w.name),
			...options.processors.map((p) => p.name),
		]) {
			const service = services[name];
			if (!service) continue;
			services[name] = {
				...service,
				environment: { ...service.environment, ...access.environment },
				...(access.volumes.length
					? { volumes: [...(service.volumes ?? []), ...access.volumes] }
					: {}),
				...(access.extra_hosts.length
					? {
							extra_hosts: [
								...(service.extra_hosts ?? []),
								...access.extra_hosts,
							],
						}
					: {}),
			};
		}
	}

	if (options.proxy === 'caddy') {
		services.caddy = {
			image: DEFAULT_IMAGES.caddy!,
			restart: 'unless-stopped',
			ports: [`${options.https}:443`, `${options.http}:80`],
			// The Caddyfile and the stage's own certificate are inline configs,
			// added as the file is written (`withCaddyConfigs`).
			volumes: ['caddy-data:/data', 'caddy-config:/config'],
			...EDGE_LIMITS,
			// Not a site built against its stage: it is built once Caddy, and
			// the APIs behind it, already answer.
			depends_on: Object.fromEntries(
				[
					...apps
						.filter((app) => !(app.prerender && app.build))
						.flatMap(replicaNames),
					...options.workers.filter((w) => w.push).map((w) => w.name),
					...options.processors.map((p) => p.name),
				].map((name) => [name, STARTED]),
			),
			healthcheck: {
				test: ['CMD', 'caddy', 'version'],
				interval: '10s',
				timeout: '5s',
				retries: 5,
			},
		};
	}

	// Behind the shared edge: each service it routes to joins its network,
	// under the alias the edge reaches it by — and keeps the stack's own,
	// with the same alias, which is how the stack's services reach it too.
	// Everything else — the databases, Redis, the workers — stays off it.
	for (const [service, alias] of options.edge) {
		const definition = services[service];
		if (!definition) continue;
		definition.networks = {
			default: { aliases: [alias] },
			edge: { aliases: [alias] },
		};
	}

	for (const service of Object.values(services)) {
		if (!options.envFiles) delete service.env_file;
		service.logging = {
			driver: LOG_ROTATION.driver,
			options: { ...LOG_ROTATION.options },
		};
	}

	// The local edge's root, for a build that reaches the stage through it.
	const authority = options.localEdge?.authority;
	const prerendered = apps.some((app) => app.prerender && app.build);

	return {
		name: project,
		services,
		volumes,
		...(prerendered && authority
			? { secrets: { [LOCAL_CA_BUILD_SECRET]: { file: authority } } }
			: {}),
		...(options.edge.size > 0
			? { networks: { edge: { name: EDGE_NETWORK, external: true as const } } }
			: {}),
	};
}

/**
 * A build without a layout: the workspace is the build root, with pnpm.
 * What a caller that never looked at the filesystem gets.
 */
function defaultLayout(root: string): ImageLayout {
	return {
		buildRoot: root,
		gkmRoot: '.',
		tools: {
			packageManager: 'pnpm',
			turboVersion: TURBO_VERSION,
			monorepo: true,
		},
		gkmPaths: ['gkm.config.*'],
	};
}

/** Render an app's env file: one `KEY=value` per line, read raw by compose. */
export function envFile(env: Readonly<Record<string, string>>): string {
	return `${Object.entries(env)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([key, value]) => `${key}=${value}`)
		.join('\n')}\n`;
}

/**
 * The stack with its OpenObserve on another loopback port — the one its
 * server has free for it, found before anything is written. Its UI's URL and
 * its service's published port move together; nothing else reads the port.
 */
export function withLogsPort(stack: ComposeStack, port: number): ComposeStack {
	if (!stack.logs) return stack;
	const logs = logsOnPort(stack.logs, port);
	const service = stack.compose.services[LOGS_SERVICE];
	if (logs === stack.logs || !service) return stack;
	return {
		...stack,
		logs,
		compose: {
			...stack.compose,
			services: {
				...stack.compose.services,
				[LOGS_SERVICE]: { ...service, ...logsPorts(logs) },
			},
		},
	};
}

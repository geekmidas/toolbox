/**
 * `objects: { provider: 's3' }` — each bucket construct, created in the
 * stage's AWS account with a user and key of its own.
 *
 * Per `ObjectStorage` (and each `FileServer` over it), on the stage:
 *
 * - **the bucket**, named `<namespace>-<project>-<stage>-<id>` — or with a
 *   random suffix when another account holds that name — recorded in the
 *   stage's state and reused forever; Block Public Access, SSE-S3, a policy
 *   refusing anything but TLS, versioning when asked, and CORS for the
 *   stage's sites that call an API using it;
 * - **an IAM user**, `gkm-<project>-<stage>-<id>` under `/gkm/`, tagged with
 *   the deploy identity, with an inline policy for that bucket only;
 * - **its access key**, written into the stage's secrets as the bucket's URL
 *   (`s3://KEY:SECRET@bucket?region=…`) — the secret is never printed;
 * - **a file server's** open paths public on exactly those prefixes, and its
 *   URL the bucket's regional endpoint.
 *
 * Every run reads what is there and puts back what drifted. Nothing is ever
 * deleted, with one exception asked for by name: the old key a
 * `--rotate-keys` replaced, once the stage has deployed with the new one.
 */

import type {
	ConstructManifest,
	FileServerDeclaration,
	ObjectsDeclaration,
} from '@geekmidas/manifest';
import { bucketExpiry, providedKeyFor } from '@geekmidas/manifest';
import * as s3Url from '@geekmidas/storage/s3-url';
import { awsCloud } from '../../clouds/builtins';
import { appKey } from '../../workspace/derive.js';
import type { S3ObjectsConfig } from '../../workspace/types.js';
import {
	type AwsProvisioning,
	awsClientConfig,
	awsEndpoint,
	awsProvisioningCredentials,
} from '../aws.js';
import {
	ensureAccessKey,
	ensureIamUser,
	identityTags,
	issuedJustNow,
	s3KeySecret,
	TAG_PROJECT,
	whileKeyIsNew,
} from '../iam.js';
import {
	type EnsureContext,
	type ProviderConfig,
	type ResourceProvider,
	type StateEntry,
	selects,
	type VerifyContext,
} from '../types.js';
import { type BucketCdn, ensureBucketCdn } from './cdn.js';
import {
	checkS3Config,
	S3_PROVISIONING,
	s3Region,
	servesOnCdn,
} from './config.js';
import {
	BucketNameUnavailable,
	BucketOwnedByAnotherProject,
	BucketProbeFailed,
	BucketRegionMismatch,
	BucketRegionUnknown,
	ProvisionedBucketUnreachable,
	RecordedBucketUnreachable,
} from './errors.js';
import {
	type BucketWatcher,
	bucketWatchers,
	ensureBucketEvents,
	ensureEventsKey,
	ensurePushSubscriptions,
} from './events.js';
import { mergeLifecycle } from './lifecycle.js';
import {
	bucketName,
	IAM_POLICY_NAME,
	iamUserName,
	randomSuffix,
	SUFFIX_ATTEMPTS,
	suffixedBucketName,
} from './naming.js';
import { bucketOrigins } from './origins.js';
import {
	bucketPolicy,
	type CorsRule,
	canonicalPolicy,
	corsRule,
	publicAccessBlock,
	userPolicy,
} from './policy.js';

type S3Module = typeof import('@aws-sdk/client-s3');
type IamModule = typeof import('@aws-sdk/client-iam');

// The providers that share the stage's region name it from here, as before.
export { s3Region };

type Ctx = EnsureContext<S3ObjectsConfig, AwsProvisioning>;

/** Each bucket construct, with the file servers over it. */
export interface BucketConstruct {
	id: string;
	versioned: boolean;
	/** Days kept under each prefix before the bucket deletes them. */
	expire?: Readonly<Record<string, number>>;
	servers: {
		id: string;
		open: readonly string[];
		immutable: readonly string[];
		/** Its processors' prefixes, each the CDN sends to the processor unit. */
		processors?: readonly string[];
	}[];
}

/**
 * Whether a run provisions a bucket: named itself, or by any file server
 * over it — a file server is served from its bucket, so it is made with it.
 */
function selected(
	only: ReadonlySet<string> | undefined,
	bucket: BucketConstruct,
): boolean {
	return selects(only, bucket.id, ...bucket.servers.map((s) => s.id));
}

export function bucketConstructs(
	manifest: ConstructManifest,
): BucketConstruct[] {
	return Object.entries(manifest)
		.filter(([, d]) => d.kind === 'objects')
		.map(([id, d]) => ({
			id,
			versioned: (d as ObjectsDeclaration).versioned === true,
			...(bucketExpiry(manifest, id)
				? { expire: bucketExpiry(manifest, id) }
				: {}),
			servers: Object.entries(manifest)
				.filter(
					([, s]) =>
						s.kind === 'file-server' && (s as FileServerDeclaration).of === id,
				)
				.map(([sid, s]) => ({
					id: sid,
					open: (s as FileServerDeclaration).open ?? [],
					immutable: (s as FileServerDeclaration).immutable ?? [],
					...((s as FileServerDeclaration).processors?.length
						? {
								processors: [
									...new Set(
										(s as FileServerDeclaration).processors!.map(
											(p) => p.prefix,
										),
									),
								].sort(),
							}
						: {}),
				}))
				.sort((a, b) => a.id.localeCompare(b.id)),
		}))
		.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * The address a file server over `bucket` serves on: the bucket's regional
 * virtual-host endpoint, which is what `FileServer.url(key)` appends a key to
 * — `https://<bucket>.s3.<region>.amazonaws.com/<key>`. Against an emulator,
 * its path-style address.
 */
export function bucketPublicUrl(
	bucket: string,
	region: string,
	endpoint?: string,
): string {
	if (endpoint) return `${endpoint.replace(/\/+$/, '')}/${bucket}`;
	return `https://${bucket}.s3.${region}.amazonaws.com`;
}

/** What an AWS SDK error is called, whichever field carries it. */
function errorName(error: unknown): string {
	const e = error as { name?: string; Code?: string };
	return e?.Code ?? e?.name ?? '';
}

/**
 * What S3 answered a call, read off the response rather than the error's
 * name: a `HEAD` has no body, so SDK v3 names a 301, 400 or 403 `Unknown`
 * (only a 404 becomes `NotFound`). The status, the bucket's region and the
 * request ids are in the response either way.
 */
export interface S3Answer {
	/** The HTTP status; absent when no response came back. */
	status?: number;
	name: string;
	message: string;
	/** `x-amz-bucket-region`: where the bucket is. */
	region?: string;
	requestId?: string;
	id2?: string;
}

/** The answer an SDK call failed with. */
export function s3Answer(error: unknown): S3Answer {
	const e = error as {
		name?: string;
		Code?: string;
		message?: string;
		$metadata?: {
			httpStatusCode?: number;
			requestId?: string;
			extendedRequestId?: string;
		};
		$response?: {
			statusCode?: number;
			headers?: Record<string, string | undefined>;
		};
	};
	const headers = Object.fromEntries(
		Object.entries(e?.$response?.headers ?? {}).map(([k, v]) => [
			k.toLowerCase(),
			v,
		]),
	);
	const status = e?.$metadata?.httpStatusCode ?? e?.$response?.statusCode;
	const region = headers['x-amz-bucket-region'];
	const requestId = e?.$metadata?.requestId ?? headers['x-amz-request-id'];
	const id2 = e?.$metadata?.extendedRequestId ?? headers['x-amz-id-2'];
	return {
		...(status !== undefined ? { status } : {}),
		name: errorName(error) || 'Error',
		message: e?.message ?? String(error),
		...(region ? { region } : {}),
		...(requestId ? { requestId } : {}),
		...(id2 ? { id2 } : {}),
	};
}

/**
 * `HTTP 403 Unknown: UnknownError [x-amz-bucket-region: eu-west-1,
 * x-amz-request-id: …, x-amz-id-2: …]` — everything S3 said, for a message.
 */
export function describeAnswer(answer: S3Answer): string {
	const said =
		answer.message && answer.message !== answer.name
			? `${answer.name}: ${answer.message}`
			: answer.name;
	const headers = [
		answer.region && `x-amz-bucket-region: ${answer.region}`,
		answer.requestId && `x-amz-request-id: ${answer.requestId}`,
		answer.id2 && `x-amz-id-2: ${answer.id2}`,
	].filter(Boolean);
	return (
		`${answer.status === undefined ? 'no response' : `HTTP ${answer.status}`} ${said}` +
		(headers.length > 0 ? ` [${headers.join(', ')}]` : '')
	);
}

/** `HeadBucket`: the bucket's region when it answers, else what S3 said. */
async function headBucket(
	S3: S3Module,
	client: InstanceType<S3Module['S3Client']>,
	bucket: string,
): Promise<{ ok: true; region?: string } | ({ ok: false } & S3Answer)> {
	try {
		const out = await client.send(new S3.HeadBucketCommand({ Bucket: bucket }));
		return {
			ok: true,
			...(out.BucketRegion ? { region: out.BucketRegion } : {}),
		};
	} catch (error) {
		return { ok: false, ...s3Answer(error) };
	}
}

/** `GetBucketLocation`'s answer as a region: none is us-east-1, `EU` eu-west-1. */
async function bucketLocation(
	S3: S3Module,
	client: InstanceType<S3Module['S3Client']>,
	bucket: string,
): Promise<{ region: string } | { failed: S3Answer }> {
	try {
		const out = await client.send(
			new S3.GetBucketLocationCommand({ Bucket: bucket }),
		);
		const location = out.LocationConstraint as string | undefined;
		return {
			region: !location
				? 'us-east-1'
				: location === 'EU'
					? 'eu-west-1'
					: location,
		};
	} catch (error) {
		return { failed: s3Answer(error) };
	}
}

/**
 * Where `bucket` is: `HeadBucket`'s `x-amz-bucket-region` — on a 200, a 301
 * or a 400 alike — else `GetBucketLocation`.
 *
 * @throws {BucketRegionUnknown}
 */
async function bucketRegion(clients: Clients, bucket: string): Promise<string> {
	const { S3, s3 } = clients;
	const head = await headBucket(S3, s3, bucket);
	if (head.region) return head.region;
	const location = await bucketLocation(S3, s3, bucket);
	if ('region' in location) return location.region;
	throw new BucketRegionUnknown(
		bucket,
		head.ok ? 'HTTP 200 without x-amz-bucket-region' : describeAnswer(head),
		describeAnswer(location.failed),
	);
}

/** A read whose "there is none" answer is one of `missing`. */
async function readOr<T>(
	read: () => Promise<T>,
	missing: readonly string[],
): Promise<T | undefined> {
	try {
		return await read();
	} catch (error) {
		if (missing.includes(errorName(error))) return undefined;
		throw error;
	}
}

interface Clients {
	S3: S3Module;
	IAM: IamModule;
	s3: InstanceType<S3Module['S3Client']>;
	iam: InstanceType<IamModule['IAMClient']>;
	region: string;
	/** An emulator's endpoint, when the environment names one. */
	endpoint?: string;
}

/** Clients for a provisioning run, for tests to replace. */
export type S3ClientFactory = (
	credential: AwsProvisioning,
	region: string,
) => Promise<Clients>;

export const defaultClients: S3ClientFactory = async (credential, region) => {
	const S3 = await import('@aws-sdk/client-s3');
	const IAM = await import('@aws-sdk/client-iam');
	const config = await awsClientConfig(credential, region);
	const endpoint = awsEndpoint(process.env, 'S3');
	return {
		S3,
		IAM,
		s3: new S3.S3Client({
			...config,
			...(endpoint ? { endpoint, forcePathStyle: true } : {}),
		}),
		iam: new IAM.IAMClient(config),
		region,
		...(endpoint ? { endpoint } : {}),
	};
};

/** For tests: what makes the clients. */
let makeClients: S3ClientFactory = defaultClients;

/** Replace the client factory — a test intercepting a call. Returns the old one. */
export function useS3Clients(factory: S3ClientFactory): S3ClientFactory {
	const previous = makeClients;
	makeClients = factory;
	return previous;
}

async function ensureS3(ctx: Ctx): Promise<void> {
	const region = s3Region(ctx);
	const clients = await makeClients(ctx.credential, region);
	const watched = bucketWatchers(ctx.manifest);
	for (const construct of bucketConstructs(ctx.manifest)) {
		if (!selected(ctx.only, construct)) continue;
		await ensureBucket(ctx, clients, construct, watched.get(construct.id));
	}
}

async function ensureBucket(
	ctx: Ctx,
	stageClients: Clients,
	construct: BucketConstruct,
	/** Who watches it, when a subscriber does — see `./events.ts`. */
	watchers?: readonly BucketWatcher[],
): Promise<void> {
	const { id } = construct;
	const nameInput = {
		scope: ctx.identity.scope,
		stage: ctx.stage,
		id: appKey(id),
	};
	const versioning = ctx.config.versioning ?? construct.versioned;
	const open = [...new Set(construct.servers.flatMap((s) => s.open))].sort();

	const located = await ensureBucketName(
		ctx,
		stageClients,
		id,
		bucketName(nameInput),
	);
	const { bucket, exists } = located;
	// The bucket is reached, and its URL written, in the region it is in —
	// one value for both, read off the bucket: an adopted bucket, or one made
	// before the stage's region changed, may be elsewhere.
	let clients = stageClients;
	if (located.region !== stageClients.region) {
		clients = await makeClients(ctx.credential, located.region);
		ctx.log(
			`   '${bucket}' is in ${located.region}, not ${stageClients.region}: '${id}' is reached and addressed there`,
		);
	}
	// Its file servers behind a CDN, unless the stage said not to — first,
	// because the bucket's policy grants exactly the distributions it made.
	const cdn =
		servesOnCdn(ctx.config) && construct.servers.length > 0
			? await ensureBucketCdn(ctx, {
					bucket,
					region: clients.region,
					servers: construct.servers,
					origins: bucketOrigins({
						workspace: ctx.workspace,
						manifest: ctx.manifest,
						stage: ctx.stage,
						bucket: id,
					}).origins,
				})
			: undefined;
	await ensureBucketSettings(ctx, clients, {
		id,
		bucket,
		exists,
		versioning,
		open,
		...(cdn ? { cdn } : {}),
		...(construct.expire ? { expire: construct.expire } : {}),
	});

	// Watched: the topic it publishes its changes to comes first, because the
	// bucket's key is allowed to confirm subscriptions to it.
	const events = watchers
		? await ensureBucketEvents(ctx, clients, {
				id,
				bucket,
				region: clients.region,
			})
		: undefined;

	const user = await ensureIamUser(ctx, clients, {
		id,
		user: iamUserName(nameInput),
		policyName: IAM_POLICY_NAME,
		policy: userPolicy(bucket, {
			versioning,
			...(events ? { eventsTopicArn: events.topicArn } : {}),
			// Its file servers' `purge()`, on their own distributions only.
			...(cdn ? { invalidates: cdn.distributionArns } : {}),
		}),
		describe: 'this bucket only',
	});
	await ensureAccessKey(ctx, clients, {
		id,
		secret: s3KeySecret(ctx, clients, {
			bucket,
			urlKey: providedKeyFor(id, 'objects', 'connectionString'),
		}),
		...user,
	});

	if (events && watchers) {
		await ensureEventsKey(ctx, {
			id,
			topicArn: events.topicArn,
			region: clients.region,
		});
		await ensurePushSubscriptions(ctx, {
			id,
			events,
			region: clients.region,
			watchers,
		});
	}

	// Each file server over it serves on its CDN, or on the bucket's own
	// endpoint — unless the stage set an address of its own for it, which is
	// kept.
	const bucketUrl = bucketPublicUrl(bucket, clients.region, clients.endpoint);
	for (const server of construct.servers) {
		await ensureDistributionId(ctx, server.id, cdn);
		const publicUrl = cdn?.urls[server.id] ?? bucketUrl;
		const key = providedKeyFor(server.id, 'file-server', 'url');
		const entry: StateEntry = { key: `file-server:${server.id}`, type: 'url' };
		const recorded = ctx.state.record(entry.key)?.id;
		const current = ctx.secrets[key];
		if (current === publicUrl) {
			await ctx.state.ready(entry, publicUrl);
			continue;
		}
		if (current !== undefined && current !== recorded) {
			ctx.log(
				`   ${key} is set to ${current} by you, and kept — the bucket's own address is ${publicUrl}`,
			);
			continue;
		}
		await ctx.change(
			{ construct: server.id, resource: key, change: `set to ${publicUrl}` },
			async () => {
				await ctx.writeSecrets({ [key]: publicUrl });
				await ctx.state.ready(entry, publicUrl);
			},
		);
	}
}

/**
 * The distribution in front of a file server, in the stage's secrets for
 * every process that reaches its bucket — what its client's `purge()`
 * invalidates. Without a CDN there is none, and one written while the stage
 * had a CDN is removed: `purge()` then has nothing to clear.
 */
async function ensureDistributionId(
	ctx: Ctx,
	serverId: string,
	cdn: BucketCdn | undefined,
): Promise<void> {
	const key = providedKeyFor(serverId, 'file-server', 'cdnDistributionId');
	const current = ctx.secrets[key];
	if (!cdn) {
		if (current === undefined) return;
		await ctx.change(
			{
				construct: serverId,
				resource: key,
				change: 'remove — no CDN serves it on this stage',
			},
			() => ctx.writeSecrets({ [key]: null }),
		);
		return;
	}
	const id = cdn.distributionIds[serverId];
	if (current !== undefined && current === id) return;
	await ctx.change(
		{
			construct: serverId,
			resource: key,
			change: `set to ${id ?? 'the distribution this deploy creates'}`,
		},
		async () => {
			if (id !== undefined) await ctx.writeSecrets({ [key]: id });
		},
	);
}

/**
 * A private bucket a provider makes for a construct that owns one — an
 * inbox's — by the same steps as any of the stage's buckets: found or
 * created, its settings put back where they drifted, and reached by an IAM
 * user of its own whose key is written into `urlKey`. Nothing serves it and
 * nothing watches it.
 */
export async function ensureOwnedBucket(
	ctx: EnsureContext<ProviderConfig & { region?: string }, AwsProvisioning>,
	input: {
		/** The construct it is for — what state and tags record it under. */
		id: string;
		/** What it is named for, after the stage: `requests-mail`. */
		name: string;
		/** The secret its URL, key included, is written to. */
		urlKey: string;
		/** SES may write under a prefix of it. */
		sesWrite?: { prefix: string; account: string };
		/** A topic its key confirms subscriptions to. */
		topicArn?: string;
	},
): Promise<{ bucket: string; region: string }> {
	// The bucket steps read the region and nothing else of the config.
	const bucketCtx = ctx as unknown as Ctx;
	const stageClients = await makeClients(ctx.credential, s3Region(bucketCtx));
	const nameInput = {
		scope: ctx.identity.scope,
		stage: ctx.stage,
		id: input.name,
	};
	const located = await ensureBucketName(
		bucketCtx,
		stageClients,
		input.id,
		bucketName(nameInput),
	);
	const clients =
		located.region === stageClients.region
			? stageClients
			: await makeClients(ctx.credential, located.region);
	await ensureBucketSettings(bucketCtx, clients, {
		id: input.id,
		bucket: located.bucket,
		exists: located.exists,
		versioning: false,
		open: [],
		...(input.sesWrite ? { sesWrite: input.sesWrite } : {}),
	});
	const user = await ensureIamUser(bucketCtx, clients, {
		id: input.id,
		user: iamUserName(nameInput),
		policyName: IAM_POLICY_NAME,
		policy: userPolicy(
			located.bucket,
			input.topicArn ? { eventsTopicArn: input.topicArn } : {},
		),
		describe: 'this bucket only',
	});
	await ensureAccessKey(bucketCtx, clients, {
		id: input.id,
		secret: s3KeySecret(bucketCtx, clients, {
			bucket: located.bucket,
			urlKey: input.urlKey,
		}),
		...user,
	});
	return { bucket: located.bucket, region: clients.region };
}

/**
 * The bucket's name: the recorded one, else the good name, else the good
 * name with a random suffix — up to {@link SUFFIX_ATTEMPTS} times.
 */
async function ensureBucketName(
	ctx: Ctx,
	clients: Clients,
	id: string,
	good: string,
): Promise<{ bucket: string; exists: boolean; region: string }> {
	const { S3, s3, region } = clients;
	const key = `s3-bucket:${id}`;
	const record = ctx.state.record(key);
	const entry = (name: string, where: string): StateEntry => ({
		key,
		type: 's3-bucket',
		data: { name, region: where },
	});

	/**
	 * Whether this account holds `name`: yes, no, or someone else does. Read
	 * by status — a `HEAD` has no body, so its error is named `Unknown` — and,
	 * when S3 says the bucket is in another region, asked again there.
	 */
	const probe = async (name: string): Promise<'ours' | 'none' | 'taken'> => {
		let head = await headBucket(S3, s3, name);
		if (
			!head.ok &&
			head.region &&
			head.region !== region &&
			(head.status === 301 || head.status === 400)
		) {
			const there = await makeClients(ctx.credential, head.region);
			head = await headBucket(there.S3, there.s3, name);
		}
		if (head.ok) return 'ours';
		if (head.status === 404) return 'none';
		if (head.status === 403) return 'taken';
		throw new BucketProbeFailed(name, describeAnswer(head));
	};

	/** Where the bucket is now — read, not assumed: it may be adopted. */
	const located = async (name: string, made: string): Promise<string> =>
		ctx.dryRun && made === 'created' ? region : bucketRegion(clients, name);

	const create = async (
		name: string,
	): Promise<'created' | 'ours' | 'taken'> => {
		if (ctx.dryRun) {
			const found = await probe(name);
			if (found === 'none') {
				await ctx.change(
					{
						construct: id,
						resource: `bucket ${name}`,
						change: `create in ${region}`,
					},
					async () => {},
				);
				return 'created';
			}
			return found;
		}
		await ctx.state.pending(entry(name, region));
		try {
			await s3.send(
				new S3.CreateBucketCommand({
					Bucket: name,
					// us-east-1 is the one region named by leaving it out.
					...(region === 'us-east-1'
						? {}
						: {
								CreateBucketConfiguration: {
									LocationConstraint:
										region as import('@aws-sdk/client-s3').BucketLocationConstraint,
								},
							}),
				}),
			);
		} catch (error) {
			const code = errorName(error);
			if (code === 'BucketAlreadyOwnedByYou') return 'ours';
			if (code === 'BucketAlreadyExists') return 'taken';
			throw error;
		}
		await ctx.change(
			{
				construct: id,
				resource: `bucket ${name}`,
				change: `create in ${region}`,
			},
			async () => {},
		);
		return 'created';
	};

	const adopt = async (name: string, where: string): Promise<void> => {
		const there =
			where === region ? clients : await makeClients(ctx.credential, where);
		const tags = await readOr(
			() =>
				there.s3.send(new there.S3.GetBucketTaggingCommand({ Bucket: name })),
			['NoSuchTagSet', 'NoSuchTagSetError'],
		);
		const owner = tags?.TagSet?.find((t) => t.Key === TAG_PROJECT)?.Value;
		if (owner && owner !== ctx.identity.key) {
			throw new BucketOwnedByAnotherProject(name, owner, ctx.identity.key);
		}
	};

	// Recorded: the name is the stage's forever. Gone, it is made again under
	// the same name — never a new one.
	if (record?.status === 'ready' && record.id) {
		const found = await probe(record.id);
		if (found === 'taken') throw new RecordedBucketUnreachable(id, record.id);
		const made = found === 'ours' ? 'ours' : await create(record.id);
		if (made === 'taken') throw new RecordedBucketUnreachable(id, record.id);
		const where = await located(record.id, made);
		if (!ctx.dryRun) await ctx.state.ready(entry(record.id, where), record.id);
		return { bucket: record.id, exists: made === 'ours', region: where };
	}

	// A run that died between creating a suffixed bucket and recording it.
	const pending = record?.data?.name;
	const names = [
		...(typeof pending === 'string' && pending !== good ? [pending] : []),
		good,
		...Array.from({ length: SUFFIX_ATTEMPTS }, () =>
			suffixedBucketName(good, randomSuffix()),
		),
	];
	const tried: string[] = [];
	for (const name of names) {
		tried.push(name);
		const made = await create(name);
		if (made === 'taken') continue;
		const where = await located(name, made);
		if (made === 'ours') await adopt(name, where);
		if (!ctx.dryRun) await ctx.state.ready(entry(name, where), name);
		if (name !== good) {
			ctx.log(
				`   '${good}' is taken by another account; '${id}' is '${name}', recorded in the stage's state`,
			);
		}
		return { bucket: name, exists: made === 'ours', region: where };
	}
	throw new BucketNameUnavailable(
		id,
		tried.filter((n) => n !== pending),
	);
}

/**
 * Tags, Block Public Access, encryption, policy, versioning, lifecycle and
 * CORS.
 */
async function ensureBucketSettings(
	ctx: Ctx,
	clients: Clients,
	input: {
		id: string;
		bucket: string;
		/** False when a dry run would create it: nothing to read yet. */
		exists: boolean;
		versioning: boolean;
		open: readonly string[];
		/** The distributions serving it, when a CDN does. */
		cdn?: { distributionArns: readonly string[] };
		expire?: Readonly<Record<string, number>>;
		/** SES writes received mail under a prefix — an inbox's bucket. */
		sesWrite?: { prefix: string; account: string };
	},
): Promise<void> {
	const { S3, s3 } = clients;
	const { id, bucket } = input;
	const Bucket = bucket;
	// A bucket a dry run would create has nothing to read: every setting
	// would be set.
	const fresh = ctx.dryRun && !input.exists;
	const read = async <T>(
		fn: () => Promise<T>,
		missing: readonly string[],
	): Promise<T | undefined> => (fresh ? undefined : readOr(fn, missing));
	const set = (change: string, apply: () => Promise<unknown>) =>
		ctx.change({ construct: id, resource: `bucket ${bucket}`, change }, () =>
			apply().then(() => undefined),
		);

	// Tags — gkm's three, beside whatever else is there.
	const tagged = await read(
		() => s3.send(new S3.GetBucketTaggingCommand({ Bucket })),
		['NoSuchTagSet', 'NoSuchTagSetError'],
	);
	const ours = identityTags(ctx, id);
	const others = (tagged?.TagSet ?? []).filter(
		(t) => !ours.some((o) => o.Key === t.Key),
	);
	const missingTag = ours.some(
		(o) => !tagged?.TagSet?.some((t) => t.Key === o.Key && t.Value === o.Value),
	);
	if (missingTag) {
		await set('tag', () =>
			s3.send(
				new S3.PutBucketTaggingCommand({
					Bucket,
					Tagging: {
						TagSet: [...others, ...ours].map((t) => ({
							Key: t.Key!,
							Value: t.Value!,
						})),
					},
				}),
			),
		);
	}

	// Behind a CDN the bucket is never public: CloudFront alone reads it.
	const isOpen = input.open.length > 0 && !input.cdn;
	const block = publicAccessBlock(isOpen);
	const ensureBlock = async () => {
		const current = await read(
			() => s3.send(new S3.GetPublicAccessBlockCommand({ Bucket })),
			['NoSuchPublicAccessBlockConfiguration'],
		);
		const now = current?.PublicAccessBlockConfiguration;
		const same =
			now &&
			(Object.keys(block) as (keyof typeof block)[]).every(
				(k) => (now[k] ?? false) === block[k],
			);
		if (!same) {
			await set(
				isOpen
					? 'block public access (ACLs; the policy opens the open paths)'
					: 'block all public access',
				() =>
					s3.send(
						new S3.PutPublicAccessBlockCommand({
							Bucket,
							PublicAccessBlockConfiguration: block,
						}),
					),
			);
		}
	};

	const policy = bucketPolicy(bucket, input.open, {
		...(input.cdn ? { cdn: input.cdn } : {}),
		...(input.sesWrite ? { sesWrite: input.sesWrite } : {}),
	});
	const ensurePolicy = async () => {
		const current = await read(
			() => s3.send(new S3.GetBucketPolicyCommand({ Bucket })),
			['NoSuchBucketPolicy'],
		);
		const same =
			current?.Policy !== undefined &&
			canonicalPolicy(JSON.parse(current.Policy)) === canonicalPolicy(policy);
		if (!same) {
			await set(
				isOpen
					? `policy: TLS only, public read on ${input.open.join(', ')}`
					: input.cdn && input.open.length > 0
						? `policy: TLS only, CloudFront reads ${input.open.join(', ')}`
						: 'policy: TLS only',
				() =>
					s3.send(
						new S3.PutBucketPolicyCommand({
							Bucket,
							Policy: JSON.stringify(policy),
						}),
					),
			);
		}
	};

	// A public policy is refused while BlockPublicPolicy is on, and a block
	// put back while one is in place would refuse the next put: relax the
	// block before opening, and close the policy before blocking.
	if (isOpen) {
		await ensureBlock();
		await ensurePolicy();
	} else {
		await ensurePolicy();
		await ensureBlock();
	}

	// Default encryption: SSE-S3.
	const encryption = await read(
		() => s3.send(new S3.GetBucketEncryptionCommand({ Bucket })),
		['ServerSideEncryptionConfigurationNotFoundError'],
	);
	const algorithm =
		encryption?.ServerSideEncryptionConfiguration?.Rules?.[0]
			?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm;
	// A new bucket is SSE-S3 already — S3 has encrypted every new bucket by
	// default since 2023 — so a dry run does not promise to set it.
	if (algorithm !== 'AES256' && !fresh) {
		await set('encrypt by default (SSE-S3)', () =>
			s3.send(
				new S3.PutBucketEncryptionCommand({
					Bucket,
					ServerSideEncryptionConfiguration: {
						Rules: [
							{
								ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' },
							},
						],
					},
				}),
			),
		);
	}

	// Versioning: on when asked; a bucket that had it is suspended, never
	// stripped of the versions it kept.
	const versioning = await read(
		() => s3.send(new S3.GetBucketVersioningCommand({ Bucket })),
		[],
	);
	const status = versioning?.Status;
	if (input.versioning && status !== 'Enabled') {
		await set('enable versioning', () =>
			s3.send(
				new S3.PutBucketVersioningCommand({
					Bucket,
					VersioningConfiguration: { Status: 'Enabled' },
				}),
			),
		);
	} else if (!input.versioning && status === 'Enabled') {
		await set('suspend versioning', () =>
			s3.send(
				new S3.PutBucketVersioningCommand({
					Bucket,
					VersioningConfiguration: { Status: 'Suspended' },
				}),
			),
		);
	}

	// Lifecycle: the declared expiry, beside whatever other rules the bucket
	// already has — one document per bucket, so gkm rewrites only its own.
	const lifecycle = await read(
		() => s3.send(new S3.GetBucketLifecycleConfigurationCommand({ Bucket })),
		['NoSuchLifecycleConfiguration'],
	);
	const merge = mergeLifecycle(lifecycle?.Rules, input.expire);
	if (merge.changed) {
		await set(merge.describe, () =>
			merge.rules.length > 0
				? s3.send(
						new S3.PutBucketLifecycleConfigurationCommand({
							Bucket,
							LifecycleConfiguration: { Rules: merge.rules },
						}),
					)
				: // A lifecycle with no rules is refused: gkm's were the last.
					s3.send(new S3.DeleteBucketLifecycleCommand({ Bucket })),
		);
	}

	// CORS for the stage's sites.
	const { origins, unresolved } = bucketOrigins({
		workspace: ctx.workspace,
		manifest: ctx.manifest,
		stage: ctx.stage,
		bucket: id,
	});
	if (unresolved.length > 0) {
		ctx.log(
			`   ${unresolved.join(', ')} ${unresolved.length === 1 ? 'has' : 'have'} no address on '${ctx.stage}' (domains.${ctx.stage}), so ${unresolved.length === 1 ? 'is' : 'are'} not in '${bucket}''s CORS`,
		);
	}
	if (origins.length === 0) return;
	const rule = corsRule(origins);
	const cors = await read(
		() => s3.send(new S3.GetBucketCorsCommand({ Bucket })),
		['NoSuchCORSConfiguration'],
	);
	const sameCors =
		cors?.CORSRules?.length === 1 &&
		canonicalCors(cors.CORSRules[0]!) === canonicalCors(rule);
	if (!sameCors) {
		await set(`CORS for ${origins.join(', ')}`, () =>
			s3.send(
				new S3.PutBucketCorsCommand({
					Bucket,
					CORSConfiguration: { CORSRules: [rule] },
				}),
			),
		);
	}
}

function canonicalCors(rule: Partial<CorsRule>): string {
	const sorted = (list?: string[]) => [...(list ?? [])].sort();
	return JSON.stringify({
		AllowedMethods: sorted(rule.AllowedMethods),
		AllowedOrigins: sorted(rule.AllowedOrigins),
		AllowedHeaders: sorted(rule.AllowedHeaders),
		ExposeHeaders: sorted(rule.ExposeHeaders),
		MaxAgeSeconds: rule.MaxAgeSeconds ?? null,
	});
}

/**
 * Each provisioned bucket answers `HeadBucket` to the key in the stage's
 * secrets — the one the apps will use. A bucket whose URL carries no key is
 * not one this provider wrote, and the deploy's own check covers a URL that
 * is missing.
 *
 * A failure is read by its status, never its name — a `HEAD` has no body,
 * so SDK v3 calls a 301, 400 or 403 `Unknown` — and the message carries
 * everything S3 said: status, error, region, request ids.
 *
 * @throws {BucketRegionMismatch} the bucket is in another region than its URL says
 * @throws {ProvisionedBucketUnreachable}
 */
async function verifyS3(ctx: VerifyContext<S3ObjectsConfig>): Promise<void> {
	const S3 = await import('@aws-sdk/client-s3');
	for (const { id } of bucketConstructs(ctx.manifest)) {
		const urlKey = providedKeyFor(id, 'objects', 'connectionString');
		const url = ctx.secrets[urlKey];
		if (url === undefined) continue;
		const address = s3Url.parse(url);
		if (!address.accessKeyId || !address.secretAccessKey) continue;
		const asked = address.region ?? ctx.config.region ?? 'us-east-1';
		const client = new S3.S3Client({
			region: asked,
			credentials: {
				accessKeyId: address.accessKeyId,
				secretAccessKey: address.secretAccessKey,
			},
			...(address.endpoint ? { endpoint: address.endpoint } : {}),
			...(address.forcePathStyle ? { forcePathStyle: true } : {}),
		});
		try {
			// A key IAM issued moments ago is refused until it propagates.
			const issuedAt = issuedJustNow(ctx.resources, id, address.accessKeyId);
			const { answer: head, waited } = await whileKeyIsNew(
				await headBucket(S3, client, address.bucket),
				{
					issuedAt,
					refused: (answer) => !answer.ok && answer.status === 403,
					ask: () => headBucket(S3, client, address.bucket),
					onWait: () =>
						ctx.log?.(
							`   ${id}: waiting for the new key ${address.accessKeyId} to become active…`,
						),
				},
			);
			if (head.ok) continue;

			const fail = (reason: string) =>
				new ProvisionedBucketUnreachable(id, address.bucket, ctx.stage, reason);
			const said = describeAnswer(head);

			// In another region: S3 redirects, or refuses the signature, and
			// says where.
			if (
				head.status === 301 ||
				(head.status === 400 && head.region && head.region !== asked)
			) {
				let where = head.region;
				let located = '';
				if (!where) {
					const location = await bucketLocation(S3, client, address.bucket);
					if ('region' in location) where = location.region;
					else
						located = `; GetBucketLocation answered ${describeAnswer(location.failed)}`;
				}
				if (where && where !== asked) {
					throw new BucketRegionMismatch(
						id,
						address.bucket,
						ctx.stage,
						urlKey,
						where,
						address.region,
						asked,
						said,
					);
				}
				throw fail(`S3 redirected the request (${said}${located})`);
			}
			if (head.status === 404) throw fail(`it does not exist (${said})`);
			if (head.status === 403) {
				throw fail(
					'the key is refused — AccessDenied, or an invalid or ' +
						`not-yet-active key (${said})` +
						(issuedAt
							? `. The key was issued at ${issuedAt} by this deploy, and IAM ` +
								'keys take seconds to become usable: it was still refused ' +
								`after waiting ${Math.round(waited / 1000)}s`
							: ''),
				);
			}
			throw fail(said);
		} finally {
			client.destroy();
		}
	}
}

export const s3Provider: ResourceProvider<S3ObjectsConfig, AwsProvisioning> = {
	kind: 'objects',
	cloud: awsCloud,
	name: 's3',
	check: checkS3Config,
	provisioning: S3_PROVISIONING,
	credentials: awsProvisioningCredentials,
	runtimeKeys(manifest, only) {
		const watched = bucketWatchers(manifest);
		return bucketConstructs(manifest)
			.filter((b) => selected(only, b))
			.flatMap((b) => [
				providedKeyFor(b.id, 'objects', 'connectionString'),
				...(watched.has(b.id)
					? [providedKeyFor(b.id, 'objects', 'eventsConnectionString')]
					: []),
				...b.servers.map((s) => providedKeyFor(s.id, 'file-server', 'url')),
			]);
	},
	ensure: ensureS3,
	verify: verifyS3,
};

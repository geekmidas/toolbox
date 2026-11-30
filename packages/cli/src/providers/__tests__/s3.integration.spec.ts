import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	DeleteAccessKeyCommand,
	DeleteUserCommand,
	DeleteUserPolicyCommand,
	GetUserCommand,
	GetUserPolicyCommand,
	IAMClient,
	ListAccessKeysCommand,
	ListUserTagsCommand,
} from '@aws-sdk/client-iam';
import {
	CreateBucketCommand,
	DeleteBucketCommand,
	DeleteBucketCorsCommand,
	DeleteObjectsCommand,
	GetBucketCorsCommand,
	GetBucketEncryptionCommand,
	GetBucketLifecycleConfigurationCommand,
	GetBucketPolicyCommand,
	GetBucketTaggingCommand,
	GetBucketVersioningCommand,
	GetPublicAccessBlockCommand,
	HeadBucketCommand,
	ListObjectVersionsCommand,
	PutBucketLifecycleConfigurationCommand,
	PutPublicAccessBlockCommand,
	S3Client,
} from '@aws-sdk/client-s3';
import type { ConstructManifest } from '@geekmidas/manifest';
import { createStorageClient, registerStorageDriver } from '@geekmidas/storage';
import { s3Driver } from '@geekmidas/storage/aws';
import * as s3Url from '@geekmidas/storage/s3-url';
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { LOCALSTACK_URL } from '../../../../testkit/test/ports';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import {
	loadComposeApp,
	resolvesHere,
	SERVER_IPV4,
	writeComposeApp,
} from '../../compose/__tests__/__helpers__/composeApp';
import {
	answering,
	fakeDocker,
	fakeServer,
} from '../../compose/__tests__/__helpers__/fakeDocker';
import { composeCommand } from '../../compose/index';
import { deploy } from '../../deploy/deploy';
import type { DeployEvent } from '../../deploy/events';
import { DeployJournal } from '../../deploy/journal';
import { createStateStore } from '../../deploy/StateStore';
import { createEmptyState } from '../../deploy/state';
import { secretsStoreFor } from '../../secrets/store';
import { composeTarget } from '../../target/compose/index';
import type { NormalizedWorkspace } from '../../workspace/types';
import {
	ProviderCredentialsMissing,
	provisionStage,
	verifyStageProviders,
} from '../index';
import {
	BucketNameUnavailable,
	ProvisionedBucketUnreachable,
	RotationInProgress,
} from '../s3/errors';
import { defaultClients, useS3Clients } from '../s3/index';
import { expireRuleId } from '../s3/lifecycle';
import { bucketName, iamUserName } from '../s3/naming';
import { userPolicy } from '../s3/policy';

/**
 * The `s3` provider against the AWS emulator the suite already runs (floci),
 * through the SDK's own `AWS_ENDPOINT_URL`: every bucket, user, policy and
 * key is a real call, and the workspace is the compose fixture with a
 * `FileServer` whose `brand/**` is open, an API that writes to it, and a site
 * that calls the API. Every stage here serves its file server from the
 * bucket's own endpoint (`cdn: false`); the CDN has a suite of its own
 * (`s3Cdn.integration.spec.ts`).
 *
 * What floci does not do, and so is asserted as documents instead: it
 * enforces neither IAM nor bucket policies — any key signs, and an anonymous
 * GET of a private object succeeds — and, holding one account, it cannot
 * answer `BucketAlreadyExists`. The clash is made by intercepting
 * `CreateBucket` on the provider's own client.
 */

registerStorageDriver(s3Driver);

const REGION = 'eu-west-1';
const STAGE = 'production';
const DOMAIN = 'shop.example.com';

const admin = {
	region: REGION,
	endpoint: LOCALSTACK_URL,
	forcePathStyle: true,
	credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
};
const s3 = new S3Client(admin);
const iam = new IAMClient(admin);

let dir: string;
let home: string;
let name: string;
let workspace: NormalizedWorkspace;
let manifest: ConstructManifest;
const lines: string[] = [];

/** Every bucket and user a run made, to remove afterwards. */
const made = { buckets: new Set<string>(), users: new Set<string>() };

function withFileServer(root: string): void {
	writeFileSync(
		join(root, 'constructs', 'storage.ts'),
		`import { FileServer } from '@geekmidas/constructs/file-server';
import { Email } from '@geekmidas/constructs/email';

export const uploads = new FileServer('Uploads', {
	open: ['brand/**'],
	expire: { 'tmp/': { days: 1 } },
});
export const mail = new Email('Mail', { templates: {} });
`,
	);
	writeFileSync(
		join(root, 'apps', 'api', 'endpoints', 'upload.ts'),
		`import { api } from '../../../constructs/api.js';
import { mail, uploads } from '../../../constructs/storage.js';

export const upload = api
	.post('/upload')
	.dependsOn([uploads, mail])
	.handle(async () => ({ ok: true }));
`,
	);
}

/** What the deploy runs first: the stage's providers, with its lock held. */
const provision = async (
	stage: string,
	options: Partial<Parameters<typeof provisionStage>[0]> = {},
) => {
	const store = await secretsStoreFor(workspace, stage, { home });
	return provisionStage({
		workspace,
		stage,
		manifest,
		home,
		secrets: {
			read: () => store.read(stage),
			write: (secrets) => store.write(stage, secrets),
		},
		state: await createStateStore({
			config: workspace.state,
			workspaceRoot: workspace.root,
			workspaceName: workspace.name,
		}),
		log: (line) => lines.push(line),
		...options,
	});
};

async function secretsOf(stage: string) {
	const store = await secretsStoreFor(workspace, stage, { home });
	return (await store.read(stage))?.custom ?? {};
}

async function stateOf(stage: string) {
	const store = await createStateStore({
		config: workspace.state,
		workspaceRoot: workspace.root,
		workspaceName: workspace.name,
	});
	return store.read(stage);
}

async function keysOf(user: string): Promise<string[]> {
	const listed = await iam.send(new ListAccessKeysCommand({ UserName: user }));
	return (listed.AccessKeyMetadata ?? []).map((k) => k.AccessKeyId!).sort();
}

/** What a deploy leaves behind in the state: a later `lastDeployedAt`. */
async function deployed(stage: string): Promise<void> {
	const store = await createStateStore({
		config: workspace.state,
		workspaceRoot: workspace.root,
		workspaceName: workspace.name,
	});
	const journal = await DeployJournal.open(store, stage, () =>
		createEmptyState(stage, '', ''),
	);
	await new Promise((resolve) => setTimeout(resolve, 5));
	await journal.save();
}

/**
 * Each provision is a dozen round trips to the AWS emulator — bucket, its
 * settings, an IAM user, its policy and key. Alone that is under a second; in
 * a full run, with every other suite on the same emulator and the machine
 * busy, one took more than 5s, and its calls carried on after the timeout and
 * wrote the deploy state under the next test (`StateVersionConflict`).
 */
const EMULATOR_TIMEOUT = 30_000;

beforeAll(async () => {
	vi.stubEnv('AWS_ENDPOINT_URL', LOCALSTACK_URL);
	vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
	vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
	vi.stubEnv('AWS_REGION', REGION);
	vi.stubEnv('AWS_PROFILE', undefined);

	dir = realpathSync(await createTempDir('gkm-provider-s3-'));
	home = realpathSync(await createTempDir('gkm-provider-home-'));
	vi.stubEnv('GKM_HOME', home);
	// A name no other run in the emulator has used.
	name = `prov-${Date.now().toString(36)}`;
	writeComposeApp(dir, {
		name,
		domain: DOMAIN,
		deployed: [
			STAGE,
			'staging',
			'preview',
			'scratch',
			'shipped',
			'adopted',
			'planned',
			'bare',
			'elsewhere',
		],
		domains: {
			[STAGE]: DOMAIN,
			staging: `staging.${DOMAIN}`,
			preview: `preview.${DOMAIN}`,
			scratch: `scratch.${DOMAIN}`,
			shipped: `shipped.${DOMAIN}`,
			adopted: `adopted.${DOMAIN}`,
			planned: `planned.${DOMAIN}`,
			bare: `bare.${DOMAIN}`,
			elsewhere: `elsewhere.${DOMAIN}`,
		},
		deployObjects: {
			[STAGE]: { provider: 's3', region: REGION, cdn: false },
			staging: { provider: 's3', region: REGION, cdn: false },
			preview: { provider: 's3', region: REGION, cdn: false },
			scratch: { provider: 's3', region: REGION, cdn: false },
			shipped: { provider: 's3', region: REGION, cdn: false },
			adopted: { provider: 's3', region: REGION, cdn: false },
			planned: { provider: 's3', region: REGION, cdn: false },
			bare: { provider: 's3', region: REGION, cdn: false },
			elsewhere: { provider: 's3', region: REGION, cdn: false },
		},
	});
	withFileServer(dir);
	({ workspace, manifest } = await loadComposeApp(dir));
}, 120_000);

beforeEach(() => {
	lines.length = 0;
});

afterAll(async () => {
	for (const bucket of made.buckets) {
		const versions = await s3
			.send(new ListObjectVersionsCommand({ Bucket: bucket }))
			.catch(() => undefined);
		const objects = [
			...(versions?.Versions ?? []),
			...(versions?.DeleteMarkers ?? []),
		].map((v) => ({ Key: v.Key!, VersionId: v.VersionId }));
		if (objects.length > 0) {
			await s3.send(
				new DeleteObjectsCommand({
					Bucket: bucket,
					Delete: { Objects: objects },
				}),
			);
		}
		await s3.send(new DeleteBucketCommand({ Bucket: bucket })).catch(() => {});
	}
	for (const user of made.users) {
		for (const key of await keysOf(user).catch(() => [])) {
			await iam.send(
				new DeleteAccessKeyCommand({ UserName: user, AccessKeyId: key }),
			);
		}
		await iam
			.send(
				new DeleteUserPolicyCommand({
					UserName: user,
					PolicyName: 'gkm-bucket',
				}),
			)
			.catch(() => {});
		await iam.send(new DeleteUserCommand({ UserName: user })).catch(() => {});
	}
	vi.unstubAllEnvs();
	await cleanupDir(dir);
	await cleanupDir(home);
});

describe(
	'objects: s3 on a deployed stage',
	{ timeout: EMULATOR_TIMEOUT },
	() => {
		const bucket = () =>
			bucketName({ scope: name, stage: STAGE, id: 'uploads' });
		const user = () =>
			iamUserName({ scope: name, stage: STAGE, id: 'uploads' });

		it('creates the bucket, its settings, user, policy and key, and writes the URL', async () => {
			made.buckets.add(bucket());
			made.users.add(user());

			const [report] = await provision(STAGE);

			expect(report).toMatchObject({
				kind: 'objects',
				mode: 'provider',
				provider: 's3',
				planned: ['UPLOADS_CONNECTION_STRING', 'UPLOADS_URL'],
			});
			const changes = report!.actions.map((a) => `${a.resource}: ${a.change}`);
			expect(changes).toEqual([
				`bucket ${bucket()}: create in ${REGION}`,
				`bucket ${bucket()}: tag`,
				`bucket ${bucket()}: block public access (ACLs; the policy opens the open paths)`,
				`bucket ${bucket()}: policy: TLS only, public read on brand/**`,
				`bucket ${bucket()}: expire tmp/ after 1 day`,
				`bucket ${bucket()}: CORS for https://${DOMAIN}`,
				`IAM user ${user()}: create under /gkm/`,
				`IAM user ${user()}: policy gkm-bucket: this bucket only`,
				`IAM user ${user()}: create an access key`,
				`UPLOADS_URL: set to ${LOCALSTACK_URL}/${bucket()}`,
			]);

			// The bucket's URL, with the user's key in it, in the stage's secrets.
			const secrets = await secretsOf(STAGE);
			const address = s3Url.parse(secrets.UPLOADS_CONNECTION_STRING!);
			expect(address).toMatchObject({
				bucket: bucket(),
				region: REGION,
				endpoint: LOCALSTACK_URL,
				forcePathStyle: true,
			});
			expect(address.accessKeyId).toBeTruthy();
			expect(await keysOf(user())).toEqual([address.accessKeyId]);
			// The secret is never printed.
			expect(lines.join('\n')).not.toContain(address.secretAccessKey);
			expect(secrets.UPLOADS_URL).toBe(`${LOCALSTACK_URL}/${bucket()}`);

			// Recorded in the stage's state, by identity.
			const state = await stateOf(STAGE);
			expect(state?.resources['s3-bucket:Uploads']).toMatchObject({
				status: 'ready',
				id: bucket(),
			});
			expect(state?.resources['iam-user:Uploads']).toMatchObject({
				status: 'ready',
				id: user(),
			});
			expect(state?.resources['iam-access-key:Uploads']).toMatchObject({
				status: 'ready',
				id: address.accessKeyId,
			});

			// What the bucket holds.
			const Bucket = bucket();
			expect(
				(await s3.send(new GetPublicAccessBlockCommand({ Bucket })))
					.PublicAccessBlockConfiguration,
			).toEqual({
				BlockPublicAcls: true,
				IgnorePublicAcls: true,
				BlockPublicPolicy: false,
				RestrictPublicBuckets: false,
			});
			expect(
				(await s3.send(new GetBucketEncryptionCommand({ Bucket })))
					.ServerSideEncryptionConfiguration?.Rules?.[0]
					?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm,
			).toBe('AES256');
			// floci does not enforce bucket policies, so the document is what is
			// asserted: TLS only, and anonymous reads on exactly `brand/*`.
			const policy = JSON.parse(
				(await s3.send(new GetBucketPolicyCommand({ Bucket }))).Policy!,
			);
			expect(policy.Statement).toEqual([
				{
					Sid: 'GkmDenyInsecureTransport',
					Effect: 'Deny',
					Principal: '*',
					Action: 's3:*',
					Resource: [`arn:aws:s3:::${Bucket}`, `arn:aws:s3:::${Bucket}/*`],
					Condition: { Bool: { 'aws:SecureTransport': 'false' } },
				},
				{
					Sid: 'GkmOpenPaths',
					Effect: 'Allow',
					Principal: '*',
					Action: 's3:GetObject',
					Resource: [`arn:aws:s3:::${Bucket}/brand/*`],
				},
			]);
			expect(
				(await s3.send(new GetBucketCorsCommand({ Bucket }))).CORSRules,
			).toEqual([
				{
					AllowedMethods: ['GET', 'HEAD', 'POST', 'PUT'],
					AllowedOrigins: [`https://${DOMAIN}`],
					AllowedHeaders: ['*'],
					ExposeHeaders: ['ETag'],
					MaxAgeSeconds: 3000,
				},
			]);
			expect(
				(await s3.send(new GetBucketTaggingCommand({ Bucket }))).TagSet,
			).toEqual(
				expect.arrayContaining([
					{ Key: 'gkm:project', Value: `${name}/${name}` },
					{ Key: 'gkm:stage', Value: STAGE },
					{ Key: 'gkm:construct', Value: 'Uploads' },
				]),
			);
			expect(
				(await s3.send(new GetBucketVersioningCommand({ Bucket }))).Status,
			).toBeUndefined();
			expect(
				(await s3.send(new GetBucketLifecycleConfigurationCommand({ Bucket })))
					.Rules,
			).toEqual([
				expect.objectContaining({
					ID: expireRuleId('tmp/'),
					Status: 'Enabled',
					Filter: expect.objectContaining({ Prefix: 'tmp/' }),
					Expiration: expect.objectContaining({ Days: 1 }),
				}),
			]);

			// The user: under /gkm/, tagged, with a policy for this bucket only.
			const found = await iam.send(new GetUserCommand({ UserName: user() }));
			expect(found.User?.Path).toBe('/gkm/');
			const tags = await iam.send(
				new ListUserTagsCommand({ UserName: user() }),
			);
			expect(tags.Tags).toEqual(
				expect.arrayContaining([
					{ Key: 'gkm:project', Value: `${name}/${name}` },
					{ Key: 'gkm:stage', Value: STAGE },
				]),
			);
			const inline = await iam.send(
				new GetUserPolicyCommand({
					UserName: user(),
					PolicyName: 'gkm-bucket',
				}),
			);
			expect(JSON.parse(decodeURIComponent(inline.PolicyDocument!))).toEqual(
				userPolicy(Bucket),
			);
		});

		it('changes nothing on a second run', async () => {
			const before = await secretsOf(STAGE);

			const [report] = await provision(STAGE);

			expect(report?.actions).toEqual([]);
			expect(await secretsOf(STAGE)).toEqual(before);
			expect(await keysOf(user())).toHaveLength(1);
			expect(lines).toContain('   up to date');
		});

		it('puts back what drifted', async () => {
			const Bucket = bucket();
			await s3.send(new DeleteBucketCorsCommand({ Bucket }));
			await s3.send(
				new PutPublicAccessBlockCommand({
					Bucket,
					PublicAccessBlockConfiguration: {
						BlockPublicAcls: false,
						IgnorePublicAcls: false,
						BlockPublicPolicy: false,
						RestrictPublicBuckets: false,
					},
				}),
			);

			const [report] = await provision(STAGE);

			expect(report?.actions.map((a) => a.change)).toEqual([
				'block public access (ACLs; the policy opens the open paths)',
				`CORS for https://${DOMAIN}`,
			]);
			expect(
				(await s3.send(new GetBucketCorsCommand({ Bucket }))).CORSRules?.[0]
					?.AllowedOrigins,
			).toEqual([`https://${DOMAIN}`]);
			expect(
				(await s3.send(new GetPublicAccessBlockCommand({ Bucket })))
					.PublicAccessBlockConfiguration?.BlockPublicAcls,
			).toBe(true);
		});

		it("merges its expiry into the bucket's lifecycle, keeping every other rule", async () => {
			const Bucket = bucket();
			const foreign = {
				ID: 'abort-multipart',
				Status: 'Enabled' as const,
				Filter: { Prefix: 'uploads/' },
				AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
			};
			// Someone else's rule, and a gkm rule nothing declares any more.
			await s3.send(
				new PutBucketLifecycleConfigurationCommand({
					Bucket,
					LifecycleConfiguration: {
						Rules: [
							foreign,
							{
								ID: expireRuleId('old/'),
								Status: 'Enabled',
								Filter: { Prefix: 'old/' },
								Expiration: { Days: 3 },
							},
						],
					},
				}),
			);

			const [report] = await provision(STAGE);
			const [again] = await provision(STAGE);

			expect(report?.actions.map((a) => a.change)).toEqual([
				'expire tmp/ after 1 day',
			]);
			expect(again?.actions).toEqual([]);
			const rules =
				(await s3.send(new GetBucketLifecycleConfigurationCommand({ Bucket })))
					.Rules ?? [];
			expect(rules.map((r) => r.ID).sort()).toEqual(
				['abort-multipart', expireRuleId('tmp/')].sort(),
			);
			expect(rules.find((r) => r.ID === 'abort-multipart')).toMatchObject({
				Filter: { Prefix: 'uploads/' },
				AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
			});
		});

		it('presigns a PUT and a GET with the key it wrote', async () => {
			const storage = createStorageClient(
				(await secretsOf(STAGE)).UPLOADS_CONNECTION_STRING!,
			);
			const body = 'hello from the provisioned key';

			const put = await storage.getUploadURL({
				path: 'docs/hello.txt',
				contentType: 'text/plain',
				contentLength: body.length,
			});
			const uploaded = await fetch(put, {
				method: 'PUT',
				headers: { 'Content-Type': 'text/plain' },
				body,
			});
			expect(uploaded.status).toBe(200);

			const get = await storage.getDownloadURL({ path: 'docs/hello.txt' });
			const downloaded = await fetch(get);
			expect(downloaded.status).toBe(200);
			expect(await downloaded.text()).toBe(body);
		});

		it('verifies with the written key, and fails once the bucket is gone', async () => {
			const secrets = await secretsOf(STAGE);

			await expect(
				verifyStageProviders({ workspace, manifest, stage: STAGE, secrets }),
			).resolves.toEqual(['objects: s3']);

			// The same key, pointed at a bucket that does not exist.
			const address = s3Url.parse(secrets.UPLOADS_CONNECTION_STRING!);
			const missing = s3Url.build({ ...address, bucket: `${bucket()}-gone` });
			const run = verifyStageProviders({
				workspace,
				manifest,
				stage: STAGE,
				secrets: { ...secrets, UPLOADS_CONNECTION_STRING: missing },
			});
			await expect(run).rejects.toBeInstanceOf(ProvisionedBucketUnreachable);
			await expect(run).rejects.toThrow(
				/does not exist \(HTTP 404 NotFound[^)]*\)\. Deploy 'production' with the stage account's credentials/,
			);
		});

		it('rotates the key: a second key now, the first deleted after the next deploy', async () => {
			const first = s3Url.parse(
				(await secretsOf(STAGE)).UPLOADS_CONNECTION_STRING!,
			).accessKeyId!;

			const [rotated] = await provision(STAGE, { rotateKeys: true });

			expect(rotated?.actions.map((a) => a.change)).toEqual([
				'rotate: issue a new access key',
			]);
			const second = s3Url.parse(
				(await secretsOf(STAGE)).UPLOADS_CONNECTION_STRING!,
			).accessKeyId!;
			expect(second).not.toBe(first);
			expect(await keysOf(user())).toEqual([first, second].sort());
			expect(lines.join('\n')).toContain(
				`This deploy moves '${STAGE}' onto it; the next deploy after it deletes the old key ${first}`,
			);

			// Not deployed yet: the old key stays, and a second rotation waits.
			const [waiting] = await provision(STAGE);
			expect(waiting?.actions).toEqual([]);
			expect(await keysOf(user())).toEqual([first, second].sort());
			await expect(
				provision(STAGE, { rotateKeys: true }),
			).rejects.toBeInstanceOf(RotationInProgress);

			// Deployed with the new key: the next run deletes the old one.
			await deployed(STAGE);
			const [retired] = await provision(STAGE);
			expect(retired?.actions.map((a) => a.change)).toEqual([
				`delete the rotated-out access key ${first}`,
			]);
			expect(await keysOf(user())).toEqual([second]);
			expect(
				(await stateOf(STAGE))?.resources['iam-access-key:Uploads'],
			).toMatchObject({ id: second, data: { user: user() } });
		});

		it('retires the old key at once with --retire-old-keys', async () => {
			const before = s3Url.parse(
				(await secretsOf(STAGE)).UPLOADS_CONNECTION_STRING!,
			).accessKeyId!;
			await provision(STAGE, { rotateKeys: true });
			const after = s3Url.parse(
				(await secretsOf(STAGE)).UPLOADS_CONNECTION_STRING!,
			).accessKeyId!;

			await provision(STAGE, { retireOldKeys: true });

			expect(await keysOf(user())).toEqual([after]);
			expect(after).not.toBe(before);
		});

		it('passes a compose deploy of the stage, which verifies the bucket', async () => {
			// Mail is not the provider's: the stage's own.
			const store = await secretsStoreFor(workspace, STAGE, { home });
			const stored = (await store.read(STAGE))!;
			await store.write(STAGE, {
				...stored,
				custom: {
					...stored.custom,
					MAIL_URL: 'smtp://user:password@smtp.example.com:587',
					MAIL_FROM: `noreply@${DOMAIN}`,
					GKM_SERVER_IPV4: SERVER_IPV4,
				},
			});
			const info: string[] = [];
			vi.spyOn(console, 'log').mockImplementation((...a) => {
				info.push(a.join(' '));
			});
			const fake = fakeDocker();

			try {
				const result = await composeCommand(
					{ cwd: dir, stage: STAGE, dryRun: true },
					{
						docker: fake.docker,
						server: fakeServer([]),
						probe: answering(fake.calls),
						revision: async () => 'abc1234',
						lookup: resolvesHere,
					},
				);

				// No MinIO: the bucket is the provider's.
				expect(result?.stack.infra).not.toContain('minio');
				expect(info.join('\n')).toContain('✓ objects: s3 verified');
			} finally {
				vi.mocked(console.log).mockRestore();
			}
		}, 120_000);
	},
);

describe('a name another account holds', { timeout: EMULATOR_TIMEOUT }, () => {
	const taken = (names: (bucket: string) => boolean) =>
		useS3Clients(async (credential, region) => {
			const clients = await defaultClients(credential, region);
			clients.s3.middlewareStack.add(
				(next, context) => async (args) => {
					const input = args.input as { Bucket?: string };
					if (
						context.commandName === 'CreateBucketCommand' &&
						input.Bucket &&
						names(input.Bucket)
					) {
						throw Object.assign(new Error('The bucket name is taken'), {
							name: 'BucketAlreadyExists',
						});
					}
					return next(args);
				},
				{ step: 'initialize', name: 'bucketTakenElsewhere' },
			);
			return clients;
		});

	it('adds a random suffix, records the name, and reuses it ever after', async () => {
		const good = bucketName({ scope: name, stage: 'staging', id: 'uploads' });
		made.users.add(
			iamUserName({ scope: name, stage: 'staging', id: 'uploads' }),
		);
		const previous = taken((bucket) => bucket === good);
		let recorded: string | undefined;
		try {
			await provision('staging');
			recorded = (await stateOf('staging'))?.resources['s3-bucket:Uploads']?.id;
			if (recorded) made.buckets.add(recorded);
		} finally {
			useS3Clients(previous);
		}

		expect(recorded).toMatch(new RegExp(`^${good}-[a-z0-9]{6}$`));
		expect(
			s3Url.parse((await secretsOf('staging')).UPLOADS_CONNECTION_STRING!)
				.bucket,
		).toBe(recorded);
		expect(lines.join('\n')).toContain(`'${good}' is taken by another account`);
		await expect(
			s3.send(new HeadBucketCommand({ Bucket: good })),
		).rejects.toThrow();

		// The clash is over and the good name is free: the recorded one is kept.
		const [again] = await provision('staging');
		expect(again?.actions).toEqual([]);
		expect((await stateOf('staging'))?.resources['s3-bucket:Uploads']?.id).toBe(
			recorded,
		);
	});

	it('fails naming every name tried when all of them are taken', async () => {
		const previous = taken(() => true);
		try {
			const run = provision('scratch');
			await expect(run).rejects.toBeInstanceOf(BucketNameUnavailable);
			const error = (await run.catch((e) => e)) as BucketNameUnavailable;
			expect(error.tried).toHaveLength(6);
			expect(error.tried[0]).toBe(
				bucketName({ scope: name, stage: 'scratch', id: 'uploads' }),
			);
		} finally {
			useS3Clients(previous);
		}
	});
});

describe(
	'a bucket in another region than the stage',
	{ timeout: EMULATOR_TIMEOUT },
	() => {
		const stage = 'elsewhere';
		const bucket = () => bucketName({ scope: name, stage, id: 'uploads' });

		it('adopts it where it is: its URL and record name its own region', async () => {
			made.buckets.add(bucket());
			made.users.add(iamUserName({ scope: name, stage, id: 'uploads' }));
			// Made by hand in us-east-1; the stage's region is eu-west-1.
			await new S3Client({ ...admin, region: 'us-east-1' }).send(
				new CreateBucketCommand({ Bucket: bucket() }),
			);

			await provision(stage);

			const url = s3Url.parse(
				(await secretsOf(stage)).UPLOADS_CONNECTION_STRING!,
			);
			expect(url.bucket).toBe(bucket());
			expect(url.region).toBe('us-east-1');
			expect(
				(await stateOf(stage))?.resources['s3-bucket:Uploads']?.data?.region,
			).toBe('us-east-1');
			expect(lines).toContain(
				`   '${bucket()}' is in us-east-1, not ${REGION}: 'Uploads' is reached and addressed there`,
			);
		});

		it('rewrites a URL naming another region, keeping its key', async () => {
			const store = await secretsStoreFor(workspace, stage, { home });
			const stored = (await store.read(stage))!;
			const right = s3Url.parse(stored.custom.UPLOADS_CONNECTION_STRING!);
			await store.write(stage, {
				...stored,
				custom: {
					...stored.custom,
					UPLOADS_CONNECTION_STRING: s3Url.build({ ...right, region: REGION }),
				},
			});

			const [report] = await provision(stage);

			expect(report?.actions).toContainEqual({
				construct: 'Uploads',
				resource: 'UPLOADS_CONNECTION_STRING',
				change: `name us-east-1, the bucket's region (it said ${REGION})`,
			});
			expect(
				s3Url.parse((await secretsOf(stage)).UPLOADS_CONNECTION_STRING!),
			).toEqual(right);
		});
	},
);

describe('--dry-run', { timeout: EMULATOR_TIMEOUT }, () => {
	it('prints the plan, and creates and writes nothing', async () => {
		const good = bucketName({ scope: name, stage: 'preview', id: 'uploads' });

		const [report] = await provision('preview', { dryRun: true });

		expect(report?.actions.map((a) => `${a.resource}: ${a.change}`)).toEqual([
			`bucket ${good}: create in ${REGION}`,
			`bucket ${good}: tag`,
			`bucket ${good}: block public access (ACLs; the policy opens the open paths)`,
			`bucket ${good}: policy: TLS only, public read on brand/**`,
			`bucket ${good}: expire tmp/ after 1 day`,
			`bucket ${good}: CORS for https://preview.${DOMAIN}`,
			`IAM user ${iamUserName({ scope: name, stage: 'preview', id: 'uploads' })}: create under /gkm/`,
			`IAM user ${iamUserName({ scope: name, stage: 'preview', id: 'uploads' })}: policy gkm-bucket: this bucket only`,
			`IAM user ${iamUserName({ scope: name, stage: 'preview', id: 'uploads' })}: create an access key`,
			`UPLOADS_URL: set to ${LOCALSTACK_URL}/${good}`,
		]);
		expect(lines.join('\n')).toContain(
			`would create in ${REGION} — bucket ${good}`,
		);
		await expect(
			s3.send(new HeadBucketCommand({ Bucket: good })),
		).rejects.toThrow();
		await expect(
			iam.send(
				new GetUserCommand({
					UserName: iamUserName({
						scope: name,
						stage: 'preview',
						id: 'uploads',
					}),
				}),
			),
		).rejects.toThrow();
		expect(await secretsOf('preview')).toEqual({});
		expect(await stateOf('preview')).toBeNull();
	});
});

describe('--id', { timeout: EMULATOR_TIMEOUT }, () => {
	it('provisions a file server’s bucket when the file server is named', async () => {
		const all = await provision('preview', { dryRun: true });
		const named = await provision('preview', {
			dryRun: true,
			only: ['Uploads'],
		});

		expect(named.map((r) => [r.kind, r.actions, r.planned])).toEqual(
			all
				.filter((r) => r.kind === 'objects')
				.map((r) => [r.kind, r.actions, r.planned]),
		);
	});
});

describe(
	'with no credentials to provision with',
	{ timeout: EMULATOR_TIMEOUT },
	() => {
		it('stops the deploy by name, saying what it needs here and in CI', async () => {
			vi.stubEnv('AWS_ACCESS_KEY_ID', undefined);
			vi.stubEnv('AWS_SECRET_ACCESS_KEY', undefined);
			vi.stubEnv('AWS_SESSION_TOKEN', undefined);
			vi.stubEnv('AWS_PROFILE', undefined);
			vi.stubEnv('AWS_CONFIG_FILE', join(home, 'no-aws-config'));
			vi.stubEnv(
				'AWS_SHARED_CREDENTIALS_FILE',
				join(home, 'no-aws-credentials'),
			);
			vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true');
			try {
				const run = provision('preview');

				await expect(run).rejects.toBeInstanceOf(ProviderCredentialsMissing);
				const error = (await run.catch((e) => e)) as ProviderCredentialsMissing;
				expect(error).toMatchObject({
					stage: 'preview',
					kind: 'objects',
					provider: 's3',
					ids: ['Uploads'],
				});
				expect(error.message).toContain('AWS_PROFILE');
				expect(error.message).toContain('AWS_ROLE_ARN');
				expect(error.message).not.toContain('gkm setup');
				expect(await secretsOf('preview')).toEqual({});
			} finally {
				vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
				vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
			}
		});
	},
);

describe('the deploy creates them', () => {
	/** The stage's own keys, set by hand: its mail and its server. */
	async function prepared(stage: string) {
		const store = await secretsStoreFor(workspace, stage, { home });
		const stored = (await store.read(stage)) ?? {
			stage,
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
			services: {},
			urls: {},
			custom: {},
		};
		await store.write(stage, {
			...stored,
			custom: {
				...stored.custom,
				MAIL_URL: 'smtp://user:password@smtp.example.com:587',
				MAIL_FROM: `noreply@${DOMAIN}`,
				GKM_SERVER_IPV4: SERVER_IPV4,
			},
		});
	}

	/** A compose deploy of the stage, Docker and the probe recorders. */
	async function deployStage(
		stage: string,
		options: { dryRun?: boolean; rotateKeys?: boolean } = {},
	) {
		const fake = fakeDocker();
		const run = deploy({
			cwd: dir,
			stage,
			target: 'compose',
			home,
			...options,
			targets: {
				compose: composeTarget({
					revision: async () => 'abc1234',
					sql: () => ({ query: async () => [] }),
					logins: async ({ login }) => ({
						service: 'postgres',
						status: 'current',
						login,
					}),
					migrate: async () => [],
					seed: async () => [],
					healthIntervalMs: 0,
					lookup: resolvesHere,
					docker: fake.docker,
					server: fakeServer([]),
					probe: answering(fake.calls),
				}),
			},
		});
		const seen: DeployEvent[] = [];
		for await (const event of run) seen.push(event);
		const error = await run.result.then(
			() => undefined,
			(e: unknown) => e,
		);
		const logs = seen
			.filter((e) => e.type === 'log')
			.map((e) => (e as { message: string }).message);
		return { seen, error, logs, ops: fake.ops() };
	}

	const released = (seen: DeployEvent[]) =>
		seen.some((e) => e.type === 'phase.finished' && e.phase === 'release');

	it('creates the bucket, user and key, writes the URL, and goes on to release', async () => {
		const bucket = bucketName({ scope: name, stage: 'shipped', id: 'uploads' });
		const user = iamUserName({ scope: name, stage: 'shipped', id: 'uploads' });
		made.buckets.add(bucket);
		made.users.add(user);
		await prepared('shipped');

		const { error, seen, logs } = await deployStage('shipped');

		expect(error).toBeUndefined();
		expect(released(seen)).toBe(true);
		await s3.send(new HeadBucketCommand({ Bucket: bucket }));
		const url = s3Url.parse(
			(await secretsOf('shipped')).UPLOADS_CONNECTION_STRING!,
		);
		expect(url.bucket).toBe(bucket);
		expect(await keysOf(user)).toEqual([url.accessKeyId]);
		expect(logs).toContain(`   create in ${REGION} — bucket ${bucket}`);
		// Created before the checks: never reported missing.
		expect(logs.join('\n')).not.toContain('ExternalServicesNotConfigured');

		// The next deploy finds it all in place.
		const again = await deployStage('shipped');
		expect(again.error).toBeUndefined();
		expect(again.logs).toContain('   up to date');
		expect(await keysOf(user)).toEqual([url.accessKeyId]);
	}, 120_000);

	it('without credentials to create them, stops on those before any key is asked for', async () => {
		// A stage with nothing in its secrets: were the keys checked first, the
		// run would name UPLOADS_CONNECTION_STRING and the mail — none of it the fix.
		vi.stubEnv('AWS_ACCESS_KEY_ID', undefined);
		vi.stubEnv('AWS_SECRET_ACCESS_KEY', undefined);
		vi.stubEnv('AWS_SESSION_TOKEN', undefined);
		vi.stubEnv('AWS_CONFIG_FILE', join(home, 'no-aws-config'));
		vi.stubEnv('AWS_SHARED_CREDENTIALS_FILE', join(home, 'no-aws-credentials'));
		vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true');
		try {
			const { error, seen } = await deployStage('bare');

			expect(error).toBeInstanceOf(ProviderCredentialsMissing);
			expect(released(seen)).toBe(false);
			expect(await secretsOf('bare')).toEqual({});
		} finally {
			vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
			vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
		}
	}, 120_000);

	it('adopts a bucket that is already there, rather than creating it', async () => {
		const bucket = bucketName({ scope: name, stage: 'adopted', id: 'uploads' });
		made.buckets.add(bucket);
		made.users.add(
			iamUserName({ scope: name, stage: 'adopted', id: 'uploads' }),
		);
		await s3.send(
			new CreateBucketCommand({
				Bucket: bucket,
				CreateBucketConfiguration: { LocationConstraint: REGION },
			}),
		);
		await prepared('adopted');

		const { error, logs } = await deployStage('adopted');

		expect(error).toBeUndefined();
		expect(logs).not.toContain(`   create in ${REGION} — bucket ${bucket}`);
		expect(
			s3Url.parse((await secretsOf('adopted')).UPLOADS_CONNECTION_STRING!)
				.bucket,
		).toBe(bucket);
		expect((await stateOf('adopted'))?.resources['s3-bucket:Uploads']?.id).toBe(
			bucket,
		);
	}, 120_000);

	it('prints the plan on --dry-run, and creates and writes nothing', async () => {
		const bucket = bucketName({ scope: name, stage: 'planned', id: 'uploads' });
		await prepared('planned');

		const { error, logs } = await deployStage('planned', { dryRun: true });

		expect(error).toBeUndefined();
		expect(logs).toContain('☁️  objects: s3 (dry run)');
		expect(logs).toContain(`   would create in ${REGION} — bucket ${bucket}`);
		await expect(
			s3.send(new HeadBucketCommand({ Bucket: bucket })),
		).rejects.toThrow();
		expect(
			(await secretsOf('planned')).UPLOADS_CONNECTION_STRING,
		).toBeUndefined();
	}, 120_000);

	it('rotates the key with --rotate-keys, and retires the old one on the next deploy', async () => {
		const user = iamUserName({ scope: name, stage: 'shipped', id: 'uploads' });
		const first = s3Url.parse(
			(await secretsOf('shipped')).UPLOADS_CONNECTION_STRING!,
		).accessKeyId!;

		const rotated = await deployStage('shipped', { rotateKeys: true });

		expect(rotated.error).toBeUndefined();
		const second = s3Url.parse(
			(await secretsOf('shipped')).UPLOADS_CONNECTION_STRING!,
		).accessKeyId!;
		expect(second).not.toBe(first);
		expect(await keysOf(user)).toEqual([first, second].sort());

		// That deploy released the stage on the new key: this one retires the old.
		const next = await deployStage('shipped');
		expect(next.error).toBeUndefined();
		expect(await keysOf(user)).toEqual([second]);
	}, 120_000);
});

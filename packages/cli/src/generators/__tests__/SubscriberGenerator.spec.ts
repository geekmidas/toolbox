import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { KyselyDatabase } from '@geekmidas/constructs/database/kysely';
import { Inbox } from '@geekmidas/constructs/inbox';
import { ObjectStorage } from '@geekmidas/constructs/object-storage';
import {
	type Subscriber,
	SubscriberBuilder,
} from '@geekmidas/constructs/subscribers';
import { Topic } from '@geekmidas/constructs/topic';
import { Worker } from '@geekmidas/constructs/worker';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
	cleanupDir,
	createMockBuildContext,
	createTempDir,
} from '../../__tests__/test-helpers';
import type { GeneratedConstruct } from '../Generator';
import {
	ObjectSubscriberFeedsItself,
	SubscriberGenerator,
} from '../SubscriberGenerator';

describe('SubscriberGenerator', () => {
	let tempDir: string;
	let outputDir: string;
	let generator: SubscriberGenerator;
	let context: ReturnType<typeof createMockBuildContext>;

	beforeEach(async () => {
		tempDir = await createTempDir();
		outputDir = join(tempDir, 'output');
		generator = new SubscriberGenerator();
		context = createMockBuildContext();
	});

	afterEach(async () => {
		await cleanupDir(tempDir);
	});

	describe('isConstruct', () => {
		it('should identify valid subscribers', async () => {
			const testSubscriber = new SubscriberBuilder()
				.subscribe(['user.created'] as any)
				.handle(async ({ events, logger }) => {
					logger.info({ eventCount: events.length }, 'Processing events');
				});

			expect(generator.isConstruct(testSubscriber)).toBe(true);
		});

		it('should reject invalid constructs', () => {
			expect(generator.isConstruct({})).toBe(false);
			expect(generator.isConstruct('string')).toBe(false);
			expect(generator.isConstruct(null)).toBe(false);
		});
	});

	describe('build', () => {
		const createSubscriberConstruct = (
			key: string,
			subscribedEvents: string[],
			timeout: number = 30000,
		): GeneratedConstruct<Subscriber<any, any, any, any, any>> => {
			const subscriber = new SubscriberBuilder()
				.subscribe(subscribedEvents as any)
				.timeout(timeout)
				.handle(async ({ events, logger }) => {
					logger.info({ eventCount: events.length }, 'Processing events');
				});

			return {
				key,
				name: key.toLowerCase(),
				construct: subscriber,
				path: {
					absolute: join(tempDir, `${key}.ts`),
					relative: `${key}.ts`,
				},
			};
		};

		it('should generate subscriber handlers', async () => {
			const constructs = [
				createSubscriberConstruct('userEventSubscriber', [
					'user.created',
					'user.updated',
				]),
				createSubscriberConstruct('orderEventSubscriber', ['order.placed']),
			];

			const subscriberInfos = await generator.build(
				context,
				constructs,
				outputDir,
				{ target: 'aws' },
			);

			expect(subscriberInfos).toHaveLength(2);
			expect(subscriberInfos[0]).toMatchObject({
				name: 'userEventSubscriber',
				handler: expect.stringContaining(
					'subscribers/userEventSubscriber.handler',
				),
				subscribedEvents: ['user.created', 'user.updated'],
				timeout: 30000,
			});
			expect(subscriberInfos[1]).toMatchObject({
				name: 'orderEventSubscriber',
				handler: expect.stringContaining(
					'subscribers/orderEventSubscriber.handler',
				),
				subscribedEvents: ['order.placed'],
				timeout: 30000,
			});

			// Check that handler files were created
			const userHandlerPath = join(
				outputDir,
				'subscribers',
				'userEventSubscriber.ts',
			);
			const userContent = await readFile(userHandlerPath, 'utf-8');
			expect(userContent).toContain('AWSLambdaSubscriber');
			expect(userContent).toContain('import { userEventSubscriber }');
			expect(userContent).toContain('const envParser = __surface.envParser;');

			const orderHandlerPath = join(
				outputDir,
				'subscribers',
				'orderEventSubscriber.ts',
			);
			const orderContent = await readFile(orderHandlerPath, 'utf-8');
			expect(orderContent).toContain('AWSLambdaSubscriber');
			expect(orderContent).toContain('import { orderEventSubscriber }');
		});

		it('should generate correct relative import paths', async () => {
			const subscriber = new SubscriberBuilder()
				.subscribe(['event.type'] as any)
				.timeout(45000)
				.handle(async ({ events, logger }) => {
					logger.info({ eventCount: events.length }, 'Processing events');
				});

			const construct: GeneratedConstruct<Subscriber<any, any, any, any, any>> =
				{
					key: 'deepSubscriber',
					name: 'deep-subscriber',
					construct: subscriber,
					path: {
						absolute: join(tempDir, 'src/subscribers/deep/processor.ts'),
						relative: 'src/subscribers/deep/processor.ts',
					},
				};

			await generator.build(context, [construct], outputDir);

			const handlerPath = join(outputDir, 'subscribers', 'deepSubscriber.ts');
			const handlerContent = await readFile(handlerPath, 'utf-8');

			// Check relative imports are correct
			expect(handlerContent).toMatch(
				/from ['"].*src\/subscribers\/deep\/processor\.js['"]/,
			);
			expect(handlerContent).toMatch(/import \{ \w+ as __surface \}/);
		});

		it('should handle subscribers with different timeout values', async () => {
			const constructs = [
				createSubscriberConstruct('quickSubscriber', ['fast.event'], 15000),
				createSubscriberConstruct('slowSubscriber', ['slow.event'], 300000),
			];

			const subscriberInfos = await generator.build(
				context,
				constructs,
				outputDir,
			);

			expect(subscriberInfos[0].timeout).toBe(15000);
			expect(subscriberInfos[1].timeout).toBe(300000);
		});

		it('should handle subscribers with no subscribed events', async () => {
			const subscriber = new SubscriberBuilder()
				.timeout(30000)
				.handle(async ({ events, logger }) => {
					logger.info({ eventCount: events.length }, 'Processing all events');
				});

			const construct: GeneratedConstruct<Subscriber<any, any, any, any, any>> =
				{
					key: 'catchAllSubscriber',
					name: 'catch-all-subscriber',
					construct: subscriber,
					path: {
						absolute: join(tempDir, 'catchAllSubscriber.ts'),
						relative: 'catchAllSubscriber.ts',
					},
				};

			const subscriberInfos = await generator.build(
				context,
				[construct],
				outputDir,
			);

			expect(subscriberInfos[0].subscribedEvents).toEqual([]);
		});

		it('should handle subscribers with multiple event types', async () => {
			const constructs = [
				createSubscriberConstruct('multiEventSubscriber', [
					'user.created',
					'user.updated',
					'user.deleted',
					'order.placed',
				]),
			];

			const subscriberInfos = await generator.build(
				context,
				constructs,
				outputDir,
			);

			expect(subscriberInfos[0].subscribedEvents).toEqual([
				'user.created',
				'user.updated',
				'user.deleted',
				'order.placed',
			]);
		});

		it('should log generation progress', async () => {
			const logSpy = vi.spyOn(console, 'log');

			const constructs = [
				createSubscriberConstruct('testSubscriber', ['test.event']),
			];

			await generator.build(context, constructs, outputDir);

			expect(logSpy).toHaveBeenCalledWith(
				'Generated subscriber handler: testSubscriber',
			);

			logSpy.mockRestore();
		});

		it('should return empty array for empty constructs', async () => {
			const subscriberInfos = await generator.build(context, [], outputDir);
			expect(subscriberInfos).toEqual([]);
		});

		it('should generate subscribers.ts file for server provider even with no subscribers', async () => {
			const subscriberInfos = await generator.build(context, [], outputDir, {
				target: 'server',
			});

			expect(subscriberInfos).toEqual([]);

			// Check that subscribers.ts was generated
			const subscribersPath = join(outputDir, 'subscribers.ts');
			const subscribersContent = await readFile(subscribersPath, 'utf-8');

			expect(subscribersContent).toContain(
				'export async function setupSubscribers',
			);
			// An app with no Topic has no reason to install `@geekmidas/events`.
			expect(subscribersContent).not.toContain('@geekmidas/events');
			expect(subscribersContent).not.toMatch(/^import (?!type )/m);
		});

		it('should generate subscribers.ts file for server provider with subscribers', async () => {
			const constructs = [
				createSubscriberConstruct('userEventSubscriber', [
					'user.created',
					'user.updated',
				]),
				createSubscriberConstruct('orderEventSubscriber', ['order.placed']),
			];

			const subscriberInfos = await generator.build(
				context,
				constructs,
				outputDir,
				{ target: 'server' },
			);

			expect(subscriberInfos).toEqual([]);

			// Check that subscribers.ts was generated
			const subscribersPath = join(outputDir, 'subscribers.ts');
			const subscribersContent = await readFile(subscribersPath, 'utf-8');

			expect(subscribersContent).toContain(
				'export async function setupSubscribers',
			);
			expect(subscribersContent).toContain('import { userEventSubscriber }');
			expect(subscribersContent).toContain('import { orderEventSubscriber }');
			expect(subscribersContent).toContain('const subscribers = [');
			expect(subscribersContent).toContain('userEventSubscriber');
			expect(subscribersContent).toContain('orderEventSubscriber');
			// Not bound to a topic, so there is no topic string to reach.
			expect(subscribersContent).toContain(
				"{ id: 'userEventSubscriber', subscriber: userEventSubscriber, topic: undefined, connectionKey: undefined, filtered: true, bucket: undefined, tokenKey: undefined, inbox: undefined }",
			);
			// No inbox subscriber, so no bundle of this app ever names the inbox
			// module — or the MIME parser it brings.
			expect(subscribersContent).not.toContain('@geekmidas/constructs/inbox');
			expect(subscribersContent).not.toContain('mountInboxRelay');
		});

		it('reaches each subscriber’s topic by that topic’s own key', async () => {
			const users = new Topic('Users', {
				events: { 'user.created': z.object({ id: z.string() }) },
			});
			const subscriber = new Worker('Jobs')
				.topic(users)
				.subscribe(['user.created'])
				.handle(async () => {});

			await generator.build(
				context,
				[
					{
						key: 'userEvents',
						name: 'userevents',
						construct: subscriber,
						path: {
							absolute: join(tempDir, 'userEvents.ts'),
							relative: 'userEvents.ts',
						},
					},
				],
				outputDir,
				{ target: 'server' },
			);

			const content = await readFile(
				join(outputDir, 'subscribers.ts'),
				'utf-8',
			);
			// Not the shared EVENT_SUBSCRIBER_CONNECTION_STRING, which reached only
			// the first carrier in the plan.
			expect(content).toContain(
				"connectionKey: 'USERS_PUBLISHER_CONNECTION_STRING'",
			);
			expect(content).not.toContain('EVENT_SUBSCRIBER_CONNECTION_STRING');
			// Pushed on SNS, polled elsewhere, and off with --no-subscribers.
			expect(content).toContain("connectionString.startsWith('sns:')");
			expect(content).toContain("process.env.GKM_SUBSCRIBERS === 'off'");
		});

		it('generates push subscriptions only for an SNS broker', async () => {
			const users = new Topic('Users', {
				events: { 'user.created': z.object({ id: z.string() }) },
			});
			const construct = new Worker('Jobs')
				.topic(users)
				.subscribe(['user.created'])
				.handle(async () => {});
			const subscribers = [
				{
					key: 'userEvents',
					name: 'userevents',
					construct,
					path: {
						absolute: join(tempDir, 'userEvents.ts'),
						relative: 'userEvents.ts',
					},
				},
			];
			const generate = async (eventsBackends: ('pgboss' | 'sns')[]) => {
				await generator.build(
					{ ...context, eventsBackends },
					subscribers,
					outputDir,
					{ target: 'server' },
				);
				return readFile(join(outputDir, 'subscribers.ts'), 'utf-8');
			};

			// On pg-boss the SNS client is never named, so a bundle never has to
			// resolve the AWS SDK.
			const pgboss = await generate(['pgboss']);
			expect(pgboss).not.toContain('@geekmidas/events/sns');
			expect(pgboss).not.toContain('@geekmidas/constructs/subscribers');
			expect(pgboss).toContain('This build has no SNS driver');

			const sns = await generate(['sns']);
			expect(sns).toContain("await import('@geekmidas/events/sns')");
			expect(sns).toContain('SnsPushSubscriberAdaptor');
			// Against SNS itself: a route only for a subscription the deploy
			// recorded, confirmed through the API, its ARN checked on arrival.
			expect(sns).toContain('process.env.GKM_SNS_SUBSCRIPTIONS');
			expect(sns).toContain('const subscriptionArn = recorded[id];');
			expect(sns).toContain(
				'confirm: (message) => confirmSubscription(connection, message)',
			);
			expect(sns).toContain("c.req.header('x-amz-sns-subscription-arn')");
			// Only an emulator's route subscribes itself.
			expect(sns.match(/subscribeHttpEndpoint\(connection/g)).toHaveLength(1);
			expect(sns).toContain('http://host.docker.internal:');
		});

		it("pushes an inbox's subscriber on a pg-boss build", async () => {
			const requests = new Inbox('Requests', { addresses: ['requests'] });
			const onRequest = new Worker('Jobs')
				.inbox(requests)
				.handle(async () => {});

			await generator.build(
				{ ...context, eventsBackends: ['pgboss'] },
				[
					{
						key: 'onRequest',
						name: 'onrequest',
						construct: onRequest,
						path: {
							absolute: join(tempDir, 'onRequest.ts'),
							relative: 'onRequest.ts',
						},
					},
				],
				outputDir,
				{ target: 'server' },
			);
			const content = await readFile(
				join(outputDir, 'subscribers.ts'),
				'utf-8',
			);

			// Deployed on SES, the inbox's topic is SNS whatever carries the
			// app's own events, so the push code is generated anyway.
			expect(content).toContain("await import('@geekmidas/events/sns')");
			expect(content).not.toContain('This build has no SNS driver');
		});

		describe('a subscriber bound to a bucket', () => {
			const uploads = new ObjectStorage('Uploads');
			const generated = (
				construct: Subscriber<any, any, any, any, any, any, any>,
			) => ({
				key: 'onAvatar',
				name: 'onavatar',
				construct,
				path: {
					absolute: join(tempDir, 'onAvatar.ts'),
					relative: 'onAvatar.ts',
				},
			});
			const onAvatar = new Worker('Jobs')
				.objects(uploads)
				.on(['object.created'], { prefix: 'avatars/', suffix: '.png' })
				.handle(async () => {});

			it("reaches the bucket's events, and is pushed to on a pg-boss build", async () => {
				await generator.build(
					{ ...context, eventsBackends: ['pgboss'] },
					[generated(onAvatar)],
					outputDir,
					{ target: 'server' },
				);
				const content = await readFile(
					join(outputDir, 'subscribers.ts'),
					'utf-8',
				);

				expect(content).toContain(
					"{ id: 'onAvatar', subscriber: onAvatar, topic: 'Uploads', connectionKey: 'UPLOADS_EVENTS_CONNECTION_STRING', filtered: false, bucket: 'Uploads', tokenKey: 'UPLOADS_EVENTS_TOKEN', inbox: undefined }",
				);
				// In MinIO the bucket posts its events here, with its token, and
				// they are relayed onto the broker under the bucket's name.
				expect(content).toContain(
					'await mountObjectRelay(app, { bucket, topic, connection, tokenKey }, logger);',
				);
				expect(content).toContain(
					'export const OBJECTS_ROUTE = (bucket: string) => `/__gkm/objects/${bucket}`;',
				);
				expect(content).toContain('timingSafeEqual(given, expected)');
				// The storage publishes to an SNS topic whatever carries the
				// app's own events, so the push code is generated anyway.
				expect(content).toContain('SnsPushSubscriberAdaptor');
				// S3 sets no type attribute: no filter policy, the adaptor
				// filters.
				expect(content).toContain('...(filtered ? { events } : {})');
			});

			it('records the bucket and the keys it watches for a Lambda build', async () => {
				const [info] = await generator.build(
					context,
					[generated(onAvatar)],
					outputDir,
					{ target: 'aws' },
				);

				expect(info).toMatchObject({
					name: 'onAvatar',
					transport: 'topic',
					bucket: 'Uploads',
					prefix: 'avatars/',
					suffix: '.png',
					subscribedEvents: ['object.created'],
				});
				expect(info).not.toHaveProperty('topic');
			});

			it('refuses one that writes into every key it watches', async () => {
				const loop = new Worker('Jobs')
					.objects(uploads)
					.dependsOn([uploads])
					.on(['object.created'])
					.handle(async () => {});

				await expect(
					generator.build(context, [generated(loop)], outputDir, {
						target: 'server',
					}),
				).rejects.toThrow(ObjectSubscriberFeedsItself);
			});

			it('accepts one that watches a prefix of the bucket it writes to', async () => {
				const thumbnails = new Worker('Jobs')
					.objects(uploads)
					.dependsOn([uploads])
					.on(['object.created'], { prefix: 'originals/' })
					.handle(async () => {});

				await expect(
					generator.build(context, [generated(thumbnails)], outputDir, {
						target: 'server',
					}),
				).resolves.toEqual([]);
			});
		});

		it('hands each polled subscriber its database as db', async () => {
			const users = new Topic('Users', {
				events: { 'user.created': z.object({ id: z.string() }) },
			});
			const subscriber = new Worker('Jobs')
				.database(new KyselyDatabase('Orders'))
				.topic(users)
				.subscribe(['user.created'])
				.handle(async () => {});
			const construct = {
				key: 'userEvents',
				name: 'userevents',
				construct: subscriber,
				path: {
					absolute: join(tempDir, 'userEvents.ts'),
					relative: 'userEvents.ts',
				},
			};

			await generator.build(context, [construct], outputDir, {
				target: 'server',
			});
			const content = await readFile(
				join(outputDir, 'subscribers.ts'),
				'utf-8',
			);
			// Polled here; a pushed one goes through SnsPushSubscriberAdaptor,
			// whose Lambda adaptor registers the database itself.
			expect(content).toContain(
				'await serviceDiscovery.register([subscriber.databaseService])',
			);
			expect(content).toMatch(/logger: subscriber\.logger,\s+db,/);

			// On Lambda the subscriber runs alone, so the database is its own env
			// and edge.
			const [info] = await generator.build(context, [construct], outputDir, {
				target: 'aws',
			});
			expect(info?.environment?.ORDERS_URL?.required).toBe(true);
			expect(info?.dependencies).toEqual(['Orders']);
		});

		it('should handle subscribers with custom environment parser patterns', async () => {
			const customContext = createMockBuildContext({
				owner: 'Jobs',
				specifier: './constructs/worker.ts',
				exportName: 'backgroundJobs',
			});

			const constructs = [
				createSubscriberConstruct('customSubscriber', ['custom.event']),
			];

			await generator.build(customContext, constructs, outputDir);

			const handlerPath = join(outputDir, 'subscribers', 'customSubscriber.ts');
			const handlerContent = await readFile(handlerPath, 'utf-8');

			expect(handlerContent).toContain(
				'import { backgroundJobs as __surface }',
			);
		});

		it('should create subscribers directory if it does not exist', async () => {
			const constructs = [
				createSubscriberConstruct('firstSubscriber', ['first.event']),
			];

			// outputDir does not exist yet
			await generator.build(context, constructs, outputDir);

			const subscribersDir = join(outputDir, 'subscribers');
			const handlerPath = join(subscribersDir, 'firstSubscriber.ts');

			// Should be able to read the file, meaning the directory was created
			const content = await readFile(handlerPath, 'utf-8');
			expect(content).toContain('AWSLambdaSubscriber');
		});

		it('should handle exported subscriber with custom name', async () => {
			const subscriber = new SubscriberBuilder()
				.subscribe(['custom.event'] as any)
				.handle(async ({ events, logger }) => {
					logger.info({ eventCount: events.length }, 'Processing events');
				});

			const construct: GeneratedConstruct<Subscriber<any, any, any, any, any>> =
				{
					key: 'myCustomSubscriberName',
					name: 'custom-name',
					construct: subscriber,
					path: {
						absolute: join(tempDir, 'subscriber.ts'),
						relative: 'subscriber.ts',
					},
				};

			await generator.build(context, [construct], outputDir);

			const handlerPath = join(
				outputDir,
				'subscribers',
				'myCustomSubscriberName.ts',
			);
			const handlerContent = await readFile(handlerPath, 'utf-8');

			expect(handlerContent).toContain(
				'import { myCustomSubscriberName } from',
			);
			expect(handlerContent).toContain(
				'new AWSLambdaSubscriber(envParser, myCustomSubscriberName)',
			);
		});

		it('should generate handler files that can be imported', async () => {
			const constructs = [
				createSubscriberConstruct('validSubscriber', ['valid.event']),
			];

			await generator.build(context, constructs, outputDir);

			const handlerPath = join(outputDir, 'subscribers', 'validSubscriber.ts');
			const handlerContent = await readFile(handlerPath, 'utf-8');

			// Check that the generated file has proper structure
			expect(handlerContent).toContain(
				"import { AWSLambdaSubscriber } from '@geekmidas/constructs/aws'",
			);
			expect(handlerContent).toContain(
				'export const handler = adapter.handler',
			);
		});
	});
});

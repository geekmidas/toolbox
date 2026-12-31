import { markConstruct } from './construct-interface';
import { EVENT_PUBLISHER_KEY, runtimeEnvironmentValues } from './environment';
/**
 * A process with no port.
 *
 * `RestApi` is the process that answers HTTP. This is the one that does not —
 * the thing that runs a schedule, drains a queue, consumes a topic. Until it
 * existed, those had nowhere to say they belonged: a cron declared a schedule
 * and nothing else, and which container ran it was decided by the directory the
 * file sat in. A glob owned it.
 *
 * The cost of that shows up in the scaffolds. `gkm init --template worker` —
 * a project that is background jobs and nothing else — declared
 * `new RestApi('Api', { defaultAuthorizer: 'none', logger })`: an HTTP surface
 * with no HTTP on it, written because it was the only construct that made an
 * app exist and the only way to get a logger into the generated runtime.
 *
 * It takes no authorizer, and that is the tell that these are two constructs
 * rather than one with a flag: a `RestApi` needs one because an HTTP surface
 * can ship open by omission, and nothing reaches a worker from outside.
 *
 * ## Crons on a server target need a database
 *
 * A cron becomes an EventBridge rule on AWS and nothing here is consulted. A
 * server has nothing firing its crons but itself, and a process that schedules
 * in memory fires every job once per replica while reporting success — so the
 * schedule is kept in Postgres, and the worker says which one with
 * `.database(db)`.
 *
 * A worker with crons and no `.database(…)` schedules nothing on a server
 * target and says so at startup. That is a limitation of workers today rather
 * than a design: the store could be a cache, or something the target
 * provisions, and Postgres is what exists.
 *
 * ## The database is everything's default
 *
 * The same `.database(db)` is the database every cron, queue, subscriber and
 * function built from the worker receives as `db`. The work a worker groups is
 * usually work against one database, and naming it per handler was a line
 * repeated in every file that could drift in any one of them. A runnable that
 * works against another names its own with `.database(other)`, which replaces
 * the worker's — client and manifest edge both — rather than adding to it.
 *
 * It is not an app: it declares no path, and its code lives in an app's
 * directory. But it is a process of its own. On a server target each worker
 * with work to do is built — from the app that holds that work — into an image
 * that runs its crons, consumers and subscribers and answers only a health
 * check, so a slow queue never shares a process with the requests an API
 * serves. `gkm dev` still runs everything in one process. Declare as many as
 * the shape of the work wants: each is one container.
 *
 * @example
 * ```ts
 * // constructs/worker.ts
 * import { Worker } from '@geekmidas/constructs/worker';
 * import { logger } from './logger.js';
 *
 * export const worker = new Worker('Worker', { logger }).database(database);
 *
 * // crons/cleanup.ts
 * import { worker } from '@acme/constructs/worker.js';
 *
 * export const cleanup = worker
 *   .cron('rate(1 day)')
 *   .handle(async ({ db, logger }) => { … });
 *
 * // queues/reports.ts — against another database than the worker's
 * export const reports = worker
 *   .queue('Reports')
 *   .database(analytics)
 *   .message(z.object({ id: z.uuid() }))
 *   .handle(async ({ messages, db }) => { … });
 * ```
 */

import type { EnvironmentParser } from '@geekmidas/envkit';
import type { Logger } from '@geekmidas/logger';
import { DEFAULT_LOGGER } from '@geekmidas/logger/console';
import type { Environment, Reader } from '@geekmidas/manifest';
import {
	type ConstructName,
	canonicalId,
	type Declaration,
	type Dependency,
} from '@geekmidas/manifest';
import type { ComposableStandardSchema } from '@geekmidas/schema';
import type { Service } from '@geekmidas/services';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import {
	type Consumable,
	type Declarable,
	edgeTo,
	serverHalfOf,
} from './construct-interface';
import type { ScheduleExpression } from './crons/Cron';
import { CronBuilder } from './crons/CronBuilder';
import { envParserFor } from './endpoints/surfaceEnv';
import { FunctionBuilder } from './functions/FunctionBuilder';
import type { Inbox } from './inbox';
import type { ObjectStorage } from './object-storage';
import { QueueBuilder } from './queue/QueueBuilder';
import { InboxSubscriberBuilder } from './subscribers/InboxSubscriberBuilder';
import { ObjectSubscriberBuilder } from './subscribers/ObjectSubscriberBuilder';
import { SubscriberBuilder } from './subscribers/SubscriberBuilder';
import type { Telemetry } from './telemetry';
import type { Topic, TopicEvents } from './topic/Topic';
import { deliverEvent, sweepDue, webhookDepsFrom } from './webhooks/deliver';
import type { Webhooks } from './webhooks/Webhooks';

export interface WorkerConfig {
	/**
	 * The logger everything built from this worker runs with.
	 *
	 * The actual logger, not a path to one — the same reason `RestApi` takes
	 * one. Every cron and subscriber in a scaffolded project used to open with
	 * `import { logger } from '…/constructs/logger.js'`, which is the line this
	 * removes.
	 */
	logger?: Logger;
	/**
	 * The environment parser everything built from this worker runs with.
	 *
	 * Defaults to `process.env` merged with the credentials `gkm dev` injected,
	 * which is what an application's own `config/env.ts` always was.
	 */
	envParser?: EnvironmentParser<{}>;
	/**
	 * What the worker's process emits — the `Telemetry` construct, passed like
	 * the logger. An edge to the node: the deploy hands the process the
	 * `OTEL_*` keys its stage resolves.
	 */
	telemetry?: Telemetry;
}

export class Worker<
	TName extends string = string,
	TDatabase = undefined,
	TDatabaseServiceName extends string = string,
> implements Declarable<TName>
{
	static {
		markConstruct(Worker.prototype);
	}

	readonly id: TName;

	/** Always defined — the worker's own, or the console logger. */
	readonly logger: Logger;

	/** Always defined, and normally the default. */
	readonly envParser: EnvironmentParser<{}>;

	/**
	 * Where this worker's schedules live, when it has crons and a server runs
	 * them — and the database everything built from it receives as `db`.
	 * `undefined` until `.database(…)` says.
	 */
	readonly scheduleStore?: Consumable<string, unknown>;

	constructor(
		id: ConstructName<TName>,
		private readonly config: WorkerConfig = {},
		/** Internal: how `.database()` carries its edge into the copy it returns. */
		private readonly dependencies: readonly Dependency[] = [],
		scheduleStore?: Consumable<string, unknown>,
	) {
		const canonical = canonicalId(id as string);

		this.id = canonical as TName;
		this.logger = config.logger ?? DEFAULT_LOGGER;
		this.envParser = envParserFor(
			config.envParser
				? { id: canonical, envParser: config.envParser }
				: undefined,
		);
		this.scheduleStore = scheduleStore;
	}

	/**
	 * The database this worker keeps its schedules in, and the one everything
	 * built from it — crons, queues, subscribers, functions — receives as `db`.
	 * One of them that works against another database names it with its own
	 * `.database(other)`, which replaces this one for that runnable alone.
	 *
	 * Only a server target uses it. On AWS a cron is an EventBridge rule
	 * invoking a Lambda and nothing here is consulted — but a server has nothing
	 * firing its crons except itself, and a process that schedules in memory
	 * fires every job once per replica while reporting that all is well.
	 *
	 * So the store is declared rather than discovered. It could have been
	 * inferred — from a database the app happens to declare, or from the events
	 * backend when that backend is pg-boss — and both would work until an app
	 * had two databases, or moved its events to SNS, at which point the
	 * schedules would quietly move or stop. Naming it is one line and cannot
	 * drift.
	 *
	 * @example
	 * ```ts
	 * export const jobs = new Worker('Jobs', { logger }).database(database);
	 *
	 * export const sweep = jobs
	 *   .cron('rate(1 hour)')
	 *   .handle(async ({ db }) => db.deleteFrom('sessions').execute());
	 * ```
	 */
	database<T, TDbName extends string>(
		source: Consumable<TDbName, T>,
	): Worker<TName, T, TDbName> {
		return new Worker<TName, T, TDbName>(
			this.id as ConstructName<TName>,
			this.config,
			[...this.dependencies, edgeTo(source)],
			source as unknown as Consumable<string, unknown>,
		);
	}

	/**
	 * A scheduled runnable.
	 *
	 * @example `worker.cron('rate(1 day)').handle(async ({ logger }) => { … })`
	 */
	cron(schedule: ScheduleExpression) {
		return this.own(
			new CronBuilder<
				ComposableStandardSchema,
				Service[],
				Logger,
				undefined,
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		).schedule(schedule);
	}

	/**
	 * A queue and its one consumer, run by this worker.
	 *
	 * One construct, because a queue has exactly one consumer: nothing else can
	 * attach a second, or forget to attach the first. Producers send to it by
	 * depending on it — `.dependsOn([emails])` makes `services.emails` the
	 * publisher.
	 *
	 * @example
	 * ```ts
	 * export const emails = worker
	 *   .queue('Emails')
	 *   .message(z.object({ userId: z.uuid(), template: z.string() }))
	 *   .handle(async ({ messages, services }) => { … });
	 * ```
	 */
	queue<TQueueName extends string>(name: TQueueName) {
		return this.own(
			new QueueBuilder<
				string,
				undefined,
				[],
				Logger,
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		).queue(name);
	}

	/**
	 * A runnable that reacts to a bucket's objects changing.
	 *
	 * A bucket is a topic whose publisher is the storage: the binding is the
	 * same as {@link Worker.topic}'s, and so is everything after it — the
	 * services, the database, how it is delivered. The handler is handed the
	 * objects; reading one still means depending on the bucket,
	 * `.dependsOn([uploads])`.
	 *
	 * @example
	 * ```ts
	 * export const onAvatar = worker
	 *   .objects(uploads)
	 *   .on(['object.created'], { prefix: 'avatars/', suffix: '.png' })
	 *   .handle(async ({ objects }) => { … });
	 * ```
	 */
	objects<TBucketName extends string>(bucket: ObjectStorage<TBucketName>) {
		const inner = this.own(
			new SubscriberBuilder<
				[],
				Logger,
				undefined,
				undefined,
				[],
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		);
		return new ObjectSubscriberBuilder<
			[],
			Logger,
			undefined,
			[],
			TDatabase,
			TDatabaseServiceName
		>(inner, bucket.id);
	}

	/**
	 * A runnable handed the mail an {@link Inbox} receives.
	 *
	 * Bound, as a topic subscriber is: the inbox's topic is what it consumes,
	 * and what it is handed is the messages on it, parsed — one per envelope
	 * recipient the inbox receives at. It reads its inbox's raw messages
	 * without depending on it; anything else it uses it names, as ever.
	 *
	 * @example
	 * ```ts
	 * export const onRequest = worker
	 *   .inbox(requests)
	 *   .handle(async ({ messages, db }) => {
	 *     for (const message of messages) message.recipient.subdomain;
	 *   });
	 * ```
	 */
	inbox<TInboxName extends string>(inbox: Inbox<TInboxName>) {
		const inner = this.own(
			new SubscriberBuilder<
				[],
				Logger,
				undefined,
				undefined,
				[],
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		)
			.topic(inbox.topic)
			// The inbox itself: its client reads the raw messages from the
			// inbox's own bucket, which is what the edge grants — and nothing
			// the handler did not name besides.
			.dependsOn([inbox]);
		return new InboxSubscriberBuilder<
			[],
			Logger,
			undefined,
			TDatabase,
			TDatabaseServiceName
		>(inner, inbox);
	}

	/**
	 * A runnable that consumes a topic.
	 *
	 * Binding is not publishing: a consumer is handed the topic's event types
	 * and no connection string it could publish with. A handler that emits
	 * follow-up events depends on the topic it emits to —
	 * `.dependsOn([orders])` — which is the only reason it would need one.
	 *
	 * @example `worker.topic(users).subscribe(['user.created']).handle(…)`
	 */
	topic<TTopicName extends string, TEvents extends TopicEvents>(
		topic: Topic<TTopicName, TEvents>,
	) {
		return this.own(
			new SubscriberBuilder<
				[],
				Logger,
				undefined,
				undefined,
				[],
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		).topic(topic);
	}

	/**
	 * The two runnables that deliver a {@link Webhooks} construct's events:
	 *
	 * - `deliver` subscribes to its topic, for the events it delivers: each
	 *   event is fanned out to the subscriptions that want it, and each
	 *   delivery's first attempt is made at once.
	 * - `sweep` is a cron — every minute unless `options.sweep` says — that
	 *   makes each retry that is due.
	 *
	 * Discovery only finds exported runnables, so export both:
	 *
	 * ```ts
	 * export const { deliver: deliverBilling, sweep: retryBilling } =
	 *   worker.webhooks(billingHooks);
	 * ```
	 *
	 * Both depend on the construct, and so reach its tenant, its key and its
	 * lifecycle topic. The work itself is `deliverEvent` and `sweepDue` from
	 * `@geekmidas/constructs/webhooks`.
	 */
	webhooks<THooks extends Webhooks<string, any, any>>(
		hooks: THooks,
		options: { sweep?: ScheduleExpression } = {},
	) {
		const reached = [
			hooks,
			hooks.database,
			hooks.encryption,
			hooks.events,
		] as const;

		const deliver = this.topic(hooks.topic as Topic<string, TopicEvents>)
			.subscribe([...hooks.eventTypes] as never)
			.dependsOn(reached)
			.handle(async ({ events, services, logger }) => {
				const deps = webhookDepsFrom(
					hooks,
					services as Record<string, unknown>,
					logger,
				);
				for (const event of events as {
					type: string;
					payload: unknown;
					id?: string;
				}[]) {
					await deliverEvent(hooks, deps, event);
				}
			});

		const sweep = this.cron(options.sweep ?? 'rate(1 minute)')
			.dependsOn(reached)
			.handle(async ({ services, logger }) => {
				await sweepDue(
					hooks,
					webhookDepsFrom(hooks, services as Record<string, unknown>, logger),
				);
			});

		return { deliver, sweep };
	}

	/**
	 * Everything below builds a function — the runnable with no schedule and no
	 * topic, invoked by something else.
	 *
	 * These sit on the worker rather than behind a `functions` namespace because
	 * the namespace was a hop that said nothing: `worker.functions.input(…)`
	 * names a collection to reach one member of it. What kind of runnable is
	 * being built is decided by which of these is called first — a schedule
	 * makes a cron, a topic makes a subscriber, and anything else makes a
	 * function.
	 */
	input<T extends ComposableStandardSchema>(schema: T) {
		return this.functions.input(schema);
	}

	output<T extends StandardSchemaV1>(schema: T) {
		return this.functions.output(schema);
	}

	timeout(ms: number) {
		return this.functions.timeout(ms);
	}

	memorySize(mb: number) {
		return this.functions.memorySize(mb);
	}

	dependsOn<const T extends readonly Consumable[]>(constructs: T) {
		return this.functions.dependsOn(constructs);
	}

	services<T extends Service[]>(services: T) {
		return this.functions.services(services);
	}

	/**
	 * A function with no input schema — the shortest runnable there is.
	 *
	 * @example `worker.handle(async ({ logger }) => { … })`
	 */
	handle(
		...args: Parameters<
			ReturnType<
				Worker<TName, TDatabase, TDatabaseServiceName>['schemalessFunction']
			>['handle']
		>
	) {
		return this.schemalessFunction().handle(...args);
	}

	/** The builder `handle` delegates to, named so its type can be referred to. */
	private schemalessFunction() {
		return this.functions;
	}

	/** The function builder the delegating methods above are built on. */
	private get functions() {
		return this.own(
			new FunctionBuilder<
				any,
				undefined,
				[],
				Logger,
				undefined,
				string,
				TDatabase,
				TDatabaseServiceName
			>().logger(this.logger),
		);
	}

	/**
	 * Stamps this worker's id onto a builder, so everything built from it says
	 * which process runs it — and hands it the worker's database.
	 *
	 * The database goes through the builder's own `.database()` rather than
	 * being written into its fields, so the default is recorded exactly as an
	 * explicit one would be: the client the handler gets, and the edge the
	 * manifest reads. That is also what lets a later `.database(other)` replace
	 * it outright. The builder arrives already typed with this worker's
	 * database; this is the runtime half of that.
	 */
	private own<
		T extends {
			_owner?: string;
			_scheduleStore?: unknown;
			database(source: Consumable<string, unknown>): unknown;
		},
	>(builder: T): T {
		const owned = this.scheduleStore
			? (builder.database(this.scheduleStore) as T)
			: builder;

		owned._owner = this.id;
		owned._scheduleStore = this.scheduleStore;

		return owned;
	}

	get server() {
		return serverHalfOf(this);
	}

	environment(reader: Reader): Environment {
		if (reader.side !== 'server' || reader.relation !== 'self') return {};
		return runtimeEnvironmentValues([EVENT_PUBLISHER_KEY]);
	}

	declare(): Declaration[] {
		return [
			{
				kind: 'worker',
				id: this.id,
				...(this.dependencies.length
					? { dependencies: this.dependencies }
					: {}),
				...(this.config.telemetry
					? { telemetry: this.config.telemetry.id }
					: {}),
				// Nothing calls a worker, so it publishes no address.
				provides: [],
			},
		];
	}
}

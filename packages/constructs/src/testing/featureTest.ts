/**
 * `featureTest`: an app, driven the way it runs deployed.
 *
 * A browser signs in and calls the API; the API calls the auth server; each
 * over its URL, each database in its own transaction. Nothing runs as a server:
 * every URL an app's constructs answer on is served in-process through MSW,
 * from the real handler, for the test that made the request. Everything else
 * with a real local equivalent — Postgres, Mailpit, MinIO — is used directly.
 *
 * It is built from the test manifest `gkm test` writes — the constructs and
 * endpoints the app exports, and the environment the test stage resolved — so
 * a test declares none of it. `gkm test` also generates the configured `it`
 * and a `Browser` with a typed client per surface:
 *
 * ```ts
 * import { it } from '#test';
 *
 * it('shows the signed-in user their profile', async ({ browser, mailbox }) => {
 *   await browser.auth.signIn.magicLink({ email: 'ada@shop.test' });
 *   await browser.visit((await mailbox('ada@shop.test').last()).link!);
 *   expect(await browser.api.get('/profile')).toMatchObject({ email: 'ada@shop.test' });
 * });
 * ```
 */

import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import type {
	EmailClient,
	SendResult,
	TemplateRecord,
} from '@geekmidas/emailkit';
import { EnvironmentParser } from '@geekmidas/envkit';
import {
	environmentOf,
	INBOX_EVENT,
	MAPS_ROLES,
	mapsCredentialValue,
	mapsHolderFor,
	providedKeyFor,
	WILDCARD_SUBDOMAIN,
} from '@geekmidas/manifest';
import {
	ServiceDiscovery,
	type ServiceRegisterOptions,
	serviceContext,
} from '@geekmidas/services';
import type { StorageClient } from '@geekmidas/storage';
import {
	type BrowserOptions,
	Browser as TestBrowser,
} from '@geekmidas/testkit/browser';
import {
	currentTestContext,
	installContextFetch,
	runAsServer,
	runInTestContext,
	testContextOf,
} from '@geekmidas/testkit/context';
import { type FakerFactory, faker } from '@geekmidas/testkit/faker';
import { createMailbox, type Mailbox } from '@geekmidas/testkit/mailbox';
import { TransactionRegistry } from '@geekmidas/testkit/transactions';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { Hono } from 'hono';
import type { Kysely } from 'kysely';
import { http, type RequestHandler } from 'msw';
import { HttpNetworkFrame } from 'msw/experimental';
import { type SetupServer, setupServer } from 'msw/node';
import { afterAll, beforeAll, test } from 'vitest';
import { BetterAuth } from '../auth';
import { type Consumable, isConsumable } from '../construct-interface';
import type { Cron } from '../crons/Cron';
import { runCron } from '../crons/runCron';
import { KyselyDatabase } from '../database/kysely';
import { Email } from '../email';
import { Endpoint } from '../endpoints/Endpoint';
import { HonoEndpoint } from '../endpoints/HonoEndpointAdaptor';
import {
	isUndeclaredEndpointError,
	type UndeclaredEndpointError,
} from '../endpoints/problems';
import type { Fake } from '../fake';
import { MAPS_HOSTS } from '../maps/client';
import { FAKE_MAPS_KEY, mapsFake } from '../maps/fake';
import type { ObjectStorage } from '../object-storage';
import { Queue } from '../queue/Queue';
import { TestQueueAdaptor } from '../queue/TestQueueAdaptor';
import type { Subscriber } from '../subscribers/Subscriber';
import { TestSubscriberAdaptor } from '../subscribers/TestSubscriberAdaptor';
import { Topic } from '../topic/Topic';
import { Webhooks } from '../webhooks/Webhooks';
import type { WebSocketMessages } from '../websocket/publisher';
import type { TestWebSocketPublisher } from '../websocket/testing';
import { WebSocketApi } from '../websocket-api';
import { ChromeSites, SiteRun } from './chrome';
import { type TestClock, testClock } from './clock';
import { loadTestManifest, type TestManifest } from './manifest';
import { inProcessBindings } from './peer';
import {
	isInboxConstruct,
	type MailToReceive,
	receiveInTest,
	type TestInbox,
} from './receive';
import type { SiteSource } from './sites';
import { onTestSeams, unmatchedDelivery } from './webhooks';

/** How each database's test factory is built, keyed by its service name. */
export type FactoryBuilders = Record<string, (db: Kysely<any>) => unknown>;

export interface FeatureTestOptions<
	TBrowser extends TestBrowser,
	TFactories extends FactoryBuilders = {},
> {
	/**
	 * What the app declares and the environment its test stage resolved.
	 * Defaults to the manifest `gkm test` names in `GKM_TEST_MANIFEST`.
	 */
	manifest?: TestManifest;
	/**
	 * The app's modules, already imported, by the absolute path the manifest
	 * records for them. The generated harness imports them statically, from
	 * inside the app, so they resolve the way the app's own code does — its
	 * tsconfig paths included. A module not here is imported by path.
	 */
	modules?: Readonly<Record<string, Record<string, unknown>>>;
	/** The browser each test gets — the generated one, with the app's clients. */
	browser?: new (
		options?: BrowserOptions,
	) => TBrowser;
	/**
	 * Each database's test factory — `createFactory` from
	 * `test/factories/<construct>.ts`, which the generated harness imports —
	 * keyed by the database's service name. Each is called once per test with
	 * that database's transaction, so what a test inserts through it is rolled
	 * back with everything else, and seen by the endpoints it calls.
	 */
	factories?: TFactories;
	/**
	 * Each external API's fake — the default export of `test/fakes/<id>.ts`,
	 * which the generated harness imports — keyed by the API's construct id.
	 * An app fake is served at the URL the test stage resolved for it. A
	 * `Maps` needs none: its fake answers Google's own hosts, and one here
	 * replaces it.
	 */
	fakes?: Readonly<Record<string, Fake>>;
	/**
	 * Each declared site, by the name a test opens it as, with what
	 * `test/sites/` says of it: what a test is handed as `sites`.
	 */
	sites?: Readonly<Record<string, SiteSource>>;
	/** Each auth server's session address: who a site's steps signed in. */
	sessions?: readonly string[];
	/**
	 * What draws one of this app's screens, loaded before the first test when
	 * there is a page to draw on: what a test is handed as `render`.
	 */
	screen?: () => Promise<(ui: never) => unknown>;
}

/** What a test is handed in a project with sites, beside the rest. */
export interface SiteContext<TSites, TRender = never> {
	/**
	 * The product's sites, each opened in Chrome by what a test does with it:
	 * `await sites.admin.signIn(admin)`, `await sites.admin.open('/members')`.
	 * Each is a person of its own, signed out to begin with.
	 */
	sites: TSites;
	/**
	 * Draw a screen of this site, inside its providers, as whoever `browser`
	 * is signed in as: `const { screen, user } = render(<Suggestions />)`.
	 */
	render: TRender;
}

/** Each database's schema, keyed by its service name. */
export type DatabaseSchemas = Record<string, unknown>;

/** Each construct's client, keyed by its service name — what `services` types. */
export type ServiceClients = Record<string, unknown>;

/** The client a construct's service registers — what a handler is handed. */
export type ClientOf<C> = C extends {
	service: { register: (...args: any[]) => infer TClient };
}
	? Awaited<TClient>
	: never;

/**
 * The app's services for this test, by service name — `services.get('shipping')`.
 *
 * What a handler that depends on the construct is handed, resolved the way the
 * test's endpoints resolve it: an external API's client aimed at whatever the
 * test stage resolved (its fake, which the test never sees), a topic or queue's
 * recorder, a database's transaction for this test.
 */
export interface TestServices<TServices extends ServiceClients> {
	get<K extends keyof TServices & string>(name: K): Promise<TServices[K]>;
}

/**
 * The app's databases for this test, by service name — `db.get('database')`.
 *
 * Each is this test's transaction on that database: opened by whatever reaches
 * it first — the test, a factory, an endpoint — and the same one for all of
 * them, rolled back after the test.
 */
export interface TestDatabases<TDatabases extends DatabaseSchemas> {
	get<K extends keyof TDatabases & string>(
		name: K,
	): Promise<Kysely<TDatabases[K]>>;
}

/**
 * Each of the app's databases' test factory, by service name —
 * `await factories.get('database')`. Built on first use, on that database's
 * transaction for this test — the one `db.get` returns — and the same factory
 * for the rest of the test.
 */
export interface TestFactories<TFactories extends FactoryBuilders> {
	get<K extends keyof TFactories & string>(
		name: K,
	): Promise<ReturnType<TFactories[K]>>;
}

export interface FeatureContext<
	TBrowser extends TestBrowser,
	TDatabases extends DatabaseSchemas = {},
	TFactories extends FactoryBuilders = {},
	TServices extends ServiceClients = {},
> {
	/** This test's browser, already the global `fetch`. */
	browser: TBrowser;
	/**
	 * The app's own databases — not a tenant an auth server owns, not a
	 * reader — by service name: `await db.get('database')`. The same
	 * transaction the test's endpoints and factories use.
	 */
	db: TestDatabases<TDatabases>;
	/**
	 * Each of the app's databases' test factory, by service name —
	 * `await factories.get('database')` — on the same transaction `db.get`
	 * returns.
	 */
	factories: TestFactories<TFactories>;
	/**
	 * Testkit's faker — the one factories are handed — seeded from this test's
	 * name, so a failing test fails again with the same data, and so a test
	 * imports nothing to make some.
	 */
	faker: FakerFactory;
	/**
	 * The mail sent to an address during this test, read from Mailpit — and,
	 * with `receive`, mail arriving at one of the app's inboxes.
	 */
	mailbox: FeatureMailbox;
	/**
	 * What this test published to a topic or enqueued on a queue, in order.
	 *
	 * Also delivered: once each request the test makes has answered, a queue's
	 * messages reach its consumer and a topic's events every subscriber that
	 * named them, in this test's transaction — see {@link deliver}.
	 */
	published: (channel: { id: string }) => PublishedMessage[];
	/**
	 * What this test sent to a `WebSocketApi`'s sockets — through
	 * `services.<surface>` in an endpoint, a subscriber, a consumer — recorded
	 * rather than delivered: `sockets(realtime).sent`, `.broadcasts`,
	 * `.closed`. Each send is checked by the surface's declared messages, as
	 * deployed.
	 *
	 * @throws {UnknownWebSocketApi} when the manifest declares no such surface.
	 */
	sockets: <S extends WebSocketApi<string, any>>(
		surface: S,
	) => TestWebSocketPublisher<MessagesOf<S>>;
	/**
	 * A subscriber, run on its own — handed events rather than delivered them —
	 * with this test's services: its databases resolve to this test's
	 * transactions, as an endpoint's do.
	 */
	subscriber: <S extends Subscriber<any, any, any, any, any, any, any>>(
		subscriber: S,
	) => SubscriberAdaptorOf<S>;
	/**
	 * The app's services, by service name — `await services.get('shipping')` —
	 * as a handler is handed them. Assert on an external API through its own
	 * client: the fake behind it stays hidden, and the same assertion holds
	 * against the real API.
	 */
	services: TestServices<TServices>;
	/** A queue's worker, run on its own with this test's services. */
	queue: <Q extends Queue<any, any, any, any, any, any>>(
		queue: Q,
	) => QueueAdaptorOf<Q>;
	/**
	 * A cron, run now rather than on its schedule — `await cron(retry).run()` —
	 * with this test's services, as the server side of the test: its database
	 * is this test's transaction, and what it publishes is delivered before
	 * `run` resolves. Resolves to its output.
	 */
	cron: (cron: Cron<any, any, any, any, any, any>) => TestCron;
	/**
	 * This test's time, as every `Webhooks` construct reckons it: frozen at
	 * the test's start, moved only by `clock.set(date)` and
	 * `clock.advance('1m' | ms)`. Nothing else is faked — timers, `Date` and
	 * Postgres keep the real time.
	 */
	clock: TestClock;
	/**
	 * The test's network, for answering what the app calls out to —
	 * `msw.use(http.post('https://acme.test/hooks', …))` — for this test only.
	 * A webhook delivery nothing answers fails as an unreachable server would,
	 * and never leaves the process.
	 */
	msw: TestNetwork;
	/**
	 * A bucket's objects, as its subscribers see them change.
	 *
	 * An upload or delete through the bucket's client — `services.uploads`,
	 * in a handler or in the test — is reported to the bucket's subscribers
	 * already; `emit` reports what the storage would see and the app's code
	 * never does, such as a browser uploading to a presigned URL.
	 */
	objects: (bucket: { id: string }) => {
		emit: (...events: EmittedObjectEvent[]) => Promise<void>;
	};
}

/** A cron, run on demand. */
export interface TestCron {
	/** Run it once, now; resolves once what it published has been delivered. */
	run(): Promise<unknown>;
}

/** What a test adds to its network: handlers, dropped after the test. */
export interface TestNetwork {
	use(...handlers: RequestHandler[]): void;
}

/** `mailbox(address)` reads what was sent; `mailbox.receive(…)` sends to an inbox. */
export interface FeatureMailbox {
	(address: string): Mailbox;
	/**
	 * Mail arriving at an inbox: delivered to Mailpit with `to` as its envelope
	 * recipient, received as `gkm dev` receives it, and handed to each inbox
	 * subscriber in this test's transaction. Resolves once they have run.
	 *
	 * @throws {NoInboxForAddress} when no declared inbox receives at `to`.
	 */
	receive(mail: MailToReceive): Promise<void>;
}

/** An object changing, as a test reports it: the bucket is the one emitted on. */
export interface EmittedObjectEvent {
	type: 'object.created' | 'object.deleted';
	key: string;
	size?: number;
	etag?: string;
	versionId?: string;
}

type SubscriberAdaptorOf<S> =
	S extends Subscriber<
		infer TServices,
		infer TLogger,
		infer OutSchema,
		infer TEventPublisher,
		infer TSubscribedEvents,
		infer TDatabase,
		infer TDatabaseServiceName
	>
		? TestSubscriberAdaptor<
				TServices,
				TLogger,
				OutSchema,
				TEventPublisher,
				TSubscribedEvents,
				TDatabase,
				TDatabaseServiceName
			>
		: never;

type QueueAdaptorOf<Q> =
	Q extends Queue<
		infer TName,
		infer TMessage,
		infer TServices,
		infer TLogger,
		infer TDatabase,
		infer TDatabaseServiceName
	>
		? TestQueueAdaptor<
				TName,
				TMessage,
				TServices,
				TLogger,
				TDatabase,
				TDatabaseServiceName
			>
		: never;

/** The messages a WebSocket surface declares — what its recorder is typed by. */
type MessagesOf<S> =
	S extends WebSocketApi<string, infer TMessages extends WebSocketMessages>
		? TMessages
		: never;

/** The schema a database construct was declared with — what `db` is typed by. */
export type DatabaseOf<C> =
	C extends KyselyDatabase<infer DB, any> ? DB : unknown;

/** One message as it was published: its type and its payload. */
export interface PublishedMessage {
	type: string;
	payload: unknown;
	/** This occurrence's id, when the publisher gave it one. */
	id?: string;
}

type FeatureFn<
	TBrowser extends TestBrowser,
	TDatabases extends DatabaseSchemas,
	TFactories extends FactoryBuilders,
	TServices extends ServiceClients,
	TExtra,
> = (
	context: FeatureContext<TBrowser, TDatabases, TFactories, TServices> & TExtra,
) => unknown;

/** Registers one test, as `it`, `it.only` and `it.skip` do. */
type RegisterTest<TContext> = (
	name: string,
	fn: (context: TContext) => unknown,
	timeout?: number,
) => void;

export interface FeatureIt<
	TBrowser extends TestBrowser,
	TDatabases extends DatabaseSchemas = {},
	TFactories extends FactoryBuilders = {},
	TServices extends ServiceClients = {},
	TExtra = {},
	TContext = FeatureContext<TBrowser, TDatabases, TFactories, TServices> &
		TExtra,
> extends RegisterTest<TContext> {
	only: RegisterTest<TContext>;
	skip: RegisterTest<TContext>;
	/**
	 * A test per case, as Vitest's `it.each`: an array is spread over the
	 * parameters, and the context is the last of them.
	 *
	 * ```ts
	 * it.each([['', 422], ['a@b.test', 200]])('%s is %i', async (email, status, { browser }) => …)
	 * ```
	 */
	each: {
		<T extends unknown[] | [unknown]>(
			cases: readonly T[],
		): (
			name: string,
			fn: (...args: [...T, TContext]) => unknown,
			timeout?: number,
		) => void;
		<T>(
			cases: readonly T[],
		): (
			name: string,
			fn: (value: T, context: TContext) => unknown,
			timeout?: number,
		) => void;
	};
	/** A test per case, as Vitest's `it.for`: the case, whole, then the context. */
	for: <T>(
		cases: readonly T[],
	) => (
		name: string,
		fn: (value: T, context: TContext) => unknown,
		timeout?: number,
	) => void;
}

/** Everything one test owns, found again from its id. */
interface ContextState {
	transactions: TransactionRegistry;
	discovery: ServiceDiscovery<any>;
	/** One app per surface, with this test's services. */
	surfaces: Map<string, Promise<Hono>>;
	/** A refusal diagnostic the HTTP transport turns into a failed response. */
	refusalError?: UndeclaredEndpointError;
	/** One auth server per construct, on this test's transaction. */
	auth: Map<BetterAuth, Promise<Hono>>;
	/** The addresses this test read mail for, cleared after it. */
	addresses: Set<string>;
	/** The `Message-ID` of each email this test's own code sent, in order. */
	sent: string[];
	/** This test's inbox, when the app sends mail — what `browser.signIn` reads. */
	mailbox?: (address: string) => Mailbox;
	/** What this test published, by topic or queue id. */
	published: Map<string, PublishedMessage[]>;
	/** What this test sent each WebSocket surface's sockets, by surface id. */
	sockets: Map<string, TestWebSocketPublisher<any>>;
	/** What was published and is still to be delivered, in order. */
	pending: {
		channel: Topic<any, any> | Queue<any, any> | ObjectStorage;
		messages: PublishedMessage[];
	}[];
	/** Set while delivering, so a consumer's own requests do not deliver again. */
	delivering: boolean;
	/** The time this test's `Webhooks` constructs reckon by. */
	clock: TestClock;
}

/** Every test in flight in this process, by id. */
const contexts = new Map<string, ContextState>();

/** Databases already resolving to test transactions — patched once each. */
const bound = new WeakSet<KyselyDatabase>();

/** Mailers already noting what each test sends — patched once each. */
const recorded = new WeakSet<Email>();

/** What the manifest points at, imported: the app's own instances. */
interface LoadedApp {
	envParser: EnvironmentParser<{}>;
	endpoints: Endpoint<any, any, any, any>[];
	databases: KyselyDatabase[];
	auths: BetterAuth[];
	emails: Email[];
	/** Every topic and queue — what a test's publishing is recorded for. */
	channels: (Topic<any, any> | Queue<any, any>)[];
	/** Every bucket a subscriber is bound to — whose changes are reported. */
	watched: ObjectStorage[];
	/** Every WebSocket surface — what a test's pushes are recorded for. */
	surfaces: WebSocketApi<string, any>[];
	/** Every inbox — what `mailbox.receive` routes to. */
	inboxes: TestInbox[];
	/** Every `Webhooks` construct — whose transport and clock a test swaps. */
	webhooks: Webhooks<any, any, any>[];
	/** The environment `gkm test` resolved. */
	env: Readonly<Record<string, string | undefined>>;
	/** Every construct a handler can depend on — what `services` resolves. */
	consumables: Consumable[];
	/** Every topic subscriber, by the name it is exported as. */
	subscribers: {
		name: string;
		subscriber: Subscriber<any, any, any, any, any>;
	}[];
	readMail?: ReturnType<typeof createMailbox>;
}

export function featureTest<
	TBrowser extends TestBrowser = TestBrowser,
	TDatabases extends DatabaseSchemas = {},
	TFactories extends FactoryBuilders = {},
	TServices extends ServiceClients = {},
	TExtra = {},
>(
	options: FeatureTestOptions<TBrowser, TFactories> = {},
): FeatureIt<TBrowser, TDatabases, TFactories, TServices, TExtra> {
	const manifest = withMapsKeys(options.manifest ?? loadTestManifest());
	const BrowserClass = (options.browser ?? TestBrowser) as new (
		options?: BrowserOptions,
	) => TBrowser;
	const site = wildcardSiteUrl(manifest);
	const siteSources = options.sites ?? {};
	const siteRun = new SiteRun(
		Object.fromEntries(
			Object.values(siteSources).map(({ id }) => [
				id,
				manifest.env[providedKeyFor(id, 'site', 'url')]!,
			]),
		),
	);

	let render: (ui: never) => unknown = () => {
		throw new NoPageToDrawOn();
	};
	let app: LoadedApp;
	let factoryDatabases: [string, KyselyDatabase][] = [];
	let owned: KyselyDatabase[] = [];
	let network: SetupServer;
	let restoreFetch: () => void = () => {};
	let restoreSeams: () => void = () => {};

	beforeAll(async () => {
		if (options.screen && 'document' in globalThis) {
			render = await options.screen();
		}
		app = await load(manifest, options.modules ?? {});
		owned = ownDatabases(app, manifest);
		factoryDatabases = databasesFor(options.factories ?? {}, owned);
		for (const database of app.databases) bindToTests(database);
		for (const email of app.emails) recordSends(email);

		network = setupServer(
			...surfaceHandlers(app, manifest),
			...app.auths.map((auth) =>
				authHandler(auth, manifest.env, testProcessParser(manifest, auth.id)),
			),
			...Object.entries(options.fakes ?? {}).flatMap(([id, fake]) =>
				fakeHandler(id, fake, manifest.env),
			),
			...mapsHandlers(manifest, options.fakes ?? {}),
			// Last, after whatever a test adds with `msw.use`, which goes first.
			unmatchedDelivery,
		);
		listenForTestRequests(network);
		// After MSW's interceptor, so the stamp is on before a request is caught.
		const restoreStamp = installContextFetch();
		// Outermost: once a request the test made has answered, what it
		// published is delivered before the test sees the response.
		const stamped = globalThis.fetch;
		globalThis.fetch = deliveringFetch(stamped, (id) => {
			const state = contexts.get(id);
			return state ? deliver(app, state, id) : Promise.resolve();
		});
		restoreFetch = () => {
			globalThis.fetch = stamped;
			restoreStamp();
		};
		// Deliveries through MSW, never the network; time from the test's clock.
		restoreSeams = onTestSeams(app.webhooks, (fallback) => {
			const context = currentTestContext();
			const state = context && contexts.get(context.id);
			return state ? state.clock.now() : fallback();
		});
	});
	afterAll(async () => {
		await siteRun.close();
		restoreSeams();
		restoreFetch();
		network?.close();
	});

	const run =
		(
			name: string,
			fn: FeatureFn<TBrowser, TDatabases, TFactories, TServices, TExtra>,
		) =>
		async (): Promise<void> => {
			const id = randomUUID();
			faker.seed(seedOf(name));
			const state: ContextState = {
				transactions: new TransactionRegistry(),
				discovery: new ServiceDiscovery(app.envParser),
				surfaces: new Map(),
				auth: new Map(),
				addresses: new Set(),
				sent: [],
				published: new Map(),
				sockets: new Map(),
				pending: [],
				delivering: false,
				clock: testClock(),
			};
			let addedHandlers = false;
			const readMail = app.readMail;
			if (readMail) {
				state.mailbox = (address) => {
					state.addresses.add(address);
					return readMail(address, { sent: () => state.sent });
				};
			}
			contexts.set(id, state);
			// Before anything resolves them: a publisher is a service, so the one this
			// test's endpoints get is whichever is registered under its name first.
			await registerTestRecorders(state.discovery, app, state);

			try {
				await runInTestContext(id, async () => {
					const browser = new BrowserClass(site ? { site } : {});
					const restore = browser.install();
					const mailboxOf = (address: string) => {
						if (!state.mailbox) throw new NoInbox();
						return state.mailbox(address);
					};
					const opened = new ChromeSites(siteRun, siteSources, {
						mailbox: mailboxOf,
						sessions: options.sessions ?? [],
					});
					try {
						// A database's transaction for this test, opened on first use —
						// the registry hands everyone in the test the same one.
						const transaction = (database: KyselyDatabase) =>
							state.transactions.get(
								database.id,
								urlOf(database, app.envParser),
								database.clientConfig,
							) as Promise<Kysely<any>>;
						const db: TestDatabases<any> = {
							get: (name) => {
								const database = owned.find(
									(candidate) => candidate.service.serviceName === name,
								);
								if (!database) {
									throw new UnknownDatabase(
										name,
										owned.map((candidate) => candidate.service.serviceName),
									);
								}
								return transaction(database);
							},
						};
						const built = new Map<string, Promise<unknown>>();
						const factories: TestFactories<any> = {
							get: (name) => {
								const database = factoryDatabases.find(
									([candidate]) => candidate === name,
								)?.[1];
								if (!database) {
									throw new UnknownFactory(
										name,
										factoryDatabases.map(([candidate]) => candidate),
									);
								}
								let factory = built.get(name);
								if (!factory) {
									factory = transaction(database).then(
										options.factories![name]!,
									);
									built.set(name, factory);
								}
								return factory as Promise<any>;
							},
						};
						await fn({
							browser,
							...(options.sites && { sites: opened.sites }),
							...(options.screen && { render }),
							db: db as TestDatabases<TDatabases>,
							factories: factories as TestFactories<TFactories>,
							faker,
							mailbox: Object.assign(mailboxOf, {
								receive: async (mail: MailToReceive) => {
									await receiveInTest(
										mail,
										app.inboxes,
										app.env,
										async (inbox, notification) => {
											state.pending.push({
												channel: inbox.topic,
												messages: [
													{ type: INBOX_EVENT, payload: notification },
												],
											});
										},
									);
									await deliver(app, state, id);
								},
							}),
							published: (channel) => [
								...(state.published.get(channel.id) ?? []),
							],
							sockets: (surface) => {
								const recorder = state.sockets.get(surface.id);
								if (!recorder) {
									throw new UnknownWebSocketApi(surface.id, [
										...state.sockets.keys(),
									]);
								}
								return recorder;
							},
							services: {
								get: (name) => resolveService(app, state, name) as never,
							},
							// A consumer run by hand delivers what it published, as a
							// request does.
							subscriber: (subscriber) =>
								thenDeliver(
									new TestSubscriberAdaptor(subscriber, state.discovery),
									() => deliver(app, state, id),
								) as SubscriberAdaptorOf<typeof subscriber>,
							queue: (queue) =>
								thenDeliver(new TestQueueAdaptor(queue, state.discovery), () =>
									deliver(app, state, id),
								) as QueueAdaptorOf<typeof queue>,
							cron: (cron) => ({
								run: async () => {
									const output = await runAsServer(id, () =>
										runCron(cron, state.discovery),
									);
									await deliver(app, state, id);
									return output;
								},
							}),
							clock: state.clock,
							msw: {
								use: (...handlers) => {
									addedHandlers = true;
									network.use(...handlers);
								},
							},
							objects: (bucket) => ({
								emit: async (...events) => {
									const watched = app.watched.find(
										(candidate) => candidate.id === bucket.id,
									);
									if (!watched) {
										throw new BucketNotWatched(bucket.id);
									}
									const name = bucketName(watched, app.envParser);
									state.pending.push({
										channel: watched,
										messages: events.map(({ type, ...object }) => ({
											type,
											payload: { bucket: name, ...object },
										})),
									});
									await deliver(app, state, id);
								},
							}),
						} as FeatureContext<TBrowser, TDatabases, TFactories, TServices> &
							TExtra);
					} finally {
						// First: what a page is still asking for is this test's.
						await opened.close();
						restore();
					}
				});
				if (state.refusalError) throw state.refusalError;
			} catch (error) {
				throw state.refusalError ?? error;
			} finally {
				contexts.delete(id);
				if (addedHandlers) network.resetHandlers();
				await Promise.all([
					state.transactions.rollbackAll(),
					...[...state.addresses].map((address) =>
						app.readMail?.(address, { sent: () => state.sent }).clear(),
					),
				]);
			}
		};

	type It = FeatureIt<TBrowser, TDatabases, TFactories, TServices, TExtra>;
	type Context = Parameters<Parameters<It>[1]>[0];

	// Each case's test has a name of its own once its values are in it, and the
	// name is what seeds its data.
	const perCase =
		<T>(cases: readonly T[]) =>
		(
			name: string,
			fn: (value: T, context: Context) => unknown,
			timeout?: number,
		) =>
			test.for<T>(cases)(
				name,
				timeout === undefined ? {} : { timeout },
				(value, { task }) =>
					run(task.name, (context) => fn(value, context as Context))(),
			);

	const it = ((name, fn, timeout) => test(name, run(name, fn), timeout)) as It;
	it.only = (name, fn, timeout) => test.only(name, run(name, fn), timeout);
	it.skip = (name, fn, timeout) => test.skip(name, run(name, fn), timeout);
	it.for = perCase;
	it.each = ((cases: readonly unknown[]) =>
		(name: string, fn: (...args: unknown[]) => unknown, timeout?: number) =>
			perCase(cases)(
				name,
				(value, context) =>
					Array.isArray(value) ? fn(...value, context) : fn(value, context),
				timeout,
			)) as It['each'];
	return it;
}

/**
 * A test's faker seed, from its name: the same test draws the same data on
 * every run, and two tests draw different data.
 */
function seedOf(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
	}
	return hash >>> 0;
}

/**
 * Import what the manifest points at.
 *
 * The same modules the app runs, so a construct here *is* the app's construct —
 * the one its endpoints were built from — never a copy declared again.
 */
async function load(
	manifest: TestManifest,
	modules: Readonly<Record<string, Record<string, unknown>>>,
): Promise<LoadedApp> {
	const envParser = new EnvironmentParser({ ...manifest.env });
	const imported = async ({
		file,
		export: name,
	}: {
		file: string;
		export: string;
	}) =>
		// Imported by path only as a fallback: from inside `node_modules`, a
		// dynamic import is left to Node, which knows nothing of the app's
		// tsconfig paths — `~/router.ts` resolves in the app and not here.
		(modules[file] ?? ((await import(file)) as Record<string, unknown>))[name];

	const constructs = await Promise.all(
		Object.values(manifest.constructs).map(({ source }) => imported(source)),
	);
	const endpoints = (
		await Promise.all(manifest.endpoints.map(({ source }) => imported(source)))
	).filter((value): value is Endpoint<any, any, any, any> =>
		Endpoint.isEndpoint(value),
	);
	const subscribers = (
		await Promise.all(
			(manifest.subscribers ?? []).map(async ({ source }) => ({
				name: source.export,
				subscriber: await imported(source),
			})),
		)
	).filter(
		(
			entry,
		): entry is {
			name: string;
			subscriber: Subscriber<any, any, any, any, any>;
		} =>
			(entry.subscriber as { __IS_SUBSCRIBER__?: unknown })
				?.__IS_SUBSCRIBER__ === true,
	);

	const unique = <T>(values: T[]) => [...new Set(values)];
	// A `Webhooks` construct's tenant is a database of the app's even when it
	// is not exported on its own: bound to the test's transaction with the rest.
	const databases = unique([
		...constructs.filter(
			(value): value is KyselyDatabase => value instanceof KyselyDatabase,
		),
		...constructs
			.filter((value): value is Webhooks => value instanceof Webhooks)
			.map((hooks) => hooks.database),
	]);
	const auths = unique(
		constructs.filter(
			(value): value is BetterAuth => value instanceof BetterAuth,
		),
	);
	const emails = unique(
		constructs.filter((value): value is Email => value instanceof Email),
	);
	const consumables = unique(constructs.filter(isConsumable));
	// A `Webhooks` construct's lifecycle topic is declared with it, never
	// exported on its own: recorded, and delivered in-process, with the rest.
	const channels = unique([
		...constructs.filter(
			(value): value is Topic<any, any> | Queue<any, any> =>
				value instanceof Topic || value instanceof Queue,
		),
		...constructs
			.filter((value): value is Webhooks => value instanceof Webhooks)
			.map((hooks) => hooks.events as Topic<any, any>),
	]);
	const watched = unique(
		constructs.filter(
			(value): value is ObjectStorage =>
				isBucket(value) &&
				subscribers.some(
					({ subscriber }) => subscriber.bucketName === value.id,
				),
		),
	);

	const inboxes = unique(constructs.filter(isInboxConstruct));
	const webhooks = unique(
		constructs.filter(
			(value): value is Webhooks<any, any, any> => value instanceof Webhooks,
		),
	);
	const surfaces = unique(
		constructs.filter(
			(value): value is WebSocketApi<string, any> =>
				value instanceof WebSocketApi,
		),
	);

	const inbox = emails
		.map((email) => manifest.env[providedKeyFor(email.id, 'email', 'inboxUrl')])
		.find(Boolean);

	return {
		envParser,
		endpoints,
		databases,
		auths,
		emails,
		channels,
		watched,
		inboxes,
		surfaces,
		webhooks,
		env: manifest.env,
		consumables,
		subscribers,
		...(inbox ? { readMail: createMailbox({ inbox }) } : {}),
	};
}

/**
 * A publisher that records rather than sends, under the name a topic or queue
 * is injected by — `services.users` — which is also the one `.event(users, …)`
 * publishes through.
 */
function recorders(
	channels: LoadedApp['channels'],
	state: ContextState,
): { serviceName: string; register: () => unknown }[] {
	return channels.map((channel) => {
		const publisher = {
			async publish(messages: PublishedMessage[]) {
				const sent = messages.map(({ type, payload }) => ({ type, payload }));
				state.published.set(channel.id, [
					...(state.published.get(channel.id) ?? []),
					...sent,
				]);
				// Delivered with an id, as a topic's publisher stamps one — what a
				// consumer that acts once per occurrence keys on. `published()`
				// keeps what the handler sent.
				state.pending.push({
					channel,
					messages: messages.map(({ type, payload, id }) => ({
						type,
						payload,
						id: id ?? randomUUID(),
					})),
				});
			},
		};
		return {
			serviceName: channel.service.serviceName,
			register: () => publisher,
		};
	});
}

/**
 * A WebSocket surface's publisher that records rather than sends, under the
 * name `.dependsOn([realtime])` injects it by — one per surface per test.
 */
function socketRecorders(
	surfaces: LoadedApp['surfaces'],
	state: ContextState,
): { serviceName: string; register: () => unknown }[] {
	return surfaces.map((surface) => {
		const recorder = state.sockets.get(surface.id) ?? surface.testPublisher();
		state.sockets.set(surface.id, recorder);
		return {
			serviceName: surface.service.serviceName,
			register: () => recorder,
		};
	});
}

/**
 * The databases a test is handed: the app's own. A schema tenant an auth server
 * owns is reached through that server, as the app reaches it, and a reader is
 * the same database through a read-only role — neither is another database to
 * test against.
 */
function ownDatabases(
	app: LoadedApp,
	manifest: TestManifest,
): KyselyDatabase[] {
	const owners = new Set(app.auths.map((auth) => auth.databaseId));
	return app.databases.filter(
		(database) =>
			!owners.has(database.id) &&
			manifest.constructs[database.id]?.kind !== 'database-reader',
	);
}

/** Each factory's database, found by the service name it is keyed by. */
function databasesFor(
	factories: FactoryBuilders,
	databases: KyselyDatabase[],
): [string, KyselyDatabase][] {
	return Object.keys(factories).map((name) => {
		const database = databases.find(
			(candidate) => candidate.service.serviceName === name,
		);
		if (!database) {
			throw new UnknownFactory(
				name,
				databases.map((candidate) => candidate.service.serviceName),
			);
		}
		return [name, database];
	});
}

/**
 * Make a database resolve, inside a test, to that test's transaction.
 *
 * Everything reaches a database through its service — an endpoint through
 * service discovery, the auth server through its tenant directly — so this is
 * the one place a test's connection can be handed over. Outside a test it is
 * the database it always was.
 */
/** Rounds of delivery before a chain of consumers is called a loop. */
const MAX_DELIVERY_ROUNDS = 25;

/**
 * Deliver what this test published, in-process, as the broker would — and
 * keep delivering what the consumers publish in turn, until nothing is left.
 *
 * - A queue's messages go to its one consumer, as a batch.
 * - A topic's events go to every subscriber that named their type, and only
 *   those: fan-out, as the filter policy (SNS) or the per-subscriber queue
 *   (pg-boss) does it.
 * - Each payload is checked against the consumer's schema first. Turning an
 *   SNS envelope or an SQS record into `{ type, payload }` is each adaptor's
 *   job and tested there; what is tested here is what the handler is handed.
 * - Consumers run as the server side of this test, so their databases are
 *   this test's transactions and their writes roll back with it.
 * - A consumer that throws fails the test. Deployed, the message would be
 *   retried; here a retry would only hide the bug.
 */
async function deliver(
	app: LoadedApp,
	state: ContextState,
	id: string,
): Promise<void> {
	if (state.delivering) return;
	state.delivering = true;
	try {
		for (let round = 0; state.pending.length > 0; round++) {
			if (round === MAX_DELIVERY_ROUNDS) {
				throw new DeliveryDidNotSettle(MAX_DELIVERY_ROUNDS, [
					...new Set(state.pending.map(({ channel }) => channel.id)),
				]);
			}
			for (const { channel, messages } of state.pending.splice(0)) {
				if (channel instanceof Queue) {
					await toQueue(channel, messages, state, id);
				} else if (channel instanceof Topic) {
					await toSubscribers(channel, messages, app, state, id);
				} else {
					await toObjectSubscribers(channel, messages, app, state, id);
				}
			}
		}
	} finally {
		state.delivering = false;
	}
}

async function toQueue(
	queue: Queue<any, any>,
	messages: PublishedMessage[],
	state: ContextState,
	id: string,
): Promise<void> {
	const payloads: unknown[] = [];
	for (const message of messages) {
		payloads.push(
			await accepted(queue.messageSchema, message, `queue '${queue.name}'`),
		);
	}

	await runAsServer(id, () =>
		new TestQueueAdaptor(queue, state.discovery).invoke({ messages: payloads }),
	).catch((error: unknown) => {
		throw new DeliveryFailed(`queue '${queue.name}'`, messages, error);
	});
}

async function toSubscribers(
	topic: Topic<any, any>,
	messages: PublishedMessage[],
	app: LoadedApp,
	state: ContextState,
	id: string,
): Promise<void> {
	for (const { name, subscriber } of app.subscribers) {
		if (subscriber.topicName !== topic.name) continue;

		const named = messages.filter(({ type }) =>
			(subscriber.subscribedEvents ?? []).includes(type),
		);
		if (named.length === 0) continue;

		const consumer = `subscriber '${name}'`;
		const events: PublishedMessage[] = [];
		for (const message of named) {
			const schema = (topic.eventSchemas as Record<string, unknown>)[
				message.type
			];
			events.push({
				type: message.type,
				payload: await accepted(schema, message, consumer),
			});
		}

		await runAsServer(id, () =>
			new TestSubscriberAdaptor(subscriber, state.discovery).invoke({
				events,
			} as never),
		).catch((error: unknown) => {
			throw new DeliveryFailed(consumer, named, error);
		});
	}
}

/**
 * A bucket's changes to each subscriber bound to it that named their type —
 * the subscriber keeps the keys it watches, as it does deployed.
 */
async function toObjectSubscribers(
	bucket: ObjectStorage,
	messages: PublishedMessage[],
	app: LoadedApp,
	state: ContextState,
	id: string,
): Promise<void> {
	for (const { name, subscriber } of app.subscribers) {
		if (subscriber.bucketName !== bucket.id) continue;

		const named = messages.filter(({ type }) =>
			(subscriber.subscribedEvents ?? []).includes(type),
		);
		if (named.length === 0) continue;

		const consumer = `subscriber '${name}'`;
		await runAsServer(id, () =>
			new TestSubscriberAdaptor(subscriber, state.discovery).invoke({
				events: named,
			} as never),
		).catch((error: unknown) => {
			throw new DeliveryFailed(consumer, named, error);
		});
	}
}

/**
 * A client for each watched bucket that reports what it writes: the real
 * client — the test's MinIO — under the name the bucket is injected by, so
 * an upload a handler makes reaches the bucket's subscribers as the storage
 * would report it.
 */
function watchers(
	app: LoadedApp,
	state: ContextState,
): {
	serviceName: string;
	register: (options: ServiceRegisterOptions) => Promise<unknown>;
}[] {
	return app.watched.map((bucket) => ({
		serviceName: bucket.service.serviceName,
		register: async (options) => {
			const client = (await bucket.service.register(options)) as StorageClient;
			const name = bucketName(bucket, app.envParser);
			// Delivered once the request writing it has answered — or at once,
			// when the test itself wrote it.
			const report = async (message: PublishedMessage) => {
				state.pending.push({ channel: bucket, messages: [message] });
				const context = currentTestContext();
				if (context?.side === 'client') await deliver(app, state, context.id);
			};

			const watching = Object.create(client) as StorageClient;
			watching.upload = async (key, data, contentType) => {
				await client.upload(key, data, contentType);
				await report({
					type: 'object.created',
					payload: { bucket: name, key, size: byteLength(data) },
				});
			};
			watching.delete = async (key) => {
				await client.delete(key);
				await report({
					type: 'object.deleted',
					payload: { bucket: name, key },
				});
			};
			return watching;
		},
	}));
}

/** The bucket's name as the storage knows it — the host of its URL. */
function bucketName(
	bucket: ObjectStorage,
	envParser: EnvironmentParser<{}>,
): string {
	const { url } = envParser
		.create((get) => ({
			url: get(
				providedKeyFor(bucket.id, 'objects', 'connectionString'),
			).string(),
		}))
		.parse();
	try {
		return new URL(url).hostname || bucket.id;
	} catch {
		return bucket.id;
	}
}

function byteLength(data: string | Buffer): number {
	return typeof data === 'string' ? Buffer.byteLength(data) : data.length;
}

/** An `ObjectStorage`, recognised by what it declares — never by importing it. */
function isBucket(value: unknown): value is ObjectStorage {
	const declare = (value as { declare?: () => { kind?: string }[] })?.declare;
	return (
		typeof declare === 'function' && declare.call(value)[0]?.kind === 'objects'
	);
}

/** `objects(bucket)` named a bucket no subscriber in the app is bound to. */
/** `sockets(surface)` for a surface the test manifest does not declare. */
export class UnknownWebSocketApi extends Error {
	constructor(
		readonly surface: string,
		readonly declared: readonly string[],
	) {
		super(
			`The test manifest declares no WebSocketApi '${surface}'` +
				(declared.length
					? ` — it declares ${declared.map((id) => `'${id}'`).join(', ')}.`
					: ', and no WebSocketApi at all.') +
				' Export the surface from the app so `gkm test` records it.',
		);
		this.name = 'UnknownWebSocketApi';
	}
}

export class BucketNotWatched extends Error {
	constructor(readonly bucket: string) {
		super(
			`No subscriber is bound to '${bucket}', so nothing receives what is ` +
				`emitted on it. Bind one — worker.objects(${bucket.charAt(0).toLowerCase()}${bucket.slice(1)}) — or ` +
				`check the test manifest lists it.`,
		);
		this.name = 'BucketNotWatched';
	}
}

/** The payload, if the consumer's schema takes it — what the handler is handed. */
async function accepted(
	schema: unknown,
	message: PublishedMessage,
	consumer: string,
): Promise<unknown> {
	const standard = (schema as StandardSchemaV1 | undefined)?.['~standard'];
	if (!standard) return message.payload;

	const result = await standard.validate(message.payload);
	if (result.issues) {
		throw new MessageRejected(consumer, message, result.issues);
	}
	return result.value;
}

/** `fetch`, delivering what the test published once each of its requests answers. */
function deliveringFetch(
	inner: typeof fetch,
	settle: (id: string) => Promise<void>,
): typeof fetch {
	return async (input, init) => {
		const context = currentTestContext();
		const response = await inner(input, init);
		// The test's own requests only: a handler's requests are part of the one
		// being served, and a consumer's are part of a delivery already running.
		if (context?.side === 'client') await settle(context.id);
		return response;
	};
}

/** An adaptor whose `invoke` delivers what it published before returning. */
function thenDeliver<
	T extends { invoke: (...args: any[]) => Promise<unknown> },
>(adaptor: T, settle: () => Promise<void>): T {
	const invoke = adaptor.invoke.bind(adaptor);
	adaptor.invoke = (async (...args: unknown[]) => {
		const result = await invoke(...args);
		await settle();
		return result;
	}) as T['invoke'];
	return adaptor;
}

function bindToTests(database: KyselyDatabase): void {
	if (bound.has(database)) return;
	bound.add(database);

	const service = database.service as { register: (options: any) => unknown };
	const register = service.register;

	service.register = (options) => {
		const context = currentTestContext();
		const state = context && contexts.get(context.id);
		if (!state) return register(options);

		return state.transactions.get(
			database.id,
			urlOf(database, options.envParser),
			database.clientConfig,
		);
	};
}

/**
 * Note the id of every email a test sends. The mail is real and lands in one
 * inbox every test shares; its id is what says which test it belongs to.
 */
function recordSends(email: Email): void {
	if (recorded.has(email)) return;
	recorded.add(email);

	const service = email.service as { register: (options: any) => unknown };
	const register = service.register;

	service.register = async (options) => {
		const client = (await register(options)) as EmailClient<TemplateRecord>;
		const noting =
			<TArgs extends unknown[]>(
				send: (...args: TArgs) => Promise<SendResult>,
			) =>
			async (...args: TArgs) => {
				const result = await send.apply(client, args);
				const context = currentTestContext();
				if (context) contexts.get(context.id)?.sent.push(result.messageId);
				return result;
			};
		return Object.assign(Object.create(client), {
			send: noting(client.send),
			sendTemplate: noting(client.sendTemplate as never),
		});
	};
}

function urlOf(database: { id: string }, envParser: EnvironmentParser<{}>) {
	return envParser
		.create((get) => ({
			url: get(providedKeyFor(database.id, 'database', 'url')).string(),
		}))
		.parse().url;
}

/** Resolve a simulated process against the test stage and its provider fakes. */
function testProcessParser(
	manifest: TestManifest,
	construct: string,
): EnvironmentParser<{}> {
	const environment = manifest.processEnvironments[construct];
	if (!environment) {
		throw new TypeError(
			`The test manifest has no server environment for '${construct}'.`,
		);
	}
	const resolved = environmentOf(
		{},
		{ construct, side: 'server', relation: 'self' },
		(variable) => {
			const holder = mapsHolderFor(manifest.constructs, variable);
			if (holder) {
				return mapsCredentialValue(
					holder.maps,
					holder.role,
					holder.caller,
					manifest.env,
				);
			}
			return Object.hasOwn(manifest.env, variable.name)
				? manifest.env[variable.name]
				: undefined;
		},
		environment,
	);
	return new EnvironmentParser(resolved);
}

/** Give every simulated process the same test-local provider recorders. */
async function registerTestRecorders(
	discovery: ServiceDiscovery,
	app: LoadedApp,
	state: ContextState,
): Promise<void> {
	await discovery.register(recorders(app.channels, state));
	await discovery.register(socketRecorders(app.surfaces, state));
	await discovery.register(watchers(app, state));
}

/** Each surface's endpoints, served at its URL for the test that asked. */
function surfaceHandlers(project: LoadedApp, manifest: TestManifest) {
	const env = manifest.env;
	const bySurface = new Map<string, Endpoint<any, any, any, any>[]>();
	for (const endpoint of project.endpoints) {
		const surface = endpoint.surface?.id;
		if (!surface) continue;
		bySurface.set(surface, [...(bySurface.get(surface) ?? []), endpoint]);
	}

	return [...bySurface].flatMap(([surface, served]) => {
		const base = env[providedKeyFor(surface, 'rest-api', 'url')];
		if (!base) return [];

		return http.all(`${trim(base)}/*`, ({ request }) =>
			serve(request, async (state) => {
				let app = state.surfaces.get(surface);
				if (!app) {
					app = Promise.resolve().then(async () => {
						const hono = new Hono();
						hono.use('*', async (c, next) => {
							await next();
							if (isUndeclaredEndpointError(c.error)) {
								state.refusalError ??= c.error;
							}
						});
						const discovery = new ServiceDiscovery(
							testProcessParser(manifest, surface),
						);
						await registerTestRecorders(discovery, project, state);
						HonoEndpoint.addRoutes(served, discovery, hono);
						return hono;
					});
					state.surfaces.set(surface, app);
				}
				// From this process, so from a loopback peer: see `./peer`.
				return (await app).fetch(request, inProcessBindings());
			}),
		);
	});
}

/**
 * An external API's app fake, answering at the URL the test stage resolved for
 * it — so a handler that calls Polar calls the fake, and the test sets up
 * nothing.
 *
 * Not per test, unlike a surface: a fake stands in for somebody else's server,
 * which no test's transaction reaches. An image fake has no handler here — its
 * container answers on localhost, which is let through.
 */
function fakeHandler(
	id: string,
	fake: Fake,
	env: Record<string, string | undefined>,
) {
	const base = env[providedKeyFor(id, 'external-api', 'url')];
	if (fake.kind !== 'app' || !base) return [];

	return [
		http.all(`${trim(base)}/*`, ({ request }) => fake.handler.fetch(request)),
	];
}

/**
 * Each `Maps` construct's keys on the test stage: a Maps key is issued by
 * Google, so a stage set up fresh holds none, and its fake takes any. A key
 * the stage does hold is kept — the fake answers it all the same.
 */
function withMapsKeys(manifest: TestManifest): TestManifest {
	const keys = Object.entries(manifest.constructs)
		.filter(([, construct]) => construct.kind === 'maps')
		.flatMap(([id]) =>
			MAPS_ROLES.map((role) => providedKeyFor(id, 'maps', role)),
		)
		.filter((key) => manifest.env[key] === undefined);
	if (keys.length === 0) return manifest;
	return {
		...manifest,
		env: {
			...Object.fromEntries(keys.map((key) => [key, FAKE_MAPS_KEY])),
			...manifest.env,
		},
	};
}

/**
 * Google's Maps hosts, answered by the fake: the project's own from
 * `test/fakes/<id>.ts` where it has one, else the default. The hosts are
 * Google's for every `Maps` in an app, so one fake answers them — the first
 * construct's that has one.
 */
function mapsHandlers(
	manifest: TestManifest,
	fakes: Readonly<Record<string, Fake>>,
) {
	const ids = Object.entries(manifest.constructs)
		.filter(([, construct]) => construct.kind === 'maps')
		.map(([id]) => id)
		.sort();
	if (ids.length === 0) return [];
	const own = ids.map((id) => fakes[id]).find((fake) => fake?.kind === 'app');
	const fake = own ?? mapsFake();
	if (fake.kind !== 'app') return [];
	return MAPS_HOSTS.map((host) =>
		http.all(`${host}/*`, ({ request }) => fake.handler.fetch(request)),
	);
}

/**
 * A construct's client for this test, by service name — through the test's own
 * discovery, so a topic or queue is its recorder and a database its
 * transaction, exactly as the test's endpoints get them.
 */
async function resolveService(
	app: LoadedApp,
	state: ContextState,
	name: string,
): Promise<unknown> {
	const construct = app.consumables.find(
		(candidate) => candidate.service.serviceName === name,
	);
	if (!construct) {
		throw new UnknownService(
			name,
			app.consumables.map((candidate) => candidate.service.serviceName),
		);
	}

	const registered = await state.discovery.register([construct.service]);
	return (registered as Record<string, unknown>)[name];
}

/** An auth server, served at its URL, on the transaction of the test that asked. */
function authHandler(
	auth: BetterAuth,
	env: Record<string, string | undefined>,
	envParser: EnvironmentParser<{}>,
) {
	const base = trim(env[providedKeyFor(auth.id, 'rest-api', 'url')] ?? '');

	// The whole origin, not only `basePath`: the auth server answers its own
	// host deployed, and a redirect it issues — to `/` after verifying a magic
	// link — lands on it. Paths it does not route get its own 404.
	return http.all(`${base}/*`, ({ request }) =>
		serve(request, async (state) => {
			let app = state.auth.get(auth);
			if (!app) {
				app = auth
					.server({ envParser, context: serviceContext })
					.then(({ app }) => app);
				state.auth.set(auth, app);
			}
			// A loopback peer, so an API's session check — an internal caller —
			// keeps the browser's address it carries: see `./peer`.
			return (await app).fetch(request, inProcessBindings());
		}),
	);
}

/** Handle a request as the server side of the test it was made for. */
async function serve(
	request: Request,
	handle: (state: ContextState) => Promise<Response>,
): Promise<Response> {
	const id = testContextOf(request);
	const state = id ? contexts.get(id) : undefined;
	if (!id || !state) throw new UnknownTestContext(request.url, id);

	return runAsServer(id, () => handle(state));
}

function trim(url: string): string {
	return url.replace(/\/$/, '');
}

/**
 * Whether a URL is on this machine: loopback, or one of its own addresses.
 * The test stage names its bucket by the LAN address, which a phone can reach.
 */
function isLocal(url: URL): boolean {
	const host = url.hostname.replace(/^\[|\]$/g, '');
	return (
		host === 'localhost' ||
		host.endsWith('.localhost') ||
		Object.values(networkInterfaces()).some((addresses) =>
			addresses?.some(({ address }) => address === host),
		)
	);
}

/**
 * A request no handler answers, to a host that is not this machine. Raised
 * where MSW would let it out, so a test never reaches the real network.
 */
export class UnhandledTestRequest extends Error {
	/**
	 * `code` and `errno` make MSW fail the request with this error, as it does
	 * for Node's own network errors. Without both it answers with a 500, which
	 * the app could take for the API's own.
	 */
	readonly code = 'ERR_UNHANDLED_TEST_REQUEST';
	readonly errno = undefined;

	constructor(
		readonly method: string,
		readonly url: string,
	) {
		super(
			`${method} ${url} reached no handler, and a featureTest never calls ` +
				`the real network. Answer it with ` +
				`msw.use(http.${method.toLowerCase()}('${url}', …)), or declare the ` +
				`API as an ExternalApi with a fake.`,
		);
		this.name = 'UnhandledTestRequest';
	}
}

/** Local services answer for themselves; any other unmocked request fails. */
function listenForTestRequests(network: SetupServer): void {
	network.listen({
		onUnhandledFrame({ frame }) {
			if (!(frame instanceof HttpNetworkFrame)) return;
			const { request } = frame.data;
			if (isLocal(new URL(request.url))) return;
			throw new UnhandledTestRequest(request.method, request.url);
		},
	});
}

/** What `signInWithMagicLink` uses of a better-auth client. */
export interface MagicLinkAuthClient<TSession> {
	signIn: {
		magicLink(input: {
			email: string;
		}): Promise<{ error?: { message?: string } | null }>;
	};
	getSession(): Promise<{ data: TSession | null }>;
}

/**
 * The test stage's address for the app's site on every subdomain —
 * `https://*.test.shop.localhost:8443` — which `browser.on(slug)` puts a
 * tenant into, or `undefined` when the app declares none.
 */
function wildcardSiteUrl(manifest: TestManifest): string | undefined {
	for (const [id, construct] of Object.entries(manifest.constructs)) {
		if (construct.kind !== 'site') continue;
		const url = manifest.env[providedKeyFor(id, construct.kind, 'url')];
		if (url && new URL(url).hostname.startsWith(`${WILDCARD_SUBDOMAIN}.`)) {
			return url;
		}
	}
	return undefined;
}

/**
 * Sign a test's browser in the way a person does: ask the auth server for a
 * magic link, open the email it sent, follow the link.
 *
 * What the generated `browser.signIn(person)` calls. The address's mail is
 * cleared first — so the link is this request's, not one an earlier test left
 * — and cleared again after the test, like any address a test reads. Returns
 * the session the auth server then reports, as better-auth hands it back.
 */
export async function signInWithMagicLink<TSession>(
	browser: TestBrowser,
	auth: MagicLinkAuthClient<TSession>,
	person: string | { readonly email: string } = freshAddress(),
): Promise<TSession> {
	const email = typeof person === 'string' ? person : person.email;
	const context = currentTestContext();
	const state = context && contexts.get(context.id);
	if (!state) throw new UnknownTestContext('signIn', context?.id);
	if (!state.mailbox) throw new NoInbox();

	const inbox = state.mailbox(email);
	await inbox.clear();

	const requested = await auth.signIn.magicLink({ email });
	if (requested.error) {
		throw new SignInFailed(
			email,
			`the auth server refused the magic link: ${requested.error.message ?? 'no reason given'}`,
		);
	}

	const mail = await inbox.last();
	if (!mail.link) throw new SignInFailed(email, 'its email held no link');
	await browser.visit(mail.link);

	const { data } = await auth.getSession();
	if (!data) {
		throw new SignInFailed(
			email,
			'the auth server reported no session after the link was opened',
		);
	}
	return data;
}

/**
 * An address nobody else signs in as — what `browser.signIn()` uses when the
 * test does not care who it is.
 *
 * Unique rather than only seeded: tests in other files run at the same time,
 * against the same Mailpit and the same unique columns, and a seeded address
 * repeats wherever two tests share a name. The readable half is the seeded
 * faker's, so a failure still names somebody.
 */
function freshAddress(): string {
	const name = faker.internet
		.username()
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

	return `${name}.${randomUUID().slice(0, 8)}@example.test`;
}

/** `browser.signIn` finished without a session. */
export class SignInFailed extends Error {
	constructor(
		readonly email: string,
		readonly reason: string,
	) {
		super(`Signing ${email} in failed: ${reason}.`);
		this.name = 'SignInFailed';
	}
}

/** A request reached an in-process server without a test to belong to. */
export class UnknownTestContext extends Error {
	constructor(
		readonly url: string,
		readonly id: string | undefined,
	) {
		super(
			id
				? `${url} was requested for test ${id}, which is not running. A ` +
						`request that outlives its test — an un-awaited call — lands here.`
				: `${url} was requested outside any test. Make the request inside a ` +
						`featureTest, so it reaches that test's transactions.`,
		);
		this.name = 'UnknownTestContext';
	}
}

/** `render` was used where there is no page. */
export class NoPageToDrawOn extends Error {
	constructor() {
		super(
			`render() draws on a page, and this test has none. Add ` +
				`\`test: { ...screens() }\` from @geekmidas/testkit/screen to the ` +
				`site's vitest.config.ts, and remove \`@vitest-environment node\` ` +
				`from a spec that draws.`,
		);
		this.name = 'NoPageToDrawOn';
	}
}

/** `mailbox` was used in an app that declares no Email construct. */
export class NoInbox extends Error {
	constructor() {
		super(
			`mailbox() reads the inbox of the app's Email construct, and none was ` +
				`found in featureTest's modules — or \`gkm test\` did not inject its ` +
				`<ID>_INBOX_URL.`,
		);
		this.name = 'NoInbox';
	}
}

/** `db.get(name)` named no database the test is handed. */
export class UnknownDatabase extends Error {
	constructor(
		readonly database: string,
		readonly known: readonly string[],
	) {
		super(
			`db.get('${database}') names no database of this app's. ` +
				(known.length > 0
					? `Its databases: ${known.join(', ')}. `
					: 'It declares no database of its own. ') +
				`A tenant an auth server owns is reached through that server, and a ` +
				`reader through the database it reads.`,
		);
		this.name = 'UnknownDatabase';
	}
}

/** A factory keyed by a service name no database the app declares has. */
export class UnknownFactory extends Error {
	constructor(
		readonly factory: string,
		readonly known: readonly string[],
	) {
		super(
			`There is a test factory for '${factory}', and no database this app ` +
				`declares is called that. ` +
				(known.length > 0
					? `Its databases: ${known.join(', ')}. `
					: 'It declares no database. ') +
				`Name the file after the database construct: test/factories/<construct>.ts.`,
		);
		this.name = 'UnknownFactory';
	}
}

/** A published message the consumer's own schema refuses. */
export class MessageRejected extends Error {
	constructor(
		readonly consumer: string,
		readonly published: PublishedMessage,
		readonly issues: ReadonlyArray<StandardSchemaV1.Issue>,
	) {
		super(
			`${consumer} refuses '${published.type}': ${issues
				.map((issue) => issue.message)
				.join('; ')}. What is published must be what the consumer's schema ` +
				'takes — fix the producer, or the schema.',
		);
		this.name = 'MessageRejected';
	}
}

/** A consumer that threw while handling what the test published. */
export class DeliveryFailed extends Error {
	constructor(
		readonly consumer: string,
		readonly messages: readonly PublishedMessage[],
		override readonly cause: unknown,
	) {
		super(
			`${consumer} failed handling ${messages
				.map(({ type }) => `'${type}'`)
				.join(', ')}: ${(cause as Error)?.message ?? String(cause)}. ` +
				'Deployed, the message would be retried; here the failure is the result.',
			{ cause },
		);
		this.name = 'DeliveryFailed';
	}
}

/** Consumers that kept publishing to each other without settling. */
export class DeliveryDidNotSettle extends Error {
	constructor(
		readonly rounds: number,
		readonly channels: readonly string[],
	) {
		super(
			`Delivery did not settle after ${rounds} rounds — consumers are still ` +
				`publishing to ${channels.join(', ')}. A consumer that publishes to ` +
				'what triggers it loops forever deployed too.',
		);
		this.name = 'DeliveryDidNotSettle';
	}
}

/** `services.get(name)` for a name no construct of the app is served by. */
export class UnknownService extends Error {
	constructor(
		readonly serviceName: string,
		readonly available: readonly string[],
	) {
		super(
			`The app declares no construct served as '${serviceName}'. Its services are: ` +
				`${available.join(', ') || 'none'}.`,
		);
		this.name = 'UnknownService';
	}
}

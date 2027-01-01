/**
 * `test` for a true end-to-end test: every app running as its own process,
 * Chrome asking them over the network, and the rows saved.
 *
 * `gkm test --e2e` starts the apps on a stage of their own, runs these with
 * Playwright's runner, and drops the stage's databases after. It generates the
 * configured `test` into each site's app:
 *
 * ```ts
 * import { expect, test } from '#test/e2e';
 *
 * test('a member signs in and finds their orders', async ({ faker, sites }) => {
 *   await sites.web.signIn(faker.internet.email());
 *   const page = await sites.web.open('/orders');
 *   await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
 * });
 * ```
 *
 * `sites`, `factories` and `faker` are what `#test` hands a journey, so a test
 * reads the same whichever it is. What differs: nothing is intercepted and
 * nothing is rolled back. A test shares the database with the others running
 * beside it, so it uses people of its own and looks for its own rows.
 */

import { EnvironmentParser } from '@geekmidas/envkit';
import { serviceContext } from '@geekmidas/services';
import { type FakerFactory, faker } from '@geekmidas/testkit/faker';
import { createMailbox, type Mailbox } from '@geekmidas/testkit/mailbox';
import type {
	BrowserContext,
	Browser as Chrome,
	PlaywrightTestArgs,
	PlaywrightTestOptions,
	PlaywrightWorkerArgs,
	PlaywrightWorkerOptions,
	TestType,
} from '@playwright/test';
import type { Kysely } from 'kysely';
import type { KyselyDatabase } from '../database/kysely';
import type { TestFactories } from './featureTest';
import { openSite, type SiteSource, type TestSites } from './sites';

/** Set by `gkm test --e2e` on the run, once every app is up. */
export const E2E_RUN_ENV = 'GKM_E2E';

/** A database's factory, and the database its rows are saved in. */
export interface E2eFactory {
	database: KyselyDatabase<any, any>;
	create: (db: Kysely<any>) => unknown;
}

export interface E2eTestOptions<
	TFactories extends Record<string, E2eFactory> = {},
> {
	/** The app's own Playwright `test`: a runner takes only its own version's. */
	test: TestType<
		PlaywrightTestArgs & PlaywrightTestOptions,
		PlaywrightWorkerArgs & PlaywrightWorkerOptions
	>;
	/** Each declared site, and the key its address is under. */
	sites: Readonly<Record<string, SiteSource & { urlKey: string }>>;
	/** Each auth server's address key, and its session path. */
	sessions: readonly { urlKey: string; path: string }[];
	/** The key Mailpit's address is under, when the app sends mail. */
	inboxKey?: string;
	factories?: TFactories;
}

/** What an e2e test is handed beside Playwright's own. */
export interface E2eContext<
	TSites,
	TFactories extends Record<string, E2eFactory> = {},
> {
	/** The product's sites, each in a Chrome of its own. */
	sites: TSites;
	/** Each database's factory. What it inserts is saved. */
	factories: TestFactories<{
		[K in keyof TFactories]: TFactories[K]['create'];
	}>;
	/** A faker nobody seeded: the database outlives the test, so names differ. */
	faker: FakerFactory;
	/**
	 * The mail sent to an address. The apps are other processes, so which test
	 * an email is from is told by its address: use one of the test's own.
	 */
	mailbox: (address: string) => Mailbox;
}

interface E2eWorker {
	savedFactories: {
		get(name: string): Promise<unknown>;
	};
}

/** Build `test` from what the app declares — what `#test/e2e` exports. */
export function e2eTest<
	TSites = TestSites,
	TFactories extends Record<string, E2eFactory> = {},
>(
	options: E2eTestOptions<TFactories>,
): TestType<
	PlaywrightTestArgs & PlaywrightTestOptions & E2eContext<TSites, TFactories>,
	PlaywrightWorkerArgs & PlaywrightWorkerOptions
> {
	// Playwright reads which fixtures one needs from the names it destructures.
	const extended = options.test.extend<
		E2eContext<TestSites, TFactories>,
		E2eWorker
	>({
		// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures it needs from this pattern
		faker: async ({}, use) => use(faker),

		// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures it needs from this pattern
		mailbox: async ({}, use) => {
			const opened = new Map<string, Mailbox>();
			await use((address) => {
				let mailbox = opened.get(address);
				if (!mailbox) {
					const inbox = options.inboxKey && envOf(options.inboxKey);
					if (!inbox) throw new NoE2eInbox();
					mailbox = createMailbox({ inbox })(address);
					opened.set(address, mailbox);
				}
				return mailbox;
			});
			await Promise.all([...opened.values()].map((box) => box.clear()));
		},

		sites: async ({ browser, mailbox }, use) => {
			const sessions = options.sessions.map(
				({ urlKey, path }) => `${envOf(urlKey)}${path}`,
			);
			const tabs: E2eTab[] = [];
			await use(
				Object.fromEntries(
					Object.entries(options.sites).map(([name, source]) => {
						// A person each, as in a journey.
						const url = envOf(source.urlKey);
						const tab = new E2eTab(browser, url);
						tabs.push(tab);
						return [
							name,
							openSite({
								source,
								url,
								tab,
								mailbox,
								sessions,
							}),
						];
					}),
				),
			);
			await Promise.all(tabs.map((tab) => tab.close()));
		},

		factories: async ({ savedFactories }, use) => use(savedFactories as never),

		// One connection per worker: a test's rows are committed, so there is no
		// transaction to keep them apart by.
		savedFactories: [
			// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures it needs from this pattern
			async ({}, use) => {
				const connections: Promise<Kysely<any>>[] = [];
				const built = new Map<string, Promise<unknown>>();
				await use({
					get(name) {
						const factory = options.factories?.[name];
						if (!factory) {
							throw new UnknownE2eFactory(
								name,
								Object.keys(options.factories ?? {}),
							);
						}
						let made = built.get(name);
						if (!made) {
							assertE2eRun();
							const connection = Promise.resolve(
								factory.database.service.register({
									envParser: new EnvironmentParser({ ...process.env }),
									context: serviceContext,
								}),
							) as Promise<Kysely<any>>;
							connections.push(connection);
							made = connection.then(factory.create);
							built.set(name, made);
						}
						return made;
					},
				});
				await Promise.all(
					connections.map(async (connection) => (await connection).destroy()),
				);
			},
			{ scope: 'worker' },
		],
	});
	return extended as never;
}

/** One person's Chrome on one site, with nothing in between. */
class E2eTab {
	private opened?: Promise<BrowserContext>;

	constructor(
		private readonly chrome: Chrome,
		private readonly baseURL: string,
	) {}

	context(): Promise<BrowserContext> {
		this.opened ??= this.chrome.newContext({
			baseURL: this.baseURL,
			// The local edge's own authority signed it.
			ignoreHTTPSErrors: true,
		});
		return this.opened;
	}

	/**
	 * Asked by opening it: Chrome sends the session wherever it would send it,
	 * and finds `*.localhost` on machines where Node does not.
	 */
	async get(url: string): Promise<unknown> {
		const page = await (await this.context()).newPage();
		try {
			const response = await page.goto(url);
			return response?.ok() ? await response.json() : undefined;
		} finally {
			await page.close();
		}
	}

	async close(): Promise<void> {
		await (await this.opened)?.close();
	}
}

function envOf(key: string): string {
	assertE2eRun();
	return process.env[key] ?? '';
}

function assertE2eRun(): void {
	if (process.env[E2E_RUN_ENV] !== '1') throw new NotAnE2eRun();
}

/** An e2e test was started by something other than `gkm test --e2e`. */
export class NotAnE2eRun extends Error {
	constructor() {
		super(
			'An e2e test needs every app running, on a database that is dropped ' +
				'afterwards. Run it with `gkm test --e2e`, which starts both.',
		);
		this.name = 'NotAnE2eRun';
	}
}

/** `mailbox` was used in an app that declares no Email construct. */
export class NoE2eInbox extends Error {
	constructor() {
		super(
			'mailbox() reads the inbox of the app’s Email construct, and none was ' +
				'found in its constructs.',
		);
		this.name = 'NoE2eInbox';
	}
}

/** `factories.get(name)` for a database with no factory. */
export class UnknownE2eFactory extends Error {
	constructor(
		readonly factory: string,
		readonly known: readonly string[],
	) {
		super(
			`No factory '${factory}'. This project has: ${known.join(', ') || 'none'}. ` +
				`Name the file after the database construct: test/factories/<construct>.ts.`,
		);
		this.name = 'UnknownE2eFactory';
	}
}

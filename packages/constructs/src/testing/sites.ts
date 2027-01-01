/**
 * A product's sites, opened in Chrome by a test.
 *
 * `#test` hands a journey `sites` — one per declared `StaticSite` — and
 * `#test/e2e` hands out the same, so a test reads the same whichever it is:
 *
 * ```ts
 * it('lists the members', async ({ factories, sites }) => {
 *   const factory = await factories.get('database');
 *   const member = await factory.insert('users');
 *   const admin = await factory.seed('superAdmin');
 *
 *   await sites.admin.signIn(admin);
 *   const page = await sites.admin.open('/members');
 *
 *   await expect(page.getByText(member.email)).toBeVisible();
 * });
 * ```
 *
 * What differs is behind {@link SiteTab}: who answers what Chrome asks for.
 */

import type { Mailbox } from '@geekmidas/testkit/mailbox';
import type { BrowserContext, Page } from '@playwright/test';

/** What a site's sign-in steps are handed. */
export interface SignInTools {
	/** The site, in Chrome. Paths are the site's own: `page.goto('/login')`. */
	page: Page;
	/** The mail sent to an address during this test. */
	mailbox: (address: string) => Mailbox;
}

/** What draws a site's screens: its providers, around whatever is drawn. */
export type SiteProviders = (props: { children: any }) => any;

/** What `test/sites/<site>.ts` says of a site — what {@link defineSite} returns. */
export interface SiteDefinition {
	readonly site: string;
	/** The providers around every screen `render` draws. */
	readonly providers?: () => Promise<SiteProviders>;
}

/** A site's definition that says how somebody signs in. */
export interface SiteSteps<TPerson = any> extends SiteDefinition {
	signIn(tools: SignInTools, person: TPerson): Promise<void>;
}

/**
 * Say once, for every test, what a site needs: how a person signs in on it,
 * and the providers its screens are drawn inside.
 *
 * ```ts
 * // test/sites/web.ts
 * export const web = defineSite(site, {
 *   providers: async () => (await import('@shop/ui/providers')).Providers,
 *   async signIn({ page, mailbox }, { email }: { email: string }) {
 *     await page.goto('/login');
 *     await page.getByLabel('Email').fill(email);
 *     await page.getByRole('button', { name: 'Email me a link' }).click();
 *     await page.getByText('Check your email').waitFor();
 *     await page.goto((await mailbox(email).last()).link!);
 *   },
 * });
 * ```
 *
 * What `signIn` takes is what `sites.web.signIn(…)` does. `providers` imports
 * when it is called, so a test that draws nothing loads no React.
 */
export function defineSite<TPerson>(
	site: { readonly id: string },
	definition: {
		providers?: () => Promise<SiteProviders>;
		signIn: (tools: SignInTools, person: TPerson) => Promise<void>;
	},
): SiteSteps<TPerson>;
export function defineSite(
	site: { readonly id: string },
	definition: { providers: () => Promise<SiteProviders> },
): SiteDefinition;
export function defineSite(
	site: { readonly id: string },
	definition: Omit<SiteDefinition, 'site'> & Partial<SiteSteps>,
): SiteDefinition {
	return { ...definition, site: site.id };
}

/** Who a test may sign in: what the steps take, or only an address if that is all. */
export type Person<TPerson> =
	| TPerson
	| ({ email: string } extends TPerson ? string : never);

/** One of the product's sites, opened in Chrome. */
export interface TestSite {
	/** The address it answers on in this stage. */
	readonly url: string;
	/** Open a page of it, as whoever is signed in on it. */
	open(path?: string): Promise<Page>;
	/**
	 * A site on every subdomain, at one tenant's: `sites.web.on('acme')`. The
	 * same person is signed in on each.
	 */
	on(slug: string): this;
}

/** A site whose sign-in steps are in `test/sites/`. */
export interface SignInSite<TPerson> extends TestSite {
	/** Sign somebody in on the site's own page, as its steps say. */
	signIn(person: Person<TPerson>): Promise<void>;
}

/** The site a test is handed, by what `test/sites/` has for it. */
export type SiteOf<TSteps> =
	TSteps extends SiteSteps<infer TPerson> ? SignInSite<TPerson> : TestSite;

/** Every site a test is handed, by name. */
export type TestSites = Record<string, TestSite>;

/** What the generated harness says of one site. */
export interface SiteSource {
	/** The construct's id. */
	id: string;
	/** What `test/sites/` says of it, when it says anything. */
	definition?: SiteDefinition & Partial<SiteSteps>;
}

/** One person's Chrome, on one site. */
export interface SiteTab {
	/** A browser context whose paths are `url`'s. */
	context(url: string): Promise<BrowserContext>;
	/** What an address answers this person, as their Chrome would be. */
	get(url: string): Promise<unknown>;
}

export interface OpenSiteOptions {
	source: SiteSource;
	url: string;
	tab: SiteTab;
	mailbox: (address: string) => Mailbox;
	/** Each auth server's session address, asked who is signed in. */
	sessions: readonly string[];
}

/** A site, in a Chrome nobody is signed in to yet. */
export function openSite(options: OpenSiteOptions): TestSite {
	const { source, url, tab, mailbox, sessions } = options;
	const signIn = source.definition?.signIn;
	const newPage = async () =>
		settling(await (await tab.context(url)).newPage(), url);

	return {
		url,
		async open(path = '/') {
			const page = await newPage();
			await page.goto(path);
			return page;
		},
		on(slug: string) {
			if (!url.includes('//*.')) throw new NotAWildcardSite(source.id, slug);
			return openSite({ ...options, url: url.replace('*', slug) }) as never;
		},
		...(signIn && {
			async signIn(person: unknown) {
				const page = await newPage();
				await signIn(
					{ page, mailbox },
					typeof person === 'string' ? { email: person } : person,
				);
				await page.waitForLoadState('networkidle');
				await page.close();

				if (sessions.length === 0) return;
				const found = await Promise.all(sessions.map((at) => tab.get(at)));
				if (!found.some(Boolean)) {
					throw new NobodySignedIn(source.id, nameOf(person));
				}
			},
		}),
	} as TestSite;
}

/**
 * A page that is ready when `goto` resolves.
 *
 * A page rendered on a server is drawn before the code behind it has loaded,
 * and a form filled in then is submitted by the browser itself: the page
 * reloads and what was typed is gone. A person is slower than that; a test is
 * not. So opening waits for the requests to stop, unless it is told not to.
 */
function settling(page: Page, site: string): Page {
	const { goto } = page;
	// Against the site rather than the context's base: one context holds every
	// subdomain the same person is on.
	page.goto = (path, options) =>
		goto.call(page, new URL(path, site).href, {
			waitUntil: 'networkidle',
			...options,
		});
	return page;
}

/** Who a failure is about, without printing a password. */
function nameOf(person: unknown): string {
	if (typeof person === 'string') return person;
	const { email } = (person ?? {}) as { email?: unknown };
	return typeof email === 'string' ? email : 'somebody';
}

/** A site's steps ran to the end, and nobody is signed in. */
export class NobodySignedIn extends Error {
	constructor(
		readonly site: string,
		readonly person: string,
	) {
		super(
			`Nobody is signed in on '${site}' after its steps in test/sites ran ` +
				`for ${person}. The steps must end on a page that is signed in: ` +
				`check they wait for what signing in shows.`,
		);
		this.name = 'NobodySignedIn';
	}
}

/** `sites.<site>.on(slug)` for a site that answers on one host. */
export class NotAWildcardSite extends Error {
	constructor(
		readonly site: string,
		readonly slug: string,
	) {
		super(
			`'${site}' answers on one host, so it has no '${slug}' to open. ` +
				`.on() is for a StaticSite with subdomain: '*'.`,
		);
		this.name = 'NotAWildcardSite';
	}
}

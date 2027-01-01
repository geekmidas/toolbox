/**
 * Chrome, inside a feature test.
 *
 * Nothing Chrome asks for leaves the test. A site's own files come from its
 * dev server; everything else — the API, the auth server, a third party — goes
 * through the test's `fetch`, so the endpoints that answer a page are the real
 * ones on this test's transaction, and what the page saves is rolled back.
 *
 * One Chrome and one dev server per site serve the whole run, started by the
 * first test that opens one: `@geekmidas/cli/vitest` runs the
 * {@link SITE_SERVER_ENV} that is asked for them here.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { Browser } from '@geekmidas/testkit/browser';
import type { Mailbox } from '@geekmidas/testkit/mailbox';
import type {
	BrowserContext,
	Browser as Chrome,
	Route,
	WebSocketRoute,
} from '@playwright/test';
import { openSite, type SiteSource, type TestSites } from './sites';

/** Where the run's site server answers — set by `@geekmidas/cli/vitest`. */
export const SITE_SERVER_ENV = 'GKM_TEST_SITES';

/** What the site server answers for Chrome: where it is, and the Playwright that started it. */
export interface ChromeAnswer {
	endpoint?: string;
	/** A `file:` URL — a client must be the version of the server it joins. */
	playwright?: string;
	/** Chrome's download is missing: the command that fetches it. */
	install?: string;
	/** Why it did not start, when it is none of those. */
	output?: string;
}

/** What the site server answers for a site: its dev server, or how it failed. */
export interface SiteAnswer {
	address?: string;
	output?: string;
}

/** How long one click or lookup waits: less than a test, so it says what for. */
const ACTION_TIMEOUT = 10_000;

/** This worker's hold on the run's Chrome and dev servers. */
export class SiteRun {
	private chrome?: Promise<Chrome>;
	private readonly served = new Map<string, Promise<string>>();
	/**
	 * Each site's files, by address. Chrome keeps nothing it is handed this
	 * way, and a page is a few hundred of them.
	 */
	readonly files = new Map<string, Answer>();

	constructor(
		/** Each site's address in this stage, by construct id. */
		readonly urls: Readonly<Record<string, string>>,
	) {}

	/** Chrome, started by the first test in the run to open a site. */
	connect(site: string): Promise<Chrome> {
		this.chrome ??= (async () => {
			const answer = await ask<ChromeAnswer>('chrome');
			if (answer.install) throw new ChromeNotInstalled(site, answer.install);
			if (!answer.endpoint) throw new ChromeDidNotStart(answer.output ?? '');
			const module = (await import(answer.playwright!)) as {
				chromium?: typeof import('@playwright/test').chromium;
				default?: typeof import('@playwright/test');
			};
			const chromium = module.chromium ?? module.default!.chromium;
			return chromium.connect(answer.endpoint);
		})();
		return this.chrome;
	}

	/** The dev server behind an address, when the address is a site's. */
	async serving(url: URL): Promise<string | undefined> {
		for (const [id, site] of Object.entries(this.urls)) {
			if (!onSite(new URL(site), url)) continue;
			let address = this.served.get(id);
			if (!address) {
				address = ask<SiteAnswer>(`sites/${id}`).then((answer) => {
					if (!answer.address) {
						throw new SiteDidNotStart(id, answer.output ?? '');
					}
					return answer.address;
				});
				this.served.set(id, address);
			}
			return address;
		}
		return undefined;
	}

	/** Let go of Chrome. The run's keeps going for the next file. */
	async close(): Promise<void> {
		const chrome = await this.chrome?.catch(() => undefined);
		await chrome?.close();
	}
}

/** Whether `url` is on `site` — a wildcard's `*` being any one label. */
function onSite(site: URL, url: URL): boolean {
	if (site.protocol !== url.protocol || site.port !== url.port) return false;
	if (!site.hostname.startsWith('*.')) return site.hostname === url.hostname;
	return url.hostname.endsWith(site.hostname.slice(1));
}

async function ask<T>(path: string): Promise<T> {
	const server = process.env[SITE_SERVER_ENV];
	if (!server) throw new NoSiteServer();
	return (await (await network(`${server}/${path}`)).json()) as T;
}

/** One test's sites, each in a Chrome of its own. */
export class ChromeSites {
	readonly sites: TestSites;
	private readonly tabs: Tab[] = [];

	constructor(
		run: SiteRun,
		sources: Readonly<Record<string, SiteSource>>,
		options: {
			mailbox: (address: string) => Mailbox;
			sessions: readonly string[];
		},
	) {
		this.sites = Object.fromEntries(
			Object.entries(sources).map(([name, source]) => {
				// A person each: whoever signs in on one site is somebody else, on
				// another computer, to the next. Following a link from one to the
				// other stays in the same browser, so stays signed in.
				const tab = new Tab(run, source.id);
				this.tabs.push(tab);
				return [
					name,
					openSite({ ...options, source, url: run.urls[source.id]!, tab }),
				];
			}),
		);
	}

	/** Close every page, once what each was asking for has answered. */
	async close(): Promise<void> {
		await Promise.all(this.tabs.map((tab) => tab.close()));
	}
}

/** What Chrome is handed for a request. */
interface Answer {
	status: number;
	headers: Record<string, string>;
	body: Buffer;
}

class Tab {
	/** Whose cookies the API and the auth server see. */
	private readonly browser = new Browser();
	private readonly contexts = new Map<string, Promise<BrowserContext>>();
	private readonly answering = new Set<Promise<void>>();
	// Chrome's requests arrive on its own socket, outside any test.
	private readonly inThisTest = AsyncLocalStorage.snapshot();

	constructor(
		private readonly run: SiteRun,
		private readonly site: string,
	) {}

	context(url: string): Promise<BrowserContext> {
		let context = this.contexts.get(url);
		if (!context) {
			context = this.open(url);
			this.contexts.set(url, context);
		}
		return context;
	}

	async get(url: string): Promise<unknown> {
		const response = await this.browser.fetch(url);
		return response.ok ? response.json() : undefined;
	}

	async close(): Promise<void> {
		for (const opening of this.contexts.values()) {
			await (await opening.catch(() => undefined))?.close();
		}
		await Promise.all(this.answering);
	}

	/**
	 * A page's socket. A Vite dev server's only says that a file changed, which
	 * would reload the page under the test, so nothing answers it. Next.js sends
	 * part of the page itself down its own, and never hydrates without it.
	 */
	private async attend(socket: WebSocketRoute): Promise<void> {
		const url = new URL(socket.url().replace(/^ws/, 'http'));
		if (!url.pathname.startsWith('/_next/')) return;
		// Until the server's is open, what the page says waits for it.
		const said: (string | Buffer)[] = [];
		let server: WebSocket | undefined;
		const send = (message: string | Buffer) =>
			server?.readyState === Socket.OPEN
				? server.send(message as string)
				: said.push(message);
		socket.onMessage(send);
		socket.onClose(() => server?.close());

		const address = await this.run.serving(url);
		if (!address) return;
		server = new Socket(
			`${address.replace(/^http/, 'ws')}${url.pathname}${url.search}`,
		);
		server.binaryType = 'arraybuffer';
		server.addEventListener('open', () => {
			for (const message of said.splice(0)) send(message);
		});
		server.addEventListener('message', ({ data }) =>
			socket.send(typeof data === 'string' ? data : Buffer.from(data)),
		);
		// The page is closing, or the run is: neither is the test's failure.
		server.addEventListener('error', () => {});
	}

	private async open(baseURL: string): Promise<BrowserContext> {
		const chrome = await this.run.connect(this.site);
		const context = await chrome.newContext({
			baseURL,
			// One would answer a page itself, past what answers it here.
			serviceWorkers: 'block',
		});
		context.setDefaultTimeout(ACTION_TIMEOUT);
		await context.routeWebSocket('**/*', (socket) => this.attend(socket));
		await context.route('**/*', (route) => {
			const answered = this.inThisTest(() => this.answer(route)).finally(() =>
				this.answering.delete(answered),
			);
			this.answering.add(answered);
			return answered;
		});
		return context;
	}

	private async answer(route: Route): Promise<void> {
		const request = route.request();
		const url = new URL(request.url());
		try {
			const served = await this.run.serving(url);
			await route.fulfill(
				served
					? await this.fromSite(route, url, served)
					: await this.fromApp(route, url),
			);
		} catch (error) {
			// The page closed, or its test ended, while this was on its way.
			if (request.frame().page().isClosed()) return;
			console.warn(
				`${request.method()} ${url.href}, asked for by '${this.site}' in ` +
					`Chrome, failed: ${messageOf(error)}`,
			);
			await route.abort('failed').catch(() => {});
		}
	}

	/** One of a site's own files or pages, from its dev server. */
	private async fromSite(
		route: Route,
		url: URL,
		served: string,
	): Promise<Answer> {
		const request = route.request();
		const kept = this.run.files.get(url.href);
		if (kept && request.method() === 'GET') return kept;

		const headers = await sent(route);
		const response = await network(`${served}${url.pathname}${url.search}`, {
			method: request.method(),
			headers: {
				...headers,
				// What a proxy in front of it says, so an address the site builds
				// from a request is the one it is open on.
				'x-forwarded-host': url.host,
				'x-forwarded-proto': url.protocol.slice(0, -1),
			},
			body: bodyOf(route),
			redirect: 'manual',
		});
		const answer =
			redirected(route, url, response) ?? (await answerOf(response));
		if (
			request.method() === 'GET' &&
			!request.isNavigationRequest() &&
			response.ok &&
			!response.headers.get('cache-control')?.includes('no-store')
		) {
			this.run.files.set(url.href, answer);
		}
		return answer;
	}

	/** Anything else, from whatever answers it in this test. */
	private async fromApp(route: Route, url: URL): Promise<Answer> {
		const request = route.request();
		const headers = await sent(route);
		// Whether a browser may read an answer is not what a journey tests, and
		// the harness has no servers to ask: true e2e tests have.
		const cors = {
			'access-control-allow-origin': headers.origin ?? '*',
			'access-control-allow-credentials': 'true',
			'access-control-allow-headers':
				headers['access-control-request-headers'] ?? '*',
			'access-control-allow-methods':
				headers['access-control-request-method'] ?? '*',
		};
		if (request.method() === 'OPTIONS') {
			return { status: 204, headers: cors, body: Buffer.alloc(0) };
		}

		// This person's cookies are the browser's, which the sign-in check and
		// every redirect use too; Chrome's copy would send each one twice.
		const { cookie: _cookie, ...own } = headers;
		const response = await this.browser.fetch(url.href, {
			method: request.method(),
			headers: own,
			body: bodyOf(route),
			redirect: request.isNavigationRequest() ? 'manual' : 'follow',
		});
		const answer =
			redirected(route, url, response) ?? (await answerOf(response));
		return {
			...answer,
			headers: {
				...answer.headers,
				...cors,
				'access-control-expose-headers': Object.keys(answer.headers).join(', '),
			},
		};
	}
}

/** The network itself, kept before a test puts its own `fetch` in its place. */
const network = globalThis.fetch;
const Socket = globalThis.WebSocket;

/** The headers Chrome sent, without those that are about its own connection. */
async function sent(route: Route): Promise<Record<string, string>> {
	return Object.fromEntries(
		Object.entries(await route.request().allHeaders()).filter(
			([name]) =>
				!name.startsWith(':') &&
				!['host', 'connection', 'content-length', 'accept-encoding'].includes(
					name,
				),
		),
	);
}

function bodyOf(route: Route): Uint8Array<ArrayBuffer> | undefined {
	const body = route.request().postDataBuffer();
	return body ? new Uint8Array(body) : undefined;
}

async function answerOf(response: Response): Promise<Answer> {
	const headers: Record<string, string> = {};
	for (const [name, value] of response.headers) {
		// Already undone by the `fetch` that read it.
		if (name === 'content-encoding' || name === 'content-length') continue;
		// One header line each, which is how Chrome is told of several.
		headers[name] = headers[name] ? `${headers[name]}\n${value}` : value;
	}
	return {
		status: response.status,
		headers,
		body: Buffer.from(await response.arrayBuffer()),
	};
}

/**
 * A page that leads to another. Chrome follows a redirect by itself, past
 * whatever answers it here, so it is sent there as if by a link instead.
 */
function redirected(
	route: Route,
	url: URL,
	response: Response,
): Answer | undefined {
	const location = response.headers.get('location');
	if (!location || !route.request().isNavigationRequest()) return undefined;

	const cookies = response.headers.getSetCookie();
	// Escaped, so nothing in an address can end the script it is in.
	const to = JSON.stringify(new URL(location, url).href).replaceAll(
		'<',
		'\\u003c',
	);
	return {
		status: 200,
		headers: {
			'content-type': 'text/html',
			...(cookies.length > 0 ? { 'set-cookie': cookies.join('\n') } : {}),
		},
		body: Buffer.from(`<script>location.replace(${to})</script>`),
	};
}

function messageOf(error: unknown): string {
	const { message, cause } = error as Error;
	return cause instanceof Error ? cause.message : message;
}

/** A test opened a site, and Chrome was never downloaded. */
export class ChromeNotInstalled extends Error {
	constructor(
		readonly site: string,
		readonly install: string,
	) {
		super(
			`This test opens '${site}' in Chrome, and Chrome isn't installed.\n` +
				`Run: ${install}`,
		);
		this.name = 'ChromeNotInstalled';
	}
}

/** Chrome is installed, and did not start. */
export class ChromeDidNotStart extends Error {
	constructor(readonly output: string) {
		super(`Chrome did not start, so no test can open a site:\n${output}`);
		this.name = 'ChromeDidNotStart';
	}
}

/** A site's dev server stopped, or never answered. */
export class SiteDidNotStart extends Error {
	constructor(
		readonly site: string,
		readonly output: string,
	) {
		super(
			`'${site}' did not start, so no test can open it. What its dev server ` +
				`said:\n${output.trim() || '(nothing)'}`,
		);
		this.name = 'SiteDidNotStart';
	}
}

/** A site was opened in a suite nothing serves sites to. */
export class NoSiteServer extends Error {
	constructor() {
		super(
			`Nothing is serving this project's sites: run the suite with ` +
				`\`gkm test\`, or add \`globalSetup: ['@geekmidas/cli/vitest']\` to ` +
				`the root vitest config.`,
		);
		this.name = 'NoSiteServer';
	}
}

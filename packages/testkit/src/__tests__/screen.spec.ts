import { existsSync } from 'node:fs';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { Browser } from '../browser';
import { runAsServer } from '../context';
import { screens } from '../screen';
import environment, { lateFetch } from '../screen/environment';
import '../screen/setup';

// The page first and what draws on it after, in the order Vitest has them: it
// sets the environment `screens()` names up before a spec's first import.
const page = await environment.setup(globalThis, {});
afterAll(() => page.teardown(globalThis));

const { QueryClient, QueryClientProvider, useQuery } = await import(
	'@tanstack/react-query'
);
const { render, screen } = await import('@testing-library/react');
const { createElement } = await import('react');

/** Kept when the module loads, as an API or auth client keeps it. */
const kept = globalThis.fetch;

/** One client for the whole file, as an app's `getQueryClient()` returns. */
const client = new QueryClient({
	defaultOptions: { queries: { staleTime: 60_000, retry: false } },
});

const Who = () =>
	createElement(
		'p',
		null,
		useQuery({
			queryKey: ['me'],
			queryFn: async () => (await kept('https://api.shop.test/me')).text(),
		}).data ?? 'loading',
	);

const drawn = () =>
	render(createElement(QueryClientProvider, { client }, createElement(Who)));

/** Answers as the harness does: whatever this test's browser is sent. */
const answering = (body: string) =>
	new Browser({ fetch: async () => new Response(body) }).install();

let restore = () => {};
afterEach(() => restore());

describe('screens', () => {
	it('names an environment and a setup file that exist', () => {
		const { environment, setupFiles } = screens();
		expect([environment, ...setupFiles].every((file) => existsSync(file))).toBe(
			true,
		);
	});

	it('draws one person their own data', async () => {
		restore = answering('ada');
		drawn();
		expect(await screen.findByText('ada')).toBeDefined();
	});

	it('draws the next person theirs, on a page with nothing on it', async () => {
		expect(document.body.childElementCount).toBe(0);
		restore = answering('grace');
		drawn();
		expect(await screen.findByText('grace')).toBeDefined();
		expect(screen.queryByText('ada')).toBeNull();
	});

	it('has Vitest load modules as a server does', () => {
		expect(environment.viteEnvironment).toBe('ssr');
	});

	it('sends a request with nothing installed to the network', async () => {
		const sent: string[] = [];
		const late: typeof fetch = lateFetch(
			async (input) => {
				sent.push(String(input));
				return new Response('network');
			},
			() => late,
		);
		expect(await (await late('https://shop.test/')).text()).toBe('network');
		expect(sent).toEqual(['https://shop.test/']);
	});

	it('goes out through what replaced it, once', async () => {
		const path: string[] = [];
		const late = lateFetch(
			async () => {
				path.push('network');
				return new Response();
			},
			() => current,
		);
		const current: typeof fetch = (input, init) => {
			path.push('harness');
			return late(input, init);
		};
		await late('https://shop.test/');
		expect(path).toEqual(['harness', 'network']);
	});

	it('puts a browser’s own request through the browser once', async () => {
		// Twice, the second copy was sent while MSW was still holding the first,
		// and a handler that emailed someone waited for the mail server forever.
		const path: string[] = [];
		const late = lateFetch(
			async () => {
				path.push('network');
				return new Response();
			},
			() => globalThis.fetch,
		);
		const browser = new Browser({
			fetch: (input, init) => {
				path.push('harness');
				return late(input, init);
			},
		});
		restore = browser.install();

		await browser.fetch('https://shop.test/');

		expect(path).toEqual(['harness', 'network']);
	});

	it('sends what a server asks through the harness again', async () => {
		const path: string[] = [];
		const late: typeof fetch = lateFetch(
			async () => {
				path.push('network');
				return path.length < 3
					? runAsServer('t1', () => late('https://auth.shop.test/'))
					: new Response();
			},
			() => current,
		);
		const current: typeof fetch = (input, init) => {
			path.push('harness');
			return late(input, init);
		};

		await late('https://api.shop.test/');

		expect(path).toEqual(['harness', 'network', 'harness', 'network']);
	});
});

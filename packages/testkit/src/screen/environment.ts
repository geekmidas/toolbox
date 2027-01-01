/**
 * The Vitest environment `screens()` names: happy-dom, for tests that use the
 * generated `#test`.
 *
 * Three things differ from `environment: 'happy-dom'`, and each is something
 * the harness needs:
 *
 * - modules load the way a server loads them. The harness reads its manifest
 *   beside itself and imports the app's own API, and a module put through
 *   Vite's client transform has no file to be beside.
 * - `fetch` and what it takes are Node's. happy-dom brings its own, which the
 *   harness cannot intercept and a page on another origin cannot read.
 * - a client built when its module loads is answered too. Most keep the
 *   `fetch` they find then, which is before any test has installed its own.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { builtinEnvironments, type Environment } from 'vitest/runtime';

/** What a request is made of: Node's, never happy-dom's copy. */
const NETWORK = [
	'fetch',
	'Request',
	'Response',
	'Headers',
	'FormData',
	'URL',
	'URLSearchParams',
	'AbortController',
	'AbortSignal',
] as const;

const happyDom = builtinEnvironments['happy-dom'];

const environment: Environment = {
	...happyDom,
	name: 'screen',
	viteEnvironment: 'ssr',
	async setup(global, options) {
		const network = NETWORK.map(
			(key) => [key, Object.getOwnPropertyDescriptor(global, key)] as const,
		);
		const page = await happyDom.setup(global, options);
		for (const [key, descriptor] of network) {
			if (descriptor) Object.defineProperty(global, key, descriptor);
		}

		const node = global.fetch as typeof fetch;
		global.fetch = lateFetch(node, () => global.fetch);
		return {
			async teardown(current) {
				global.fetch = node;
				await page.teardown(current);
			},
		};
	},
};

export default environment;

/**
 * A `fetch` that can be kept: each call goes to whichever `fetch` is global
 * *then* — the test's browser — not to the one that was when it was kept.
 *
 * Whatever replaced it sends through it in the end, so a call that comes back
 * here on its way out goes to the network it started from.
 */
export function lateFetch(
	network: typeof fetch,
	current: () => typeof fetch,
): typeof fetch {
	const leaving = new AsyncLocalStorage<true>();

	const late: typeof fetch = (input, init) => {
		const now = current();
		return leaving.getStore() || now === late
			? network(input, init)
			: leaving.run(true, () => now(input, init));
	};
	return late;
}

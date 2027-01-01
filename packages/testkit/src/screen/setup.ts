/**
 * The setup file `screens()` names: each test opens a page nobody has drawn
 * on, with nothing already loaded.
 *
 * A browser tab is closed between two people. Two tests in one file share the
 * modules instead — and with them the document, and the query client an app
 * keeps in one, whose cache would show the second test the first one's rows.
 *
 * Testing Library and React Query are used where the app has them, and it is
 * the app's choice whether it does.
 */

import { afterEach, beforeAll, expect } from 'vitest';

/** What this uses of React Query's client. */
interface QueryClientLike {
	mount(): void;
	clear(): void;
}

/** Every query client a page was drawn with. */
const drawn = new Set<QueryClientLike>();

/** What is drawn on — none in a spec that runs in Node, as a journey does. */
const page = () =>
	(globalThis as { document?: { body: { replaceChildren(): void } } }).document;

beforeAll(async () => {
	if (!page()) return;
	const matchers = await pageMatchers();
	if (matchers) expect.extend(matchers as never);

	const query = await reactQuery();
	if (!query) return;

	// `QueryClientProvider` mounts its client, which is the one moment that
	// says which client a page uses without the app exporting it.
	const prototype = query.QueryClient.prototype as QueryClientLike;
	const { mount } = prototype;
	prototype.mount = function (this: QueryClientLike) {
		drawn.add(this);
		return mount.call(this);
	};
	return () => {
		prototype.mount = mount;
	};
});

afterEach(async () => {
	if (!page()) return;
	const library = await testingLibrary();
	library?.cleanup();
	page()?.body.replaceChildren();
	for (const client of drawn) client.clear();
	drawn.clear();
});

/** React Query, or nothing when the app does not have it. */
async function reactQuery() {
	try {
		return await import('@tanstack/react-query');
	} catch (error) {
		return absent(error, '@tanstack/react-query');
	}
}

/** Testing Library, or nothing when the app does not have it. */
async function testingLibrary() {
	try {
		return await import('@testing-library/react');
	} catch (error) {
		return absent(error, '@testing-library/react');
	}
}

/** `toBeVisible()` and its like, or nothing when the app does not have them. */
async function pageMatchers() {
	try {
		return await import('@testing-library/jest-dom/matchers');
	} catch (error) {
		return absent(error, '@testing-library/jest-dom');
	}
}

/** Only the package itself missing is fine — not one of *its* packages. */
function absent(error: unknown, name: string): undefined {
	const { code, message } = error as NodeJS.ErrnoException;
	if (code === 'ERR_MODULE_NOT_FOUND' && message.includes(`'${name}'`)) return;
	throw error;
}

/**
 * What a site's tests run in, for its `vitest.config.ts`.
 *
 * ```ts
 * import { screens } from '@geekmidas/testkit/screen';
 *
 * export default defineConfig({
 *   plugins: [react()],
 *   test: { ...screens() },
 * });
 * ```
 */

import { fileURLToPath } from 'node:url';

export interface ScreenTestConfig {
	/** The Vitest environment: happy-dom, its requests answered by `#test`. */
	environment: string;
	/** What gives each test in a file a page of its own. */
	setupFiles: string[];
	/** Long enough for a test that opens a site in Chrome. */
	testTimeout: number;
}

/**
 * The first journey of a run waits for Chrome, the site's dev server and a
 * page nothing has compiled yet. What a test looks for on a page gives up long
 * before this, and says what it was looking for.
 */
const JOURNEY_TIMEOUT = 60_000;

/** The Vitest options a site's tests need, screens and journeys alike. */
export function screens(): ScreenTestConfig {
	return {
		// By path: Vitest takes a bare name to mean `vitest-environment-<name>`.
		environment: fileOf('environment'),
		setupFiles: [fileOf('setup')],
		testTimeout: JOURNEY_TIMEOUT,
	};
}

/** A file beside this one, in the format — and, in this repo, source — it is. */
function fileOf(name: string): string {
	const self = fileURLToPath(import.meta.url);
	return fileURLToPath(
		new URL(`./${name}${self.slice(self.lastIndexOf('.'))}`, import.meta.url),
	);
}

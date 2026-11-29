/**
 * Node.js module hook for entry app sniffing.
 *
 * Imports of '@geekmidas/envkit' resolve to a patched copy whose
 * EnvironmentParser is the SnifferEnvironmentParser, so we capture which
 * environment variables an entry app accesses.
 *
 * An in-thread `registerHooks()` hook, imported after tsx: hooks registered
 * later are asked first, so this one answers before tsx's resolver.
 *
 * Usage:
 *   node --import tsx --import ./sniffer-loader.mjs ./sniffer-worker.mjs /path/to/entry.ts
 */

import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// .mjs in the published dist, .ts when run from source.
const mjsPath = join(import.meta.dirname, 'sniffer-envkit-patch.mjs');
const tsPath = join(import.meta.dirname, 'sniffer-envkit-patch.ts');
const patchedEnvkitUrl = pathToFileURL(
	existsSync(mjsPath) ? mjsPath : tsPath,
).href;

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === '@geekmidas/envkit') {
			return { url: patchedEnvkitUrl, shortCircuit: true };
		}
		return nextResolve(specifier, context);
	},
});

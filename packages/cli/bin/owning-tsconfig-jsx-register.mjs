/**
 * The `--import` that installs `owning-tsconfig-jsx.mjs` — it must come before
 * tsx's own `--import`, so that tsx reads the source through it.
 *
 * Both are in-thread `registerHooks()` hooks, where the hook registered last is
 * asked first: registered before tsx, this one is asked after tsx, for the
 * file's source.
 */

import { registerHooks } from 'node:module';
import { isInternalThread } from 'node:worker_threads';
import { load } from './owning-tsconfig-jsx.mjs';

// As tsx guards its own: where Node runs preloads in a hooks thread too,
// registering from there would hook the hooks.
if (!isInternalThread) {
	registerHooks({ load });
}

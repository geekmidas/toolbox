import { StaticSite } from '@geekmidas/constructs/site';
import { api } from './api.js';
import { auth } from './auth.js';
import { maps } from './maps.js';
import { uploads } from './storage.js';
import { telemetry } from './telemetry.js';

/**
 * The frontend, declared — which is what removes the last mechanism running
 * beside the graph.
 *
 * Four things derive from the one edge below, all of which were hand-maintained
 * lists before:
 *
 * - `VITE_API_URL`, `VITE_AUTH_URL` and `VITE_UPLOADS_URL` at build time
 * - the API's CORS origins
 * - the auth server's trusted origins
 * - the cookie domain the two share
 *
 * The edge to `uploads` is to its public face: a site's plain edge to a file
 * server gets the address its objects are served on, inlined, and nothing
 * that writes to the bucket. A full-stack site whose server half uploads would
 * ask for the bucket by name, `uploads.server`.
 */
// No `path`: `Web` means `apps/web` where that directory exists, which is the
// thing the id already said. No `variant`: static is the default, and Vite
// builds it. No `port`: ports are assigned in a stable order, and this one
// holds the base domain so it gets the first of them.
// Given the Telemetry construct: the client it imports sends trace context
// to the API, so a page's request is one trace with what the API did.
export const web = new StaticSite('Web', {
	path: 'apps/web',
	telemetry,
}).dependsOn([api, auth, uploads]);

/**
 * The admin console — the second site, and the second *variant*.
 *
 * `Web` is Vite and this is Next, deliberately. A `site` declaration carries a
 * `variant`, and the deploy reads it to pick a Dockerfile template and an env
 * prefix: `VITE_` there, `NEXT_PUBLIC_` here. One neutral name from the
 * construct, one serialisation per framework — which is only proven with two.
 *
 * It also settles which site holds the base domain. `Web` is named `web`, so
 * the convention gives it `example.com` and this one becomes `admin.` — from
 * the construct id, with no hostname written down. Were neither called `web`,
 * one of them would have to say `root: true` rather than the deploy guessing.
 */
export const admin = new StaticSite('Admin', {
	path: 'apps/admin',
	variant: 'next',
})
	.dependsOn([api, auth, maps, uploads])
	.documentsErrorsOf(api, { path: '/docs/errors/' });

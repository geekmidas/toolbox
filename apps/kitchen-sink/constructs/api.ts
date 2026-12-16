import { RestApi } from '@geekmidas/constructs/rest-api';
import { apiRefusals } from './api-problems.js';
import { auth } from './auth.js';
import { logger } from './logger.js';
import { telemetry } from './telemetry.js';
import { telescope } from './telescope.js';

/**
 * The application's own HTTP surface.
 *
 * Declaring it is what turns three hand-maintained lists into one edge each:
 * the CORS origins this API accepts, the origins the auth server trusts, and
 * the domain a session cookie is scoped to. None of the three is written down
 * anywhere any more — they are read off whatever declares an edge to a surface,
 * which is the only place that information was ever true.
 *
 * `defaultAuthorizer: 'none'` is typed out rather than omitted. An API that ships open
 * because a field was left off is the one default worth refusing to have, so
 * public-by-default has to be a sentence someone wrote.
 *
 * `.auth(auth)` records the edge to the auth server — it learns this origin,
 * and the two share a cookie domain — and names it as what decides what a
 * request is allowed to be. Everything else the API reaches is an endpoint's
 * `.dependsOn([...])`.
 */
export const api = new RestApi('Api', {
	path: 'apps/api',
	authorizers: ['iam'],
	defaultAuthorizer: 'none',
	// Only what a graph cannot answer. The *origins* are not here — they are read
	// off whatever declared an edge to this surface, which is the whole reason
	// the edge exists.
	cors: { maxAge: 3600 },

	// The actual logger, not a path to one. Every endpoint built from this
	// surface runs with it, and the generated entry reads it from here — so it
	// is named once, in the place that already had to exist.
	//
	// No `envParser`: the default is `process.env` merged with the credentials
	// `gkm dev` injected, which is what `config/env.ts` was in every project
	// that had one.
	logger,

	// The Telescope the logger already streams into, declared once beside it
	// rather than named again as a module path.
	telescope,

	// What this process emits — passed like the logger. An edge to the
	// `Telemetry` node: the process is handed the `OTEL_*` keys its stage
	// resolves, and its build fails without the OpenTelemetry packages.
	telemetry,

	// No `app`. One RestApi is one server, so this has a container either way,
	// and everything the block used to hold follows from the id: `Api` means
	// `apps/api`, the code is in the conventional directories under it, and the
	// port is assigned in a stable order. An `app` is worth writing only for a
	// layout that differs from that, which this one does not.
})
	.auth(auth)
	.problems({
		fields: { message: 'message' },
		validation: { ...apiRefusals.validationFailed, fields: true },
		authentication: [apiRefusals.signInRequired],
		authorization: apiRefusals.permissionMissing,
	});

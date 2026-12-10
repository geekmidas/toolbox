import { BetterAuth } from '@geekmidas/constructs/auth';
import { magicLink } from 'better-auth/plugins';
import { database } from './database.js';
import { mail } from './email.js';
import { telemetry } from './telemetry.js';

/**
 * The auth database — a schema tenant of the app's own database.
 *
 * Its tables live in the `authdb` schema: a second URL in the same Postgres,
 * not a second database, and both are derived.
 *
 * The point of the arrangement is that the application's role should hold no
 * grant on those tables, so a compromised handler cannot read sessions — but
 * **that is not true yet**. No target creates the per-schema role; both connect
 * as the owner, which makes the tenant a namespace rather than a privilege
 * boundary. See `docs/design/constructs-outstanding.md`.
 */
export const authDb = database.schema<Record<string, never>, 'AuthDb'>(
	'AuthDb',
);

/**
 * The auth server.
 *
 * Three things at once — a consumer of a database, a producer of an authorizer,
 * and a set of endpoints. The first is the tenant above; the second and third
 * wait on the `rest-api` kind, so for now the routes are mounted by the server
 * hook in `src/config/hooks.ts` and `.authorizer('iam')` is unchanged.
 *
 * `AUTH_SECRET` is declared by this construct and derived by the target — the
 * one secret in the app, and it is not in any file.
 *
 * Sign-in is a magic link and nothing else. There is no password to choose,
 * forget, reuse, or leak, and no hash worth stealing — which also means the
 * auth server has a hard dependency on being able to *send*: the link is the
 * credential, so mail is not a nicety here but the whole login path. That is
 * why the options are a function, and why the mailer is in `dependsOn`: it is
 * declared as an edge and handed back as a client in `services`, so the mail
 * client comes from the construct that owns it rather than from a transport
 * configured a second time.
 */
export const auth = new BetterAuth('Auth', {
	path: 'apps/auth',
	database: authDb,
	basePath: '/api/auth',

	// What its process emits, as the API's does.
	telemetry,

	// Its own container. An auth server holds the session secret and reaches
	// the identity tables; a surface that shared a process with the API would
	// put both one bug away from every route it serves.
	//
	// No `code` glob: this surface's routes are declared, not discovered —
	// `declare()` returns the wildcard, and `auth.server()` mounts it.
	//
	// What `options` uses, declared once: the mailer is an edge like the
	// database — so the auth server's container is given the mail URL — and
	// its client arrives in `services`, so there is no other way to reach it.
	dependsOn: [mail],
	options: async ({ services }) => ({
		// Exercise the same origin checks during feature-test sign-in.
		advanced: { disableOriginCheck: false },
		// Kept in the tenant, so every instance of the auth app counts against
		// the same budget — and on in every stage, tests included, so a test
		// runs the limiter production runs. Each client is counted by its own
		// address: a browser's, or the one the API passes on for it when it
		// checks a session.
		rateLimit: { enabled: true, storage: 'database' },
		plugins: [
			magicLink({
				sendMagicLink: async ({ email, url }) => {
					await services.mail.sendTemplate('magicLink', {
						to: email,
						subject: 'Your sign-in link',
						props: { url },
					});
				},
			}),
		],
	}),
});

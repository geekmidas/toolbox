import { createAuthClient } from 'better-auth/client';
import { magicLinkClient } from 'better-auth/client/plugins';

/**
 * The auth server, through Better Auth's own client: the address is the edge
 * the `Admin` site declared, and the plugin is the one the server runs.
 */
export const auth = createAuthClient({
	baseURL: `${process.env.NEXT_PUBLIC_AUTH_URL ?? 'http://localhost'}/api/auth`,
	plugins: [magicLinkClient()],
});

import type { SessionAuth } from '@geekmidas/constructs/endpoints';
import { ForbiddenError } from '@geekmidas/errors';
import { apiRefusals } from '@kitchen-sink/constructs/api-problems.js';
import type { Database } from '@kitchen-sink/constructs/database.js';
import type { Kysely } from 'kysely';

export async function readUser({
	auth,
	db,
}: {
	auth: SessionAuth;
	db: Kysely<Database>;
}) {
	const session = await auth.getSession();
	if (!session?.user) return undefined;

	// The auth and application databases have separate user IDs. The verified
	// email identifies the same person in both databases.
	const user = await db
		.selectFrom('users')
		.select(['id', 'name', 'email'])
		.where('email', '=', session.user.email)
		.executeTakeFirst();

	if (!user)
		throw new ForbiddenError({ code: apiRefusals.profileRequired.code });
	return user;
}

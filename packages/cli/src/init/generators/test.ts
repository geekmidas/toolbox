import { basename, dirname } from 'node:path';
import { kebabCase, serviceKey } from '@geekmidas/manifest';
import { databaseFor } from '../constructs.js';
import type {
	GeneratedFile,
	TemplateConfig,
	TemplateOptions,
} from '../templates/index.js';

/** Place a spec beside its subject for any of the supported route layouts. */
export function specPath(source: string): string {
	return `${dirname(source)}/__tests__/${basename(source, '.ts')}.spec.ts`;
}

/**
 * Generate test infrastructure files when database is enabled: the
 * transaction-isolated test config and an example spec, in the app. The
 * factory is the project's — see {@link generateTestFactoryFiles}.
 */
export function generateTestFiles(
	options: TemplateOptions,
	_template: TemplateConfig,
): GeneratedFile[] {
	if (!options.constructs.database) {
		return [];
	}

	// Fullstack workspaces declare their database at the root.
	const schema =
		options.template !== 'fullstack'
			? '../src/constructs/database.ts'
			: `@${options.name}/constructs/database.ts`;

	return [
		// test/config.ts - Wraps vitest `it` with transaction auto-rollback
		{
			path: 'test/config.ts',
			content: `import { it as itVitest } from 'vitest';
import { wrapVitestKyselyTransaction } from '@geekmidas/testkit/kysely';
import { type Database, database } from '${schema}';

export const it = wrapVitestKyselyTransaction<Database>(itVitest, {
  // The construct itself, so the tests connect the way the app does — with
  // the plugins it was given, \`CamelCasePlugin\` included.
  connection: database,
});
`,
		},

		...(options.template === 'fullstack'
			? []
			: [
					{
						path: specPath('src/constructs/database.ts'),
						content: `import { describe, expect } from 'vitest';
import { it } from '../../../test/config.ts';

describe('database', () => {
  it('connects to the application database', async ({ trx }) => {
    expect(await trx.selectFrom('users').select('id').execute()).toBeInstanceOf(Array);
  });
});
`,
					},
				]),
	];
}

/**
 * The database's test factory, at the project root:
 * `test/factories/<construct>.ts`.
 *
 * A factory belongs to a database, not to an app, so there is one per database
 * for the whole project. `gkm test` finds it by that name and hands every
 * feature test \`factories.get('database')\`, built on the test's transaction.
 */
export function generateTestFactoryFiles(
	options: TemplateOptions,
): GeneratedFile[] {
	if (!options.constructs.database) {
		return [];
	}

	const db = databaseFor();
	// A workspace's people sign in, so each row names its auth server user.
	const fullstack = options.monorepo && options.template === 'fullstack';
	// From the project root. A fullstack monorepo declares its constructs at
	// the root and maps them through the root tsconfig; an API monorepo keeps
	// them in the app, and a single app under `src/`.
	const schema = fullstack
		? `@${options.name}/constructs/database.ts`
		: options.monorepo
			? `../../${options.apiPath}/src/constructs/database.ts`
			: '../../src/constructs/database.ts';

	return [
		{
			path: `test/factories/${kebabCase(db.id)}.ts`,
			content: `import type { Kysely } from 'kysely';
import { KyselyFactory } from '@geekmidas/testkit/kysely';
import type { Database } from '${schema}';${
				fullstack
					? `
import { SYSTEM_ROLES } from '@${options.name}/models/access';`
					: ''
			}

const usersBuilder = KyselyFactory.createBuilder<Database, 'users'>(
  'users',
  ({ faker }) => ({
    id: faker.string.uuid(),${fullstack ? '\n    // Nobody has signed in as them yet; their first sign-in claims the row.\n    authUserId: null,' : ''}
    name: faker.person.fullName(),
    email: faker.internet.email(),
    createdAt: new Date(),
  }),
);

const builders = { users: usersBuilder };
const seeds = {${
				fullstack
					? `
  // A Super admin who hasn't signed in yet. Their first sign-in claims the row.
  superAdmin: KyselyFactory.createSeed(async ({ db, factory, attrs }: {
    db: Kysely<Database>;
    factory: KyselyFactory<Database, typeof builders, Record<never, never>>;
    attrs: { email?: string; name?: string; authUserId?: string };
  }) => {
    const user = await factory.insert('users', attrs);
    const role = await db
      .selectFrom('roles')
      .select('id')
      .where('name', '=', SYSTEM_ROLES.SuperAdmin.name)
      .executeTakeFirstOrThrow();
    await db.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
    return user;
  }),
`
					: ''
			}};

/**
 * This database's factory. \`gkm test\` builds it on each feature test's
 * transaction and hands it over as \`factories.get('${serviceKey(db.id)}')\`.
 */
export function createFactory(db: Kysely<Database>) {
  return new KyselyFactory<Database, typeof builders, typeof seeds>(
    builders,
    seeds,
    db,
  );
}

export type Factory = ReturnType<typeof createFactory>;
`,
		},
	];
}

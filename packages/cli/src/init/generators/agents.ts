import { CONSTRUCTS_GLOB, WORKSPACE_CONSTRUCTS_GLOB } from '../constructs.js';
import type {
	GeneratedFile,
	TemplateConfig,
	TemplateOptions,
} from '../templates/index.js';

/**
 * `AGENTS.md` and `CLAUDE.md` for a scaffolded project.
 *
 * A generated project is the first thing an agent sees, and without this it
 * sees only the output: a `gkm.config.ts` naming three keys, a `constructs/`
 * directory, and a build step that reads both. None of that says what the
 * shape *is*, so an agent reconstructs it from the framework it recognises —
 * and writes an Express app beside a `RestApi`, or restates in config what a
 * construct already declared, which is the exact mistake v10 exists to make
 * impossible.
 *
 * Instructions live in `AGENTS.md` because that is the file every tool reads.
 * `CLAUDE.md` imports it rather than copying it: two files saying the same
 * thing is two files to keep in step, and the copy that drifts is always the
 * one nobody opened.
 *
 * Content is derived from the same `TemplateOptions` the rest of the scaffold
 * is built from, so a project with no database gets no database section, and a
 * worker gets no endpoint guide. A guide that documents what was not generated
 * teaches the reader to distrust it.
 */
export function generateAgentFiles(
	options: TemplateOptions,
	template: TemplateConfig,
): GeneratedFile[] {
	return [
		{ path: 'AGENTS.md', content: agentsContent(options, template) },
		{ path: 'CLAUDE.md', content: claudeContent() },
	];
}

/**
 * The import.
 *
 * `@AGENTS.md` rather than a link: Claude Code loads an `@` import into context
 * with the file that names it, and follows no links. A link left the
 * conventions one step away from an agent that never took it — it read the
 * pointer and nothing it pointed at.
 *
 * Deliberately not a summary — a summary is a second copy of the conventions
 * that ages independently of the first.
 */
function claudeContent(): string {
	return `# CLAUDE.md

@AGENTS.md

The conventions for this project live in \`AGENTS.md\`, imported above. It is
the single copy, kept that way on purpose: anything repeated here would be a
second thing to keep in step, and the stale one is always the copy nobody
opened.
`;
}

function agentsContent(
	options: TemplateOptions,
	template: TemplateConfig,
): string {
	const { name, monorepo, telescope, packageManager } = options;
	const { database } = options.constructs;
	// A workspace keeps its constructs at the root, beside the apps that share
	// them; a single app keeps them under its own `src/`. Writing the wrong one
	// here would be the first thing a reader checked and the first thing that
	// taught them not to trust the rest.
	const constructsGlob = monorepo ? WORKSPACE_CONSTRUCTS_GLOB : CONSTRUCTS_GLOB;
	const isWorker = template.name === 'worker';
	const isServerless = template.name === 'serverless';
	const run = packageManager === 'npm' ? 'npx' : `${packageManager} exec`;

	const sections: string[] = [];

	sections.push(`# Agent conventions — ${name}

Rules for anyone, human or agent, writing code in this project. Built with
[\`@geekmidas/toolbox\`](https://github.com/geekmidas/toolbox).

Read this before adding a file. Most of what follows exists because the obvious
approach from another framework produces something that compiles, runs, and is
wrong in a way nothing catches.`);

	sections.push(`## The one idea

**Constructs declare; config does not restate.**

A construct — a \`RestApi\`, a database, a bucket, a topic — is the single
declaration of a thing. The build reads those declarations and derives
everything downstream from them: which containers exist, which apps get built,
what the OpenAPI spec says, which env vars a process needs.

\`gkm.config.ts\` holds only what no construct can answer:

\`\`\`typescript
export default defineWorkspace({
  name: '${name}',
  stages: { local: 'dev', deployed: ['staging', 'prod'], protected: ['prod'] },
  constructs: '${constructsGlob}',
  secrets: { enabled: true },
});
\`\`\`

If you find yourself adding a key to config that names something already
declared in a construct — a path, a port, a route, a container — stop. That is
the drift this design removes. The second copy is the one that goes wrong.`);

	sections.push(`## Layout

\`\`\`
${layoutBlock(options, template)}
\`\`\`

Handlers are found by **one glob**, and what kind a file exports is decided by
the value it exports, not by the directory it sits in.`);

	sections.push(`## Commands

\`\`\`bash
${run} gkm dev            # dev server, hot reload, services up, secrets injected
${run} gkm build          # production build
${run} gkm test           # tests, with secrets injected
${run} gkm exec -- <cmd>  # run any command with secrets injected
${run} gkm openapi        # regenerate the OpenAPI spec
\`\`\`

Secrets are encrypted at rest and injected at run time:

\`\`\`bash
${run} gkm secrets:set DATABASE_URL postgres://...
${run} gkm secrets:show
\`\`\`

**Never run a tool that needs project env vars directly.** It will see an empty
environment and fail in a way that looks like a config bug. Go through
\`gkm exec --\`, which is what injects them.`);

	if (!isWorker) sections.push(endpointSection(options));
	if (isWorker || isServerless) sections.push(backgroundSection(template));
	if (database)
		sections.push(databaseSection(), migrationsSection(), queriesSection());

	sections.push(`## Environment

Environment is parsed once, through \`envkit\`, and never read from
\`process.env\` directly:

\`\`\`typescript
import { EnvironmentParser } from '@geekmidas/envkit';
import { Credentials } from '@geekmidas/envkit/credentials';

export const envParser = new EnvironmentParser({
  ...process.env,
  ...Credentials,
});

export const config = envParser
  .create((get) => ({
    port: get('PORT').string().transform(Number).default(3000),
  }))
  .parse();
\`\`\`

\`Credentials\` is what \`gkm dev\` and \`gkm exec\` inject. A bare
\`process.env.FOO\` bypasses both the decryption and the validation, so it reads
as \`undefined\` in exactly the environments that matter.`);

	sections.push(conventionsSection());
	if (options.template === 'fullstack') {
		sections.push(`## Shared UI

Screens import components from \`@${name}/ui/components/<name>\` and the
class helper from \`@${name}/ui/lib/utils\`. Add missing components to
\`packages/ui\` first, with a Storybook story beside each component.
Run \`pnpm --filter @${name}/ui storybook\` to preview them.
The shared package also owns the providers, clients and sign-in screens.
Run \`pnpm lint\` to check these conventions and detect copied code.`);
	}
	sections.push(testingSection(database, options.template === 'fullstack'));

	if (telescope || database) {
		const tools = [
			telescope &&
				'**Telescope** — requests, exceptions and logs as JSON at `/__telescope/api`',
			database &&
				'**Database API** — `gkm dev` serves the declared database, read-only, as JSON at `/__gkm/db`',
		].filter(Boolean);

		sections.push(`## Dev tools

${tools.map((t) => `- ${t}`).join('\n')}

Derived from declared constructs and served only by \`gkm dev\`: nothing to wire up by hand, and no UI — JSON for whatever tool you point at it.`);
	}

	sections.push(`## Before you say it works

\`\`\`bash
${run} gkm build
\`\`\`

A build is the only thing that proves the manifest still resolves. Code that
typechecks can still declare two constructs with one id, or a handler no glob
reaches — and neither shows up until something reads the graph.`);

	return `${sections.join('\n\n')}\n`;
}

function layoutBlock(
	options: TemplateOptions,
	template: TemplateConfig,
): string {
	const { monorepo, apiPath } = options;
	const { database } = options.constructs;
	const isWorker = template.name === 'worker';

	if (monorepo) {
		return `constructs/          # every construct: the surface, the database, topics
${database ? 'db/<construct>/      # migrations/ and seeds/, one folder per database construct\n' : ''}${apiPath}/            # the API app
gkm.config.ts        # name, constructs glob, secrets`;
	}

	const lines = [
		'src/constructs/      # the surface, and anything it declares',
		'src/config/          # env parser, logger',
	];

	if (!isWorker) lines.push('src/endpoints/       # HTTP handlers');
	if (isWorker) {
		lines.push('src/crons/           # scheduled work');
		lines.push('src/subscribers/     # topic consumers');
	}
	if (database)
		lines.push(
			'db/<construct>/      # migrations/ and seeds/, one folder per database construct',
		);

	lines.push('gkm.config.ts        # name, constructs glob, secrets');

	return lines.join('\n');
}

function endpointSection(options: TemplateOptions): string {
	const { database } = options.constructs;

	return `## Adding an endpoint

An endpoint is built **from the surface that serves it**. That is where its
logger, environment parser and authorizers come from, so none of them is passed
per endpoint:

\`\`\`typescript
import { z } from 'zod';
import { router } from '~/router.ts';

export const createUser = router
  .post('/users')
  .body(z.object({ name: z.string(), email: z.email() }))
  .output(z.object({ id: z.uuid() }))
  .handle(async ({ body, logger${database ? ', db' : ''} }) => {
    logger.info({ name: body.name }, 'creating user');
${
	database
		? `    const user = await db
      .insertInto('users')
      .values({ name: body.name, email: body.email })
      .returningAll()
      .executeTakeFirstOrThrow();

    return { id: user.id };`
		: `    return { id: crypto.randomUUID() };`
}
  });
\`\`\`

**Export it.** An endpoint that is never exported is never found — the glob
loads the module and filters by value, so a handler assigned to a local
\`const\` simply does not exist as far as the build is concerned.

**Do not write an HTTP server.** No \`express()\`, no \`new Hono()\`, no
\`app.listen\`. The entry is generated from the surface; a hand-written server
beside it is a second app that shadows the real one.

### Branching the factory

Share what a *group* of endpoints needs by branching once, in
\`src/router.ts\`. A branch starts from the surface itself — there is no
factory object to reach through first:

\`\`\`typescript
export const router = api${database ? '.database(database)' : ''};
export const sessionRouter = router.session(/* … */);
\`\`\`

A branch is a new factory; the surface is untouched, so a route built straight
from \`api\` gets none of what the branch added. What one endpoint alone needs —
a bucket, a cache, another construct — goes on that endpoint with
\`.dependsOn([...])\`, and arrives in \`services\`.

Branch for a group, never for a single endpoint — a one-endpoint branch is
indirection with nothing on the other side of it.`;
}

function backgroundSection(template: TemplateConfig): string {
	const isWorker = template.name === 'worker';

	return `## Background work

Crons, subscribers and functions are declared the same way endpoints are: as
exported values the build discovers.

\`\`\`typescript
// a scheduled job, built from the worker that runs it
import { worker } from '../constructs/worker.ts';

export const cleanup = worker
  .cron('rate(1 day)')
  .handle(async ({ logger }) => {
    logger.info('cleaning up');
  });
\`\`\`

\`\`\`typescript
// a topic subscriber
import { userEvents } from '../constructs/topics.ts';
import { worker } from '../constructs/worker.ts';

export const onUserCreated = worker
  .topic(userEvents)
  .subscribe(['user.created'])
  .handle(async ({ events, logger }) => {
    logger.info({ count: events.length }, 'handling user events');
  });
\`\`\`

Handlers receive a **batch**, not one event. Both transports deliver in
batches, so a per-event round trip is a round trip per event for no reason.

${
	isWorker
		? `This project is background work and nothing else — there is no HTTP surface
to add routes to.`
		: `Declaring a topic is what makes the broker exist. Nothing lists it in config.`
}`;
}

function databaseSection(): string {
	return `## Database

The database is a **construct**, not a hand-rolled service. Declaring it is what
makes a Postgres exist locally and a database exist on deploy — nothing names
\`postgres\` in config.

The router in \`src/router.ts\` names it — \`api.database(database)\` — and
every endpoint built from that router gets it as \`db\`, typed by the
construct's schema:

\`\`\`typescript
export const listUsers = router
  .get('/users')
  .output(z.array(z.object({ id: z.uuid() })))
  .handle(async ({ db }) => {
    return db.selectFrom('users').selectAll().execute();
  });
\`\`\`

An endpoint that needs a different database names it itself, and gets that
one as \`db\` instead — the router's is unchanged for every other route:

\`\`\`typescript
export const monthly = router
  .get('/reports/monthly')
  .database(reports)
  .handle(async ({ db }) => db.selectFrom('totals').selectAll().execute());
\`\`\`

Queries go through Kysely. Never open your own connection pool — the one the
construct provides is the one that gets credentials, pooling and shutdown.`;
}

function migrationsSection(): string {
	return `## Migrations and seeds

Each database construct has its own folder, named after the construct:
\`Database\` is \`db/database/\`, a tenant \`AuthDatabase\` is
\`db/auth-database/\`. It holds two folders and nothing else:

\`\`\`
db/database/
  migrations/   # the schema's history, applied once each
  seeds/        # the reference data the app needs, run on every pass
\`\`\`

Each construct keeps its own history, in its own schema, and is migrated and
seeded as its own **owner** role — the role a handler runs as cannot create a
table.

\`\`\`bash
gkm migration database add_workouts   # db/database/migrations/20260930143012_add_workouts.ts
gkm migration auth                    # Better Auth's schema change, as SQL
gkm migrate                           # apply every construct's migrations, parents first
gkm migrate database                  # apply one construct's
gkm seed                              # migrate, then run every seed
gkm dev --migrate                     # migrate before the apps start
gkm dev --seed                        # migrate and seed before the apps start
\`\`\`

- Migrations are \`<UTC timestamp>_<name>.ts\` exporting \`up\` (and
  \`down\`), or \`.sql\`, which runs whole. Never rename or edit one that has
  been applied — it is recorded by name. Change the schema with a new
  migration.
- Write migrations with \`Kysely<unknown>\` and snake_case names: they are the
  SQL, and the camelCase plugin is the app's, not theirs.
- \`gkm migration auth\` compares Better Auth's schema to its tenant and writes
  only the difference. Run it after adding a Better Auth plugin, and commit the
  file.
- Seeds always run after migrations, never instead of them. Each is a
  \`.ts\` exporting \`seed(db, { stage })\`, or \`.sql\`, run in name
  order, in a transaction of its own.
- **Seeds run on every stage, production included.** Write them to be safe
  there. A seed that belongs only somewhere checks the stage it is handed:
  \`if (stage === 'production') return;\`. A \`.sql\` seed has no stage, so
  it must be right everywhere.
- Tests migrate and seed themselves: the root vitest config's
  \`globalSetup: ['@geekmidas/cli/vitest']\` does both for the test stage
  before any test runs. \`gkm dev\` without a flag only reports what is
  pending.
- A deploy migrates before the new version goes live, so the old version runs
  against the new schema until it is replaced. Keep each migration compatible
  with the code before it: add a column in one release, stop using the old one,
  drop it in a later release.

**Migrations hold schema, never data.** Tables, columns, constraints, indexes.
No inserts, updates or deletes against the application's rows.

- **Reference data is a seed.** A permission catalogue, the roles and what
  they grant, a list of statuses — rows the app needs in order to run — are
  written by a seed in \`db/<construct>/seeds/\`, never by a migration.
- **A seed is an upsert, run every time.** There is no history: every seed
  runs on every \`gkm seed\`, so changing what it writes and running it again
  is how the change is applied. Write \`onConflict(…).doUpdateSet(…)\` (or
  \`doNothing()\`), never a bare insert.
- **Define it once, typed, where every app can import it.** A catalogue
  belongs in code, declared \`as const\` so its keys are a union type, and the
  seed writes the table from that constant — so the two cannot drift, and no
  test is needed to keep them in step. The API's guards, the web app's gates
  and a mobile app's gates all name the same keys, and a typo — or a removed
  permission still checked somewhere — fails to compile instead of failing
  closed at runtime.
- **Sample data is factories'.** Demo users, a tournament for a test — those
  come from test factories, never a seed and never a migration.
- **A backfill is the one data change a migration makes.** When a schema
  change needs existing rows transformed — a new non-null column filled from
  an old one — do it in the same migration, keyed on the rows it transforms.
  It never inserts rows that were not there.`;
}

function queriesSection(): string {
	return `## Writing queries and relations

**Names: snake_case in Postgres, camelCase in TypeScript.** Kysely's
\`CamelCasePlugin\` does the mapping, and it is set where you can see it — on
the database construct in \`constructs/database.ts\`:

\`\`\`typescript
export const database = new KyselyDatabase<Database, 'Database'>('Database', {
  plugins: [new CamelCasePlugin()],
});
\`\`\`

It is the project's plugin, not the toolbox's: keep it, change it, or remove it,
but do it there. It applies to every connection the construct opens: every
endpoint, and the tests, which connect through the construct.

- The \`Database\` interface is camelCase: \`userId\`, \`createdAt\`.
- Migrations are the SQL, so they spell columns in snake_case.
- A raw \`sql\` fragment is not rewritten. Refer to columns with
  \`sql.ref('users.createdAt')\` or \`eb.ref(…)\`, never inside the string.
- A schema tenant takes its own options. Better Auth's tenant gets no plugin —
  its tables are its own.

**Types.** \`Generated<T>\` for every column the database fills in (ids,
defaults, timestamps). Derive row types with \`Selectable<Database['users']>\`,
\`Insertable<…>\` and \`Updateable<…>\` rather than writing them again.

**Relations are foreign keys.** Every \`*_id\` column references its parent,
with its delete rule written out:

\`\`\`typescript
.addColumn('user_id', 'uuid', (col) =>
  col.notNull().references('users.id').onDelete('cascade'),
)
\`\`\`

- \`restrict\` by default.
- \`cascade\` only for rows that belong to the parent — a user's notifications.
- \`set null\` for an optional link, on a nullable column.
- Index every foreign key column. Postgres does not do it for you.

**Reading related rows: one query, nested.** \`jsonArrayFrom\` and
\`jsonObjectFrom\` from \`kysely/helpers/postgres\` return children already in
the shape of the response:

\`\`\`typescript
import { jsonArrayFrom } from 'kysely/helpers/postgres';

const user = await db
  .selectFrom('users')
  .select((eb) => [
    'users.id',
    'users.name',
    jsonArrayFrom(
      eb
        .selectFrom('notifications')
        .select(['notifications.id', 'notifications.body', 'notifications.createdAt'])
        .whereRef('notifications.userId', '=', 'users.id')
        .orderBy('notifications.createdAt', 'desc'),
    ).as('notifications'),
  ])
  .where('users.id', '=', id)
  .executeTakeFirstOrThrow();
\`\`\`

- Never query once per row in a loop.
- Use joins to filter, or for a flat result — not to build nested ones by hand.
- Qualify columns (\`users.id\`) once a query touches more than one table.
- Select the columns the response needs. \`selectAll()\` only returns a whole
  row.
- Nested rows come back as JSON: a timestamp inside \`jsonArrayFrom\` is a
  string, not a \`Date\`. Say so in the output schema (\`z.coerce.date()\`).

**Writes that touch several tables run in one transaction.** Use
\`withTransaction(db, async (trx) => …)\` from \`@geekmidas/db/kysely\`: it joins
the transaction \`db\` already is — an endpoint with an auditor, a test —
instead of opening a second one.

**Lists paginate by cursor**, with \`paginatedSearch\` from
\`@geekmidas/db/kysely/pagination\`, not by offset.`;
}

function conventionsSection(): string {
	return `## Conventions

**Zod formats are top-level schemas.**

\`\`\`typescript
// yes
z.email()
z.url()
z.uuid()

// no
z.string().email()
z.string().url()
\`\`\`

Zod 4 made each format a schema in its own right. The chained form still runs,
but it types as a \`ZodString\` carrying a check, so it cannot be composed or
narrowed — and it emits different JSON Schema, which means a published API
contract would depend on which spelling someone reached for.

\`envkit\` is not affected: \`get('ADMIN_EMAIL').string().email()\` is its own
builder, not Zod's. Leave it alone.

**Style.** Two-space indent, single quotes, semicolons, trailing commas, 80
columns. \`import type\` for type-only imports. Run the formatter rather than
matching it by hand.

**Construct ids are unique.** Two constructs sharing an id fails discovery for
the whole project, not just the second one.`;
}

function testingSection(database: boolean, fullstack: boolean): string {
	return `## Testing

Put each spec in \`__tests__/\` beside the file it tests. For example,
\`routes/me.ts\` has its spec in \`routes/__tests__/me.spec.ts\`.
Keep helpers out of specs. When a second file needs a helper, move it to
one shared module and import it in both places.

**Integration over unit.** Prefer the real dependency to a mock — a real
database, a real cache. Mocks are for things you genuinely cannot run:
the filesystem, the clock, external HTTP (use MSW for that).

**Test behaviour, not implementation.** Assert what the code did, not which
functions it called on the way.

\`\`\`bash
${database ? 'gkm test       # starts services, injects secrets, then runs vitest' : 'gkm test'}
\`\`\`

Run tests through \`gkm test\`, not \`vitest\` directly${
		database
			? ' — it is what starts the database and injects the secrets the suite needs'
			: ''
	}.${
		database
			? `

Keep data setup in a factory builder or seed in
\`test/factories/<construct>.ts\` at the project root. Each factory exports
\`createFactory(db)\` and runs on the test's transaction.
${
	fullstack
		? `
Import \`it\` from \`#test\`. Get the database factory with
\`await factories.get('database')\` and use the context's \`faker\` for
example data. Make the person first, then sign them in:
\`await browser.signIn(await factory.seed('superAdmin'))\`. See the Super
admin example beside the admin users route and its seed in
\`test/factories/database.ts\`.

Every kind of test reaches the real endpoints; never write an MSW handler
that answers for our own API. Use the first of these that can show it:

- **Endpoint** — \`#test\`, \`browser.api\`. Rules, permissions, errors.
- **Screen** — \`#test\`'s \`render\`, in a site's \`.spec.tsx\`. Every
  state of one screen. \`render\` draws inside the app's providers.
- **Journey** — \`#test\`'s \`sites\`, in a \`.spec.ts\` that starts with
  \`// @vitest-environment node\`. Paths across screens and sites, in Chrome,
  with the data rolled back: \`sites.admin.signIn(admin)\`, then
  \`sites.admin.open('/')\`.
- **e2e** — \`e2e/*.e2e.ts\` at the root, with \`test\` from
  \`#test/e2e\`, run by \`gkm test --e2e\`. Every app running and the data
  saved, so they are slow: only the critical paths, those without which people
  can't get in, can't pay, or can't do the one thing the product is for.

How people sign in on a site, and the providers its screens need, are in
\`test/sites/<site>.ts\`. Chrome is downloaded once with
\`pnpm exec playwright install chromium\`.
`
		: `
Import the transaction-wrapped \`it\` from \`test/config.ts\`. See
\`src/constructs/__tests__/database.spec.ts\` for an example.
`
}`
			: ''
	}`;
}

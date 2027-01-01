# Agent conventions

Rules for anyone — human or agent — writing code in this repository. The stack,
layout, and architectural patterns live in [CLAUDE.md](./CLAUDE.md); this file is
for conventions that are easy to get wrong and cheap to state.

## One path for every command and stage

**`gkm dev`, `gkm test`, `gkm exec`, `gkm seed`/`migrate`, `gkm build` and
`gkm compose` run a feature through the same code. Never write a second
implementation of a step for one of them.**

A feature is built once and handed what differs as *inputs*: the ports a
command reaches the containers on, their logins, the stage's domain, which
provider backs a construct. When one command needs something the others do
not, extend the shared step to take it — do not copy the step into that
command. Every past "fixed in `gkm seed`, still broken in `gkm compose`" bug
(#310, #339) came from a step written twice.

Where the outside world genuinely differs — SES receives mail deployed,
Mailpit locally; SNS pushes deployed, pg-boss is polled locally — keep the
difference at that edge only, and make everything after it shared:

- **One entry point per step.** A local stand-in for a provider (a relay, a
  test helper) calls the same function `gkm dev` and `gkm test` both use. A
  feature test never re-implements what `gkm dev` does.
- **One rule for each resource, applied by every target.** If a construct owns
  a bucket, every target creates it the same way it creates any bucket on that
  stage. No resource is invented for one target's plan only.
- **No per-construct exceptions to a shared rule.** A credential, a URL shape
  or an env key follows what every other construct of its kind does on that
  stage. If the rule is wrong, change it for all of them, in its own change.
- **Compose is a production target.** Anything with an AWS deploy also works on
  a compose stage (a provider creates the AWS resource; SNS pushes over HTTPS
  to the worker). "Not supported on compose" is not a default.

Before writing a step, find where the other commands already do it, and reuse
or extend that. The PR template asks this of every change.

## One derivation for every manifest value

**Every name or value derived from the manifest — an env key, what an edge
hands its caller, what a bundle inlines, a value computed from another — comes
from one function in `@geekmidas/manifest` (or, for a provider's value format,
`@geekmidas/storage`). Constructs, every CLI command, every target and every
test call it. Nobody re-derives it inline.**

This has drifted repeatedly, and each time the copy was right until the rule
changed. #411 moved a file server's key to `<ID>_URL` and a bucket's to
`<ID>_CONNECTION_STRING`, and a dozen places broke because they built the key
as `provideKey(id, 'url')` instead of asking. #409 and #410 then copied the
walk over a site's edges into the AWS target and into the image-origin list,
so the next change to it would have had to be made three times.

| What | Ask | Never |
|---|---|---|
| The env key a construct provides | `providedKeyFor(id, kind, role)` | `provideKey(id, 'url')`, `` `${id}_URL` ``, a hand-written key |
| A file server's surface id, its name back | `fileServerSurfaceId`, `fileServerName` | `` `${id}Server` ``, `.replace(/Server$/, '')` |
| A site or a mobile app, in any frontend question | `PublicDeclaration`, `isPublicDeclaration` | `SiteDeclaration \| MobileAppDeclaration`, `kind === 'site' \|\| kind === 'mobile-app'` |
| What a site's or app's edges reach, publicly | `publicValues`, and `publicEnvFor` over it | a loop over `declaration.dependencies` checking `PUBLIC` |
| The origins a site loads files from | `imageOriginSources`, `imageOrigins` | filtering keys by name |
| An edge from a construct | `edgeTo`, `frontendEdgeTo` | `{ target: x.id, kind: '…' }` |
| Who depends on what | `dependenciesOf`, `dependentsOf` | reading `endpoints[].dependencies` directly |
| Where a bucket signs its links | `s3Url.signedOrigin` | composing `https://<bucket>.s3.<region>…` |

- **Before writing a loop over a declaration's edges, or composing a key or a
  value from an id, grep `packages/manifest/src/index.ts`.** If a function is
  close, extend it and move every caller onto it. Don't add a second one beside
  it.
- **A target turns the shared answer into its own form, and that's all it
  does.** The AWS target reads `publicValues` and looks each value up on a
  component; the compose build reads the same list and looks it up in the
  stage's secrets. Neither decides which values those are.
- **`provideKey(id, role)` is private to `naming.ts`.** `@geekmidas/manifest`
  doesn't export it, so a provided key can only come from `providedKeyFor`.
  It agrees with `provideKey` only for kinds that have no naming rule of their
  own (a secret's key is its name, a file server's is its construct's,
  telemetry's is OpenTelemetry's). A name that isn't a provided key, such as
  a stored key's old name in a migration, uses `environmentCase` with a
  comment saying why.
- **A test pins the shared function, not a copy of it.** A spec asserts what
  `publicValues` or `providedKeyFor` returns, and each target's spec asserts
  that the target used it, for example that a bucket edge reached the file
  server. It doesn't re-implement the rule as its expected value.

## Optional peers

**An optional peer is imported only by the subpath that exists for it.**
`ioredis` by `@geekmidas/cache/redis`, the AWS SDK by
`@geekmidas/storage/aws`, `@middy/core` by `@geekmidas/constructs/aws`. Any
other entry that needs one for a feature loads it when that feature runs, with
an `import()` inside a `try` whose error names the package to install
(`packages/constructs/src/optionalPeers.ts`). A bundler leaves a guarded import
to run time; an unguarded one, or a top-level import in a shared chunk, breaks
the build of every app that never installed the peer.

`pnpm check:optional-peers` (CI, after the build) walks every `exports` entry's
built ESM and CJS and fails on anything else. Its `ALLOWED` table is the list
of adaptors, and each package README's "Optional peers" section is generated
from it: run `node scripts/check-optional-peers.mjs --write-docs` after
changing what an entry imports.

## Validation schemas (Zod)

**Use Zod's top-level format validators. Never chain a format onto
`z.string()`.**

```ts
// yes
z.email()
z.url()
z.uuid()

// no
z.string().email()
z.string().url()
z.string().uuid()
```

Zod 4 moved the formats out of `ZodString`, where they were methods on a type
they did not belong to, and made each one a schema in its own right. The chained
form is deprecated: it still runs, but it types as a `ZodString` carrying a
check, so a format cannot be composed, extended, or narrowed the way a schema
can. Emitted JSON Schema and OpenAPI also differ between the two, and an API's
published contract should not depend on which spelling someone reached for.

This applies everywhere Zod is used — endpoint bodies, outputs, params, queue
and topic payloads, tests, benchmarks, docs, and the templates `gkm init`
scaffolds.

**Not affected:** `@geekmidas/envkit`'s parser has its own builder, and
`get('ADMIN_EMAIL').string().email()` is that API rather than Zod's. Leave it
alone.

## Database hygiene

A database construct's folder holds two folders and nothing else:
`db/<construct>/migrations/` for the schema's history, and
`db/<construct>/seeds/` for the reference data the app needs to run.

**Migrations hold schema, never data.** Tables, columns, constraints, indexes,
extensions. No inserts, updates or deletes against the application's rows.

- **Reference data is a seed.** A permission catalogue, the system roles and
  what they grant, a list of statuses — rows the app needs in order to run —
  are written by a seed in `db/<construct>/seeds/`, never by a migration.
- **A seed is an upsert, run every time.** There is no history: every seed
  runs on every pass, after the migrations, so changing what it writes and
  running it again is how the change is applied. Write
  `onConflict(…).doUpdateSet(…)` (or `doNothing()`), never a bare insert.
- **Seeds run on every stage, production included.** Each is handed the stage
  — `seed(db, { stage })` — and one that belongs only somewhere returns early
  (`if (stage === 'production') return;`). A `.sql` seed has no stage, so it
  must be right everywhere.
- **Define it once, typed, where every app can import it.** A catalogue in
  code belongs in a shared package (`packages/models`), declared `as const` so
  its keys are a union type, and the seed writes the table from that constant
  — so the two cannot drift, and no test is needed to keep them in step. The
  API's guards, the web app's gates and a mobile app's gates all name the same
  keys, and a typo fails to compile instead of failing closed at runtime.
- **Sample data is factories'.** Demo users, a tournament for a test — those
  come from test factories, never a seed and never a migration.
- **A backfill is the one data change a migration makes.** When a schema
  change needs existing rows transformed — a new non-null column filled from
  an old one — do it in the same migration, keyed on the rows it transforms.
  It never inserts rows that were not there.

```bash
gkm migrate         # migrations only
gkm seed            # migrations, then seeds
gkm dev --migrate   # migrate before the apps start
gkm dev --seed      # migrate and seed before the apps start
```

`gkm test` and the `@geekmidas/cli/vitest` setup migrate and seed the test
stage before any test runs.

## Feature tests

A feature test imports `it` from `#test` — the harness `gkm test` generates —
and asks for what it uses by construct name. Nothing is imported or built by
hand:

```typescript
it('lets a member join a tournament', async ({ browser, db, factories }) => {
  const factory = await factories.get('database');
  const tournament = await factory.insert('tournaments', {});

  await browser.signIn('ada@example.com');
  await browser.api.post('/tournaments/{id}/join', {
    params: { id: tournament.id },
  });

  const app = await db.get('database');
  // … assert on what was written …
});
```

- **`db.get(name)`** — the app's own databases by service name, each this
  test's transaction, opened on first use and shared with the endpoints. A
  tenant an auth server owns is reached through that server, never directly;
  a reader is not handed over.
- **`factories.get(name)`** — one factory per database, from
  `test/factories/<construct>.ts` at the project root, exporting
  `createFactory(db)`, on the same transaction.
- **`browser.signIn(email)`** — sign in the way a person does, through the
  auth server's magic link and the app's inbox. Returns the session.
- **`render(<Screen />)`** and **`sites.<site>`** — in a project with a
  `StaticSite`: a screen drawn inside the site's providers, and the site opened
  in Chrome, both answered by the real API on the test's transaction. How
  somebody signs in on a site is said once, in `test/sites/<site>.ts`.

True end-to-end tests end in `.e2e.ts`, live in `e2e/` at the root and import
`test` from `#test/e2e`. Only `gkm test --e2e` runs them, against every app on
the `e2e` stage. Keep them to critical paths. See
[Testing a site](./apps/docs/guide/testing.md#testing-a-site).

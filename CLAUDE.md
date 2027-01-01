# @geekmidas/toolbox

TypeScript monorepo for building modern web applications. Packages are under the `@geekmidas` namespace.

## Stack

- **TypeScript** 7 (the native compiler), **Node.js** ≥ 26
- **pnpm** 10.13.1 (package manager), **Turbo** (monorepo)
- **tsdown** (build, generates ESM + CJS), **Vitest** (testing)
- **Biome** (lint + format), **Hono** (HTTP framework)

## Structure

```
toolbox/
├── packages/
│   ├── audit/        # Type-safe audit logging
│   ├── auth/         # JWT/OIDC authentication
│   ├── cache/        # Caching (memory, Upstash, Expo)
│   ├── cli/          # CLI tools (gkm command)
│   ├── client/       # API client + React Query
│   ├── cloud/        # SST integration
│   ├── constructs/   # Endpoints, functions, crons, subscribers
│   ├── db/           # Kysely utilities + read-only introspection API
│   ├── emailkit/     # Email with React templates
│   ├── envkit/       # Environment config parser
│   ├── errors/       # HTTP error classes
│   ├── events/       # Event messaging (pgboss, SNS, RabbitMQ)
│   ├── logger/       # Structured logging
│   ├── manifest/     # Construct manifest types
│   ├── rate-limit/   # Rate limiting
│   ├── schema/       # StandardSchema utilities
│   ├── services/     # Service discovery / DI
│   ├── storage/      # S3 abstraction
│   ├── telescope/    # Request/exception/log recording (JSON API, OTLP)
│   └── testkit/      # Test factories + utilities
├── apps/
│   ├── docs/         # VitePress documentation
│   └── kitchen-sink/ # A workspace using every construct
```

Toolbox is headless: it ships no UI. Data is exposed as JSON, OTLP and
WebSocket APIs (Telescope, `gkm dev`'s `/__gkm/db`), and dashboards are built
on top of them outside this repo.

## Code Style (Biome)

- 2-space indentation, single quotes, semicolons, trailing commas
- 80 char line width, arrow functions always have parens
- `import type` for type-only imports
- Files: camelCase. Classes/Types/Interfaces: PascalCase. Constants: UPPER_SNAKE_CASE.
- Zod formats are top-level schemas: `z.email()`, never `z.string().email()`. See [AGENTS.md](./AGENTS.md).
- Never `throw new Error('…')`. Every failure is a named class, defined and exported beside the code that throws it: the name says what went wrong, the context is `readonly` fields, the message says what to do, and callers match on the class rather than message text.

  ```typescript
  export class DatabaseNeedsVpc extends Error {
    constructor(readonly id: string) {
      super(`'${id}' is a database, and a database needs a VPC to live in. …`);
      this.name = 'DatabaseNeedsVpc';
    }
  }
  ```

## Key Patterns

### Endpoint Builder

An endpoint is built from the surface that will serve it, so the logger, the
env parser and the authorizers come from the `RestApi` rather than being passed
per endpoint. (`e` and `api.endpoints` were retired in v10.)

```typescript
// constructs/api.ts
import { RestApi } from '@geekmidas/constructs/rest-api';

export const api = new RestApi('Api', {
  path: 'apps/api',
  authorizers: ['iam'],
  defaultAuthorizer: 'none',
  logger,
});

// endpoints/router.ts — what a group of endpoints shares
export const router = api.database(database).auditor(AuditStorageService);

// endpoints/users.ts
export const createUser = router
  .post('/users')
  .dependsOn([sessions, emails])
  .body(z.object({ name: z.string(), email: z.email() }))
  .output(z.object({ id: z.string(), email: z.email() }))
  .event(users, {
    type: 'user.created',
    payload: (user) => ({ userId: user.id, email: user.email }),
  })
  .handle(async ({ body, db, services }) => { … });
```

A one-off route is `api.post(…)` directly. A branch (`api.database(db)`,
`.auditor(...)`, `.session(...)`) is a new factory shared by a group; it never
grants to the whole surface. Each endpoint still names its own
`.dependsOn([...])` — that is what injects `services.<id>`, so a health check
is never handed the auth server because a profile route needed it.

### Topics and Queues

```typescript
// constructs/topics.ts — a topic is a construct; its publisher is its service
import { Topic } from '@geekmidas/constructs/topic';

export const users = new Topic('Users', {
  events: { 'user.created': z.object({ userId: z.string(), email: z.email() }) },
});

// constructs/worker.ts — the process with no port; its database is the
// default `db` of everything built from it
import { Worker } from '@geekmidas/constructs/worker';

export const worker = new Worker('Jobs', { logger }).database(database);

// subscribers/userEvents.ts — bind to a topic, filter by event type
export const onUser = worker
  .topic(users)
  .subscribe(['user.created'])
  .handle(async ({ events, services, logger }) => { … });

// queues/emails.ts — a queue and its one consumer, one construct
export const emails = worker
  .queue('Emails')
  .message(z.object({ to: z.email() }))
  .handle(async ({ messages, db }) => { … });

// queues/reports.ts — `.database(other)` replaces the worker's for this one
export const reports = worker
  .queue('Reports')
  .database(analytics)
  .message(z.object({ id: z.uuid() }))
  .handle(async ({ messages, db }) => { … });

// crons/cleanup.ts
export const cleanup = worker.cron('rate(1 day)').handle(async ({ db }) => { … });
```

- **Publishing to a topic**: `.event(topic, { type, payload, when? })` on an
  endpoint, function or cron, sent after the handler succeeds. Repeatable;
  each event goes through its own topic's publisher. It also puts
  `services.users` in the handler (as `.dependsOn([users])` would) for events
  the handler decides on: `services.users.publish([{ type, payload }])`.
- **Sending to a queue**: `.dependsOn([emails])`, then
  `services.emails.publish([{ type: 'Emails', payload }])` — `type` is the
  queue's name as written.
- A subscriber is bound, not given a publisher. One that emits follow-ups
  names the topic: `.dependsOn([orders])`.
- Tests: a `featureTest` delivers what a request publishes in-process — the
  queue's consumer and each subscriber that named the event run in the test's
  transaction, after their schema accepts the payload. `published(users)`
  records it; `queue(emails).invoke(...)` runs a consumer on its own.

### Service Pattern

```typescript
import type { Service } from '@geekmidas/services';

const databaseService = {
  serviceName: 'database' as const,
  async register(envParser) {
    const config = envParser.create((get) => ({
      url: get('DATABASE_URL').string()
    })).parse();
    return new Database(config.url);
  }
} satisfies Service<'database', Database>;
```

### Environment Config

```typescript
import { EnvironmentParser } from '@geekmidas/envkit';
import { Credentials } from '@geekmidas/envkit/credentials';

const config = new EnvironmentParser({...process.env, ...Credentials})
  .create((get) => ({
    port: get('PORT').string().transform(Number).default(3000),
    database: { url: get('DATABASE_URL').string().url() },
  }))
  .parse();
```

### Credentials (CJS/ESM safe)

`Credentials` from `@geekmidas/envkit/credentials` resolves via:
1. `globalThis.__gkm_credentials__` (set by `gkm dev`/`gkm exec` preload)
2. Build-time decryption via `GKM_MASTER_KEY` (AES-256-GCM)
3. Empty object fallback

This uses `globalThis` instead of mutating the export to survive CJS/ESM module duplication.

### Events Backend

There is no `services` block. Whether there are events is a declared `Topic` or
`Queue`; which broker carries them follows the deploy target (`DEFAULT_EVENTS`
in `packages/cli/src/types.ts`):

- **pgboss** (server / Dokploy): Reuses PostgreSQL (dedicated user/schema). NOT a `ComposeServiceName` — uses separate `PGBOSS_DEFAULTS`.
- **sns** (AWS): Adds an AWS emulator container (`floci`, LocalStack-compatible on port 4566). Access keys keep the `LSIA` prefix LocalStack required. `gkm dev` creates each topic and queue on it and composes `sns://`/`sqs://` strings from its deterministic ARNs/URLs.
- **rabbitmq**: Adds RabbitMQ container; no target selects it by default.

Each topic and queue provides `<ID>_PUBLISHER_CONNECTION_STRING`, read by its
producers and its consumers alike (a queue's consumer, a topic's subscribers).
There is no shared subscriber string. `EVENT_PUBLISHER_CONNECTION_STRING` exists
only on pg-boss/RabbitMQ — the one broker crons schedule through; SNS has none.

Delivery on a server: queues are always polled. Topic subscribers on SNS are
pushed to — the server mounts `POST /__gkm/subscribers/<exportName>` and
subscribes it with a `type` filter policy (`GKM_SUBSCRIBER_PUSH_URL` is the
public base; the emulator defaults to `host.docker.internal`). On pg-boss a
topic publishes `<topic>/<type>` and each subscriber drains its own queue
`<topic>/<subscriber>`, so every subscriber sees every message.
`gkm dev --no-subscribers` runs no topic subscribers.

### Compose

`docker-compose.constructs.yml` at the project root is generated from the
construct plan (reconcile) by `gkm dev`/`test`/`setup`/`docker` — gitignored,
never edited, apps behind the `apps` profile. The project's own
`docker-compose.yml` is merged over it (`-f constructs -f docker-compose.yml`),
so image pins and extra services live there.

## Testing

### Philosophy

- **Integration over unit**: prefer real dependencies (InMemoryCache, real DB) over mocks
- **MSW** for external HTTP APIs; traditional mocks only for filesystem, time, env vars
- **Behavior over implementation**: test what code does, not how it calls things

### No known failures

A red test is fixed before anything is committed — never reported as "known"
or "pre-existing" and pushed anyway. "It fails on `main` too" means `main` is
broken, not that the failure is acceptable. Every affected suite is fully green
locally before a commit or PR.

A test that passes in CI but not locally almost always depends on where it runs
or what the machine is running — fix the test, not the machine:

- **cwd**: never assert against `process.cwd()`; resolve paths from the test
  file (`import.meta.dirname`). The suite runs from the repo root in CI and from
  the package locally.
- **Ports**: never start a server on a fixed port such as 3000 — a developer's
  own dev server is on it. Listen on `0` and read the port back.
- **Local state**: shared containers, a stale `.gkm/` file, another worktree's
  run. Make the code tolerate it, or make the test set up what it needs.

### Structure

- Test files: `.spec.ts` or `.test.ts` alongside source
- Integration tests in `__tests__/` directories
- Fixtures in `__fixtures__/`, helpers in `__helpers__/`

### Commands

```bash
pnpm test              # Watch mode
pnpm test:once         # Run once with coverage
```

Vitest root config uses `projects: ['packages/*']`. A package without its own
config is still discovered, as a project named after the package
(`@geekmidas/auth`). A `vitest.config.ts` gives it a short name to filter on
(`--project auth`) and somewhere to put a `globalSetup`.

### Example

```typescript
describe('Feature', () => {
  it('should do the thing', () => {
    const cache = new InMemoryCache<string>();  // Real dependency, not mock
    const storage = new CacheTokenStorage(cache);
    await storage.setAccessToken('token');
    expect(await storage.getAccessToken()).toBe('token');
  });
});
```

## CLI Commands

```bash
gkm dev                    # Dev server with hot-reload
gkm build --provider server # Production build
gkm test                   # Run tests with secrets
gkm test --e2e             # Run e2e/*.e2e.ts in Chrome, every app running
gkm exec -- <cmd>          # Run command with injected secrets
gkm init                   # Scaffold project
gkm deploy --stage prod    # Deploy
gkm secrets:init/set/show/rotate  # Secrets management
gkm setup                  # Reconcile secrets/services
gkm docker                 # Generate Docker files
gkm openapi                # Generate OpenAPI spec
```

## Common Tasks

### Building

```bash
pnpm build    # Build all packages
pnpm lint     # Check with Biome
pnpm fmt      # Format with Biome
```

### Adding a Package

1. Create directory under `packages/`
2. Add `package.json` with `@geekmidas/` prefix
3. Create `src/index.ts` as entry point

## Principles

1. **Type safety first** — leverage TypeScript fully
2. **Zero config** — sensible defaults, work out of the box
3. **Composability** — small focused utilities that compose
4. **Integration testing** — real deps over mocks
5. **Avoid over-engineering** — minimum complexity for current task
6. **One path for every command and stage** — dev, test, exec, seed, build and
   compose share each step; only true provider edges differ. See
   [AGENTS.md](./AGENTS.md#one-path-for-every-command-and-stage).

# @geekmidas/constructs

A comprehensive framework for building type-safe HTTP endpoints, cloud functions, scheduled tasks, and event subscribers with full TypeScript support and AWS Lambda deployment capabilities.

## Features

- **Type-Safe Endpoints**: Build HTTP endpoints with full type inference
- **Cloud Functions**: Create serverless functions with schema validation
- **Scheduled Tasks**: Define cron jobs with type-safe handlers
- **Event Subscribers**: Handle events with structured message processing
- **Service Discovery**: Built-in dependency injection system
- **Multiple Adapters**: AWS Lambda, API Gateway (v1/v2), and Hono support
- **StandardSchema Validation**: Works with Zod, Valibot, and other validation libraries
- **Event Publishing**: Integrated event publishing from any construct
- **Audit Logging**: Transaction-aware audit system with automatic rollback support
- **Rate Limiting**: Built-in rate limiting with configurable storage
- **OpenAPI Integration**: Generate OpenAPI specifications from endpoints

## Installation

```bash
pnpm add @geekmidas/constructs
```

## Package Exports

```typescript
// The HTTP surface. Endpoints are built from it — `api.get(…)`, or
// `api.database(db)` for a branch that a group of endpoints shares.
import { RestApi } from '@geekmidas/constructs/rest-api';

// Endpoint internals: the factory a surface hands you, and the builder it
// returns. There is no free-standing `e` — an endpoint belongs to a surface.
import { EndpointBuilder, EndpointFactory } from '@geekmidas/constructs/endpoints';

// The process with no port. Crons, topic subscribers, queues and functions
// are built from it — `worker.cron(…)`, `worker.topic(…)`, `worker.queue(…)`,
// `worker.input(…)` — and carry its logger.
import { Worker } from '@geekmidas/constructs/worker';

// A declared event contract. Its publisher is its `service`.
import { Topic } from '@geekmidas/constructs/topic';
```

## Quick Start

### HTTP Endpoints

An endpoint is built from the surface that will serve it. Declare the surface
once — one `RestApi` is one server — and everything built from it carries its
logger, its environment parser and its authorizers:

```typescript
// constructs/api.ts
import { RestApi } from '@geekmidas/constructs/rest-api';
import { logger } from './logger';

export const api = new RestApi('Api', {
  path: 'apps/api',
  // Required, and `'none'` is a valid answer that has to be typed out. An API
  // that ships open because a field was left off is the one default worth
  // refusing to have.
  defaultAuthorizer: 'none',
  // The actual logger, not a path to one.
  logger,
});
```

Then build endpoints from it with the fluent builder pattern:

```typescript
// endpoints/users.ts
import { api } from '../constructs/api';
import { z } from 'zod';

// Simple GET endpoint
export const getUsers = api
  .get('/users')
  .output(z.array(z.object({
    id: z.string(),
    name: z.string(),
    email: z.email()
  })))
  .handle(async () => {
    return [
      { id: '1', name: 'John Doe', email: 'john@example.com' }
    ];
  });

// POST endpoint with body validation
export const createUser = api
  .post('/users')
  .body(z.object({
    name: z.string().min(1),
    email: z.email()
  }))
  .output(z.object({
    id: z.string(),
    name: z.string(),
    email: z.string()
  }))
  .handle(async ({ body }) => {
    // body is fully typed as { name: string; email: string }
    return {
      id: crypto.randomUUID(),
      name: body.name,
      email: body.email
    };
  });

// Endpoint with query parameters
export const searchUsers = api
  .get('/users/search')
  .query(z.object({
    q: z.string(),
    limit: z.coerce.number().default(10)
  }))
  .output(z.array(z.object({
    id: z.string(),
    name: z.string()
  })))
  .handle(async ({ query }) => {
    // query is typed as { q: string; limit: number }
    return [];
  });
```

### The Worker

Everything that is not an HTTP route is built from a `Worker`: the process
that runs a schedule, drains a queue or consumes a topic. It takes no
authorizer, because nothing reaches it from outside.

```typescript
// constructs/worker.ts
import { Worker } from '@geekmidas/constructs/worker';
import { database } from './database';
import { logger } from './logger';

// `.database(…)` is where a server target keeps cron schedules.
export const worker = new Worker('Jobs', { logger }).database(database);
```

### Cloud Functions

Create functions with input/output validation:

```typescript
import { worker } from '../constructs/worker';
import { z } from 'zod';

export const processOrder = worker
  .input(z.object({
    orderId: z.string(),
    items: z.array(z.object({
      id: z.string(),
      quantity: z.number().int().positive()
    }))
  }))
  .output(z.object({
    orderId: z.string(),
    status: z.enum(['processing', 'completed', 'failed']),
    processedAt: z.iso.datetime()
  }))
  .timeout(300000) // 5 minutes
  .handle(async ({ input, logger }) => {
    logger.info(`Processing order ${input.orderId}`);

    for (const item of input.items) {
      logger.info(`Processing item ${item.id}, quantity: ${item.quantity}`);
    }

    return {
      orderId: input.orderId,
      status: 'completed',
      processedAt: new Date().toISOString()
    };
  });
```

### Scheduled Tasks (Crons)

```typescript
import { worker } from '../constructs/worker';

// Daily report at 9 AM UTC
export const dailyReport = worker
  .cron('cron(0 9 * * ? *)')
  .timeout(600000) // 10 minutes
  .handle(async ({ logger }) => {
    const reportData = {
      date: new Date().toISOString().split('T')[0],
      totalOrders: 150,
    };

    logger.info(reportData, 'Daily report generated');
    return reportData;
  });

// Hourly cleanup
export const hourlyCleanup = worker
  .cron('rate(1 hour)')
  .dependsOn([database])
  .handle(async ({ services, logger }) => {
    const result = await services.database
      .deleteFrom('sessions')
      .where('expires_at', '<', new Date())
      .executeTakeFirst();

    logger.info({ deleted: Number(result.numDeletedRows) }, 'Cleaned up');
  });
```

On AWS a cron is an EventBridge rule; on a server the worker schedules it in
the database it was given.

### Topics and Subscribers

A topic declares the event contract once. A subscriber binds to it from the
worker and is typed by it:

```typescript
// constructs/topics.ts
import { Topic } from '@geekmidas/constructs/topic';
import { z } from 'zod';

export const users = new Topic('Users', {
  events: {
    'user.created': z.object({ userId: z.string(), email: z.email() }),
    'user.updated': z.object({ userId: z.string(), changes: z.array(z.string()) }),
  },
});

// subscribers/userEvents.ts
export const userEventsSubscriber = worker
  .topic(users)
  .subscribe(['user.created', 'user.updated'])
  .handle(async ({ events, logger }) => {
    for (const event of events) {
      // event.type narrows event.payload to that event's schema
      logger.info({ type: event.type, userId: event.payload.userId }, 'User event');
    }
  });
```

A subscriber is bound, not handed a publisher. One that emits follow-ups
depends on the topic it emits to: `.dependsOn([notifications])`.

### Queues

A queue and its one consumer are one construct. Producers send by depending on
it:

```typescript
// queues/emails.ts
export const emails = worker
  .queue('Emails')
  .message(z.object({ to: z.email(), template: z.enum(['welcome']) }))
  .dependsOn([mail])
  .handle(async ({ messages, services }) => {
    for (const { to, template } of messages) {
      await services.mail.sendTemplate(template, { to, subject: 'Welcome', props: {} });
    }
  });

// endpoints/invites.ts
export const invite = api
  .post('/invites')
  .body(z.object({ email: z.email() }))
  .dependsOn([emails])
  .handle(async ({ body, services }) => {
    // `type` is the queue's name exactly as written
    await services.emails.publish([
      { type: 'Emails', payload: { to: body.email, template: 'welcome' } },
    ]);
  });
```

## Advanced Features

### Security Schemes

Define OpenAPI security schemes for your API. These are used by `@geekmidas/cli` to generate type-safe authentication in the client.

#### Built-in Security Schemes

The following authorizer names automatically map to OpenAPI security schemes:

| Authorizer | Security Scheme |
|------------|-----------------|
| `jwt` | `{ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }` |
| `bearer` | `{ type: 'http', scheme: 'bearer' }` |
| `apiKey` | `{ type: 'apiKey', in: 'header', name: 'X-API-Key' }` |
| `oauth2` | `{ type: 'oauth2', flows: {} }` |
| `oidc` | `{ type: 'openIdConnect', openIdConnectUrl: '' }` |
| `iam` | `{ type: 'apiKey', in: 'header', name: 'Authorization' }` (AWS SigV4) |

```typescript
import { api } from '../constructs/api';

// Using built-in 'jwt' scheme
export const getUsers = api
  .get('/users')
  .authorizer('jwt')  // Automatically uses JWT security scheme
  .handle(async ({ session }) => {
    // session contains JWT claims
    return [];
  });
```

#### Custom Security Schemes

For custom authentication methods, use `.securitySchemes()` on the surface's factory:

```typescript
import { api } from '../constructs/api';

const router = api
  .securitySchemes({
    // Custom OAuth2 with specific flows
    oauth2: {
      type: 'oauth2',
      flows: {
        authorizationCode: {
          authorizationUrl: 'https://auth.example.com/authorize',
          tokenUrl: 'https://auth.example.com/token',
          scopes: {
            'read:users': 'Read user data',
            'write:users': 'Modify user data',
          },
        },
      },
    },
    // Custom API key in query parameter
    queryApiKey: {
      type: 'apiKey',
      in: 'query',
      name: 'api_key',
    },
  });

// Use custom security scheme
export const getUsers = router
  .get('/users')
  .authorizer('oauth2')
  .handle(async () => []);
```

#### Default Authorizer

Set a default authorizer for every endpoint built from one branch:

```typescript
// A branch of the surface's factory, with a default every endpoint on it
// inherits. (The surface's own `default` does the same thing for every
// endpoint it serves — this narrows it for one group.)
const router = api.authorizer('jwt');

// Protected by default
export const getProfile = router
  .get('/profile')
  .handle(async ({ session }) => {
    return { userId: session.claims.sub };
  });

// Override to make public
export const getHealth = router
  .get('/health')
  .authorizer('none')  // Explicitly public
  .handle(async () => ({ status: 'ok' }));
```

### Dependencies

`.dependsOn([...])` takes constructs. Each one's client lands in the handler's
`services` under the construct's own id, and the edge is what the manifest
records — so the environment, the runtime client and the cloud access all come
from the one line:

```typescript
import { api } from '../constructs/api';
import { database } from '../constructs/database';
import { z } from 'zod';

export const getUserFromDb = api
  .get('/users/:id')
  .params(z.object({ id: z.string() }))
  .dependsOn([database])
  .handle(async ({ params, services }) => {
    // services.database is a Kysely client typed by the construct's schema
    return services.database
      .selectFrom('users')
      .where('id', '=', params.id)
      .selectAll()
      .executeTakeFirst();
  });
```

A hand-written `Service` still works through `.services()` on every builder,
for code that has not moved to a construct yet. It records no edge, so a deploy
target cannot grant it anything.

### Event Publishing

An endpoint, function or cron publishes to a topic with `.event(topic, …)`,
once its handler has succeeded:

```typescript
import { users } from '../constructs/topics';

export const createUser = router
  .post('/users')
  .body(z.object({ name: z.string(), email: z.email() }))
  .output(z.object({ id: z.string(), name: z.string(), email: z.email() }))
  .event(users, {
    type: 'user.created',
    payload: (user) => ({ userId: user.id, email: user.email }),
    when: (user) => !user.email.endsWith('@example.com'), // optional
  })
  .handle(async ({ body }) => ({ id: crypto.randomUUID(), ...body }));
```

- `type` is checked against the topic's events, and `payload` against that
  event's schema.
- `.event()` is repeatable across topics. Two calls to two topics publish to
  each, every event through its own topic's publisher.
- It also puts the topic's publisher in the handler as `services.users`, as
  `.dependsOn([users])` would, for events the handler decides on:
  `await services.users.publish([{ type: 'user.updated', payload }])`.
- A failed publish is logged, never thrown — the handler already succeeded.

The publisher reads `USERS_PUBLISHER_CONNECTION_STRING`, which only constructs
that publish to the topic are given, and picks its transport from the protocol:
`pgboss://` locally, `sns://` deployed.

### Database Context

Inject a database instance directly into the handler context using `.database()`:

```typescript
import { api } from '../constructs/api';
import type { Service } from '@geekmidas/services';
import type { EnvironmentParser } from '@geekmidas/envkit';
import { Kysely, PostgresDialect } from 'kysely';
import { z } from 'zod';

// Define a database service
const databaseService = {
  serviceName: 'database' as const,
  async register(envParser: EnvironmentParser<{}>) {
    const config = envParser.create((get) => ({
      url: get('DATABASE_URL').string()
    })).parse();

    return new Kysely<Database>({
      dialect: new PostgresDialect({
        connectionString: config.url
      })
    });
  }
} satisfies Service<'database', Kysely<Database>>;

// Use .database() to inject db into context
export const getUsers = api
  .get('/users')
  .output(z.array(userSchema))
  .database(databaseService)
  .handle(async ({ db }) => {
    // db is always defined when .database() is called (not optional)
    const users = await db
      .selectFrom('users')
      .selectAll()
      .execute();

    return users;
  });
```

**Key features:**

- **Type-safe**: `db` is only available in the context when `.database()` is called
- **Non-optional**: Unlike `services.database`, `db` is always defined (not `undefined`)
- **Automatic transaction**: When combined with `.auditor()` using `KyselyAuditStorage`, `db` is automatically the transaction

#### Database with Audit Transactions

When using both `.database()` and `.auditor()` with the same database, `db` is automatically the transaction - ensuring ACID compliance without any extra code:

```typescript
export const createUser = api
  .post('/users')
  .body(z.object({ name: z.string(), email: z.email() }))
  .output(userSchema)
  .database(databaseService)
  .auditor(auditStorageService)
  .handle(async ({ body, db }) => {
    // db is automatically the transaction when auditor uses KyselyAuditStorage
    // Both the user insert and audit records commit/rollback together
    const user = await db
      .insertInto('users')
      .values({ id: crypto.randomUUID(), ...body })
      .returningAll()
      .executeTakeFirstOrThrow();

    return user;
  });
```

**How it works:**
- Without `.auditor()`: `db` is the raw database connection
- With `.auditor()` using `KyselyAuditStorage` **with matching `databaseServiceName`**: `db` is automatically the transaction
- With `.auditor()` using a different storage or different database: `db` remains the raw database

For automatic transaction sharing, the audit storage must declare the same database service name:

```typescript
const auditStorageService = {
  serviceName: 'auditStorage' as const,
  async register(envParser: EnvironmentParser<{}>) {
    const db = await databaseService.register(envParser);
    return new KyselyAuditStorage({
      db,
      tableName: 'audit_logs',
      databaseServiceName: 'database', // Must match databaseService.serviceName
    });
  }
};
```

### Audit Logging

Add transaction-aware audit logging to track data changes. Audits run **inside** the same database transaction as your mutations, ensuring they're atomically committed or rolled back together.

#### Setting Up Audit Storage

First, create an audit storage service using `@geekmidas/audit`:

```typescript
import { KyselyAuditStorage } from '@geekmidas/audit/kysely';
import type { Service } from '@geekmidas/services';
import type { EnvironmentParser } from '@geekmidas/envkit';

const auditStorageService = {
  serviceName: 'auditStorage' as const,
  async register(envParser: EnvironmentParser<{}>) {
    const db = await databaseService.register(envParser);
    return new KyselyAuditStorage({
      db,
      tableName: 'audit_logs',
      // Set this to enable automatic transaction sharing with .database()
      databaseServiceName: databaseService.serviceName,
    });
  }
} satisfies Service<'auditStorage', KyselyAuditStorage<Database>>;
```

#### Defining Audit Action Types

Define type-safe audit actions for your application:

```typescript
import type { AuditableAction } from '@geekmidas/audit';

type AppAuditAction =
  | AuditableAction<'user.created', { userId: string; email: string }>
  | AuditableAction<'user.updated', { userId: string; changes: string[] }>
  | AuditableAction<'user.deleted', { userId: string; reason?: string }>
  | AuditableAction<'order.placed', { orderId: string; total: number }>;
```

#### Declarative Audits

Define audits declaratively on the endpoint - they're automatically recorded after successful handler execution:

```typescript
import { api } from '../constructs/api';
import { z } from 'zod';

const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email()
});

export const createUser = api
  .post('/users')
  .body(z.object({ name: z.string(), email: z.email() }))
  .output(userSchema)
  .database(databaseService)
  .auditor(auditStorageService)
  // Optional: extract actor from request context
  .actor(({ session, header }) => ({
    id: session?.userId ?? 'anonymous',
    type: session ? 'user' : 'anonymous',
    ip: header('x-forwarded-for'),
  }))
  // Declarative audits - type-safe with AppAuditAction
  .audit<AppAuditAction>([
    {
      type: 'user.created',
      payload: (response) => ({
        userId: response.id,
        email: response.email,
      }),
      // Optional: only audit when condition is true
      when: (response) => response.email !== 'system@example.com',
      // Optional: link audit to entity for querying
      entityId: (response) => response.id,
      table: 'users',
    },
  ])
  .handle(async ({ body, db }) => {
    // db is automatically the transaction when auditor uses KyselyAuditStorage
    const user = await db
      .insertInto('users')
      .values({ id: crypto.randomUUID(), ...body })
      .returningAll()
      .executeTakeFirstOrThrow();

    return user;
  });
```

**Important**: When using `KyselyAuditStorage`, the adaptor wraps handler execution in a database transaction. The `db` in the context is automatically the transaction, so you can use it directly for ACID-compliant mutations.

#### Manual Audits in Handlers

For complex scenarios, use `ctx.auditor` to record audits manually within your handler:

```typescript
export const processOrder = api
  .database(database)
  .auditor(auditStorageService)
  .post('/orders')
  // `payments` is an ExternalApi whose client has `charge()`
  .dependsOn([payments])
  .actor(({ session }) => ({ id: session.userId, type: 'user' }))
  .handle(async ({ body, db, services, auditor }) => {
    // db is automatically the transaction when auditor uses KyselyAuditStorage
    const order = await db
      .insertInto('orders')
      .values(body)
      .returningAll()
      .executeTakeFirstOrThrow();

    // Manual audit for payment (external service call)
    const payment = await services.payments.charge(order.total);
    auditor.audit('payment.processed', {
      orderId: order.id,
      amount: order.total,
      transactionId: payment.transactionId,
    });

    // Conditional audit for high-value orders
    if (order.total > 10000) {
      auditor.audit('order.high_value', {
        orderId: order.id,
        total: order.total,
        requiresReview: true,
      });
    }

    return order;
  });
```

#### Combined Declarative and Manual Audits

You can use both approaches together:

```typescript
export const updateUser = api
  .put('/users/:id')
  .params(z.object({ id: z.string() }))
  .body(z.object({ name: z.string().optional(), email: z.email().optional() }))
  .output(userSchema)
  .database(databaseService)
  .auditor(auditStorageService)
  .actor(({ session }) => ({ id: session.userId, type: 'user' }))
  // Declarative audit - always runs on success
  .audit<AppAuditAction>([
    {
      type: 'user.updated',
      payload: (response) => ({
        userId: response.id,
        changes: ['profile'],
      }),
    },
  ])
  .handle(async ({ params, body, db, auditor }) => {
    // db is automatically the transaction when auditor uses KyselyAuditStorage

    // Fetch old values for comparison
    const oldUser = await db
      .selectFrom('users')
      .where('id', '=', params.id)
      .selectAll()
      .executeTakeFirstOrThrow();

    // Update user
    const user = await db
      .updateTable('users')
      .set(body)
      .where('id', '=', params.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    // Manual audit with old/new values for detailed change tracking
    if (oldUser.email !== user.email) {
      auditor.audit('user.email_changed', {
        userId: user.id,
        oldEmail: oldUser.email,
        newEmail: user.email,
      });
    }

    return user;
  });
```

#### How Transaction Support Works

When using `KyselyAuditStorage`, the adaptor automatically:

1. **Creates an audit context** before handler execution
2. **Wraps execution in a transaction** using `withAuditableTransaction`
3. **Passes the auditor** to your handler via `ctx.auditor`
4. **Processes declarative audits** after the handler succeeds
5. **Flushes all audits** to storage inside the transaction
6. **Commits or rolls back** - if the handler throws, both data and audits are rolled back

```
┌─────────────────────────────────────────────────────────────┐
│                    Request Flow                              │
├─────────────────────────────────────────────────────────────┤
│  1. Create audit context (auditor + storage)                │
│  2. BEGIN TRANSACTION                                        │
│     ├── Execute handler (with ctx.auditor)                  │
│     ├── Handler calls auditor.audit() for manual audits     │
│     ├── Process declarative .audit() definitions            │
│     ├── Flush all audit records to storage                  │
│  3. COMMIT (or ROLLBACK if handler throws)                  │
└─────────────────────────────────────────────────────────────┘
```

This ensures:
- **Atomicity**: Audits are never written if the mutation fails
- **Consistency**: No orphaned audit records for failed operations
- **Rollback safety**: Manual audits recorded before a later error are also rolled back

#### Audit Table Migration

Create a Kysely migration for the audit table:

```typescript
// migrations/YYYYMMDDHHMMSS_create_audit_logs.ts
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('audit_logs')
    .addColumn('id', 'varchar(32)', (col) => col.primaryKey())
    .addColumn('type', 'varchar', (col) => col.notNull())
    .addColumn('operation', 'varchar', (col) => col.notNull())
    .addColumn('table', 'varchar')
    .addColumn('entity_id', 'varchar')
    .addColumn('old_values', 'jsonb')
    .addColumn('new_values', 'jsonb')
    .addColumn('payload', 'jsonb')
    .addColumn('timestamp', 'timestamp', (col) =>
      col.defaultTo(sql`now()`).notNull(),
    )
    .addColumn('actor_id', 'varchar')
    .addColumn('actor_type', 'varchar')
    .addColumn('actor_data', 'jsonb')
    .addColumn('metadata', 'jsonb')
    .execute();

  // Create indexes for common queries
  await db.schema
    .createIndex('idx_audit_logs_type')
    .on('audit_logs')
    .column('type')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_entity')
    .on('audit_logs')
    .column('entity_id')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_actor')
    .on('audit_logs')
    .column('actor_id')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_timestamp')
    .on('audit_logs')
    .column('timestamp')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('audit_logs').execute();
}
```

If using camelCase column names with Kysely's `CamelCasePlugin`:

```typescript
// migrations/YYYYMMDDHHMMSS_create_audit_logs.ts
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('auditLogs')
    .addColumn('id', 'varchar(32)', (col) => col.primaryKey())
    .addColumn('type', 'varchar', (col) => col.notNull())
    .addColumn('operation', 'varchar', (col) => col.notNull())
    .addColumn('table', 'varchar')
    .addColumn('entityId', 'varchar')
    .addColumn('oldValues', 'jsonb')
    .addColumn('newValues', 'jsonb')
    .addColumn('payload', 'jsonb')
    .addColumn('timestamp', 'timestamp', (col) =>
      col.defaultTo(sql`now()`).notNull(),
    )
    .addColumn('actorId', 'varchar')
    .addColumn('actorType', 'varchar')
    .addColumn('actorData', 'jsonb')
    .addColumn('metadata', 'jsonb')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_type')
    .on('auditLogs')
    .column('type')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_entity')
    .on('auditLogs')
    .column('entityId')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_actor')
    .on('auditLogs')
    .column('actorId')
    .execute();

  await db.schema
    .createIndex('idx_audit_logs_timestamp')
    .on('auditLogs')
    .column('timestamp')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('auditLogs').execute();
}
```

#### Querying Audit Records

The `KyselyAuditStorage` provides a `query` method:

```typescript
// In a handler or service
const audits = await auditStorage.query({
  entityId: userId,
  table: 'users',
  limit: 50,
  orderBy: 'timestamp',
  orderDirection: 'desc',
});
```

### Rate Limiting

Add rate limiting to endpoints:

```typescript
import { api } from '../constructs/api';
import { InMemoryCache } from '@geekmidas/cache/memory';
import { z } from 'zod';

export const sendMessage = api
  .post('/api/messages')
  .rateLimit({
    limit: 10,
    windowMs: 60000, // 1 minute
    cache: new InMemoryCache(),
  })
  .body(z.object({
    content: z.string()
  }))
  .handle(async ({ body }) => {
    // Rate limited to 10 requests per minute
    return { success: true };
  });
```

## Feature Tests

A feature test drives an app the way it runs deployed: a browser signs in and
calls the API, the API asks the auth server who is calling, each over its URL,
and every database is in its own transaction, rolled back after the test.
Nothing runs as a server — each URL an app's constructs answer on is served
in-process through MSW, from the real handler, for the test that made the
request. Postgres, Mailpit and MinIO are the real local ones `gkm test` starts.

Nothing is declared in test code. `gkm test` writes `.gkm/test/` into each app:

- `manifest.json` — which construct and endpoint is exported where, and the
  test stage's environment, keyed as the constructs derive their keys;
- `clients/<surface>.ts` — each surface's typed client, from the same generator
  `gkm build` uses;
- `index.ts` — a `Browser` with a client per surface (`Api` → `browser.api`)
  and per auth server (`browser.auth`, its better-auth plugins paired with
  their client plugins), and the configured `it`;
- `e2e.ts` — at the root of a project with a site, Playwright's `test` for
  `gkm test --e2e`.

A project that declares a `StaticSite` also gets `render`, for its screens, and
`sites`, for opening it in Chrome: see
[Testing a site](https://github.com/geekmidas/toolbox/blob/main/apps/docs/guide/testing.md#testing-a-site).

Map it once in the app's `package.json` — `"imports": { "#test":
"./.gkm/test/index.ts" }` — and a test is:

```typescript
import { it } from '#test';

it('shows the signed-in user their orders', async ({ browser, db, factories }) => {
  const factory = await factories.get('database');
  await factory.insert('orders', { email: 'ada@shop.test' });

  await browser.signIn('ada@shop.test');
  const { orders } = await browser.api.get('/orders');
  expect(orders).toHaveLength(1);

  const app = await db.get('database');
  expect(await app.selectFrom('orders').selectAll().execute()).toHaveLength(1);
});
```

- **`browser`** — already the global `fetch`; its cookie jar follows the
  browser's rules, so a session cookie set for the wrong domain never reaches
  the API.
- **`browser.signIn(email)`** — when the auth server has the magic-link plugin
  and the app sends mail: the link requested, read from the inbox and
  followed, as a person signs in. Returns the session the auth server reports.
- **`db.get(name)`** — the app's own databases by service name
  (`db.get('database')`), each this test's transaction, typed by its schema.
  Opened on first use by whatever reaches it first — the test, a factory, an
  endpoint — and the same one for all of them. A tenant an auth server owns is
  not among them: it is reached through the auth server, as the app reaches
  it. Nor is a reader.
- **`factories.get(name)`** — each of those databases' factory, from
  `test/factories/<construct>.ts` at the project root, on the same
  transaction: `(await factories.get('database')).insert('users', …)`.
- **`mailbox(address)`** — the mail actually sent, read from Mailpit.
- **`published(topic | queue)`** — what the test published or enqueued.
  Nothing is delivered: a subscriber or a worker is run on its own with
  **`subscriber(s).invoke({ events })`** / **`queue(q).invoke({ messages })`**,
  on the test's services and transactions.
- Each database construct — the app's and each schema tenant — gets its own
  transaction on its own connection, as deployed.
- A request that belongs to no running test is refused with
  `UnknownTestContext` rather than reaching another test's data.

## AWS Lambda Adapters

Deploy your constructs to AWS Lambda:

### API Gateway v1 Adapter

```typescript
import { AmazonApiGatewayV1Endpoint } from '@geekmidas/constructs/aws';
import { getUsers } from './endpoints';
import { envParser } from './env';

const adapter = new AmazonApiGatewayV1Endpoint(envParser, getUsers);

export const handler = adapter.handler;
```

### API Gateway v2 Adapter

```typescript
import { AmazonApiGatewayV2Endpoint } from '@geekmidas/constructs/aws';
import { getUsers } from './endpoints';
import { envParser } from './env';

const adapter = new AmazonApiGatewayV2Endpoint(envParser, getUsers);

export const handler = adapter.handler;
```

### Lambda Function Adapter

```typescript
import { AWSLambdaFunction } from '@geekmidas/constructs/aws';
import { processOrder } from './functions';
import { envParser } from './env';

const adapter = new AWSLambdaFunction(envParser, processOrder);

export const handler = adapter.handler;
```

### Lambda Cron Adapter

```typescript
import { AWSScheduledFunction } from '@geekmidas/constructs/aws';
import { dailyReport } from './crons';
import { envParser } from './env';

const adapter = new AWSScheduledFunction(envParser, dailyReport);

export const handler = adapter.handler;
```

### Lambda Subscriber Adapter

```typescript
import { AWSLambdaSubscriber } from '@geekmidas/constructs/aws';
import { userEventsSubscriber } from './subscribers';
import { envParser } from './env';

const adapter = new AWSLambdaSubscriber(envParser, userEventsSubscriber);

export const handler = adapter.handler;
```

## Hono Server Adapter

Deploy your endpoints as a Hono server:

```typescript
import { HonoEndpoint } from '@geekmidas/constructs/endpoints';
import { ServiceDiscovery } from '@geekmidas/services';
import { Hono } from 'hono';
import { envParser } from './env';
import { logger } from './logger';
import { getUsers, createUser } from './endpoints';

export function createApp(app?: Hono): Hono {
  const honoApp = app || new Hono();

  const endpoints = [getUsers, createUser];

  const serviceDiscovery = ServiceDiscovery.getInstance(logger, envParser);

  HonoEndpoint.addRoutes(endpoints, serviceDiscovery, honoApp);

  return honoApp;
}

// server.ts
import { serve } from '@hono/node-server';
import { createApp } from './app';

const app = createApp();

serve({
  fetch: app.fetch,
  port: 3000
}, () => {
  console.log('Server running on http://localhost:3000');
});
```

## OpenAPI Support

Extract OpenAPI components from endpoints:

```typescript
import { OpenApiExtractor } from '@geekmidas/constructs/endpoints';
import { getUsers, createUser } from './endpoints';

const extractor = new OpenApiExtractor();
const components = extractor.extractComponents([getUsers, createUser]);

// Use with @geekmidas/cli to generate full OpenAPI spec
```

## Environment Variable Detection

All constructs support automatic environment variable detection for build-time infrastructure provisioning. This allows deployment tools to know exactly which environment variables each construct requires.

### Using `getEnvironment()`

A handler’s async `getEnvironment()` method returns the environment variables its services read. The result is an `Environment` record keyed by variable name.

```typescript
import { api } from '../constructs/api';
import { cache } from '../constructs/cache';
import { database } from '../constructs/database';

const endpoint = api
  .get('/users')
  .dependsOn([database, cache])
  .handle(async ({ services }) => {
    // Implementation
  });

const environment = await endpoint.getEnvironment();
const databaseUrl = environment.DATABASE_URL;
// { name: 'DATABASE_URL', required: true, public: false, source: 'drawn' }
```

### How It Works

The detection works by:

1. Creating a "sniffer" `EnvironmentParser` with empty configuration
2. Calling each service's `register()` method with the sniffer
3. Tracking which environment variables are accessed via `get('VAR_NAME')`
4. Collecting and deduplicating the variable names
5. Recording whether each read is required. A required read takes precedence over optional reads of the same name.

**Important**: Environment variables are tracked when `get('VAR_NAME')` is called, **before** `.parse()` validates the values. This means detection works even when actual environment values don't exist (build time).

### Service Pattern for Detection

For environment detection to work, services should return the `ConfigParser` from `envParser.create()`:

```typescript
import type { Service } from '@geekmidas/services';
import type { EnvironmentParser } from '@geekmidas/envkit';

// ✅ Sync service - returns ConfigParser directly
const databaseService = {
  serviceName: 'database' as const,
  register(envParser: EnvironmentParser<{}>) {
    // Return the ConfigParser - this tracks env vars
    return envParser.create((get) => ({
      url: get('DATABASE_URL').string(),
      port: get('DATABASE_PORT').string().transform(Number).default('5432')
    }));
  }
} satisfies Service<'database', any>;

// ✅ Async service - check for empty env to support detection
const eventService = {
  serviceName: 'events' as const,
  register(envParser: EnvironmentParser<{}>) {
    const configParser = envParser.create((get) => ({
      connectionString: get('EVENT_CONNECTION_STRING').string()
    }));

    // Return ConfigParser for environment detection (build time)
    // @ts-ignore - accessing internal property to detect sniffer
    if (Object.keys(envParser.env || {}).length === 0) {
      return configParser;
    }

    // Return Promise for runtime
    return (async () => {
      const config = configParser.parse();
      // Initialize service with config
      return await createService(config);
    })();
  }
} satisfies Service<'events', any>;
```

### Build-Time Usage

The `@geekmidas/cli` automatically calls `getEnvironment()` during build to populate the manifest:

```json
{
  "routes": [
    {
      "path": "/users",
      "method": "GET",
      "handler": ".gkm/getUsers.handler",
      "environment": {
        "DATABASE_URL": {
          "name": "DATABASE_URL",
          "required": true,
          "public": false,
          "source": "drawn"
        }
      }
    }
  ]
}
```

This manifest can then be used by infrastructure-as-code tools (Terraform, CDK, SST, etc.) to automatically configure Lambda functions with the correct environment variables.

### Features

- **Automatic Detection**: No manual configuration needed
- **Async Service Support**: Works with both sync and async services
- **Deduplication**: Each variable listed once even if used by multiple services
- **Sorted Output**: Variables always returned in alphabetical order
- **Error Resilient**: Parse failures don't affect detection
- **Topic Support**: A topic named by `.event(topic, …)` contributes its `<ID>_PUBLISHER_CONNECTION_STRING`

### Example with Multiple Services

```typescript
import { api } from '../constructs/api';
import { cache } from '../constructs/cache';
import { database } from '../constructs/database';
import { mail } from '../constructs/email';
import { users } from '../constructs/topics';

const endpoint = api
  .post('/users')
  .dependsOn([database, cache, mail])
  .output(userSchema)
  .event(users, {
    type: 'user.created',
    payload: (user) => ({ userId: user.id, email: user.email }),
  })
  .handle(async ({ services }) => {
    // Create user
  });

// Detects the keys of every construct it names
const names = Object.keys(await endpoint.getEnvironment());
// Returns: [
//   'DATABASE_URL',
//   'MAIL_FROM',
//   'MAIL_URL',
//   'SESSIONS_URL',
//   'USERS_PUBLISHER_CONNECTION_STRING'
// ]
```

## Related Packages

- [@geekmidas/services](../services) - Service discovery and dependency injection
- [@geekmidas/events](../events) - Event publishing and subscription
- [@geekmidas/audit](../audit) - Transaction-aware audit logging
- [@geekmidas/logger](../logger) - Structured logging
- [@geekmidas/envkit](../envkit) - Environment configuration
- [@geekmidas/errors](../errors) - HTTP error classes
- [@geekmidas/client](../client) - Type-safe client for consuming endpoints
- [@geekmidas/cli](../cli) - CLI tools for building and deploying

## Optional peers

<!-- optional-peers:start -->

<!-- Generated by `node scripts/check-optional-peers.mjs --write-docs`; CI fails when it drifts. -->

Each of these entries imports an optional peer when it loads, so using it means installing that peer:

| Entry | Install |
| --- | --- |
| `@geekmidas/constructs/aws` | `@middy/core` |
| `@geekmidas/constructs/aws-websocket` | `@aws-sdk/client-apigatewaymanagementapi`, `@aws-sdk/client-dynamodb`, `electrodb` |
| `@geekmidas/constructs/database/kysely` | `kysely`, `pg` |
| `@geekmidas/constructs/encryption/kms` | `@aws-sdk/client-kms` |
| `@geekmidas/constructs/file-server` | `@geekmidas/storage` |
| `@geekmidas/constructs/hono` | `hono` |
| `@geekmidas/constructs/inbox` | `@geekmidas/emailkit`, `@geekmidas/storage` |
| `@geekmidas/constructs/object-storage` | `@geekmidas/storage` |
| `@geekmidas/constructs/testing` | `@geekmidas/testkit`, `hono`, `kysely`, `msw`, `pg` |

No other entry imports an optional peer when it loads. `@aws-sdk/client-cloudfront`, `@geekmidas/audit`, `@geekmidas/cache`, `@geekmidas/db`, `@geekmidas/rate-limit`, `@geekmidas/telescope`, `@playwright/test`, `@types/aws-lambda`, `better-auth`, `ioredis`, `ws` are loaded only when a feature that uses one runs (an `import()` inside a `try`, whose error names the package to install), or named only in types.

<!-- optional-peers:end -->

## License

MIT

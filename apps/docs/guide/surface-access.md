# Surface authentication and authorization

Declare the API's 401 and 403 responses with `.problems()`. A router's
`.session()` identifies the caller, `.access()` reads their grants, and
`.authorize()` declares what an endpoint requires. Authentication and access
checks run before the handler.

The examples below run together in a standalone project. Use a Toolbox alpha
that includes `.access()`. Install the Hono adapter's peer and the example
dependencies in a scratch directory.

```bash
mkdir surface-access-demo
cd surface-access-demo
pnpm init
pnpm add @geekmidas/constructs@alpha @geekmidas/errors@alpha hono zod
pnpm add -D tsx
```

Save the catalogues as `access-catalogue.mts`. A project's shared model package
can export the same catalogue to its API, clients, and database seeds.

```typescript
// access-catalogue.mts
export const PERMISSIONS = [
  'journals.read',
  'journals.post',
  'users.view',
  'support',
] as const;
export const ROLES = ['viewer', 'admin'] as const;
export const SCOPES = ['reports:read'] as const;
export const TENANCY_PERMISSIONS = ['tenancies.view'] as const;
```

## Require a session

Start `access-routes.mts` with the surface and its session branch. Append
the endpoint declarations in the following sections to this file.

```typescript
// access-routes.mts
import { anyOf } from '@geekmidas/constructs/endpoints';
import {
  oauth2ClientCredentials,
  RestApi,
} from '@geekmidas/constructs/rest-api';
import { ForbiddenError, UnauthorizedError } from '@geekmidas/errors';
import { z } from 'zod';
import {
  PERMISSIONS,
  ROLES,
  SCOPES,
  TENANCY_PERMISSIONS,
} from './access-catalogue.mjs';

export const api = new RestApi('AccessDemo', {
  path: '.',
  securitySchemes: {
    userSession: { type: 'http', scheme: 'bearer' },
    partnerToken: oauth2ClientCredentials({
      tokenUrl: 'https://auth.example.com/oauth/token',
      scopes: { [SCOPES[0]]: 'Read reports' },
    }),
  },
  authorizers: ['userSession', 'partnerToken'],
  defaultAuthorizer: 'userSession',
}).problems({
  fields: { message: 'message' },
  authentication: [
    { code: 'token_invalid', message: 'Send a valid access token.' },
    { code: 'token_expired', message: 'Get a new access token.' },
  ],
  authorization: {
    code: 'permission_missing',
    message: 'You do not have access to this resource.',
  },
});

type Session = {
  userId: string;
  permissions: readonly (typeof PERMISSIONS)[number][];
  roles: readonly (typeof ROLES)[number][];
  scopes: readonly (typeof SCOPES)[number][];
  approvalLimit: number;
};

// Fixture identities keep the example runnable in one process.
const sessions = new Map<string, Session>([
  [
    'Bearer ada',
    {
      userId: 'ada',
      permissions: ['journals.read'],
      roles: ['viewer'],
      scopes: [],
      approvalLimit: 100,
    },
  ],
  [
    'Bearer support',
    {
      userId: 'sam',
      permissions: ['journals.read', 'journals.post', 'support'],
      roles: ['admin'],
      scopes: ['reports:read'],
      approvalLimit: 500,
    },
  ],
]);

const signedIn = api.session(
  ({ header }) => {
    const token = header('authorization');
    if (token === 'Bearer expired') {
      throw new UnauthorizedError({ code: 'token_expired' });
    }
    return sessions.get(token ?? '');
  },
  { required: true },
);

export const me = signedIn
  .get('/me')
  .output(z.object({ userId: z.string() }))
  .handle(({ session }) => ({ userId: session.userId }));
```

A required session refuses an empty result from the callback with the first
authentication problem, here `token_invalid`. A coded
`UnauthorizedError` picks another declared 401 such as `token_expired`.
The handler receives a non-nullable `session`. Leave `required` unset for
an optional session and handle the empty result in your handler.

In a deployment, read the caller from your authenticator inside the session
callback. The fixture tokens above are for the in-process example.

## Flat permissions

Read the caller's granted names once per request on endpoints that declare
a named check. In an application that stores grants in a database, attach
`.database()` before `.session()` and read the caller's grants using the
`db` available in `.access()`.

```typescript
const permitted = signedIn.access(
  PERMISSIONS,
  ({ session }) => session.permissions,
);
const grants = z.array(z.string()).readonly();

export const journals = permitted.get('/journals')
  .authorize('journals.read')
  .output(z.object({ journals: z.array(z.string()) }))
  .handle(() => ({ journals: [] }));

export const postJournal = permitted.post('/journals')
  .authorize('journals.read', 'journals.post')
  .output(z.object({ granted: grants.optional() }))
  .handle(({ access }) => ({ granted: access?.granted }));

export const support = permitted.get('/support')
  .authorize(anyOf('users.view', 'support'))
  .output(z.object({ granted: grants.optional() }))
  .handle(({ access }) => ({ granted: access?.granted }));
```

Separate names passed to `.authorize()` are all required. `anyOf()` allows
any of the listed names. Declare `.access()` before requiring names. The
compiler checks each name against the branch's catalogue. After a successful
check, `access.granted` contains the requested names the caller holds.

Child branches inherit access settings. A new `.session()` clears the
previous access policy. Declare `.access()` again on that branch when it
needs named authorization.

## Roles and token scopes

The grant callback can also read a list of roles or scopes from the session.
The declared security scheme describes the credential the endpoint accepts.

```typescript
export const admin = signedIn
  .access(ROLES, ({ session }) => session.roles)
  .get('/admin')
  .authorize('admin')
  .output(z.object({ userId: z.string() }))
  .handle(({ session }) => ({ userId: session.userId }));

export const reports = signedIn
  .access(SCOPES, ({ session }) => session.scopes)
  .get('/reports')
  .authorizer('partnerToken')
  .authorize('reports:read')
  .output(z.object({ reports: z.array(z.string()) }))
  .handle(() => ({ reports: [] }));
```

## Resource assignments

Use the `may` form for a permission granted on a particular resource. The
endpoint derives the resource from validated input and passes it to the
application's access check. Here Ada may view the `north` tenancy only.

```typescript
const tenancyAssignments = new Map([
  ['ada', new Set(['north'])],
]);

export const tenancy = signedIn
  .access(TENANCY_PERMISSIONS, {
    may: ({ session }, name, on) =>
      name === 'tenancies.view' &&
      on?.type === 'tenancy' &&
      (tenancyAssignments.get(session.userId)?.has(on.id) ?? false),
  })
  .get('/tenancies/:tenancyId')
  .params(z.object({ tenancyId: z.string() }))
  .authorize('tenancies.view', {
    on: ({ params }) => ({ type: 'tenancy', id: params.tenancyId }),
  })
  .output(z.object({
    granted: grants.optional(),
    tenancyId: z.string().optional(),
  }))
  .handle(({ access }) => ({
    granted: access?.granted,
    tenancyId: access?.on?.id,
  }));
```

The `may` callback checks the caller, permission, and resource together.
Ada's grant on `north` covers requests for that tenancy. Missing grants go in
`details.missing`, with the resource under `details.on` when the endpoint
supplies one.

## Custom authorization rules

A callback can still return a boolean or throw a `ForbiddenError`. Apply it
to a router or an individual endpoint. A callback returning `false` gets
the surface's 403 without details. A `ForbiddenError` without a code uses
the surface's code and carries any details it supplies.

```typescript
export const settings = signedIn.get('/settings')
  .authorize(({ session }) => session.roles.includes('admin'))
  .output(z.object({ editable: z.boolean() }))
  .handle(() => ({ editable: true }));

export const approval = signedIn.post('/approvals')
  .body(z.object({ amount: z.number().positive() }))
  .authorize(({ session, body }) => {
    if (body.amount <= session.approvalLimit) return true;
    throw new ForbiddenError({ details: { limit: session.approvalLimit } });
  })
  .output(z.object({ accepted: z.boolean() }))
  .handle(() => ({ accepted: true }));

export const batchApproval = signedIn.post('/batch-approvals')
  .body(z.object({ amount: z.number().positive() }))
  .error(403, 'approval_limit_exceeded', {
    message: 'This batch exceeds your approval limit.',
    details: z.object({ limit: z.number() }),
  })
  .authorize(({ session, body }) => {
    if (body.amount <= session.approvalLimit) return true;
    throw new ForbiddenError({
      code: 'approval_limit_exceeded',
      details: { limit: session.approvalLimit },
    });
  })
  .output(z.object({ accepted: z.boolean() }))
  .handle(() => ({ accepted: true }));
```

The declared `approval_limit_exceeded` code chooses its own message and
details schema. Existing callback checks can keep using
`new ForbiddenError(message, details)`.

## Run the example

Save these requests as `access-example.mts`. The Hono adapter loads the
exported endpoints, runs the requests in process, and exposes generated OpenAPI
at `/docs`.

```typescript
// access-example.mts
import assert from 'node:assert/strict';
import { HonoEndpoint } from '@geekmidas/constructs/hono';
import { Hono } from 'hono';
import { api } from './access-routes.mjs';

const app = await HonoEndpoint.fromRoutes(
  ['./access-routes.mts'],
  api.envParser,
  new Hono(),
  api.logger,
  import.meta.dirname,
);

function request(path: string, token?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (init.body) headers.set('content-type', 'application/json');
  return app.request(path, { ...init, headers });
}

async function refusal(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') ?? '', /application\/problem\+json/);
  const problem = await response.json();
  assert.equal(problem.code, code);
  return problem;
}

await refusal(await request('/me'), 401, 'token_invalid');
await refusal(await request('/me', 'expired'), 401, 'token_expired');
assert.equal((await request('/me', 'ada')).status, 200);
assert.equal((await request('/journals', 'ada')).status, 200);
const missingPost = await refusal(
  await request('/journals', 'ada', { method: 'POST' }),
  403,
  'permission_missing',
);
assert.deepEqual(missingPost.details, { missing: ['journals.post'] });
assert.equal(
  (await request('/journals', 'support', { method: 'POST' })).status,
  200,
);
const supportResponse = await request('/support', 'support');
assert.equal(supportResponse.status, 200);
assert.deepEqual(await supportResponse.json(), { granted: ['support'] });
await refusal(await request('/admin', 'ada'), 403, 'permission_missing');
assert.equal((await request('/admin', 'support')).status, 200);
await refusal(await request('/reports', 'ada'), 403, 'permission_missing');
assert.equal((await request('/reports', 'support')).status, 200);

const northTenancy = await request('/tenancies/north', 'ada');
assert.equal(northTenancy.status, 200);
assert.deepEqual(await northTenancy.json(), {
  granted: ['tenancies.view'],
  tenancyId: 'north',
});
const denied = await refusal(await request('/tenancies/south', 'ada'), 403, 'permission_missing');
assert.deepEqual(denied.details, {
  missing: ['tenancies.view'],
  on: { type: 'tenancy', id: 'south' },
});

const settingsDenied = await refusal(await request('/settings', 'ada'), 403, 'permission_missing');
assert.equal(settingsDenied.details, undefined);
const overLimit = { method: 'POST', body: JSON.stringify({ amount: 101 }) };
const approvalDenied = await refusal(
  await request('/approvals', 'ada', overLimit),
  403,
  'permission_missing',
);
assert.deepEqual(approvalDenied.details, { limit: 100 });
await refusal(
  await request('/batch-approvals', 'ada', overLimit),
  403,
  'approval_limit_exceeded',
);

const openapi = await (await app.request('/docs')).json();
const readTenancy = openapi.paths['/tenancies/{tenancyId}'].get;
assert.deepEqual(readTenancy.security, [{ userSession: ['tenancies.view'] }]);
assert.ok(readTenancy.responses['401']);
assert.ok(readTenancy.responses['403']);
assert.deepEqual(openapi.paths['/reports'].get.security, [
  { partnerToken: ['reports:read'] },
]);
console.log('Surface access examples passed.');
```

```bash
pnpm exec tsx access-example.mts
```

The missing-session response is HTTP 401 with content type
`application/problem+json`.

```json
{
  "type": "about:blank",
  "status": 401,
  "code": "token_invalid",
  "message": "Send a valid access token."
}
```

Ada’s request for the `south` tenancy is HTTP 403 with the same content type.

```json
{
  "type": "about:blank",
  "status": 403,
  "code": "permission_missing",
  "message": "You do not have access to this resource.",
  "details": {
    "missing": ["tenancies.view"],
    "on": { "type": "tenancy", "id": "south" }
  }
}
```

## OpenAPI

The generated operation documents the session's 401 alternatives and the
authorization check's 403. Named permissions are carried in OpenAPI 3.1's
`security` alongside the endpoint's accepted scheme. The tenancy route in
the example emits this requirement.

```yaml
paths:
  /tenancies/{tenancyId}:
    get:
      security:
        - userSession: [tenancies.view]
```

Callback rules also document their 403. Named access requirements are the
ones OpenAPI can list beside the scheme. A resource selector still runs for
the current request, using the actual path parameter.

[See how the generated client selects a security scheme](/guide/openapi-typescript#authorizers-and-security-schemes).

# Edges and Environment

`.dependsOn([...])` declares an **edge** from a caller to a target. The edges
are what decide which environment variables each process gets. Nothing is
handed out because the workspace happens to resolve it: a key reaches a
process only if the process declares it, or has an edge to the construct that
provides it, or is called by a client whose identity it needs.

During discovery, each construct's `environment(reader)` reports the values
it gives to the requesting side and relation. The manifest records those
answers along with the requirements detected in handlers and frontend
config. An unowned read fails discovery with `UngivenEnvironmentVariable`.

The `Environment` record carries each variable's name, requiredness,
visibility, source, and optional provider reference. Provisioned credentials
also carry their holder. A holder identifies one side of one construct.

`environmentOf()` resolves those answers using the stage's lookup. The
lookup supplies the local address, deployed address, or stored value.
The resolver adds the framework prefix to client names after lookup.
If a required value is missing, `StageValueMissing` names the reader and
the command that can supply it.

## Naming

Every key is named after the construct it describes, using its id
(`providedKeyFor`): `Api` → `API_URL`, `AdminApp` → `ADMIN_APP_SCHEME`,
`Orders` → `ORDERS_URL`. Below, `<T>` is the target's id and `<C>` is the
caller's.

`<ID>_URL` is the public address, the one a browser or a phone opens. There is
no separate internal URL. A sibling on the same stack calls the public
address too, through the edge.

## Stage secrets

Declare a stored value with `new Secret('SigningKey')` from
`@geekmidas/constructs`, then name the secret in the handler's
`.dependsOn([signingKey])`. Set `SIGNING_KEY` on the stage with
`gkm secrets:set`. For a value the stage generates, use `RandomPassword`.

## Maps credentials

A frontend's plain Maps dependency gives the bundle its browser credential. A Next.js
or TanStack Start site can also name `maps.server` to give its server an independent
Maps API credential. The browser and server are separate holders. A static site or
mobile app has no server side to receive that edge.

## What each side of an edge gets

`caller.dependsOn([target])`:

| Target kind | The caller gets | The target gets |
| --- | --- | --- |
| `RestApi` (an auth server included) | `<T>_URL` | from a `MobileApp` caller: `<C>_SCHEME`<br>from a site caller: `<C>_URL` |
| `WebSocketApi` | `<T>_URL`; a server process also gets `<T>_PUBLISHER_CONNECTION_STRING` | same as a `RestApi` |
| `Queue`, `Topic` | its keys, and `EVENT_PUBLISHER_CONNECTION_STRING` | nothing |
| `ObjectStorage` | from a server process: its keys (`<T>_CONNECTION_STRING`), the `<F>_URL` of each file server over it (and its `<F>_CDN_DISTRIBUTION_ID` where a deploy put a CDN in front of it), and `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`<br>from a `StaticSite` or `MobileApp`: `<T>_SIGNED_ORIGIN` (and the `<F>_URL` of each file server over it) only, no connection and no credentials; through `.dependsOn([documents.server])`, the connection and the key pair too | nothing |
| `FileServer` | from a server process: its bucket's keys, as for `ObjectStorage`, and its own `<T>_URL`<br>from a `StaticSite` or `MobileApp`: `<T>_URL` and its bucket's `<B>_SIGNED_ORIGIN` only, no connection and no credentials; through `.dependsOn([assets.server])`, the bucket's keys too | nothing |
| `Inbox` | its keys (and, locally, the token Mailpit relays mail with) | nothing |
| a database, schema, reader, cache, secret, credential, external API, mail, encryption, `Telemetry` | its keys | nothing |

Some notes on the table:

- **A surface hands its caller its address, and nothing else.** `AUTH_URL`
  goes to the API. The auth server's secret, database and mailer stay with the
  auth server. A surface's `<T>_TRUSTED_ORIGINS` and `<T>_COOKIE_DOMAIN` are
  its own settings, and only its own process reads them.
- **A frontend's plain edge to a file server is to its public face.** A
  site or a mobile app that depends on `assets` gets the address its objects
  are served on, and nothing that writes to the bucket: its `assets` client
  serves (`url()`, `openUrl()`, `processedUrl()`), and a bucket method throws
  `FileServerReadOnly`. A full-stack site whose server half uploads or
  presigns asks for the bucket by name, `.dependsOn([assets.server])`. A
  backend's plain edge is to the bucket already, so it never needs `.server`.
- **A frontend's plain edge to a bucket is to where its links are signed.**
  A site or a mobile app that depends on `documents` (an `ObjectStorage`)
  gets `DOCUMENTS_SIGNED_ORIGIN`, inlined as `<PREFIX>DOCUMENTS_SIGNED_ORIGIN`
  and in `<PREFIX>GKM_IMAGE_ORIGINS`, so its pages can show the presigned
  links an API mints. Nothing that writes to the bucket comes with it: its
  `documents` client's methods throw `ObjectStorageReadOnly`. A server half
  that uploads or presigns depends on `documents.server`, which is the
  connection, the key pair and the signed origin. `.server` is not something
  a backend can depend on: its plain edge is already the full one.
- **The edge is one hop.** An app that calls the API gets `API_URL`, not the
  API's database.
- **`.auth(auth)` is an edge** to the auth server, just like `.dependsOn([auth])`.

## The caller's identity, back to the target

When a client calls a surface, the surface gets the client's own key. With
it, the surface can build links and redirects back into the client:

```ts
export const api = new RestApi('Api', { path: 'apps/api' /* … */ });
export const web = new StaticSite('Web', { path: 'apps/web' }).dependsOn([api]);
export const app = new MobileApp('App', { path: 'apps/app' }).dependsOn([api]);
```

| | `API_URL` | `APP_SCHEME` | `WEB_URL` |
| --- | --- | --- | --- |
| `api` | ✓ (its own) | ✓ | ✓ |
| `web` | ✓ (`VITE_API_URL` too) | | ✓ (its own) |
| `app` | ✓ (`EXPO_PUBLIC_API_URL` too) | ✓ (its own) | |

For example, an API that sends a phone back into the app after an OAuth
callback can read the scheme from the environment, on every stage:

```ts
const { scheme } = envParser
  .create((get) => ({ scheme: get('APP_SCHEME').string() }))
  .parse();
// → redirect to `${scheme}://auth/callback?status=ok`
```

Each key carries the caller's id, so two apps calling one API don't collide:
they arrive as `APP_SCHEME` and `ADMIN_APP_SCHEME`.

Only **clients** pass their identity back: a site (its URL) and a mobile app
(its scheme). A surface, a worker or a function that calls a surface is
something the surface answers, never somewhere it sends a user. So nothing of
theirs comes back along the edge. Their origins still reach the target, inside
its `<T>_TRUSTED_ORIGINS`.

## Origins and the cookie domain

The same inbound edges set two of the surface's own values:

- **`<T>_TRUSTED_ORIGINS`** lists the public origin of every caller with an
  address. A mobile caller is listed as its scheme (`shop://`, `shop://*`).
  Locally, the `exp://` hosts Expo Go sends from are listed too. A surface
  never lists itself.
- **`<T>_COOKIE_DOMAIN`** is the parent domain that the surface and its web
  callers share (`.example.com`), so a session set by the auth server is seen
  by the site and the APIs.

## What a bundle inlines

A site or a mobile app is a bundle. A value it reads is inlined when it is
built, under the prefix its bundler inlines:

| Variant | Prefix |
| --- | --- |
| `static`, `tanstack` (Vite) | `VITE_` |
| `next` | `NEXT_PUBLIC_` |
| `expo` | `EXPO_PUBLIC_` |

Only public values get the prefix: a surface's or a WebSocket surface's
`<T>_URL`, a file server's `<T>_URL` (`VITE_ASSETS_URL` for
`FileServer('Assets')`, on either edge), a bucket's `<T>_SIGNED_ORIGIN`,
`GKM_IMAGE_ORIGINS`, the local mail inbox's address, and the
site's own `<C>_URL` (with `<C>_DOMAIN` and `<C>_PROTECTED_SUBDOMAINS` for a
site on every subdomain). A connection string (a bucket's
`<T>_CONNECTION_STRING` included, even through `.server`) or a
secret is never prefixed into a bundle, even when the site has an edge to it.
A site's server half (Next, TanStack Start) reads the unprefixed keys at
runtime, as a backend does.

A bundle never gets a `Telemetry` node's keys. The exporter belongs to the
server.

### The stage, under the prefix

A bundle also gets the stage it is built for under its prefix:
`NEXT_PUBLIC_STAGE`, `VITE_STAGE` or `EXPO_PUBLIC_STAGE`. It is the build-time
counterpart of the `STAGE` every process is handed. Client code gates
production-only integrations (analytics, error reporting) on it:

```ts
const isProd = process.env.NEXT_PUBLIC_STAGE === 'production';
```

Every command sets it: a compose image build, an EAS build, the AWS target,
and `gkm dev` and `gkm test` (where it is the local or test stage). So a gate
behaves the same locally as when it is deployed.

- **It is inlined.** The value is fixed when the image is built. An image
  promoted from one stage to another keeps the stage it was built for.
- **A stage secret of the same name wins.** If a stage already sets
  `NEXT_PUBLIC_STAGE` with `gkm secrets:set` (to `prod` on a stage named
  `production`, say), that value is still the one inlined.

## Beyond the edges

Every process also gets:

- **the stage's own keys**: every key set with `gkm secrets:set` that no
  construct provides (`STRIPE_KEY`, read with `get('STRIPE_KEY')`), except
  the ones gkm keeps for the stack itself (a container's login, the server's
  address);
- **`GKM_EDGE_TOKEN`**, which a call to a sibling through the edge carries;
- `PORT`, `STAGE` and `NODE_ENV`. A bundle gets its stage at build time
  instead, as [`<prefix>STAGE`](#the-stage-under-the-prefix).

A **Worker**'s process gets the edges of everything built from it: each cron,
queue consumer and subscriber. It also gets `EVENT_PUBLISHER_CONNECTION_STRING`,
the broker its crons schedule through. Under `gkm dev`, an API's process also
runs the workers whose code it holds, so it gets their keys as well. On a
stack, each worker runs in a container of its own with its own env file.

`gkm test` is the one command that hands every key the stage resolves to its
one process. A `featureTest` runs the API's handler, the queue consumer and
the subscribers in the same process. `gkm dev` is where a missing edge shows
up.

## Checking a stage before a release

`gkm compose --dry-run` writes every env file for the stage and starts
nothing:

```bash
gkm compose --stage production --dry-run
cat .gkm/compose/production/api.env
```

The file holds exactly the keys the API will get on that stage. These are
the same keys `gkm dev` hands it locally.

::: info The SST target
On AWS, each Lambda is linked only to what its own endpoint, cron or consumer
depends on (`resolveEdges`). The surface's trusted origins come from the same
inbound edges. The caller's identity (`APP_SCHEME`, `WEB_URL`) is not linked
to a surface's Lambdas yet.
:::

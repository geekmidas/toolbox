# @geekmidas/emailkit

## 10.0.0-alpha.228

## 10.0.0-alpha.227

## 10.0.0-alpha.226

## 10.0.0-alpha.225

## 10.0.0-alpha.224

## 10.0.0-alpha.223

## 10.0.0-alpha.222

## 10.0.0-alpha.221

## 10.0.0-alpha.220

## 10.0.0-alpha.219

## 10.0.0-alpha.218

## 10.0.0-alpha.217

## 10.0.0-alpha.216

## 10.0.0-alpha.215

## 10.0.0-alpha.214

## 10.0.0-alpha.213

## 10.0.0-alpha.212

## 10.0.0-alpha.211

### Minor Changes

- [#596](https://github.com/geekmidas/toolbox/pull/596) [`bde1138`](https://github.com/geekmidas/toolbox/commit/bde1138735c29d571447d7dddcd6b41549c8c320) Thanks [@geekmidas](https://github.com/geekmidas)! - A production server bundle carries only what it runs

  `gkm build --production` bundled each server, worker and processor into one
  file, and that file carried about a fifth more than the process ever ran.
  Constructs load their optional peers with `import()` — `@geekmidas/emailkit`
  for an `Email` — and in a single file esbuild wraps what a dynamic import
  reaches in lazy initialisers, which keeps modules it would otherwise drop.
  emailkit's one `render` from React Email's barrel brought every component with
  it, Prism and Tailwind included. react-dom's development server build came too,
  since nothing told esbuild the bundle was for production.
  - **Split bundles.** Each bundle is its entry plus a directory of chunks beside
    it, named after the bundle: `server.mjs` and `server.chunks/`,
    `worker-jobs.mjs` and `worker-jobs.chunks/`. What a construct loads when it
    runs is a chunk of its own, tree-shaken like everything else. The generated
    Dockerfiles copy the chunks with the entry; a stale build's chunks are
    cleared first.
  - **A bundle is production, built and run.** `process.env.NODE_ENV` is
    defined as `"production"`, so esbuild drops the development branches. A
    define only replaces the expression where it is written, so the bundle also
    sets `NODE_ENV=production` before anything else runs: `process.env[key]`,
    a destructured `NODE_ENV` and envkit's `get('NODE_ENV')` agree with it.
    Every deploy already sets it; a bundle started with another value warns
    (`ProductionBundle`) and runs as production. `NODE_ENV` is how the code
    runs, not where — a deployed `dev` stage is still a production build, and
    its stage is `STAGE`.
  - **emailkit renders with `@react-email/render`** and peers on it instead of
    `@react-email/components`, which it never used beyond `render`. Templates
    still import components from wherever they like. Install the new peer beside
    the components: `pnpm add @react-email/render`. `gkm init` adds it.

  kitchen-sink's API server goes from 6.9 MB to 5.5 MB.

## 10.0.0-alpha.210

## 10.0.0-alpha.209

## 10.0.0-alpha.208

## 10.0.0-alpha.207

## 10.0.0-alpha.206

## 10.0.0-alpha.205

## 10.0.0-alpha.204

## 10.0.0-alpha.203

### Minor Changes

- [#589](https://github.com/geekmidas/toolbox/pull/589) [`4176b8f`](https://github.com/geekmidas/toolbox/commit/4176b8fdc7dfff8b83a34df216aeeea8fcd24f5f) Thanks [@geekmidas](https://github.com/geekmidas)! - Node.js 26 is the minimum. `engines` says `>=26`, CI and `.nvmrc` run 26.13.1, `gkm init` scaffolds `@types/node` 26 and generated CI workflows set up Node 26. SST Lambdas default to the `nodejs26.x` runtime.

  OpenTelemetry moves to SDK 3 (`@opentelemetry/api` 1.10, stable packages 3.1, experimental 0.301). `@opentelemetry/sdk-trace` replaces `@opentelemetry/sdk-trace-base` and `@opentelemetry/sdk-trace-node` in `@geekmidas/telescope`'s optional peers and in the packages a Telemetry construct needs installed — swap them in your app. `@geekmidas/logger` emits through the logs API in `@opentelemetry/api`, which absorbed `@opentelemetry/api-logs`.

  Security: `@hono/node-server` 2.1 (path-based access-control bypasses fixed in 1.19.10–2.1.6), `better-auth` 1.7.29, `hono` 4.13.23, `zod` 4.6.7, `nodemailer` 10.6, `node-forge` 1.4.4 and `qs` 6.17 — each past a published advisory against the version it replaces.

## 10.0.0-alpha.202

## 10.0.0-alpha.201

## 10.0.0-alpha.200

## 10.0.0-alpha.199

## 10.0.0-alpha.198

## 10.0.0-alpha.197

## 10.0.0-alpha.196

## 10.0.0-alpha.195

## 10.0.0-alpha.194

## 10.0.0-alpha.193

## 10.0.0-alpha.192

## 10.0.0-alpha.191

## 10.0.0-alpha.190

## 10.0.0-alpha.189

## 10.0.0-alpha.188

## 10.0.0-alpha.187

## 10.0.0-alpha.186

## 10.0.0-alpha.185

## 10.0.0-alpha.184

## 10.0.0-alpha.183

## 10.0.0-alpha.182

## 10.0.0-alpha.181

## 10.0.0-alpha.180

## 10.0.0-alpha.179

## 10.0.0-alpha.178

## 10.0.0-alpha.177

## 10.0.0-alpha.176

## 10.0.0-alpha.175

## 10.0.0-alpha.174

## 10.0.0-alpha.173

## 10.0.0-alpha.172

## 10.0.0-alpha.171

## 10.0.0-alpha.170

## 10.0.0-alpha.169

## 10.0.0-alpha.168

## 10.0.0-alpha.167

## 10.0.0-alpha.166

## 10.0.0-alpha.165

## 10.0.0-alpha.164

## 10.0.0-alpha.163

## 10.0.0-alpha.162

## 10.0.0-alpha.161

## 10.0.0-alpha.160

## 10.0.0-alpha.159

## 10.0.0-alpha.158

## 10.0.0-alpha.157

## 10.0.0-alpha.156

## 10.0.0-alpha.155

## 10.0.0-alpha.154

## 10.0.0-alpha.153

## 10.0.0-alpha.152

## 10.0.0-alpha.151

## 10.0.0-alpha.150

## 10.0.0-alpha.149

## 10.0.0-alpha.148

## 10.0.0-alpha.147

## 10.0.0-alpha.146

## 10.0.0-alpha.145

## 10.0.0-alpha.144

## 10.0.0-alpha.143

## 10.0.0-alpha.142

### Minor Changes

- [#348](https://github.com/geekmidas/toolbox/pull/348) [`d0ea869`](https://github.com/geekmidas/toolbox/commit/d0ea8696743eab05747315ba622eec4e2754ad5b) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: An inbox no longer answers its own replies, and it deploys through SST

  **Reply loops.** Without this, a handler that replies to mail can end up answering its own replies, through a forged `From:` or someone's out-of-office. It now follows RFC 3834:
  - Mail sent while an inbox handler runs is marked `Auto-Submitted: auto-replied`.
  - Mail that arrives with `Auto-Submitted` set to anything but `no` is dropped before the handler sees it.
  - `worker.inbox(inbox).automated()` hands that mail to the handler instead.

  emailkit exports `autoReplying`, `isAutoSubmitted` and `AUTO_SUBMITTED_HEADER`. testkit's `Email` now has `headers`.

  **SST.** An app with an inbox deploys through `gkm deploy --target sst`:
  - The `ses` provider creates the bucket, topic, rule and DNS records, as on compose.
  - `gkm deploy` hands `sst deploy` the inbox's values from the stage's secrets.
  - `fromManifest` references the provider's topic instead of creating one, and subscribes the inbox's Lambda to it.
  - ✨ envkit resolves the new `gkm:aws:Inbox` link to `<ID>_URL` and `<ID>_DOMAIN`.

## 10.0.0-alpha.141

## 10.0.0-alpha.140

### Minor Changes

- [#346](https://github.com/geekmidas/toolbox/pull/346) [`a452053`](https://github.com/geekmidas/toolbox/commit/a452053e6e9dcc7eab62639a55f1aa3ca2215088) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Receive email: an `Inbox` construct, handled in a worker

  `new Inbox('Requests', { addresses: ['requests'], subdomains: true })` receives
  mail at `requests@<tenant>.<stage domain>` (and `requests+<tag>@`), and
  `worker.inbox(inbox).handle(({ messages }) => …)` is handed each message,
  parsed, with its envelope recipient taken apart (`subdomain`, `tag`) and the
  provider's verdicts. Routing is by the envelope, never `From:`/`To:`.
  - One receiver for every local path: Mailpit's webhook calls the worker's
    `/__gkm/inbox` route under `gkm dev` and a local compose stack, and
    `mailbox.receive({ to, from, … })` / `mailbox.receive({ to, raw })` in a
    feature test. The handler reads the raw message back from Mailpit.
  - `deploy.inbox.<stage> = { provider: 'ses' }`: the deploy creates each inbox's
    own bucket and SNS topic, the domain's SES identity (DKIM) and MX records
    through the stage's DNS, and a receipt rule in the region's active rule
    set; SNS pushes to the worker over HTTPS. A removed inbox's rule is deleted.
  - `@geekmidas/emailkit/inbound`: `parseEmail`, `composeEmail`, `deliverRaw`
    (postal-mime). The testkit mailbox now parses with it, so attachments
    survive (#315).
  - The stage DNS step writes MX records on Route53, GoDaddy and Hostinger.
    Hostinger updates now replace a record set instead of appending to it, and
    GoDaddy accepts a `*` record at a zone's root.

## 10.0.0-alpha.139

## 10.0.0-alpha.138

## 10.0.0-alpha.137

## 10.0.0-alpha.136

## 10.0.0-alpha.135

## 10.0.0-alpha.134

## 10.0.0-alpha.133

## 10.0.0-alpha.132

## 10.0.0-alpha.131

## 10.0.0-alpha.130

## 10.0.0-alpha.129

## 10.0.0-alpha.128

## 10.0.0-alpha.127

## 10.0.0-alpha.126

## 10.0.0-alpha.125

## 10.0.0-alpha.124

## 10.0.0-alpha.123

## 10.0.0-alpha.122

## 10.0.0-alpha.121

## 10.0.0-alpha.120

## 10.0.0-alpha.119

## 10.0.0-alpha.118

## 10.0.0-alpha.117

## 10.0.0-alpha.116

## 10.0.0-alpha.115

## 10.0.0-alpha.114

## 10.0.0-alpha.113

## 10.0.0-alpha.112

## 10.0.0-alpha.111

## 10.0.0-alpha.110

## 10.0.0-alpha.109

## 10.0.0-alpha.108

## 10.0.0-alpha.107

## 10.0.0-alpha.106

## 10.0.0-alpha.105

## 10.0.0-alpha.104

## 10.0.0-alpha.103

## 10.0.0-alpha.102

## 10.0.0-alpha.101

## 10.0.0-alpha.100

## 10.0.0-alpha.99

## 10.0.0-alpha.98

## 10.0.0-alpha.97

## 10.0.0-alpha.96

## 10.0.0-alpha.95

## 10.0.0-alpha.94

## 10.0.0-alpha.93

## 10.0.0-alpha.92

## 10.0.0-alpha.91

## 10.0.0-alpha.90

## 10.0.0-alpha.89

## 10.0.0-alpha.88

## 10.0.0-alpha.87

## 10.0.0-alpha.86

## 10.0.0-alpha.85

## 10.0.0-alpha.84

## 10.0.0-alpha.83

## 10.0.0-alpha.82

## 10.0.0-alpha.81

## 10.0.0-alpha.80

### Minor Changes

- [#208](https://github.com/geekmidas/toolbox/pull/208) [`f3638fb`](https://github.com/geekmidas/toolbox/commit/f3638fb116f7aeebbbb29c8f06deaa7813cc760e) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: One trace from a request through a queue to the worker: every events driver
  (pg-boss, SNS, SQS, RabbitMQ, basic) wraps each publish in a PRODUCER span and
  carries its W3C trace context in the message — SQS/SNS message attributes,
  RabbitMQ headers, or pg-boss job data under the reserved key `__gkmTrace`,
  which is removed before a handler sees the payload. Consumers run each job in a
  CONSUMER span that continues it (a message without context starts a new
  trace), Lambda queue and subscriber adaptors do the same from their records,
  and each cron run is a root trace of its own. The constructs record their own
  spans: a span per database query (`select orders`, with `db.system`, `db.name`,
  `db.operation`, never parameter values), `cache.get`/`set`/`delete` with
  hit/miss on the Redis and Postgres drivers, `storage.presign`/`put`/`delete`,
  `email.send`, and a span per `ExternalApi` client call. Everything goes through
  the global `@opentelemetry/api` and is a no-op without a registered provider.

## 10.0.0-alpha.79

## 10.0.0-alpha.78

## 10.0.0-alpha.77

## 10.0.0-alpha.76

## 10.0.0-alpha.75

## 10.0.0-alpha.74

## 10.0.0-alpha.73

## 10.0.0-alpha.72

## 10.0.0-alpha.71

## 10.0.0-alpha.70

## 10.0.0-alpha.69

## 10.0.0-alpha.68

## 10.0.0-alpha.67

## 10.0.0-alpha.66

## 10.0.0-alpha.65

## 10.0.0-alpha.64

## 10.0.0-alpha.63

## 10.0.0-alpha.62

## 10.0.0-alpha.61

## 10.0.0-alpha.60

## 10.0.0-alpha.59

## 10.0.0-alpha.58

## 10.0.0-alpha.57

## 10.0.0-alpha.56

## 10.0.0-alpha.55

## 10.0.0-alpha.54

## 10.0.0-alpha.53

## 10.0.0-alpha.52

## 10.0.0-alpha.51

## 10.0.0-alpha.50

## 10.0.0-alpha.49

## 10.0.0-alpha.48

## 10.0.0-alpha.47

## 10.0.0-alpha.46

## 10.0.0-alpha.45

## 10.0.0-alpha.44

## 10.0.0-alpha.43

## 10.0.0-alpha.42

## 10.0.0-alpha.41

## 10.0.0-alpha.40

## 10.0.0-alpha.39

## 10.0.0-alpha.38

## 10.0.0-alpha.37

## 10.0.0-alpha.36

## 10.0.0-alpha.35

## 10.0.0-alpha.34

## 10.0.0-alpha.33

## 10.0.0-alpha.32

## 10.0.0-alpha.31

## 10.0.0-alpha.30

## 10.0.0-alpha.29

## 10.0.0-alpha.28

## 10.0.0-alpha.27

## 10.0.0-alpha.26

## 10.0.0-alpha.25

## 10.0.0-alpha.24

## 10.0.0-alpha.23

## 10.0.0-alpha.22

## 10.0.0-alpha.21

## 10.0.0-alpha.20

## 10.0.0-alpha.19

## 10.0.0-alpha.18

## 10.0.0-alpha.17

## 10.0.0-alpha.16

## 10.0.0-alpha.15

## 10.0.0-alpha.14

## 10.0.0-alpha.13

## 10.0.0-alpha.12

## 10.0.0-alpha.11

## 10.0.0-alpha.10

## 10.0.0-alpha.9

## 10.0.0-alpha.8

## 10.0.0-alpha.7

## 10.0.0-alpha.6

## 10.0.0-alpha.5

## 10.0.0-alpha.4

## 10.0.0-alpha.3

## 10.0.0-alpha.2

## 10.0.0-alpha.1

## 10.0.0-alpha.0

### Major Changes

- [#23](https://github.com/geekmidas/toolbox/pull/23) [`25f346f`](https://github.com/geekmidas/toolbox/commit/25f346fb240b2a51996f6f67bbbe39baff32569d) Thanks [@geekmidas](https://github.com/geekmidas)! - v10: the manifest is the single source of truth

  `gkm.config.ts` used to restate what the constructs already declared — the
  apps, their paths, their routes, the containers they wanted, the origins they
  trusted. Every one of those was a second place to be wrong. In v10 the config
  carries a name, where to find the constructs, the services and the deploy
  target; everything else is read from the manifest.

  **The surface is the factory.** `e` is gone. An endpoint is built from the
  surface that will serve it — `api.post('/users').handle(...)` — so the logger,
  the env parser and the authorizers come from the `RestApi` rather than being
  threaded in per endpoint. `Endpoint` carries the surface it belongs to, and
  that is how the build knows which process an endpoint runs in.

  **Apps come from the manifest.** `apps` is no longer a config block. A
  declaration carries an `AppSpec` (`path`, and a `code` glob when the surface is
  built from files), and the CLI derives the workspace from that. A `RestApi`
  that declares its own routes — an auth server mounting a wildcard, where no
  glob has anything to find — now has its entry generated from the declaration
  itself.

  **Every surface gets its own deployment.** An api, an auth server and a studio
  are three containers, not one with three route prefixes. Sharing is something a
  declaration asks for, never a default. Which site holds the base domain is
  declared, and a construct is named by the same rule on every provider.

  **Derived rather than configured:** CORS origins from the auth construct's
  trusted origins, Studio from the declared database, containers from what the
  manifest says exists. Telescope's tables moved into a schema and dropped their
  prefix.

  **Fixed in the same release:** all four auth middlewares found a cookie by
  searching the `Cookie` header for `name=`, so `evil_auth_token=…;
auth_token=…` yielded the attacker's value; `@geekmidas/client` and
  `@geekmidas/ui` published exports that resolved to nothing; the MinIO image
  moved off Docker Hub and an unpinned `latest` took the dev stack with it.

  Upgrading is not mechanical. The config shrinks, `e` disappears, and anything
  that assumed one container per workspace now gets one per surface.

## 9.0.2

### Patch Changes

- [#12](https://github.com/geekmidas/toolbox/pull/12) [`d53863a`](https://github.com/geekmidas/toolbox/commit/d53863a84db2e4ab5420e08f79128b637043fc42) Thanks [@geekmidas](https://github.com/geekmidas)! - Align every published package on a single version and keep them in step.

  All packages now share one version, enforced by a changesets `fixed` group. The
  baseline is 9.0.1 — @geekmidas/client's published version — so nothing moves
  backwards; this release takes the whole set to 9.0.2 together.

  Independent versions made "which version of the docs applies to me"
  unanswerable: a reader on constructs@7 and cli@2 was on no version at all. One
  number per release makes versioned documentation possible, and lets 9 freeze as
  the current paradigm while the constructs rework is developed against it.

  Every release now publishes every package, and a major anywhere is a major
  everywhere. Peer ranges get simpler in return.

## 1.0.2

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.

## 1.0.1

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

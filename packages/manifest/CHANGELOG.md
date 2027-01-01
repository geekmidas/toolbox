# @geekmidas/manifest

## 10.0.0-alpha.228

## 10.0.0-alpha.227

### Minor Changes

- [#689](https://github.com/geekmidas/toolbox/pull/689) [`8a76e7d`](https://github.com/geekmidas/toolbox/commit/8a76e7dfce1bf397550f0d036d36d8ab472998c2) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Custom constructs and providers from a package.
  - ✨ `defineConstruct` adds a kind of construct (`@acme/newsletter`). `defineProvider` and `defineCloud`, from `@geekmidas/cli/extend`, add what creates it and how gkm signs in. `gkm login --provider <cloud>` works for a package's cloud.
  - A construct chooses its own provider with `provider`: a value, or a function of `{ stage, env }`. Two constructs of one kind can be on different providers on the same stage.
  - `deploy()` takes `providers`, which win over the constructs' own, and clouds' credentials by name.
  - `isConstruct` is the one check for a construct, by a registered symbol and its shape. A construct written by hand needs `markConstruct`; without it, discovery fails with `ConstructIncomplete`.
  - `deploy.<kind>.<stage>` is deprecated. It is the default for a construct that names no provider.

## 10.0.0-alpha.226

## 10.0.0-alpha.225

## 10.0.0-alpha.224

### Minor Changes

- [#677](https://github.com/geekmidas/toolbox/pull/677) [`710cc7c`](https://github.com/geekmidas/toolbox/commit/710cc7ce62283ff80b76b0603b78a308505d49c6) Thanks [@geekmidas](https://github.com/geekmidas)! - A phone is handed its Maps keys and its Android certificate, and wires its own map library

  **No native config.** `@geekmidas/constructs/maps/expo` no longer exports
  a config plugin: writing `ios.config.googleMapsApiKey` set off Expo's own
  iOS Maps step, which adds a `react-native-google-maps` pod that
  `react-native-maps` no longer ships, so `pod install` failed. gkm now hands
  over keys and what Google checks them against, and the app hands them to
  its own library's plugin:

  ```ts
  // apps/app/app.config.ts
  import { mobileMapsKeys } from '@geekmidas/constructs/maps/expo';

  const keys = mobileMapsKeys();
  plugins: [
    ['react-native-maps', {
      iosGoogleMapsApiKey: process.env[keys.ios],
      androidGoogleMapsApiKey: process.env[keys.android],
    }],
  ],
  ```

  `gkm eas:sync` no longer refuses an app whose config does not name the
  plugin (`MapsKeysNotInNativeConfig` is gone).

  **The Android certificate.** A web service an app calls over HTTP with an
  Android-restricted key needs `X-Android-Package` and `X-Android-Cert`, and
  an app cannot read its own signature. A mobile app built for Android is now
  also handed `MAPS_ANDROID_CERT` (`EXPO_PUBLIC_MAPS_ANDROID_CERT`): the
  first certificate the stage's `deploy.maps.<stage>.android.sha1` names, as
  uppercase hex without colons. It is never stored — the config already
  declares it — and is read by `mapsAndroidCert` wherever a mobile app is
  handed its environment (`gkm dev`, `gkm exec`, `gkm compose`,
  `gkm eas:sync`). It is required: on a stage whose `deploy.maps.<stage>`
  names a provider, an Android app holding a key where `android.sha1` names
  none stops with `MapsAndroidCertMissing`. A stage whose keys are set by
  hand declares no certificate, and hands none. Only an Android app is handed
  one; a site, a server and an iOS app never are.

  Only one certificate is handed over. A build signed with another the key
  allows still sends the first one, which Google accepts: it checks the
  header against the key's allowed list, not the app's signature.

## 10.0.0-alpha.223

## 10.0.0-alpha.222

## 10.0.0-alpha.221

### Patch Changes

- [#663](https://github.com/geekmidas/toolbox/pull/663) [`c8ce334`](https://github.com/geekmidas/toolbox/commit/c8ce334a3653d232bb3c8632fddcf87bf52385b4) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare API error documentation on a site with `.documentsErrorsOf(api, { path })`. Error responses and OpenAPI use the site’s planned URL for the current stage without adding an app dependency. Migrate the alpha object form of `typeBase` to the site's declaration; string prefixes for external documentation still work.

## 10.0.0-alpha.220

## 10.0.0-alpha.219

## 10.0.0-alpha.218

### Patch Changes

- [`716dfba`](https://github.com/geekmidas/toolbox/commit/716dfba959083eb27a6417e37f7bbfdc4d03c7c3) Thanks [@geekmidas](https://github.com/geekmidas)! - Use a declared site's public URL as the problem type base for REST APIs and Better Auth. Export the stage's OpenAPI JSON with `gkm openapi --stage <stage>`.

## 10.0.0-alpha.217

## 10.0.0-alpha.216

## 10.0.0-alpha.215

## 10.0.0-alpha.214

### Patch Changes

- [#611](https://github.com/geekmidas/toolbox/pull/611) [`5909738`](https://github.com/geekmidas/toolbox/commit/5909738c5a13efe69f6a052bf5be91c724e502b5) Thanks [@geekmidas](https://github.com/geekmidas)! - Return environment read metadata as an `Environment` record from handler
  `getEnvironment()` and CLI app sniffing. Generated handler metadata uses the same
  record. Check each entry's `required` field to identify optional reads. The
  `markOptional` and `--mark-optional` options were removed.

  For handwritten SST configuration, use an `Environment` record when a read is optional. An array of names represents required reads.

  Custom implementations of the structural `Construct` interface now implement `environment(reader)`. Return the environment values the requesting side receives, or an empty record when it receives none.

## 10.0.0-alpha.213

## 10.0.0-alpha.212

## 10.0.0-alpha.211

## 10.0.0-alpha.210

## 10.0.0-alpha.209

## 10.0.0-alpha.208

## 10.0.0-alpha.207

## 10.0.0-alpha.206

## 10.0.0-alpha.205

### Minor Changes

- [#593](https://github.com/geekmidas/toolbox/pull/593) [`dca6c94`](https://github.com/geekmidas/toolbox/commit/dca6c942f9dad490fbc54fe6a789353acc3cb107) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `FileServerClient.purge(...paths)` clears a file server's CDN cache (#588)

  A file server's client can now tell the CDN in front of it to forget paths, typed to the open patterns as `url()` is (a trailing `/*` is a prefix):

  ```ts
  await services.uploads.delete("brand/logo.png");
  await services.uploads.purge("brand/logo.png", "brand/dark/*");
  ```

  - On a stage the `s3` provider serves through CloudFront, it is one `CreateInvalidation` of exactly those paths on the file server's own distribution, with a caller reference unique to the call.
  - 🐛 Without a CDN (`cdn: false`, `gkm dev`, `gkm test`, MinIO) it resolves and does nothing: there is no cache to clear, and a test needs no fake for it.
  - A path no open pattern admits is refused with `NotOpen`.

  The deploy provides everything it needs, and nothing is set by hand. The `s3` provider writes each distribution's id into the stage's secrets as `<FILESERVER>_CDN_DISTRIBUTION_ID` (`providedKeyFor(id, 'file-server', 'cdnDistributionId')`), which every process with an edge to the bucket is handed beside the bucket's connection, and grants the bucket's IAM user `cloudfront:CreateInvalidation` on exactly its file servers' distributions. A stage that switches to `cdn: false` has the key removed.

  `purge()` loads `@aws-sdk/client-cloudfront`, a new optional peer of `@geekmidas/constructs`, only when there is a CDN to clear: an app that purges on an `s3` stage installs it.

## 10.0.0-alpha.204

## 10.0.0-alpha.203

## 10.0.0-alpha.202

### Minor Changes

- [#587](https://github.com/geekmidas/toolbox/pull/587) [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d) Thanks [@geekmidas](https://github.com/geekmidas)! - A `Webhooks` construct stores who receives a service's events

  `api.webhooks('BillingHooks', { topic, events, database, encryption })` is a
  construct owned by the API it was built from. It keeps subscriptions in a
  tenant of the app's database — tables written by `gkm migration BillingHooks`
  as a committed migration — with each signing secret encrypted by the given
  `Encryption` key.

  `.dependsOn([billingHooks])` gives a handler `services.billingHooks`:
  `subscribe` (the secret is returned once), `list`, `get`, `disable`, `enable`,
  `remove` and `rotateSecret`, whose old secret keeps signing for a day. The
  runnable also gets edges to the tenant and the key, so a deploy grants exactly
  those: a construct can now list what it `reaches`, and `.dependsOn()` follows
  it.

  A subscription's URL has to be public HTTPS on a deployed stage —
  `WebhookUrlNotDeliverable` otherwise. The manifest has a `webhooks` kind, which
  provisions nothing of its own.

  The old `api.webhooks(topic, …)`, which only documented events, is removed:
  the owning API's OpenAPI document lists the construct's events instead.

## 10.0.0-alpha.201

## 10.0.0-alpha.200

## 10.0.0-alpha.199

### Minor Changes

- [#565](https://github.com/geekmidas/toolbox/pull/565) [`17018c9`](https://github.com/geekmidas/toolbox/commit/17018c9cedbd3d7da1e905f329609df442ff43e3) Thanks [@geekmidas](https://github.com/geekmidas)! - `Maps`: a key per caller, locked to it, under the role's name
  - **Each caller holds a key of its own.** Two sites that call Maps get two browser keys, two apps two Android keys, each server process its own. The code is unchanged — every caller still reads `MAPS_API_KEY`, `MAPS_BROWSER_KEY`, `MAPS_ANDROID_KEY`, `MAPS_IOS_KEY` — and on a deployed stage the value is its own: the stage keeps each as `<name>_<CALLER>` (`MAPS_BROWSER_KEY_WEB`, `mapsKeyOf` in `@geekmidas/manifest`) and hands each process only its own, under the role's name. A leaked key works for no other app; each is rotated alone and shows its own use in Cloud Console (`Maps/Web browser production`). The local stage, and a deployed one with no provider, keep one key per role set by hand, read by every caller.
  - 🐛 **Every key is locked to its holder.** A browser key to its site's host; an iOS key to its app's bundle id; an Android key to its app's package and signing certificates — each EAS keystore's, read from EAS with `EXPO_TOKEN`, and `deploy.maps.<stage>.android.sha1` for Play's app-signing certificate. A key with no certificate, or a stage that ships through Google Play naming none of Play's, stops the deploy with `MapsAndroidKeyUnsigned`. A server key is locked to the compose stage's `GKM_SERVER_IPV4`/`GKM_SERVER_IPV6`; on a stage with no fixed address it is restricted to its APIs, and the deploy says so.
  - 🔥 **Keys nothing holds are retired.** A caller that drops its edge, and the per-kind keys the previous version made, keep their key until the stage has run without it; the next deploy deletes it from Google, the state and the stage's secrets (`--retire-old-keys` at once).
  - 🔥 `mapsCallers` and `mapsKeysFor` are removed from `@geekmidas/manifest`; `mapsKeyOf`, `mapsRoleOf` and `isMapsCallerKey` take their place. A provider's `writeSecrets` removes a key given `null`, and `ProvisionState` gains `records()` and `forget()`.

## 10.0.0-alpha.198

## 10.0.0-alpha.197

## 10.0.0-alpha.196

### Minor Changes

- [#559](https://github.com/geekmidas/toolbox/pull/559) [`dfbdd8d`](https://github.com/geekmidas/toolbox/commit/dfbdd8d844e0bb302ee7a7d5ea5744d7dc057bfb) Thanks [@geekmidas](https://github.com/geekmidas)! - `Maps`: a construct whose keys are restricted by what calls it, made by the deploy in a Google Cloud project
  - ✨ **`new Maps('Maps', { apis: ['maps', 'places'] })`** from `@geekmidas/constructs/maps`. `apis` is what the app calls — `maps`, `static-maps`, `places`, `geocoding`, `routes` — and every key is restricted to them.
  - **A key per kind of caller, read off the graph.** A server process that depends on it holds `MAPS_API_KEY` (`services.maps.apiKey`); a site `MAPS_BROWSER_KEY`, inlined under its bundle prefix; a mobile app `MAPS_ANDROID_KEY` and `MAPS_IOS_KEY`. Each caller is handed only its own (`mapsRolesFor`, `mapsCallers` in `@geekmidas/manifest`).
  - **`deploy.maps.<stage> = { provider: 'google', project?, android? }`.** Every deploy finds or creates the project, turns on the APIs, stops with `MapsBillingDisabled` when no billing account is linked (gkm never links one), and makes each key: the browser key restricted to the calling sites' hosts, the Android key to the `MobileApp`'s `android.package` and the stage's `android.sha1` certificates, the iOS key to its `ios.bundleIdentifier`. Restrictions follow the graph on every deploy; `--rotate-keys` rotates them like every provider's keys. A key the stage set by hand is used as it is.
  - **`MobileApp` declares `ios: { bundleIdentifier }`** beside `android: { package }`: the construct is where a deploy reads an app's identity, so no Expo config is evaluated to find it.
  - `stageClouds` reports Google for a stage whose maps are made there.

## 10.0.0-alpha.195

### Minor Changes

- [#558](https://github.com/geekmidas/toolbox/pull/558) [`46bdbb3`](https://github.com/geekmidas/toolbox/commit/46bdbb36b1f6b7f42a5ac6f65addf7801895e36e) Thanks [@geekmidas](https://github.com/geekmidas)! - A `MobileApp` sets itself up on Google Play through `gkm deploy`
  - **`deploy.mobile.<stage>: { provider: 'google-play', developer }`.** Every deploy of the stage makes what EAS Submit needs to publish each `MobileApp` to Google Play: the Google Cloud project (`--project`, else `deploy.mobile.<stage>.project`, else `<workspace>-play`) with the Android Publisher API on, the service account, its grant on each app alone (permissions following every Play stage's track), the key EAS Submit uses, and the store listing from `store/play/` when it changed.
  - ✨ **The construct says how Play and EAS know it**: `new MobileApp('App', { path, android: { package }, eas: { projectId } })`. A Play stage whose app says neither stops with `MobileAppStoreIdentityMissing`.
  - 🔥 **The key is kept while it works.** A deploy issues one only when EAS submits with none of the account's live keys, or with `--rotate-keys`; it is proved on every app before the older keys are deleted from EAS and Google. One key serves every app.
  - **An app not in Play Console yet is pending, not failed.** The deploy says what to create; at a terminal it waits for it. Until the app's first upload, the deploy names the newest EAS store build's `.aab`.
  - **From CI the deploy only checks**: it finds EAS's key among the account's live keys, and leaves a missing one pending. `--rotate-keys` there is `PlaySetupNeedsPerson`. The generated deploy workflow passes `EXPO_TOKEN`.
  - **`gkm publish`** refuses an Android store build on a Play stage while EAS holds no key to submit it with (`PlaySubmitKeyMissing`).
  - 🔥 :boom: **`gkm deploy:google-play` is removed**: set `deploy.mobile.<stage>` and deploy the stage.

## 10.0.0-alpha.194

## 10.0.0-alpha.193

## 10.0.0-alpha.192

### Minor Changes

- ✨ [#550](https://github.com/geekmidas/toolbox/pull/550) [`6022ce3`](https://github.com/geekmidas/toolbox/commit/6022ce3c5f6c69c9ef3799344fa43cc71eabd087) Thanks [@geekmidas](https://github.com/geekmidas)! - `Email` takes a `subdomain`: the label of the stage's domain the application sends mail from. `new Email('Mail', { templates, from: 'info', subdomain: 'mail' })` sends as `info@mail.<stage domain>` (`info@mail.localhost` locally). With `deploy.email: { provider: 'ses' }` the deploy verifies `mail.<stage domain>` as the SES identity and writes its DKIM records under it, so the bare domain's own mail setup is left alone. `senderDomain` in `@geekmidas/manifest` is the one place the sending domain is derived.

## 10.0.0-alpha.191

### Minor Changes

- [#549](https://github.com/geekmidas/toolbox/pull/549) [`989e54d`](https://github.com/geekmidas/toolbox/commit/989e54d1796a730a215ce4fc3322b087371bcac1) Thanks [@geekmidas](https://github.com/geekmidas)! - `Inbox` takes `subdomain: 'in'` to receive at `<address>@in.<domain>`. The deploy verifies `in.<domain>` with SES and writes its MX only, so the apex's MX stays with the team's own mail provider. `<ID>_DOMAIN` (and `InboxClient.domain`) is `in.<domain>` on every stage, `in.<project>.localhost` under `gkm dev`. `subdomain` beside `subdomains: true` is refused at construction with `InboxSubdomainConflict`.

## 10.0.0-alpha.190

## 10.0.0-alpha.189

## 10.0.0-alpha.188

### Minor Changes

- [#540](https://github.com/geekmidas/toolbox/pull/540) [`076daf0`](https://github.com/geekmidas/toolbox/commit/076daf034063ae04877f5876cd6428238ad5a42d) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: A site's or mobile app's build gets its stage as `<prefix>STAGE`

  Every deployed process is handed `STAGE`, but a bundle had no way to know which
  stage it was built for. A client-side gate such as
  `process.env.NEXT_PUBLIC_STAGE === 'production'` read `undefined` and was
  silently false, so production-only analytics and error reporting never ran.

  The stage is now inlined under the variant's public prefix: `NEXT_PUBLIC_STAGE`,
  `VITE_STAGE` or `EXPO_PUBLIC_STAGE` (`publicStageKey`). Every path sets it: a
  compose image build (declared as a Dockerfile `ARG`), an EAS build, the AWS
  target, and `gkm dev`/`gkm test`, where it is the local or test stage. A stage
  secret of the same name still wins, so a stage that already sets one keeps its
  value. The value is fixed when the image is built, so an image promoted to
  another stage keeps the stage it was built for.

## 10.0.0-alpha.187

### Patch Changes

- 💥 [#530](https://github.com/geekmidas/toolbox/pull/530) [`243d10a`](https://github.com/geekmidas/toolbox/commit/243d10ad2a5a27ebe70d85c45c9869f3c3342f56) Thanks [@geekmidas](https://github.com/geekmidas)! - :warning: **Breaking:** a wildcard site's `hosts` is optional, named by surface and path, and required only for on-demand certificates

  A `StaticSite` with `subdomain: '*'` no longer has to name a `hosts` route.
  Tenants are rows in the app's database, which the app looks up on every
  request anyway; behind a wildcard certificate (the DNS challenge on the
  Traefik edge, the stage's own `deploy.compose.tls`, CloudFront's) nothing has
  to ask before a request reaches the site.

  ```ts
  export const app = new StaticSite("App", {
    path: "apps/app",
    subdomain: "*",
  }).dependsOn([api, auth]);
  ```

  `hosts` is required only where the edge gets a certificate per tenant on
  demand — the stack's own Caddy without `deploy.compose.tls` — because Caddy
  must ask before it issues one, or anyone could make it request certificates
  for any label. That rule lives in one place, the compose stack, and its error
  (`WildcardSiteCertificateMissing`) says so.

  `hosts` names the route by its surface and path, so a constructs file imports
  nothing from an app:

  ```ts
  hosts: { surface: api, path: '/tenants/hosts' },
  ```

  gkm checks that the surface serves `GET <path>` wherever it reads the whole
  project (`SiteHostsEndpointMissing`). The endpoint value (`hosts: tenantHosts`)
  is still accepted, and declares the same thing, but a construct that imports
  an app's endpoint cannot load in an image pruned to another app.
  - 🔥 `WildcardSiteNeedsHosts` is removed from `@geekmidas/constructs/site`.
  - A wildcard site declares `<ID>_DOMAIN` and `<ID>_PROTECTED_SUBDOMAINS` with
    or without `hosts`, as every target already handed them.

## 10.0.0-alpha.186

## 10.0.0-alpha.185

## 10.0.0-alpha.184

## 10.0.0-alpha.183

## 10.0.0-alpha.182

## 10.0.0-alpha.181

## 10.0.0-alpha.180

## 10.0.0-alpha.179

## 10.0.0-alpha.178

### Patch Changes

- [#459](https://github.com/geekmidas/toolbox/pull/459) [`8b944c3`](https://github.com/geekmidas/toolbox/commit/8b944c31c3839325cb7497f4573eedb4d81d0986) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm dev` and `gkm exec` now hand each app gkm's local CA and its site's image origins

  Reconcile already resolved both, `NODE_EXTRA_CA_CERTS` and a site's
  `NEXT_PUBLIC_GKM_IMAGE_ORIGINS`, but neither was among the keys an app's own
  process is narrowed to, so scoping dropped them. A Next server component
  fetching a sibling's `https://*.localhost` address failed with
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, and `imageRemotePatterns()` returned `[]`, so
  `next/image` refused every file-server image.

  Every process now keeps the local CA, as it keeps the edge token. A site keeps
  its image-origins key. That key is named in one place now, `imageOriginsFor` in
  `@geekmidas/manifest`, which the dev environment, an app's keys and an image
  build's arguments all read.

## 10.0.0-alpha.177

## 10.0.0-alpha.176

## 10.0.0-alpha.175

## 10.0.0-alpha.174

## 10.0.0-alpha.173

## 10.0.0-alpha.172

## 10.0.0-alpha.171

### Patch Changes

- [#428](https://github.com/geekmidas/toolbox/pull/428) [`aa317b1`](https://github.com/geekmidas/toolbox/commit/aa317b1bf07ad85e1b9d7b4fdb373e60c1e1092e) Thanks [@geekmidas](https://github.com/geekmidas)! - **Security:** a site's or mobile app's plain edge to an `ObjectStorage` no longer hands it the bucket's credentials. `.server` is how it asks for them.

  | Caller                               | `.dependsOn([documents])`                                                                                                              | `.dependsOn([documents.server])`                                                |
  | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
  | an API, a worker, any server process | the bucket's connection and the AWS key pair (unchanged)                                                                               | n/a: the plain edge is already the full one                                     |
  | a `StaticSite` or `MobileApp`        | `DOCUMENTS_SIGNED_ORIGIN` only, inlined as `<PREFIX>DOCUMENTS_SIGNED_ORIGIN` and in `GKM_IMAGE_ORIGINS`. No connection, no credentials | the connection and the AWS key pair for the server half, plus the signed origin |
  - **A site that only shows presigned links holds nothing that writes.** Before, the server half of a site with a plain edge to a bucket held `<T>_CONNECTION_STRING`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_REGION`, on every command (`gkm dev`, `test`, `exec`, compose). Now it holds the signed origin alone, and its `documents` client's methods throw `ObjectStorageReadOnly`, which names `.server`.
  - **`ObjectStorage.server`** is a `Declarable`, the same shape as `FileServer.server`, so only a frontend can depend on it. A frontend's edge to a construct's server half is recorded as `server: true` on the manifest's `Dependency`, and `reachesServerHalf()` in `@geekmidas/manifest` is the one rule every command derives a process's keys by.
  - ⬆️ **Upgrading:** a site whose server half uploads, presigns or reads through a plain edge to a bucket moves to `.dependsOn([documents.server])`. A backend's edges do not change.

- [#426](https://github.com/geekmidas/toolbox/pull/426) [`abffb23`](https://github.com/geekmidas/toolbox/commit/abffb2309652bfd805e7d59b212e2df09b0a095c) Thanks [@geekmidas](https://github.com/geekmidas)! - Self-hosted telemetry: the parts that are the same on every stage move to the `Telemetry` construct, and two stages on one server no longer clash on the logs port.
  - 💥 **Breaking for `public` log UIs:** the host is the construct's label, `telemetry.<stage domain>` for `new Telemetry('Telemetry')`, instead of the hardcoded `logs.<stage domain>`. The next deploy plans the new DNS record and certificate. To keep the old host, set `subdomain: 'logs'`.
  - `Telemetry` takes `subdomain` (checked as one DNS label, `InvalidHostLabel`) and `image` (the OpenObserve image, verbatim, for both `gkm dev` and compose; defaults to the pinned one).
  - The telemetry label is claimed like an app's: an app, alias or wildcard tenant on it fails with `HostLabelTaken`, and a `protectedSubdomains` entry repeating it with `ProtectedSubdomainIsAnApp`.
  - **Logs port on a shared server:** before anything changes, a deploy reads what other stacks on the server publish.
    - With no `deploy.telemetry.<stage>.port`, the stack keeps the port it already publishes, or takes the first free one from 5080 up, and prints that tunnel.
    - A port the stage names that another stack holds fails with `LogsPortTaken`.
  - Two `Telemetry` nodes that give the stack's one OpenObserve different labels or images fail with `TelemetryNodesDisagree`.

## 10.0.0-alpha.170

## 10.0.0-alpha.169

### Minor Changes

- [#419](https://github.com/geekmidas/toolbox/pull/419) [`367b61e`](https://github.com/geekmidas/toolbox/commit/367b61e647ae7b00d2d9fe8413ceefbe835e867e) Thanks [@geekmidas](https://github.com/geekmidas)! - Host aliases and redirects for `RestApi`, `WebSocketApi` and `StaticSite`

  A construct can now answer on more than its one label. `aliases: ['rest']`
  serves `rest.example.com` exactly as `api.example.com`, and a site's
  `redirects: ['www']` sends `www.example.com` to `example.com` with a 301,
  path and query kept. Both are labels under the stage's domain, like
  `subdomain`, so they follow per-stage domains, the local `*.localhost` names
  and the stage suffix (`www-test.shop.localhost`). The primary host stays
  canonical: `<ID>_URL`, client base URLs and OpenAPI servers are unchanged.
  - `hostLabels(declaration)` in `@geekmidas/manifest` is the one derivation
    of a construct's labels; `InvalidHostLabel`,
    `HostLabelBothAliasAndRedirect` and `WildcardSiteCannotHaveAliases` are
    thrown when the construct is built.
  - Aliases and redirects are protected from a wildcard site's tenants, and a
    label two apps answer on fails the workspace load with `HostLabelTaken`.
  - `gkm dev` and both `gkm compose` proxies (Caddy and Traefik) serve every
    host from one route: aliases share the route's checks and handlers, and
    each redirect host answers a permanent redirect. The shared edge's claims,
    DNS records and certificates cover every host.
  - A site's aliases join the CORS origins and Better Auth `trustedOrigins`
    of every surface it depends on. Its redirects do not.
  - On AWS, where only a wildcard site has a custom domain, either field fails
    the deploy with `HostLabelNeedsCustomDomain`.

### Patch Changes

- [#418](https://github.com/geekmidas/toolbox/pull/418) [`7c17e1b`](https://github.com/geekmidas/toolbox/commit/7c17e1bd26eef73575c333fcb6c56275648f1784) Thanks [@geekmidas](https://github.com/geekmidas)! - `Email` names its sender's local part; the domain stays the stage's:

  ```ts
  new Email("Mail", { templates, from: "info" });
  ```

  - Deployed, `MAIL_FROM` is `info@<stage domain>` — through the `ses` provider and a compose stack's Mailpit alike — and follows the stage's domain when it changes. `gkm dev`/`gkm test` send as `info@localhost`.
  - `from` is a local part only: a whole address throws `EmailFromNotALocalPart`, pointing at `deploy.email.<stage>.from`, which still takes a full address and wins.
  - `senderAddress(declaration, domain)` in `@geekmidas/manifest` is the one place the address is joined; `EmailDeclaration` carries `from`.
  - ✨ A `MAIL_FROM` gkm wrote as `noreply@…` moves to the new local part on the next deploy. One you set by hand is kept.

  Without `from`, nothing changes.

## 10.0.0-alpha.168

### Patch Changes

- [#414](https://github.com/geekmidas/toolbox/pull/414) [`b9c695e`](https://github.com/geekmidas/toolbox/commit/b9c695e202205157619ab437cfe78dbc8ae69543) Thanks [@geekmidas](https://github.com/geekmidas)! - One derivation for every manifest value:
  - **`publicValues()`** is the one walk of a site's or app's edges that every target makes. `publicEnvFor`, `imageOriginSources` and the AWS target's site build now read it instead of each walking the edges themselves.
  - **`PublicDeclaration`** is the base a site and a mobile app share, with `isPublicDeclaration()` to test for one.
  - **`provideKey` is no longer exported** from `@geekmidas/manifest`. Every provided key comes from `providedKeyFor(id, kind, role)`, which knows each kind's naming rule. Code that imported `provideKey` moves to `providedKeyFor`, or to `environmentCase` for a name that isn't a provided key.

  No env key or value changes.

## 10.0.0-alpha.167

### Patch Changes

- ✨ [#413](https://github.com/geekmidas/toolbox/pull/413) [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8) Thanks [@geekmidas](https://github.com/geekmidas)! - A bucket's connection and a file server's public address have new keys, so `_URL` always means an address a browser opens:

  |                                                          | Before            | Now                      |
  | -------------------------------------------------------- | ----------------- | ------------------------ |
  | a bucket's connection (`s3://<bucket>?region=…`)         | `<ID>_URL`        | `<ID>_CONNECTION_STRING` |
  | a file server's public address (`https://<id>.<domain>`) | `<ID>_SERVER_URL` | `<ID>_URL`               |

  `new FileServer('Assets')` now provides `ASSETS_CONNECTION_STRING` and `ASSETS_URL`, and a Vite site's bundle gets `VITE_ASSETS_URL`. `DATABASE_URL`, a cache's `<ID>_URL` and `MAIL_URL` keep their names.

  The constructs read the new keys, and gkm writes them. A deployed stage still holds the old ones. The first deploy after upgrading moves them in its secrets: the bucket's `<ID>_URL` to `<ID>_CONNECTION_STRING`, then the file server's `<ID>_SERVER_URL` to `<ID>_URL`. A provider reuses its bucket's access key, and a key you set by hand on an `external` stage moves the same way. A dry run prints the moves and writes nothing. Only code that reads the raw keys instead of `services.<id>` needs to change.

- [#413](https://github.com/geekmidas/toolbox/pull/413) [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8) Thanks [@geekmidas](https://github.com/geekmidas)! - A site's or mobile app's plain edge to a file server now gives it the public address only, and `.server` is how it asks for the bucket.

  | Caller                               | `.dependsOn([assets])`                                                                        | `.dependsOn([assets.server])`                                             |
  | ------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
  | an API, a worker, any server process | the bucket's connection, the AWS key pair, the file server's `ASSETS_URL` (unchanged)         | n/a: use the plain edge                                                   |
  | a `StaticSite` or `MobileApp`        | `ASSETS_URL` only, inlined into the bundle as `<PREFIX>ASSETS_URL`. No bucket, no credentials | the bucket and its credentials for the server half too, plus `ASSETS_URL` |
  - **The bundle gets the file server's address.** Before, the site's Dockerfile and compose build args had no file-server key, so a `next.config` reading it got `undefined`. Now they do on either edge, and the bucket's own connection is never inlined.
  - **A site that only shows the objects holds nothing that writes.** On a plain edge, a frontend's `assets` client serves (`url()`, `openUrl()`, `processedUrl()`). Its bucket methods throw `FileServerReadOnly`, which names `.server`.
  - ⬆️ **Upgrading:** `.server` used to point at the file server's surface. A site whose server half uploads or presigns through a plain edge moves to `.dependsOn([assets.server])`.

- [#413](https://github.com/geekmidas/toolbox/pull/413) [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8) Thanks [@geekmidas](https://github.com/geekmidas)! - A Next site can build `images.remotePatterns` from the workspace:

  ```ts
  // apps/web/next.config.ts
  import { imageRemotePatterns } from "@geekmidas/cli/next";

  export default {
    images: {
      remotePatterns: [...imageRemotePatterns() /* , third parties */],
    },
  };
  ```

  It returns one pattern for each file server the site has an edge to, and one for the host each bucket it reaches signs its links on. The values are the stage's own, so new stages, renamed file servers and newly created buckets need no edits. Under `gkm dev` the patterns are the local file server host and MinIO's address. Without gkm's env (a plain `next build`) it returns `[]`.

  What it reads is not Next-specific:
  - **`<ID>_SIGNED_ORIGIN`**: where a bucket's presigned links point (`https://<bucket>.s3.<region>.amazonaws.com`, an S3-compatible endpoint's host, MinIO locally). It is derived from the bucket's connection, carries no credentials, and is inlined into a site or app with an edge to the bucket or to a file server over it. `s3Url.signedOrigin()` in `@geekmidas/storage` computes it.
  - **`<PREFIX>GKM_IMAGE_ORIGINS`**: the site's file-server and signed-link origins as one comma-separated list. It is passed by `gkm dev`, compose site builds (an `ARG` in the site's Dockerfile) and the AWS target. A Vite or Expo site can feed it to a CSP.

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

### Minor Changes

- [#387](https://github.com/geekmidas/toolbox/pull/387) [`bd9cd6e`](https://github.com/geekmidas/toolbox/commit/bd9cd6e694622a6bd46b46b429fa14811a33a576) Thanks [@geekmidas](https://github.com/geekmidas)! - A `WebSocketApi` deploys to AWS: API Gateway serves the same surface compose does

  Until now a `WebSocketApi` ran only as a Node process. A project deploying to
  AWS had to keep a hand-written API Gateway WebSocket API next to it, with its
  own `$connect`/`$disconnect` Lambdas and its own `postToConnection` publisher.
  The same surface now deploys to both targets, unchanged.
  - **`AmazonApiGatewayWebSocket`** (`@geekmidas/constructs/aws`) is the API
    Gateway adaptor over the surface's `WebSocketCore`. `$connect` checks the
    Origin and calls `connect()`, and a refusal answers with its status.
    Each route calls `message()`, and its reply is posted back to the caller.
    `$disconnect` calls `disconnect()`. A connection's `data` is kept in a
    DynamoDB connection table between invocations.
  - **`services.<surface>`** on AWS sends through the management API.
    `<ID>_PUBLISHER_CONNECTION_STRING` is an `apigateway://` string there, so the
    same `.dependsOn([realtime])` works from any Lambda. A connection that
    answers 410 is dropped from the table, not reported. `broadcast` sends to
    every id in the table.
  - **`gkm build --provider aws`** writes one Lambda per route under
    `.gkm/aws/websocket/`, plus `$connect` and `$disconnect` even when the
    surface declares neither.
  - **`fromManifest`** (`@geekmidas/cloud`) provisions a `websocket-api` as a
    `WebSocketApiSurface`: an API Gateway WebSocket API that routes on the
    frame's action key, and its connection table. It mounts each route linked
    to what that route depends on. `$connect` is also linked to the surface's
    authenticator.
  - The `sst` target skips the HTTP health check for a WebSocket surface,
    because API Gateway has no HTTP path to ask.

  New optional peers of `@geekmidas/constructs`, which only the AWS adaptor
  loads, and only when it first needs them: `@aws-sdk/client-apigatewaymanagementapi`
  and `@aws-sdk/client-dynamodb`. A surface on compose never loads either.

  The limits on AWS are API Gateway's, and are documented with the surface:
  connections last at most 2 hours (10 minutes idle), frames are 128 KB, and
  API Gateway chooses its own close code.

- [#386](https://github.com/geekmidas/toolbox/pull/386) [`a9cc445`](https://github.com/geekmidas/toolbox/commit/a9cc44542412a86ab03f36de02358051058f21e8) Thanks [@geekmidas](https://github.com/geekmidas)! - WebSocketApi: limits on handshake, connection and inbound-frame floods

  A `WebSocketApi` now bounds what one client may ask of it, on by default:

  | Limit                                          | Default    | Past it                                                       |
  | ---------------------------------------------- | ---------- | ------------------------------------------------------------- |
  | `handshakesPerMinute`, per client address      | 120        | 429 with `Retry-After`, before the connect handler runs       |
  | `inFlightHandshakes`, per client address       | 16         | 429                                                           |
  | `connectionsPerIp`                             | 256        | 429                                                           |
  | `messagesPerSecond` + `burst`, per socket      | 50, 100    | one `$error`, then close 1008                                 |
  | `maxConnections` per `maxConnectionsPer(data)` | 16, opt-in | 429, or `overflow: 'closeOldest'` closes the oldest with 1008 |

  On the Redis transport the counts live in the publisher's Redis, so every
  limit holds across replicas. Set a limit to `false` to lift it.
  `requireOrigin: true` refuses an upgrade that sends no `Origin` with 403.

  The surface declares its per-address limits in the manifest, and
  `gkm compose` renders them on the shared Traefik as `rateLimit` and
  `inFlightReq` middlewares on its route. Caddy has no rate limiter, so behind
  it the surface's own count is what holds.

  **Behaviour change:** a client past a default limit is now refused. Raise or
  lift the limit on a surface that legitimately needs more, for example many
  clients behind one NAT (`connectionsPerIp`) or a chatty socket
  (`messagesPerSecond`).

## 10.0.0-alpha.155

## 10.0.0-alpha.154

### Patch Changes

- [#382](https://github.com/geekmidas/toolbox/pull/382) [`24c4648`](https://github.com/geekmidas/toolbox/commit/24c46483ef2d3e30eece1dddd2486cd39ad985b3) Thanks [@geekmidas](https://github.com/geekmidas)! - A static site can pre-render against its stage's live APIs

  `new StaticSite('Docs', { variant: 'static', prerender: 'stage' })` declares
  a site whose build fetches from the APIs it `.dependsOn()` and bakes their
  answers into its files (vite-ssg and similar). `gkm compose` builds every
  other image first, starts the stack but that site, asks each API it depends
  on through the edge, and only then builds the site, against the URLs it
  inlines: no `GKM_BUILD_OFFLINE`, no refused hosts, and on the local stage its
  hosts point at the edge and the build trusts gkm's local CA (build secret
  `gkm_local_ca`). The step that fetches is keyed by a per-run
  `GKM_PRERENDER_RUN` build argument, so Docker's cache never ships the last
  deploy's data. An API that does not answer fails the deploy with
  `SitePrerenderApisDown` before the site is built.

  It is opt-in because the image then holds that stage's data. `gkm compose
-👷 -build --push` builds such a site against the stage as it is running, and
  refuses (`SitePrerenderApisDown`, nothing pushed) when it does not answer.
  Only a `static` site takes it: the construct throws
  `PrerenderNeedsStaticSite` on `next` or `tanstack`.

## 10.0.0-alpha.153

## 10.0.0-alpha.152

## 10.0.0-alpha.151

## 10.0.0-alpha.150

## 10.0.0-alpha.149

## 10.0.0-alpha.148

### Patch Changes

- 🐛 [#364](https://github.com/geekmidas/toolbox/pull/364) [`74894c6`](https://github.com/geekmidas/toolbox/commit/74894c66a94574ff317cb8c52999c90ffca4a90a) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: A session check through the edge keeps the client's address

  An API calls its auth server at its public address, through the stack's edge,
  which removed `x-gkm-client-ip` from every request — so the auth server
  rate-limited every session check by the API's address. Each stack now has a
  token (`GKM_EDGE_TOKEN`, derived from the stage's seed and handed to every
  process), which the session check sends as `x-gkm-edge-token`. Caddy, the
  shared Traefik and the `gkm dev` edge keep `x-gkm-client-ip` only on a request
  carrying it and strip it from every other; the auth server believes the header
  only from an internal caller or a request carrying its own token.

## 10.0.0-alpha.147

## 10.0.0-alpha.146

## 10.0.0-alpha.145

## 10.0.0-alpha.144

## 10.0.0-alpha.143

## 10.0.0-alpha.142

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

### Minor Changes

- 🔥 [#338](https://github.com/geekmidas/toolbox/pull/338) [`7feb207`](https://github.com/geekmidas/toolbox/commit/7feb20741487a09863fe6ee221b7a0b21c9eee8e) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: One manifest for every command: discovery nests every handler, `.calls()` is removed
  - **Discovery writes the whole application.** Every endpoint is nested in its surface, every WebSocket route in its socket (`routes`), every cron and function as its own node, and every queue consumer and subscriber where it runs — each with the edges its `.dependsOn([...])` declares, and `owner` naming the `Worker` that runs it. `gkm dev`, `gkm exec`, `gkm test`, `gkm build` and every deploy read the same graph. Before, a surface's endpoints reached the manifest only in a `gkm build --provider aws`, and every other command carried their edges beside it in a side map only some readers saw. So locally a bucket an endpoint used had no caller, and a phone was handed `localhost` links to it (#337).
  - **A handler is its source** — `apps/api/endpoints/users.ts#createUser` — until a build that generates one handler per function points it at the generated entry. That is the only thing a build changes in the manifest (`withHandlers`, replacing `withRoutes`).
  - 🔥 **`.calls()` is removed** from `RestApi`, `WebSocketApi` and `Worker`. A handler's `.dependsOn([...])` is the edge, and also hands it the client; a worker's process reaches the edges of everything it owns.
  - **A surface's `auth` is an edge**, `{ target, kind }`, read by `dependenciesOf` — not an id with a hidden `calls` copy beside it.
  - **An auth server says it serves itself** (`servesItself: true`) instead of being inferred from a surface that listed endpoints.
  - **A file server follows its bucket onto the LAN.** On a local stage with a mobile app, a `FileServer` whose bucket a phone-facing endpoint uses links on the LAN address too: the edge is to the bucket, so #336 never moved the server.

## 10.0.0-alpha.136

## 10.0.0-alpha.135

## 10.0.0-alpha.134

## 10.0.0-alpha.133

## 10.0.0-alpha.132

### Patch Changes

- [#320](https://github.com/geekmidas/toolbox/pull/320) [`2905a1f`](https://github.com/geekmidas/toolbox/commit/2905a1fcb778f0c283b5b4a6eddd56398d58b119) Thanks [@geekmidas](https://github.com/geekmidas)! - A site on every subdomain: `subdomain: '*'`, its `hosts` check, protected subdomains

  A multi-tenant app can serve each tenant on its own host,
  `acme.example.com/orders/42`:

  ```ts
  export const app = new StaticSite("App", {
    path: "apps/app",
    variant: "next",
    subdomain: "*",
    hosts: tenantHosts, // GET ?domain=<host>: 200 for a tenant, 404 otherwise
  }).dependsOn([api, auth]);
  ```

  - **Named hosts win.** Every other app keeps its own host. A wildcard site
    never holds the base domain, and a second one is refused
    (`SecondWildcardSite`).
  - **`hosts`** is required with `subdomain: '*'` and must be a `GET` endpoint
    the project serves (`WildcardSiteNeedsHosts`, `SiteHostsNotGet`,
    `SiteHostsEndpointMissing`).
  - **Protected subdomains.** Every app's own label is protected without being
    listed; `protectedSubdomains: ['www', 'mail', …]` in `defineWorkspace` adds
    the rest. Listing an app's own is refused (`ProtectedSubdomainIsAnApp`).
  - **The site reads its tenant from the host.** It's handed `APP_DOMAIN` and
    `APP_PROTECTED_SUBDOMAINS`, also inlined for its bundle
    (`NEXT_PUBLIC_APP_DOMAIN`).
  - **Origins follow.** A surface the site depends on trusts
    `https://*.<domain>`. The generated CORS, WebSocket upgrades and Telescope's
    trace trust all match one label in place of the `*`; Better Auth already
    did. `trustsOrigin` is exported from `@geekmidas/constructs/endpoints`.
  - **Locally** the site answers on `*.<project>.localhost`.
  - **Deployed**, `gkm compose` (`WildcardSiteNotDeployable`) and the AWS target
    (`WildcardSiteNotSupported`) refuse a wildcard site by name until they can
    route every subdomain.

## 10.0.0-alpha.131

## 10.0.0-alpha.130

### Minor Changes

- A site's password is a `RandomPassword` it names, on the stages it names

  `deploy.sitePassword` is gone. A `StaticSite` now takes a `RandomPassword` and the stages it guards, so the password is generated, kept, revealed and set like every other one:

  ```ts
  export const sitePassword = new RandomPassword("SitePassword");

  export const web = new StaticSite("Web", {
    path: "apps/web",
    password: { secret: sitePassword, stages: ["staging"] },
  });
  ```

  On compose, the edge asks for it with HTTP basic auth, with Caddy's `basic_auth` or a Traefik `basicAuth` middleware on the shared edge. The user is the stage's name and the password is the `RandomPassword`'s value on that stage, generated on the first deploy and kept like any other, under the site's key `SITE_PASSWORD`. One set by hand wins. A password generated for the old `<SITE>_SITE_PASSWORD` key is not carried over. Only its bcrypt hash reaches the edge's config, and its salt is derived from the password, so a deploy that changed nothing renders the same edge.

  The stages are typed from `stages.deployed`, and a deploy refuses one the workspace doesn't deploy (`UnknownPasswordStage`) or a `RandomPassword` that wasn't exported (`SitePasswordNotDeclared`). The deploy's health check signs in with the login, and the summary says where to read the password: `gkm secrets:show --stage <stage> --reveal`. Dokploy and AWS don't support it yet. A site behind a password on a stage that deploys through either fails with `SitePasswordNeedsCompose` before anything is deployed, rather than being served publicly.

## 10.0.0-alpha.129

## 10.0.0-alpha.128

## 10.0.0-alpha.127

### Minor Changes

- [#287](https://github.com/geekmidas/toolbox/pull/287) [`7610ab0`](https://github.com/geekmidas/toolbox/commit/7610ab05775a09648a43a8c479bfeabf373a5e36) Thanks [@geekmidas](https://github.com/geekmidas)! - `WebSocketApi`: a surface that holds long-lived connections

  ```ts
  export const realtime = new WebSocketApi("Realtime", {
    path: "apps/realtime",
    replicas: 2,
    messages: {
      announcement: z.object({ text: z.string() }),
      "chat.said": z.object({ from: z.string(), text: z.string() }),
    },
    logger,
  }).auth(auth);

  export const say = realtime
    .route("chat.say")
    .body(z.object({ text: z.string() }))
    .handle(async ({ body, connection, sockets }) =>
      sockets.broadcast("chat.said", { from: connection.id, text: body.text }),
    );

  // anywhere else
  router
    .post("/announcements")
    .dependsOn([realtime])
    .handle(({ services }) =>
      services.realtime.broadcast("announcement", { text: "…" }),
    );
  ```

  Frames are routed on their `action`, as API Gateway's are, with `connect()`
  and `disconnect()` on the lifecycle. Anything else reaches a socket through the
  surface's publisher, over Redis between processes. What it sends is declared
  in `messages`: the publisher is typed by them, and each message's data is
  checked by its schema before it is sent.

  `gkm dev` and `gkm compose` run it as an app of its own. On compose, each
  replica is a container and an upstream of the surface's route; the edge gets
  the whole ephemeral port range and a million descriptors, and `gkm
compose:server` raises the kernel's conntrack table. Not yet on the AWS or
  Dokploy targets.

## 10.0.0-alpha.126

## 10.0.0-alpha.125

### Minor Changes

- [#285](https://github.com/geekmidas/toolbox/pull/285) [`474d6e5`](https://github.com/geekmidas/toolbox/commit/474d6e57726faca5fb54733c152073200c35f49f) Thanks [@geekmidas](https://github.com/geekmidas)! - A file server over an `s3` bucket is served through a CDN

  On a stage whose buckets the `s3` provider creates, a `FileServer` used to
  answer on the bucket's regional endpoint — one region for every reader, on an
  `amazonaws.com` host, with its open paths public on the bucket itself. The
  deploy now serves each file server through CloudFront on
  `<fileserver>.<domain>`, and that is its URL:
  - an ACM certificate (us-east-1) for the name, validated by a CNAME written
    through the root domain's DNS provider in `dns` and kept for renewals; a
    domain nothing writes prints the record and stops with
    `CdnCertificatePending`, and the next deploy carries on from there;
  - an origin access control, and a bucket policy granting exactly the stage's
    distributions `s3:GetObject` on exactly the open prefixes — the bucket is
    never public, and Block Public Access keeps all four flags on;
  - response headers policies: CORS for the stage's sites, and
    `Cache-Control: public, max-age=31536000, immutable` on the paths a file
    server now calls `immutable` (`new FileServer('Assets', { open, immutable })`,
    a subset of `open` or `ImmutableNotOpen`; `FileServerDeclaration.immutable`
    in the manifest);
  - a distribution on the name — HTTPS only, compressed, cached on the path
    alone — and a CNAME to it.

  Each is recorded in the stage's state, found again by name when a run died
  before recording it, and put back when it drifted; nothing is deleted. A stage
  with file servers and no domain fails with `FileServerCdnNeedsDomain`;
  `deploy.objects.<stage>.cdn: false` keeps the bucket's own endpoint. The
  deploy role from `gkm deploy:github` is given the ACM and CloudFront actions,
  none of which delete.

- [#285](https://github.com/geekmidas/toolbox/pull/285) [`120f994`](https://github.com/geekmidas/toolbox/commit/120f9948a8bea9ab9a3616a281972c81931ba55c) Thanks [@geekmidas](https://github.com/geekmidas)! - File server processors: derivatives of open objects, made on read

  `assets.process('/i/:width/*').params(schema).handle(…)` puts a handler behind
  one path pattern of a file server — a thumbnail, a page of a PDF — made when it
  is read, so every object already in the bucket is covered. The parameters'
  schema is the allowlist: anything it refuses is a short-cached `400` and the
  handler never runs. Only open paths are processed. A result marked
  `cache: 'immutable'` is kept in the bucket under `.gkm-derived/` and answered
  from there next time; `services.assets.processedUrl(processor, params, key)`
  addresses it.
  - **Manifest:** `FileServerDeclaration.processors`, nested — discovery puts
    each one there with its source as its handler, and a build replaces it with
    the generated one.
  - **Compose:** a file server's processors run in a container of their own
    (`<fileserver>-processors`), built from the app holding them, with any
    `.native([...])` packages installed for linux. Behind the stack's MinIO, the
    file server's host sends their patterns there and every other path to the
    bucket (`EdgeRoute.handlers`, rendered for Caddy and Traefik). With the
    bucket on S3, the CDN sends each pattern to the container's own host,
    adding a secret header the edge requires (`EdgeRoute.requireHeader`,
    `EdgeRoute.prefixes`); the deploy keeps the secret as
    `<FILESERVER>_SERVER_ORIGIN_SECRET`.
  - **CDN (`s3` provider):** a custom origin per file server with processors,
    and a behaviour per pattern ahead of the immutable ones, keyed on the path
    alone and not re-compressed.
  - **SST:** each processor is a Lambda behind an IAM-auth function URL, routed
    through the file server's router with origin access control.
  - 👷 **Build:** `gkm build --production` writes and bundles each processor unit
    beside the server; `gkm docker` writes its Dockerfile.

  Two constructs routed to one host still fail with `EdgeHostTaken`; a route
  that sends paths elsewhere and also restricts who it answers fails with
  `EdgeRouteConflict`.

- [#285](https://github.com/geekmidas/toolbox/pull/285) [`92ba72c`](https://github.com/geekmidas/toolbox/commit/92ba72c3de6a5d65e1f699f5cb66b61eadb5f875) Thanks [@geekmidas](https://github.com/geekmidas)! - File server processors: kept results expire, `gkm dev` runs them, telemetry, Dokploy
  - **Kept results expire.** A file server with processors puts an expiry on its
    bucket's `.gkm-derived/` prefix — 30 days, or `derived: { days }` on the
    file server — through the same lifecycle rules as `expire`, on S3 and MinIO.
    `bucketExpiry(manifest, id)` in `@geekmidas/manifest` is the one answer both
    read.
  - **`gkm dev` runs them.** The dev server of the app holding a file server's
    processors mounts them under `/__gkm/processors/<FileServer>`, and the local
    edge sends each pattern on the file server's host there, so `processedUrl()`
    answers locally as it does deployed.
  - **Telemetry.** `FileServer` takes `telemetry` as a `Worker` does: the
    processor unit starts OpenTelemetry, each request is a SERVER span named
    after the processor's pattern, and the deploy hands the unit the stage's
    `OTEL_*` keys. Without the edge it loads no tracing.
  - **Dokploy.** Each processor unit is an application of its own at
    `<fileserver>-processors.<domain>`, the host the CDN reaches. Dokploy's
    proxy cannot match a header, so the unit refuses a request without the
    CDN's `X-Gkm-Origin-Verify` itself. A Dokploy file server over MinIO has no
    host to route a pattern on, so processors there fail with
    `ProcessorsNeedCdn`.

## 10.0.0-alpha.124

### Minor Changes

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`935f5e2`](https://github.com/geekmidas/toolbox/commit/935f5e2449d9527da9a63465e0da30888e8114ff) Thanks [@geekmidas](https://github.com/geekmidas)! - Object events: subscribers that run when a bucket's objects change

  `worker.objects(bucket).on(['object.created'], { prefix, suffix }).handle(…)`
  binds a handler to an `ObjectStorage`. It is handed `objects` (each
  `{ bucket, key, size?, etag?, versionId? }`, with the key decoded) and
  `events` (the same objects with their `object.created` / `object.deleted`
  type). It compiles down to a topic subscriber, so it runs through the same
  Lambda, SNS push, polled and test adaptors.
  - `@geekmidas/storage/events` reads an S3 or MinIO notification body into
    object messages (`toObjectEvents`): it decodes form-encoded keys, reads
    `s3:TestEvent` as no event, and throws `ObjectNotificationMalformed` on
    anything else. `matchesObjectFilter` is the prefix/suffix test.
  - The adaptors read what the storage sends and filter by event, prefix and
    suffix themselves. Their filter is final, whatever the source filtered.
  - The manifest nests a bucket's subscribers in its `objects` node
    (`subscribers`, with `events`, `prefix`, `suffix`). The handler's process
    reads `<BUCKET>_EVENTS_CONNECTION_STRING`, and is not given the bucket's URL
    unless it also depends on the bucket.
  - A server build includes the SNS push route whenever a bucket has
    subscribers, even when the app's own events go through pg-boss. A bucket's
    push subscription sets no `type` filter policy (`subscribeHttpEndpoint`'s
    `events` is now optional).
  - The build refuses `ObjectSubscriberFeedsItself`: a subscriber that depends
    on the bucket it watches and watches every key in it.
  - Discovery's per-worker subscribers are now `{ name, connectionKey }`, so a
    compose worker gets its push host for a bucket's events as for a topic's.
  - 🔥 In a `featureTest`, an upload or delete through the bucket's client is
    delivered to its subscribers, and `objects(bucket).emit(...)` reports
    changes the app never sees, such as a presigned upload.

### Patch Changes

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`1f57386`](https://github.com/geekmidas/toolbox/commit/1f57386df433108f0e074512c41a3bcef8b4df71) Thanks [@geekmidas](https://github.com/geekmidas)! - Object events from a bucket in MinIO, under `gkm dev` and in a compose stack

  A bucket's subscribers had nothing to receive locally: MinIO has no topic to
  publish to. Where MinIO holds a watched bucket, gkm now starts it with a
  webhook target per bucket and points the bucket at it, for every created and
  removed object. MinIO posts each event to the process that runs the bucket's
  subscribers, at `POST /__gkm/objects/<Bucket>`, presenting the bucket's token
  (`<BUCKET>_EVENTS_TOKEN`, derived, compared in constant time). That process
  relays each event onto the broker under the bucket's name, as `object.created`
  or `object.deleted`, and answers 2xx only once it is published. MinIO keeps
  what it could not deliver on disk and sends it again, so events written before
  the worker is up are not lost.
  - **`gkm dev`**: MinIO posts to the dev server of the app that builds the
    worker, through `host.docker.internal`. Only the local stage's buckets post,
    so `gkm test`'s uploads never reach it.
  - **Compose**: MinIO posts to the worker's container across the stack's own
    network. The route is on no public host, and the token comes from the
    stage's seed.

  A worker container now serves the POST routes its subscribers mount beside
  its health check, and subscribes its pushed routes once it answers. A bucket
  whose events come from SNS gets no webhook target. Bucket notifications are
  merged: only gkm's own `gkm-<Bucket>` rule is added or removed, and any other
  rule on the bucket is kept.

## 10.0.0-alpha.123

## 10.0.0-alpha.122

## 10.0.0-alpha.121

## 10.0.0-alpha.120

## 10.0.0-alpha.119

### Minor Changes

- [#278](https://github.com/geekmidas/toolbox/pull/278) [`209a77d`](https://github.com/geekmidas/toolbox/commit/209a77dfca8c5522d2193a14d35ef2cad92d5701) Thanks [@geekmidas](https://github.com/geekmidas)! - A bucket can expire what is under a prefix

  ```ts
  new ObjectStorage("Private", { expire: { "quotes/": { days: 30 } } });
  ```

  `ObjectStorage` and the bucket a `FileServer` vends take `expire`: prefix →
  `{ days }`. The manifest records it as `ObjectsDeclaration.expire` (prefix →
  days). An empty, rooted or globbed prefix fails with `ExpiryPrefixInvalid`,
  anything but a positive whole number of days with `ExpiryDaysInvalid`, and
  `expire` on a file server fronting a bucket declared elsewhere with
  `BucketOptionOnOrigin`.

  The `s3` provider merges one rule per prefix (`gkm-expire-…`) into the
  bucket's lifecycle on every deploy, keeping every rule it did not write and
  removing its own when no longer declared. `gkm dev`, `gkm test` and
  `gkm compose` write the same rules into their MinIO. A CI deploy role now
  needs `s3:GetLifecycleConfiguration` and `s3:PutLifecycleConfiguration` on
  the stage's buckets; `gkm deploy:github` includes them.

## 10.0.0-alpha.118

### Minor Changes

- [#272](https://github.com/geekmidas/toolbox/pull/272) [`eec2d62`](https://github.com/geekmidas/toolbox/commit/eec2d628f3d877490d5c8b67502c03bf6c28ccf1) Thanks [@geekmidas](https://github.com/geekmidas)! - A database names its own image and extensions

  ```ts
  new KyselyDatabase("Geo", {
    image: "postgis/postgis:18-3.6-alpine",
    extensions: ["postgis"],
  });
  ```

  The only way to run PostGIS used to be a `postgis/postgis` pin in the
  project's `docker-compose.yml`. That covered local dev for the whole project and
  no deployed stage.
  - **`image`** replaces `postgres:<version>` wherever a target runs a container.
    It's `version` or `image`, never both: the options are a discriminated union,
    because the image's tag already says the major. It's used as written, and it's
    the project's choice: it should ship the extensions listed.
    - **Local:** the shared container runs it. Two databases naming different
      images fail with `ConflictingPostgresImages`.
    - **Dokploy:** that database's own cluster runs it, including an existing
      cluster, on its next deploy.
    - **AWS:** runs RDS, ignores it, and provisions the default major.
  - **`extensions`** are created in that database by the cluster master, before
    the first migration, on every target:
    `CREATE EXTENSION IF NOT EXISTS <name> SCHEMA public`. The owner role a
    migration runs as can't create an untrusted extension such as PostGIS. This is
    only attempted: an image without the extension fails with Postgres's own
    error. `public` joins the database's roles' `search_path` behind the schema,
    so `geometry` resolves unqualified. `roleStatements` takes the new
    `extensions` field.

  A new Dokploy cluster with no `image` now runs `postgres:<version>`. Every
  cluster used to be created as `postgres:18`.

## 10.0.0-alpha.117

## 10.0.0-alpha.116

## 10.0.0-alpha.115

## 10.0.0-alpha.114

## 10.0.0-alpha.113

## 10.0.0-alpha.112

## 10.0.0-alpha.111

### Minor Changes

- [#252](https://github.com/geekmidas/toolbox/pull/252) [`6de4510`](https://github.com/geekmidas/toolbox/commit/6de4510a18c216b4be768db35d49e0d289b3ac3e) Thanks [@geekmidas](https://github.com/geekmidas)! - A mobile app's values for a deployed stage reach EAS: `gkm eas:sync`, and `gkm exec --stage` from a mobile app

  A store build runs on EAS's machines, outside gkm, so until now a deployed
  stage's API and auth URLs had to be copied into EAS by hand.
  - `gkm eas:sync --stage <stage>` writes the stage's `build.<stage>` profile
    (EAS environment and channel) and `submit.<stage>.android` profile (Play
    track and release status) into the app's `eas.json`. Every other field is
    kept. It then sets the app's values for the stage in that EAS environment
    with `eas env:set`, as plaintext. Those values are its scheme, its edges'
    public URLs under `EXPO_PUBLIC_`, and any stage secret already named
    `EXPO_PUBLIC_…`. `--dry-run` writes nothing.
  - `MobileApp` takes `stages`, which says how a stage ships it where that
    differs from the defaults. The protected stage reads EAS's `production`
    environment and submits to Play's `production` track. Every other deployed
    stage reads `preview` and submits to `internal`. Every Android release is a
    `draft` unless the stage says `completed`.
  - `gkm exec --stage <stage>` from a mobile app's directory runs with those
    same values, and needs no SSH. A command whose app reaches nothing on the
    stage's server network (a site or a mobile app) no longer opens an SSH
    connection.
  - 🐛 Fixed: a deployed stage no longer hands a site's build an email's
    `…_INBOX_URL`. That's Mailpit's local inbox, which a deployed stage
    doesn't have. A backend never got it, but a site did.

## 10.0.0-alpha.110

## 10.0.0-alpha.109

### Minor Changes

- [#246](https://github.com/geekmidas/toolbox/pull/246) [`dd481bf`](https://github.com/geekmidas/toolbox/commit/dd481bf8276273277218e493ffd026ebec080955) Thanks [@geekmidas](https://github.com/geekmidas)! - A site's image build gets its own URL and its public stage secrets

  `gkm compose --build` used to pass a site only its dependencies' URLs under the
  public prefix. A site that read its own URL at build time (`metadataBase` in
  Next.js, read while `next build` prerenders) failed in the image build with
  `Environment variable "WEB_URL": expected string, received undefined`, even though
  `gkm exec -- next build` worked locally. A site with no dependencies got nothing at
  all. A public value kept as a stage secret was never passed either, so the deployed
  bundle silently went without it.

  A site's build now gets, as build arguments its Dockerfile declares:
  - its edges' public values and its own address, under the variant's prefix:
    `publicEnvFor` adds `NEXT_PUBLIC_WEB_URL` / `VITE_WEB_URL`, which also reaches
    `gkm dev` and `gkm exec`;
  - its own address under its own name (`WEB_URL`), for server code that runs at
    build time;
  - every stage secret that carries the site's public prefix
    (`NEXT_PUBLIC_APP_STORE_URL` for a Next.js site). A secret without the prefix
    never reaches it.

  A derived address wins over a stage secret of the same name.

## 10.0.0-alpha.108

## 10.0.0-alpha.107

## 10.0.0-alpha.106

## 10.0.0-alpha.105

### Minor Changes

- [#239](https://github.com/geekmidas/toolbox/pull/239) [`8ed5716`](https://github.com/geekmidas/toolbox/commit/8ed571607584cd802c4f07bb679cb5d60f46a81c) Thanks [@geekmidas](https://github.com/geekmidas)! - `RandomPassword` — a password the platform generates, once per stage

  ```ts
  import { RandomPassword } from "@geekmidas/constructs/random-password";

  export const adminPassword = new RandomPassword("AdminPassword");

  // a handler that `.dependsOn([adminPassword])`
  services.adminPassword; // a string
  ```

  It declares a `secret`, the kind an auth server's signing key already is, so
  every stage handles it the way it handles that key. Its key is its name,
  `ADMIN_PASSWORD`. The first deploy generates it and every later deploy reads
  the same value back. A server stage keeps it in its secrets, and an AWS stage
  keeps it in its Pulumi state. `gkm dev` and `gkm test` derive it, so nothing
  has to be set and no fake is needed. In a feature test it is
  `services.get('adminPassword')`.

  By default it is 43 letters, digits, `-` and `_`. A system with password
  rules of its own can ask for something else:

  ```ts
  new RandomPassword("RouterPassword", { length: 24, symbols: "!@#$%" });
  ```

  When there are symbols, at least one is always in the password. `symbols: ''`
  draws letters and digits only. The server deploy, AWS, `gkm dev` and `gkm test`
  all draw from the same alphabet, so a value that passes the rules locally
  passes them deployed. A deployed stage keeps its password when the format
  changes later. Local values of every secret, including an auth server's
  signing secret, are drawn the new way, so they change once.

  On AWS, every manifest `secret` is now generated on its first deploy instead of
  failing synth until someone runs `sst secret set`. That includes an auth
  server's signing secret. A value set with `sst secret set` still wins, so a
  stage that already set one keeps it.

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

### Minor Changes

- 🐛 [#214](https://github.com/geekmidas/toolbox/pull/214) [`46f3d3d`](https://github.com/geekmidas/toolbox/commit/46f3d3d57682cae53ce315598fb9eeb6c3df8f2a) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: An API's session check joins the request's trace, and queries carry their `traceparent`
  - ✨ **`@geekmidas/constructs`: the auth client's `getSession` is part of the caller's trace.** It writes the active trace context through the global propagator (unless a `fetch` instrumentation is listening, which writes the request's own CLIENT span — two `traceparent` headers would be read as none), and sends the client's address as **`x-gkm-client-ip`** instead of `x-forwarded-for`. A forwarding header made the auth server treat the call as outside traffic and start a new, linked trace; without one the call passes the internal-caller rule and the auth server's `get-session` span is the child of the API's call. **Visible change:** the auth server no longer receives `x-forwarded-for` from an API's session check.
  - ✨ **`@geekmidas/constructs`: `BetterAuth` reads `x-gkm-client-ip` first** — `advanced.ipAddress.ipAddressHeaders` is `['x-gkm-client-ip', ...]` followed by the app's own list, or `x-forwarded-for` — so `/get-session` is still rate-limited per client. Its server drops the header from any request that is not an internal caller's (no `Origin`, no forwarding header, a loopback or private peer), so it cannot be spoofed where no gkm edge stands in front. New export `withTrustedClientIp`.
  - **`@geekmidas/constructs`: query tags carry `traceparent`.** Inside a trace, each query's sqlcommenter tag ends in `traceparent='00-<trace id>-<span id>-<flags>'` — the query's own span — so `pg_stat_activity`, slow-query and `auto_explain` logs join to traces. Without an active span the tag is unchanged.
  - **`@geekmidas/cli`: every edge strips `x-gkm-client-ip`** — `request_header -x-gkm-client-ip` in each compose Caddy site block and each `gkm dev` edge site, and a `<project>-strip-gkm-headers` middleware first in every router of the shared Traefik edge.
  - **`@geekmidas/manifest`: `CLIENT_IP_HEADER`**, the reserved header's name, shared by the constructs and the edges.
  - **`@geekmidas/client`: the trace headers are left to a `fetch` instrumentation** when one is listening in the process (a server with OpenTelemetry's undici instrumentation), instead of being written twice.
  - **`@geekmidas/cli`: a local deploy lock is taken atomically with its holder written** (written to a temporary file, then linked into place), so a runner that loses a race is always told who holds the lock instead of `null`.

## 10.0.0-alpha.84

### Minor Changes

- ✨ [#212](https://github.com/geekmidas/toolbox/pull/212) [`cbfe22e`](https://github.com/geekmidas/toolbox/commit/cbfe22e6cfa354c649a583ac6cc16ef8c524aeba) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: **Telemetry is a construct.** `new Telemetry('Telemetry', { ignorePaths?, attributes? })`
  from `@geekmidas/constructs/telemetry` declares what an application emits —
  never where it goes. `RestApi`, `BetterAuth`, `Worker` and `StaticSite` take it
  in their config like `logger`, which records an edge to the node in the
  manifest (`telemetry: '<id>'`, read by `dependenciesOf`). An endpoint's
  `.telemetry({ ignore, attributes })` records no span for that route, or sets
  attributes on its request span. The Lambda adaptors' `Telemetry` hook
  interface is still exported from the package root.

  `@geekmidas/manifest` adds the `telemetry` kind and `TELEMETRY_KEYS` — the
  `OTEL_*` keys the node provides — with `PUBLIC.telemetry` empty, so none of
  them can reach a site's public values. `@geekmidas/cloud` provisions nothing
  for the node.

  **`deploy.telemetry` picks the provider and the sample rate, per stage**:
  `'self-hosted'`, `{ provider: 'self-hosted', port?, retentionDays?, public?, sampleRate? }`,
  `{ provider: 'otlp', endpoint, headers?, sampleRate? }`, or `false`. Each
  process with an edge — and no other — is handed `OTEL_EXPORTER_OTLP_ENDPOINT`,
  `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_SERVICE_NAME` (the app's name) and
  `OTEL_TRACES_SAMPLER=parentbased_traceidratio` with `OTEL_TRACES_SAMPLER_ARG`
  from the stage's rate (1 by default). `gkm compose` runs the self-hosted
  OpenObserve for a stage that names nothing; Dokploy and AWS have no collector,
  so a deployed stage there that uses telemetry names `otlp` or `false`, or the
  deploy fails at validate with `TelemetryProviderRequired`
  (`SelfHostedTelemetryUnavailable` for `'self-hosted'`).

  **The build follows the edge.** A process with the edge needs
  `@geekmidas/telescope` and its OpenTelemetry packages: without them
  `gkm build` and `gkm dev` fail with `TelemetryPackagesMissing`, naming the app
  and the `pnpm --dir <app> add …` to run. A process without the edge gets a stub
  that loads nothing, even with an endpoint set.

  **Local telemetry with no setup.** `gkm dev` adds OpenObserve to the dev
  services whenever a process uses the node, prints its URL and login, lists it
  on the discovery endpoint (without the password), and sends every trace there.
  Its server entry now starts the same SDK and request middleware as the
  production entry, from the same generated `telemetry.ts`. `gkm compose` on the
  local stage runs the same OpenObserve on loopback (`GKM_COMPOSE_LOGS_PORT`
  moves it); `gkm test` exports nothing. The local stage ignores
  `deploy.telemetry`.

  :boom: **Removed: `deploy.compose.logs`, the `OTEL_*` pass-through and
  `LogsEndpointConflict`.** A stage's own `OTEL_*` secrets are no longer
  forwarded to every backend, and `deploy.compose` now refuses `logs`. Move to a
  `Telemetry` construct given to each surface and worker, plus
  `deploy: { telemetry: { <stage>: 'self-hosted' } }` — `port`, `retentionDays`
  and `public` move under the provider — or `{ provider: 'otlp', endpoint, headers }`
  for a hosted backend. See the upgrade guide.

## 10.0.0-alpha.83

## 10.0.0-alpha.82

## 10.0.0-alpha.81

## 10.0.0-alpha.80

## 10.0.0-alpha.79

## 10.0.0-alpha.78

## 10.0.0-alpha.77

## 10.0.0-alpha.76

## 10.0.0-alpha.75

## 10.0.0-alpha.74

## 10.0.0-alpha.73

### Patch Changes

- [#196](https://github.com/geekmidas/toolbox/pull/196) [`5db7b84`](https://github.com/geekmidas/toolbox/commit/5db7b84aba6455989163abcd2c203b6dc28b7cb3) Thanks [@geekmidas](https://github.com/geekmidas)! - A Worker is its own deploy unit on a server target

  `gkm build --provider server --production` now writes an entry for each `Worker` that has crons, queue consumers or topic subscribers, in the app whose directory holds that work, and bundles it to `.gkm/server/dist/worker-<worker>.mjs`. It registers the drivers its target needs, starts every cron (through pg-boss), consumer and subscriber the worker owns, and serves only `GET /health` on `PORT`: `200` when every consumer started and every broker connection answers, `503` otherwise. On `SIGTERM` it stops pulling messages and scheduling crons, lets the handlers in flight finish, closes its broker connections and database pools, and exits `0` within `GKM_SHUTDOWN_TIMEOUT_MS` (default 8000), or `1` at the deadline.

  `gkm docker` writes a Dockerfile per worker (`.gkm/docker/Dockerfile.<worker>`), built inside Docker like a backend's, with credentials from the `gkm_credentials` BuildKit secret; the runner is the bundle on `node` with `tini` and a `HEALTHCHECK` on `/health`.

  `gkm compose` runs each worker as a service with no Caddy route and no published port, `restart: unless-stopped`, log rotation, its own `0600` env file holding exactly the keys its constructs read, and `depends_on` the stack's infrastructure; it starts after migrations, the plan lists it, and `verify` waits for its Docker health check. Dokploy deploys each worker as an application with no domain after the backends, checked by Dokploy's status and rolled back like any app. A worker with topic subscribers in a build whose broker is SNS fails with `WorkerSubscribersNeedPush`.

  The generated `queues.ts`, `subscribers.ts` and `crons.ts` no longer install their own `SIGTERM` handlers; they export `stopQueues`, `stopSubscribers` and `stopCrons`, and a status function each, for the entry that runs them. pg-boss connections name themselves to Postgres with `GKM_APP_NAME` when it is set.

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

### Minor Changes

- [#133](https://github.com/geekmidas/toolbox/pull/133) [`1aa7b43`](https://github.com/geekmidas/toolbox/commit/1aa7b434e28ef24e4bdf057847b510fa9cfa1fcf) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `deploy.domains` for every target, a `subdomain` on each surface, and each `RestApi` on its own host
  - ✨ **`deploy.dokploy.domains` is now `deploy.domains`.** A stage's base domain is a fact about the deployment, not about Dokploy, so every target reads it. Move the block up one level: `deploy: { domains: { production: 'myapp.com' }, dokploy: { endpoint, registry } }`. A stage with no domain fails with `NoDomainForStage`, naming the stage and where to add it.
  - ✨ **`subdomain` on `RestApi`, `BetterAuth` and `StaticSite`.** A surface answers on `{subdomain}.{domain}` — `new RestApi('Api', { path: 'apps/api', subdomain: 'v1' })` is `v1.myapp.com` — and on the same label locally, `v1.shop.localhost`. Absent, the id kebab-cased, as before.
  - **Each `RestApi` on its own host.** A deploy handed every surface the first backend's address, so a workspace with two APIs pointed both at one. Each now gets its own app's URL.

## 10.0.0-alpha.50

## 10.0.0-alpha.49

## 10.0.0-alpha.48

## 10.0.0-alpha.47

### Minor Changes

- [#126](https://github.com/geekmidas/toolbox/pull/126) [`f1fc3e7`](https://github.com/geekmidas/toolbox/commit/f1fc3e7e9a8fdc995e3a4b957e29ce451f6fd959) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `gkm dev` says where every service is, and an app can open Mailpit's inbox
  - **`gkm dev` lists every published port on every start**, labelled — `postgres`, `smtp`, `mailpit inbox`, `minio console`, … — with the pages as `http://` links. It used to print only on the start that changed a container, and only each container's primary port, so Mailpit's inbox was never shown at all. `gkm setup` lists the same when it converges.
  - **An `Email`'s inbox is a public role.** A `MobileApp` or `StaticSite` that `.dependsOn([mailer])` is built with `EXPO_PUBLIC_MAILER_INBOX_URL` (`VITE_`/`NEXT_PUBLIC_`) on a local stage — Mailpit's web inbox, so an "Open email app" button can open a sign-in link from the app. Deployed mail has no inbox and nothing sets it; the SMTP URL, which carries credentials, is never public. Closes #125.

- [#124](https://github.com/geekmidas/toolbox/pull/124) [`10ef53d`](https://github.com/geekmidas/toolbox/commit/10ef53d921d519afa62c773a6682581e19c06b1e) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `Encryption` — a key that encrypts what the application stores

  `new Encryption('Pii')` gives a handler that `.dependsOn([pii])` `services.pii.encrypt`, `decrypt`, `index` (a blind index, so an encrypted column can still be looked up) and `reencrypt`. The app names no cipher: the construct provides one `PII_URL` whose scheme picks the backend.
  - **Locally and in tests**, an `aes256gcm://` keyring derived from the project and stage, like a secret — nothing to set.
  - **On a server stage**, a keyring generated into the stage's secrets on its first deploy and never replaced by a redeploy.
  - **On AWS**, envelope encryption under a KMS key that rotates yearly, and a KMS HMAC key for the index, each granted to exactly the functions that depend on the construct (`kms:GenerateDataKey`/`kms:Decrypt`, `kms:GenerateMac`). `@aws-sdk/client-kms` is an optional peer, loaded only for a `kms://` URL.

  Every ciphertext names the key that wrote it and is bound to its construct. `gkm encryption:rotate <Id> --stage <stage>` adds a key and keeps the old ones; after a `reencrypt` sweep, `gkm encryption:retire <Id> <key> --stage <stage>` removes one, and a value still under an old key warns the first time it is decrypted. The index key never rotates.

## 10.0.0-alpha.46

### Minor Changes

- [#122](https://github.com/geekmidas/toolbox/pull/122) [`31585c5`](https://github.com/geekmidas/toolbox/commit/31585c55f294520ce77483c653c543a835133d6e) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `gkm build` builds for where the project deploys; the legacy providers are gone, and an SST deploy mounts its routes
  - **No legacy providers.** `aws-apigatewayv1`, `aws-apigatewayv2` and `aws-lambda` are gone, along with `--providers` and the `providers` block in `gkm.config.ts` (`providers.server.port`/`production`/`enableOpenApi` and `providers.dokploy` included). A bare `gkm build` follows `deploy.default`; `--provider aws|server` remains only as an override, which is what a Dockerfile's `gkm build --provider server` is.
  - 🐛 **`sst` is a deploy target.** `deploy: { default: 'sst' }` builds one Lambda per construct and resolves the AWS backends (cache, storage, events) everywhere, `gkm dev` included. Without it an SST project was normalised into a Dokploy one. `gkm init --deploy sst` writes it, and its deploy scripts are `gkm build && sst deploy --stage <stage>`.
  - **One manifest, the application's, written by the root.** A root `gkm build` builds every backend app in its own process, then writes one `.gkm/manifest/aws.ts` (or `server.ts`) from everything the workspace declares, with each app's routes folded into its own surface; turbo builds only the frontends. An app's own `gkm build` writes its handlers (`<app>/.gkm/aws/{routes,functions,crons,queues,subscribers}`) and no manifest. Handler paths are measured from the root, where `sst.config.ts` runs. A build clears what it superseded: the per-provider trees, an app-level manifest, and the other target's manifest. `gkm init` maps `@<name>/manifest` to it in the root tsconfig, and no longer exports a `./endpoints` the AWS build never writes.
  - **The manifest is the declarations, and nothing else.** `.gkm/manifest/<target>.ts` exports `constructs` and `backends`; the `export const manifest = { routes, functions, crons, … }` table and its derived types (`Route`, `Cron`, `RoutePartition`, …) are gone, as are partitioned manifests and the `{ paths, partition }` form of `constructs`, which only shaped them — `constructs` is a glob or a list of globs. Every endpoint is on its surface on both targets — its own Lambda on AWS, the app's entry on a server — functions and crons are declarations of their own, and a queue's worker and a topic's subscribers sit inside them. `@geekmidas/manifest` drops `Manifest`, `ManifestField` and `flattenManifestField`; `@geekmidas/cli/reconcile` drops `writeManifestModule` and `MANIFEST_PATH`.
  - 🔥 **`fromManifest` deploys functions and crons.** Each is a Lambda linked to its own edges, in the database's VPC when it reaches one; a function gets an IAM-authorized URL, a cron its schedule. `Api.fromManifest`, `Function.fromManifest` and `Cron.fromManifest`, which read the deleted table, are removed.
  - **`fromManifest` mounts each surface's endpoints.** An API Gateway used to deploy with no routes. Each endpoint is now its own Lambda, linked only to what it depends on, in the database's VPC when it reaches one (queue consumers too). `iam` is enforced by the gateway; every other authorizer runs in the handler.
  - **A `--production` server runs its background work.** Queues, crons and subscribers are wired into the production entry. They used to be left out unless `providers.server.production.subscribers` said `'include'`, so a Docker deploy never ran its worker.
  - **`gkm deploy:init` writes nothing into `gkm.config.ts`.** The `providers.dokploy` block it wrote was never read; the ids are rediscovered by name and kept in the state file.

## 10.0.0-alpha.45

## 10.0.0-alpha.44

## 10.0.0-alpha.43

## 10.0.0-alpha.42

## 10.0.0-alpha.41

## 10.0.0-alpha.40

## 10.0.0-alpha.39

### Patch Changes

- [#111](https://github.com/geekmidas/toolbox/pull/111) [`087444c`](https://github.com/geekmidas/toolbox/commit/087444c16591656ab7d85b7713939982231cb1f2) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: Queues and topics are constructs, and events name their topic (#110)
  - A queue is built from a worker, `worker.queue('Emails').message(schema).handle(…)`: the queue and its one consumer, one construct. `q` and the public `QueueBuilder` export are gone. A producer depends on it, `.dependsOn([emails])`, and sends through `services.emails`.
  - ✨ A topic is `new Topic('Users', { events })`. `t` and `TopicBuilder` are gone.
  - 🔥 `.publisher(service)` is gone everywhere: from `RestApi`, endpoint, function, cron and subscriber builders, and `Worker`. A construct publishes with `.event(users, { type, payload, when? })`, repeatable across topics; each event goes through its own topic's publisher, and the topic lands in `services` exactly as `.dependsOn([users])` would put it. `Topic.publisher`, `Queue.publisher`, `derivedFrom` and `edgesWith` are deleted.
  - `TestEndpointAdaptor` / `TestFunctionAdaptor` / the MSW adaptor lose their `publisher` option: pass a recorder under the topic's name in `services`.
  - Discovery records what a worker-owned queue's consumer depends on under the worker.
  - SST: `fromManifest` subscribes each queue's consumer Lambda (`Queue.consume`), and skips `worker`, `cron` and `function` declarations instead of throwing `UnknownDeclarationKind`.

## 10.0.0-alpha.38

### Patch Changes

- [#107](https://github.com/geekmidas/toolbox/pull/107) [`5475a96`](https://github.com/geekmidas/toolbox/commit/5475a96d1d8ee0c99109c65cba76f7e269f42265) Thanks [@geekmidas](https://github.com/geekmidas)! - `ExternalApi` for third-party HTTP APIs, `<ID>_CREDENTIALS`, and `faker` and `signIn()` in feature tests
  - **`ExternalApi`** (`@geekmidas/constructs/external-api`) declares an API
    somebody else runs: a `url`, one string or one per stage name with a
    `default`, a `credentials` schema, and the `client` a handler is given. It
    provides `<ID>_URL` and `<ID>_CREDENTIALS` (kind `external-api`).
  - **Its fake lives at `test/fakes/<id>.ts`**, never in the construct, so it
    cannot reach a deployed bundle. The file default-exports
    `fake.app(handler, { credentials })` or
    `fake.image('stripe/stripe-mock', { port, credentials })`.
    - **Fakes are opt-in:** only `gkm test` and `gkm dev --fake` use them.
      Plain `gkm dev` calls the real API at its `url` for the local stage, with
      that stage's own credentials.
    - ✨ **Feature tests** serve an app fake in-process through MSW, and
      `gkm dev --fake` serves it on an allocated port.
    - **An image fake** runs as a container on an allocated host port.
    - **No fake:** an external API without one fails `gkm test` or
      `gkm dev --fake` with `NoFake`.
  - 🐛 **Deploying** resolves the URL for the stage (`NoUrlForStage` when it has
    none) and the credentials from the stage's secrets, on Dokploy and on AWS.
  - **`Credential` provides `<ID>_CREDENTIALS`**, renamed from `<ID>_CREDENTIAL`.
  - **AWS `Credential` links under `<ID>_CREDENTIALS`.** It reported SST's
    secret type, which resolves to the bare `<ID>`, so a function that declared
    `STRIPE_CREDENTIALS` was linked to nothing. It now has its own type
    (`gkm:aws:Credential`) and resolver, and holds the `sst.Secret` under the
    same name, so values already set with `sst secret set Stripe …` still apply.
  - 🐛 **Dokploy now resolves credentials.** A stage missing `<ID>_CREDENTIALS` for
    a `Credential` or an `ExternalApi` fails `gkm deploy` with
    `MissingSuppliedSecret`, naming the `gkm secrets:set` command. Before this,
    Dokploy never resolved a credential at all.
  - ✨ **Feature tests get `faker`**, testkit's faker seeded from the test's name.
    `browser.signIn()` with no address signs in as a new, unique user. testkit's
    `faker` regains `seed()`, which the spread had dropped.
  - **Every command reads and writes the stage's own secrets store.** `gkm
deploy`, `build`, `dev`, `test`, `exec`, `setup` and `secrets:*` resolve the
    store for the stage they act on: the file for the local stage, and
    `secrets.store` for a deployed one. A stage kept in SSM is set with
    `gkm secrets:set` and read by the deploy, with nothing pushed or pulled in
    between. `secrets:push` and `secrets:pull` are removed. `gkm setup` no
    longer offers to push, `deploy:github` no longer pushes, and the generated
    SST workflow has no pull step.
  - **`SecretsStore` is `{ name, read(stage), write(stage, secrets) }`.** The
    file store is `FileSecretsStore` (`name: 'file'`), and SSM is
    `AwsSecretsStore` (`name: 'ssm'`), renamed from `SsmSecretsStore`. The free
    functions `readStageSecrets`, `writeStageSecrets`, `setCustomSecret`,
    `secretsExist` and `getSecretsPath` are gone.
  - 🔒 **Security: Dokploy no longer derives secrets from repo facts.** An auth
    server's signing secret, and every Dokploy database and bucket password,
    were a SHA-256 of the project name, stage and construct id, all of which
    are in the repo. Now:
    - **Signing secrets** are random, generated on the stage's first deploy and
      kept in its secrets store.
    - **Derived passwords** are salted with a random per-stage seed kept in the
      same store.
    - **Role passwords** are set on every apply (`ALTER ROLE … PASSWORD`), so an
      existing database moves to the new passwords rather than locking the app
      out.
  - **An app is found by its configured path, never by a `package.json`
    name.**
    - **`gkm dev`, `test` and `exec`** run the app whose `path` in
      `gkm.config.ts` holds the current directory, and anywhere else `gkm dev`
      hands the workspace to turbo. A folder no app lives in fails with
      `NotInAnApp`.
    - **`gkm docker`** names its default image after the config's `name`.
    - 🔥 **Removed:** `getAppNameFromCwd` and `getAppNameFromPackageJson`.

  **Moving an existing app:**
  - Rename every `<ID>_CREDENTIAL` secret to `<ID>_CREDENTIALS` and set it on
    each deployed stage: `gkm secrets:set STRIPE_CREDENTIALS '{…}' --stage production`.
  - A custom `secrets.store` provider renames `pull` to `read` and `push` to
    `write`, and adds a `name`.
  - A deployed stage whose secrets were only in this machine's file: set
    `secrets.store`, then write its values to the store with
    `gkm secrets:import --stage <stage> --file …` or `gkm secrets:set`.
  - An existing Dokploy stage's next deploy generates its seed and signing
    secret: live sessions end once, the database roles take their new passwords,
    and a bucket's root user is reset.

## 10.0.0-alpha.37

## 10.0.0-alpha.36

### Patch Changes

- ✨ [#103](https://github.com/geekmidas/toolbox/pull/103) [`95cef66`](https://github.com/geekmidas/toolbox/commit/95cef66e07893be917b5d560a06618c60504b94e) Thanks [@geekmidas](https://github.com/geekmidas)! - `MobileApp`: one scheme for every stage, and the app adds `expo()` itself
  - **One scheme.** A mobile app's scheme is the project's name (`shop`), or the
    one its construct gives, on every stage: local, test and deployed. It was
    suffixed locally (`shop-dev`). `appScheme` is gone from `@geekmidas/manifest`,
    and `schemeBase` is the scheme.
  - **`@geekmidas/constructs` no longer depends on `@better-auth/expo`.** The
    auth construct imported it as an optional peer, and pnpm gives
    `@geekmidas/constructs` a separate copy for every workspace package that
    resolves that peer differently. A construct from one copy is not an instance
    of the other, so the test harness found none of an app's databases and every
    feature test failed with `UnknownFactory`.
  - ✨ **The app adds `expo()` to its auth server's plugins.** When the graph says a
    mobile app calls the auth server (a scheme among its derived trusted
    origins) and the plugin is missing, the server refuses to start with
    `ExpoPluginRequired`, naming the scheme. It finds the plugin by its `id`
    without importing the package. An origin the app trusts by hand is not
    checked. `gkm init` with Expo writes `expo()` into `constructs/auth.ts`.

  **Moving an existing app:**
  - ✨ add `import { expo } from '@better-auth/expo'` and `options: { plugins: [expo()] }`
    to the auth construct;
  - 🐛 install `@better-auth/expo` where that file resolves its imports;
  - rebuild the app with the scheme without its stage suffix.

## 10.0.0-alpha.35

### Patch Changes

- [#102](https://github.com/geekmidas/toolbox/pull/102) [`78d87ac`](https://github.com/geekmidas/toolbox/commit/78d87ace5e9a6027c8bba74e0bb40260431f7912) Thanks [@geekmidas](https://github.com/geekmidas)! - `MobileApp`: an Expo app declared as a construct

  ```ts
  // constructs/app.ts
  export const app = new MobileApp("App", { path: "apps/app" }).dependsOn([
    api,
    auth,
  ]);
  ```

  Like a `StaticSite`, its `.dependsOn()` is the single fact everything a mobile
  app otherwise writes down by hand is derived from:
  - **Shaped like `StaticSite`:** `path`, `port?`, `config?` and
    `variant?` (`'expo'`), plus `scheme?`. A mobile app is given a port in the
    same stable order, and `gkm exec` hands it to Expo as `RCT_METRO_PORT`.
  - **A scheme per stage:** the project's name deployed (`shop`), suffixed
    locally (`shop-dev`), so a development build and the store build on one
    phone never answer each other's links. It arrives as `APP_SCHEME`.
  - **URLs a phone can reach:** `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_AUTH_URL`.
    Locally they're each server's own port, which the app points at the LAN
    address Metro served it from on a phone, or `10.0.2.2` on the Android
    emulator, instead of an edge hostname that only resolves on this machine.
  - **Trusted origins:** the scheme, in every surface it depends on. Locally that
    also covers the `exp://` origins Expo Go sends from, for this machine's exact
    LAN address and `localhost` on Metro's port, never a subnet.
  - ✨ **Better Auth's Expo plugin:** `BetterAuth` adds `expo()` itself when a
    mobile app depends on it. `@better-auth/expo` is an optional peer, and
    `ExpoPluginMissing` says to install it.
  - **Sign-in links a phone can open:** locally, a magic link the app asked for
    (its `callbackURL` is the scheme) is built on the auth server's LAN address,
    `AUTH_DEVICE_URL`. A browser's link is left alone.
  - **Signing in from the emailed link:** the server's Expo plugin carries the
    session back into the app as `?cookie=` (tested for the dev build's scheme
    and Expo Go). The scaffold's `useSessionFromLink()` stores it, merged with
    the client's `getSetCookie`, since the Expo client only does this for social
    sign-in.
  - **Deployed:** Dokploy and AWS trust the bare scheme. Neither builds the app;
    EAS and the stores do.

  `gkm init` with Expo scaffolds on Expo SDK 57 (React Native 0.86, with
  `react-native-worklets` for Reanimated 4), declares the app in
  `constructs/app.ts` and installs
  `@better-auth/expo` at the root. Its `app.config.ts` parses `APP_SCHEME` and
  both URLs into `extra.config`, which `config.ts` reads at runtime. `eas.json`
  no longer hard-codes local URLs. `gkm dev` lists the app with its scheme and
  the address devices reach.

  `@geekmidas/manifest` adds the `mobile-app` declaration kind, and
  `schemeBase`, `appScheme`, `mobileOrigins` and `isWebOrigin` for the rules all
  three targets share.

  See `docs/design/mobile-app.md`.

## 10.0.0-alpha.34

## 10.0.0-alpha.33

## 10.0.0-alpha.32

### Patch Changes

- [#96](https://github.com/geekmidas/toolbox/pull/96) [`9b647d0`](https://github.com/geekmidas/toolbox/commit/9b647d09e28ba095178d33613ee4a9e91b8eb47d) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm seed`, `gkm dev --migrate`/`--seed`, and `db/<construct>/migrations/` + `seeds/`

  A database construct's folder now holds two folders, and nothing else:

  ```
  db/database/
    migrations/   # the schema's history, applied once each
    seeds/        # reference data the app needs, run on every pass
  ```

  **Moving an existing project:** move every file in `db/<construct>/` into
  `db/<construct>/migrations/`. History is recorded by name, not path, so nothing
  re-runs. A file left at the old level is refused with `MigrationsOutsideFolder`
  rather than silently never running, and any other folder beside the two with
  `UnknownDatabaseFolder`.
  - **Seeds are reference data:** a permission catalogue, roles and their grants,
    lookup tables. A `.ts` exporting `seed(db, { stage })`, or `.sql`, run in name order,
    each in its own transaction, as the construct's owner. There is no history:
    every seed runs every time, so a seed is an upsert and a changed one is
    applied by running it again. A failure rolls that seed back and throws
    `SeedFailed`; a script with no `seed` export throws `SeedHasNoSeed`.
  - **Seeds run on every stage, production included,** and each is handed the
    stage it is seeding, so one that belongs only somewhere decides for itself
    (`if (stage === 'production') return;`). `seedDatabases` and
    `migrateAndSeed` take the stage, so a deploy runs them the same way.
  - **Seeds always run after migrations.** `gkm seed [construct]` migrates, then
    seeds — for one construct, the database it lives in is migrated too.
    `gkm migrate` still only migrates.
  - **`gkm dev --migrate`** applies pending migrations before the apps start;
    **`gkm dev --seed`** migrates and seeds. Once, at startup, never on a save,
    and a failure stops `dev`. Without either, `dev` only reports what is pending.
  - ✅ **Tests migrate and seed:** `gkm test` and `@geekmidas/cli/vitest` do both,
    and a watch-mode rerun applies an edited seed.
  - `MigrationTarget` gains `migrations` and `seeds`; `databaseFolder()` and
    `seedFolder()` join `migrationFolder()`, which now names
    `db/<construct>/migrations`.
  - The scaffolded AGENTS.md says where reference data goes: a seed, written from
    the typed constant, never a migration.

## 10.0.0-alpha.31

## 10.0.0-alpha.30

### Patch Changes

- [#93](https://github.com/geekmidas/toolbox/pull/93) [`58eba5c`](https://github.com/geekmidas/toolbox/commit/58eba5cd5bc0e76565668bd9a48d836dd622ef98) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm migrate`, `gkm migration`, and a Vitest setup that migrates

  Every database construct — and every schema tenant — has its own migrations
  folder, named after it: `Database` is `db/database/`, `AuthDatabase` is
  `db/auth-database/`. Which constructs those are, in what order, from which
  folder, is `migrationTargets(manifest)` in `@geekmidas/manifest`, and nothing
  else decides it.
  - `gkm migrate [construct] [--stage test]` reconciles the stage (containers,
    roles, grants) and applies each folder as that construct's **owner** role —
    never the runtime one, never a fallback — parents before tenants. Each
    construct's history lives in its own schema. `.ts` files export `up`/`down`;
    `.sql` files run whole. Unordered migrations are allowed, so a branch merged
    late still applies. Deployed stages are refused: their deploy migrates them.
  - `gkm migration <construct> [name]` writes the next file, stamped
    `YYYYMMDDHHmmss` UTC: an empty `up`/`down` for a database, or — for a
    `BetterAuth` construct — the SQL its tenant is missing.
  - `globalSetup: ['@geekmidas/cli/vitest']` in the root Vitest config readies
    the test stage and migrates every construct before any test runs, however
    the suite starts: `gkm test`, plain `vitest`, an editor. `gkm test` does the
    same before starting Vitest; `gkm test --setup` does it and stops.
  - `gkm dev` reports pending migrations and applies none.
  - The scaffold writes its migration to `db/database/`, the root Vitest config
    carries the setup, and `kysely.config.ts`, `test/globalSetup.ts` and
    `kysely-ctl` are gone. AGENTS.md has a Migrations section.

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

### Patch Changes

- [#39](https://github.com/geekmidas/toolbox/pull/39) [`960425f`](https://github.com/geekmidas/toolbox/commit/960425f73bc99ab0304c8ef2d22c7e98ca8313a4) Thanks [@geekmidas](https://github.com/geekmidas)! - A surface has no `app`, and `gkm init --template fullstack` builds

  `RestApi` and `BetterAuth` no longer take an `app` block, and the manifest's
  `rest-api` declaration loses it too. The one thing the block carried that the id
  does not — whether the surface streams into a Telescope — is `telescope: true`
  on the declaration itself.

  `RestApi`, `BetterAuth` and `StaticSite` take a required `path`: the app that
  serves them, relative to the workspace root (`'apps/api'`, or `'.'` in a
  single-app project). It was inferred from the id — `apps/<kebab-id>` if that
  directory existed, the root otherwise — so an app's home was whatever happened
  to be on disk. `BetterAuth`'s `basePath` is unchanged and still means the URL
  its routes are mounted at. `path` does not change discovery.

  Constructs, and the endpoints built from them, are loaded from the workspace's
  `constructs` glob. `gkm init` writes one that reaches every app laid out the
  way it was told — `'./apps/*/src/endpoints/**/*.ts'` for the default layout —
  rather than naming the API's directory. An endpoint belongs to the surface it
  was built from, not to the directory its file is in: each app's build now keeps only the endpoints
  built from the surface that app serves. Before this, every build in a workspace
  guessed the same surface and kept every endpoint the glob found — so an auth
  server's build would have served the API's routes.

  Every module's path aliases resolve through the tsconfig beside it. tsx applies
  the tsconfig of the directory a command ran from to the whole process, so a
  glob that reaches every app resolved `~/router.ts` in `apps/api` through
  `apps/web`'s `~` — silently, to the wrong file — when the command ran there.

  The fullstack scaffold did not build. What it gets now:
  - **The root `constructs/` folder's dependencies at the root**, where it
    resolves them: `@geekmidas/constructs` and the peers each declared construct
    needs. The root tsconfig allows the `.ts` imports they use.
  - **An API tsconfig that maps `@<name>/constructs/*`**. Only the `--monorepo`
    copy did; in the fullstack one it fell through to `packages/*/src`.
  - **An auth app built by `gkm`**, since its entry is generated from the
    `BetterAuth` construct — not `tsc` over a `src/` that no longer exists.
  - **Third-party ranges inside the packages' peer ranges**, kept in one place:
    Kysely 0.29, Hono 4.13, Better Auth 1.7 on the server and every client, pino
    10, Zod 4.6, kysely-ctl 0.21.
  - **A client the site can import**: `./client` points at the per-surface
    `.gkm/openapi/api.ts`, and the API depends on what that file imports.
  - 💄 **UI barrel imports that resolve** to `<name>/index.tsx`.
  - **A Next.js site that typechecks**: no project `references` to packages that
    are not `composite`, which made its `tsc --noEmit` fail with TS6306.
  - **A Biome config Biome 2 accepts**: `assist` and `files.includes` rather than
    the 1.x `organizeImports` and `files.ignore`, and Tailwind directives parsed.
  - ✅ **Tests that run**: the root Vitest config uses projects, so the API's own
    `globalSetup` runs; the API ships the `users` migration its endpoints and
    that setup expect; the example test asks for testkit's `trx` fixture, and
    hands testkit a connection function.
  - **No `NODE_ENV` among the development secrets.** `gkm exec` injects secrets
    over the environment, so every `gkm exec -- next build` was a development
    build, which Next refuses to prerender.

  `gkm build` in a workspace no longer runs an OpenAPI pass after every app has
  built: each surface's own build already writes its client before anything
  depending on it builds.

  `gkm init shop--monorepo` — a missing space — is refused with the command that
  was meant, instead of scoping every package and physical name under it.

  The release workflow syncs the scaffold's pinned versions after `changeset
version` bumps them, and rebuilds the CLI before publishing; `alpha.6`
  scaffolded `alpha.5`.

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

## 0.1.1

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.

## 0.1.0

### Minor Changes

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`b42e96b`](https://github.com/geekmidas/toolbox/commit/b42e96b9dd28d8926a1253a97aa553bd0e08bf56) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(cloud): add `fromManifest` integrators backed by a shared `@geekmidas/manifest` package

  Introduces `@geekmidas/manifest` — a dependency-free package holding the
  deployment manifest types (`RouteInfo`/`FunctionInfo`/`CronInfo`/`SubscriberInfo`
  and their `*Manifest` containers) that `gkm build` emits. `@geekmidas/cli`
  re-exports these from the shared package (no behaviour change), so producer and
  consumers share one contract.

  `@geekmidas/cloud/sst` constructs gain static `fromManifest` factories that map
  a manifest straight into infrastructure:
  - `Api.fromManifest(stack, id, routesManifest, props)` — one route per
    `RouteInfo` (env vars, authorizer, timeout/memory mapped); supply
    `authorizers`/`links`/native args via `props`.
  - `Function.fromManifest(stack, functionsManifest, props)` — one `Function` per
    entry.
  - `Cron.fromManifest(stack, cronsManifest, { links, ... })` — one `Cron` per
    entry; each handler becomes a validated `Function` the cron triggers.

  `Api` routes also gain per-route `timeout`/`memory` passthrough.

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`03b08fe`](https://github.com/geekmidas/toolbox/commit/03b08feba2e735539c43f95b77792c18a627b07d) Thanks [@geekmidas](https://github.com/geekmidas)! - refactor(manifest): model the unified `gkm build` manifest and add `QueueInfo`

  `gkm build` emits a single TypeScript module per provider
  (`export const manifest = { routes, functions, crons, subscribers } as const`),
  not separate JSON files. `@geekmidas/manifest` now models that:
  - a unified `Manifest` type plus `ManifestField<T>` (a field is a flat
    `readonly T[]` or a partitioned `Record<string, readonly T[]>`) and a
    `flattenManifestField` helper;
  - the item types (`RouteInfo`/`FunctionInfo`/`CronInfo`/`SubscriberInfo`) gain a
    new `QueueInfo`, `SubscriberInfo.transport`, and readonly array fields so the
    `as const` manifest assigns cleanly;
  - 🔥 the per-unit `*Manifest` wrapper types are removed.

  `@geekmidas/cloud/sst`'s `Api`/`Function`/`Cron` `fromManifest` now take the
  manifest **field** (`Api.fromManifest(stack, id, manifest.routes, …)`) and
  flatten the flat-or-partitioned shape. `@geekmidas/cli` re-exports the updated
  types.

  Also fixes `@geekmidas/events` to externalise `pg-boss` (it was the one
  transport dep being bundled).

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`0dad77e`](https://github.com/geekmidas/toolbox/commit/0dad77e574000e4018033b956ed4bb95935911a5) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(topic): add the `t` topic construct + derived publisher (closes the topic/queue asymmetry)

  Topics now have the same app-driven story queues already had — declare the topic
  in the app, get a typed publisher for free, and let `gkm build` capture it. This
  removes the need to hand-write a publisher `Service` (e.g. `EventsService`) to
  fan events out.

  **`@geekmidas/constructs/topic`** — the `t` builder:

  ```ts
  import { t } from "@geekmidas/constructs/topic";

  export const userTopic = t.topic("users").events({
    "user.created": z.object({ userId: z.string(), email: z.string() }),
    "user.updated": z.object({
      userId: z.string(),
      changes: z.array(z.string()),
    }),
  });
  ```

  - A `Topic` is a _resource_ construct (`ConstructType.Topic`) — fan-out, owned by
    no single handler. It declares the event contract and derives a publisher.
  - **`userTopic.publisher`** — a derived `Service` typed to the union of the topic's
    events, reading `<NAME>_PUBLISHER_CONNECTION_STRING` (transport by protocol:
    `sns://` deployed, `pgboss://` local). Replaces hand-written publisher services.
    Inject via `.publisher(userTopic.publisher)` (declarative `.event(...)`) or
    `.services([userTopic.publisher])`.
  - **`s.topic(userTopic)`** — binds a subscriber to a topic: supplies the
    subscribable event types/payloads _and_ records the binding for the manifest.
    A consumer doesn't publish, so this requires **no** publisher connection string
    (least privilege) — unlike typing via `.publisher(...)`.

  **`@geekmidas/manifest`** — new `TopicInfo` + `manifest.topics`; `SubscriberInfo`
  gains `topic` (the bound topic name).

  **`@geekmidas/cli`** — `TopicGenerator` discovers `t` topics into `manifest.topics`
  (a topic has no handler to generate); new `topics` config glob; wired through
  `gkm build`/`gkm dev` and both manifest writers.

  Hand-written publisher services still work; `t` is the encouraged path.

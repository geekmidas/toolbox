# @geekmidas/schema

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

## 10.0.0-alpha.210

## 10.0.0-alpha.209

## 10.0.0-alpha.208

## 10.0.0-alpha.207

## 10.0.0-alpha.206

## 10.0.0-alpha.205

## 10.0.0-alpha.204

## 10.0.0-alpha.203

## 10.0.0-alpha.202

## 10.0.0-alpha.201

### Minor Changes

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - An endpoint has a summary, can be deprecated, carry `x-` extensions, and is grouped under described tags

  `.summary()`, `.deprecated()` and `.extensions({ 'x-…': … })` on the builder
  are written onto the endpoint's operation, and onto its JSDoc in the
  generated client — `@deprecated` included. A key that is not `x-` throws
  `NotAnExtension`.

  A tag is a branch: `api.tag('payments', 'Taking money')` is a factory whose
  endpoints carry the tag, and it chains like `.database()`. `.tag(name,
description?)` on a builder adds one more. The document lists each tag once,
  in the order first named, with its description. `.tags([...])` now adds to
  an endpoint's tags rather than replacing them.

  A document with no title is titled after its surface's id rather than `API`,
  and the generated server no longer hard-codes `API Documentation` over it.

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - Request headers are typed and validated, and response headers are documented

  `.headers()` declares the request headers an endpoint reads — an object
  schema with lower-case keys, or headers one by one, each a schema or a shared
  `defineHeader()`. Incoming names are lower-cased, the headers are validated
  on Hono, API Gateway and in a test, and the handler and authorizer read them
  as `headers`, typed. A missing required header, or one its schema refuses,
  is answered with 400 (`RequestHeadersInvalid`). They are documented as
  `in: header` parameters, and the generated client writes them as
  `parameters.header` and requires `headers` when one is required, still
  taking any other header.

  `.responseHeaders({ ETag, Location: { schema, description } })` documents
  the headers a successful response carries under that response's `headers`,
  and in the generated `paths`. A `defineHeader()` is written once, under
  `components.parameters` or `components.headers`, and referred to with `$ref`.
  Headers such as `Idempotency-Key`, `If-Match`, `ETag`, `Location` and
  `Retry-After` used to be invisible to the document and the client.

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

## 10.0.0-alpha.141

## 10.0.0-alpha.140

## 10.0.0-alpha.139

### Minor Changes

- [#342](https://github.com/geekmidas/toolbox/pull/342) [`044f04e`](https://github.com/geekmidas/toolbox/commit/044f04e44508c32976a795172c036b21631d1f43) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `@geekmidas/schema` converts to JSON Schema through Standard JSON Schema only

  `convertStandardSchemaToJsonSchema` reads the schema's own
  `~standard.jsonSchema.output({ target: 'draft-2020-12' })`, whatever its vendor,
  and throws `SchemaHasNoJsonSchema` for a schema without it. `toJsonSchema` and
  `hasJsonSchema` are exported for the raw schema with its `$defs`.

  Removed: `StandardSchemaJsonSchema`, `SchemaVendor`, `VendorConvertor(s)`, and
  the `zod-to-json-schema` and `@valibot/to-json-schema` peers. Their dynamic
  `import()`s made every bundle resolve both converters, so `gkm build
--production` failed for an app that used neither. zod ≥ 4.2 needs nothing;
  wrap a valibot schema in `toStandardJsonSchema(schema)` from
  `@valibot/to-json-schema`.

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

### Minor Changes

- [#275](https://github.com/geekmidas/toolbox/pull/275) [`7880ca2`](https://github.com/geekmidas/toolbox/commit/7880ca23699651af20f36d1ae947b60e5fd37282) Thanks [@geekmidas](https://github.com/geekmidas)! - Direct uploads: `.upload(bucket, …)` on an endpoint

  An endpoint can now hand the browser a signed form that uploads one file
  straight to a bucket, so the file never passes through the server:

  ```ts
  export const avatarUpload = router
    .post("/me/avatar")
    .upload(uploads, {
      key: ({ session }) => `avatars/${session.userId}.png`,
      maxSize: 5 * 1024 * 1024,
      accept: ["image/png"],
    })
    .handle(async ({ upload }) => upload); // { url, fields, key, expiresAt }
  ```

  The endpoint chooses the key, resolved from the session, body and params. The
  form's policy, enforced by the storage itself, refuses a file over `maxSize`
  (`content-length-range`) or of a type `accept` does not allow. The bucket
  becomes a dependency, as with `.dependsOn([bucket])`. The form is the
  endpoint's typed and documented output unless an `.output()` came first. A
  policy fixes one type or one prefix (`image/*`), so an endpoint that accepts
  several types says which one this upload is with `contentType`. A type outside
  `accept` is refused with a 415. Options that could never be honoured fail when
  the module loads.
  - `@geekmidas/storage`: `StorageClient.getUploadPost({ key, maxSize, contentType?, expiresIn? })`,
    a presigned POST whose policy limits size and type.
  - `@geekmidas/schema`: a Standard Schema that implements Standard JSON Schema
    (`~standard.jsonSchema`) converts to JSON Schema whatever its vendor. A
    hand-written schema can now be documented in OpenAPI.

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

### Patch Changes

- [#65](https://github.com/geekmidas/toolbox/pull/65) [`9602a19`](https://github.com/geekmidas/toolbox/commit/9602a19a9b4fb9cecd2641d108976f73272df55e) Thanks [@geekmidas](https://github.com/geekmidas)! - The OpenAPI document validates, and says who may call what

  Checked against kitchen-sink with Redocly, swagger-parser and openapi-typescript:
  - **A registered schema kept its definition.** A schema with `.meta({ id })`
    came out as `User: { $ref: '#/components/schemas/User' }` — a pointer to
    itself, so the document had no `User` and validators refused it. Zod 4.6
    already refers a registered schema to its `$defs` entry; that reference is no
    longer written over the definition.
  - **OpenAPI 3.1.0**, not 3.0.0: the schemas are JSON Schema 2020-12
    (`type: ['string', 'null']`, `const`), which is 3.1's dialect. The
    per-schema `$schema` markers are dropped.
  - 🔒 **Security is documented.** An endpoint behind an authorizer gets a
    `security` requirement and its scheme in `components.securitySchemes`;
    before, every endpoint read as public. `RestApi`'s `authorizers: ['iam']`
    now resolves built-in names to their scheme, as the factory's own
    `.authorizers()` did.
  - **The success status is the one the endpoint answers with**: `.status(201)`
    is documented as `201`, not `200`.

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

### Patch Changes

- [`dce9588`](https://github.com/geekmidas/toolbox/commit/dce958803067a24ec3c9ecbba2c76fd00d971904) Thanks [@geekmidas](https://github.com/geekmidas)! - Every package now agrees on every dependency version

  One hundred dependencies were realigned so that each has a single range per
  field across the repo. Thirty had disagreed with themselves — `hono` carried
  four different peer ranges, `@types/pg` four dev ranges, `@middy/core` four of
  each — which meant two packages could install two copies of the same library
  and behave differently for reasons nobody had chosen.

  Twenty-three were major bumps, and three of them broke something real:

  **OpenTelemetry 1.x → 2.x** removed `addSpanProcessor` and
  `BasicTracerProvider.register()`. Processors are constructor-only now, because a
  provider whose pipeline could be re-plumbed after it had begun producing spans
  was never safe. `NodeTracerProvider.register()` survives and is still the right
  call where the async-hooks context manager is wanted.

  **Zod 4.1 → 4.6** exposed a generator bug rather than causing one. A schema that
  _is_ a registered schema now converts to a bare `$ref` where it used to be
  inlined, and `OpenApiTsGenerator` turned that into `export type User = User` — a
  circular alias that is not a type. The def it points at was already being
  emitted; the generator now leaves the declaration to it. 4.6 also collapses a
  union of primitives to a `type` array instead of `anyOf`, which is the 2020-12
  spelling this project already emits.

  **better-auth 1.7** removed `runAdapterTest`, the conformance harness
  `memoryAdapter` was tested with. There is nothing to repair — the API is gone —
  so that suite is skipped with the gap recorded rather than deleted, because a
  deleted file would not say that `memoryAdapter` now has no test.

  Not included: the build and test toolchain — TypeScript, Vitest, Vite,
  Storybook — and `expo-secure-store`, whose version tracks an Expo SDK release
  train. Those replace how every package compiles and runs, and belong where a
  failure has one candidate cause instead of twenty-eight.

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

## 1.0.4

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.

## 1.0.3

### Patch Changes

- [#7](https://github.com/geekmidas/toolbox/pull/7) [`e0d06b3`](https://github.com/geekmidas/toolbox/commit/e0d06b38dfd275758f7955f5754900ab78779302) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(constructs): allow endpoint handlers to return the output schema's input type

  Endpoint handlers previously had to return the output schema's _parsed_ type
  (`InferStandardSchema`). When an output schema coerces its value (e.g. a `Date`
  serialized to an ISO `string`, or an applied default), that forced handlers to
  pre-coerce values themselves even though the schema would do it on the way out.

  A new `InferStandardSchemaInput` type is added to `@geekmidas/schema`, exposing a
  Standard Schema's _input_ type (`StandardSchemaV1.InferInput`). `Endpoint`'s
  handler return type now uses it, so handlers may return the looser pre-coercion
  input while consumers (`EndpointOutput` and the generated client) still see the
  narrower parsed output type.

## 1.0.2

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

## 1.0.1

### Patch Changes

- 🐛 [`aeba918`](https://github.com/geekmidas/toolbox/commit/aeba918fc258f6ccdb96b8273b2bc01bd2190553) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix schema, openapi generation and events testkit

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

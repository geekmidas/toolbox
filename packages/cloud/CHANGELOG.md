# @geekmidas/cloud

## 10.0.0-alpha.228

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.228
  - @geekmidas/envkit@10.0.0-alpha.228
  - @geekmidas/events@10.0.0-alpha.228
  - @geekmidas/manifest@10.0.0-alpha.228
  - @geekmidas/storage@10.0.0-alpha.228

## 10.0.0-alpha.227

### Minor Changes

- [#689](https://github.com/geekmidas/toolbox/pull/689) [`8a76e7d`](https://github.com/geekmidas/toolbox/commit/8a76e7dfce1bf397550f0d036d36d8ab472998c2) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Custom constructs and providers from a package.
  - ✨ `defineConstruct` adds a kind of construct (`@acme/newsletter`). `defineProvider` and `defineCloud`, from `@geekmidas/cli/extend`, add what creates it and how gkm signs in. `gkm login --provider <cloud>` works for a package's cloud.
  - A construct chooses its own provider with `provider`: a value, or a function of `{ stage, env }`. Two constructs of one kind can be on different providers on the same stage.
  - `deploy()` takes `providers`, which win over the constructs' own, and clouds' credentials by name.
  - `isConstruct` is the one check for a construct, by a registered symbol and its shape. A construct written by hand needs `markConstruct`; without it, discovery fails with `ConstructIncomplete`.
  - `deploy.<kind>.<stage>` is deprecated. It is the default for a construct that names no provider.

### Patch Changes

- Updated dependencies [[`8a76e7d`](https://github.com/geekmidas/toolbox/commit/8a76e7dfce1bf397550f0d036d36d8ab472998c2)]:
  - @geekmidas/envkit@10.0.0-alpha.227
  - @geekmidas/manifest@10.0.0-alpha.227
  - @geekmidas/db@10.0.0-alpha.227
  - @geekmidas/events@10.0.0-alpha.227
  - @geekmidas/storage@10.0.0-alpha.227

## 10.0.0-alpha.226

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.226
  - @geekmidas/envkit@10.0.0-alpha.226
  - @geekmidas/events@10.0.0-alpha.226
  - @geekmidas/manifest@10.0.0-alpha.226
  - @geekmidas/storage@10.0.0-alpha.226

## 10.0.0-alpha.225

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.225
  - @geekmidas/envkit@10.0.0-alpha.225
  - @geekmidas/events@10.0.0-alpha.225
  - @geekmidas/manifest@10.0.0-alpha.225
  - @geekmidas/storage@10.0.0-alpha.225

## 10.0.0-alpha.224

### Patch Changes

- Updated dependencies [[`710cc7c`](https://github.com/geekmidas/toolbox/commit/710cc7ce62283ff80b76b0603b78a308505d49c6)]:
  - @geekmidas/manifest@10.0.0-alpha.224
  - @geekmidas/db@10.0.0-alpha.224
  - @geekmidas/envkit@10.0.0-alpha.224
  - @geekmidas/events@10.0.0-alpha.224
  - @geekmidas/storage@10.0.0-alpha.224

## 10.0.0-alpha.223

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.223
  - @geekmidas/envkit@10.0.0-alpha.223
  - @geekmidas/events@10.0.0-alpha.223
  - @geekmidas/manifest@10.0.0-alpha.223
  - @geekmidas/storage@10.0.0-alpha.223

## 10.0.0-alpha.222

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.222
  - @geekmidas/envkit@10.0.0-alpha.222
  - @geekmidas/events@10.0.0-alpha.222
  - @geekmidas/manifest@10.0.0-alpha.222
  - @geekmidas/storage@10.0.0-alpha.222

## 10.0.0-alpha.221

### Patch Changes

- [#663](https://github.com/geekmidas/toolbox/pull/663) [`c8ce334`](https://github.com/geekmidas/toolbox/commit/c8ce334a3653d232bb3c8632fddcf87bf52385b4) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare API error documentation on a site with `.documentsErrorsOf(api, { path })`. Error responses and OpenAPI use the site’s planned URL for the current stage without adding an app dependency. Migrate the alpha object form of `typeBase` to the site's declaration; string prefixes for external documentation still work.

- Updated dependencies [[`c8ce334`](https://github.com/geekmidas/toolbox/commit/c8ce334a3653d232bb3c8632fddcf87bf52385b4)]:
  - @geekmidas/manifest@10.0.0-alpha.221
  - @geekmidas/db@10.0.0-alpha.221
  - @geekmidas/envkit@10.0.0-alpha.221
  - @geekmidas/events@10.0.0-alpha.221
  - @geekmidas/storage@10.0.0-alpha.221

## 10.0.0-alpha.220

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.220
  - @geekmidas/envkit@10.0.0-alpha.220
  - @geekmidas/events@10.0.0-alpha.220
  - @geekmidas/manifest@10.0.0-alpha.220
  - @geekmidas/storage@10.0.0-alpha.220

## 10.0.0-alpha.219

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.219
  - @geekmidas/envkit@10.0.0-alpha.219
  - @geekmidas/events@10.0.0-alpha.219
  - @geekmidas/manifest@10.0.0-alpha.219
  - @geekmidas/storage@10.0.0-alpha.219

## 10.0.0-alpha.218

### Patch Changes

- [`716dfba`](https://github.com/geekmidas/toolbox/commit/716dfba959083eb27a6417e37f7bbfdc4d03c7c3) Thanks [@geekmidas](https://github.com/geekmidas)! - Use a declared site's public URL as the problem type base for REST APIs and Better Auth. Export the stage's OpenAPI JSON with `gkm openapi --stage <stage>`.

- Updated dependencies [[`716dfba`](https://github.com/geekmidas/toolbox/commit/716dfba959083eb27a6417e37f7bbfdc4d03c7c3)]:
  - @geekmidas/manifest@10.0.0-alpha.218
  - @geekmidas/db@10.0.0-alpha.218
  - @geekmidas/envkit@10.0.0-alpha.218
  - @geekmidas/events@10.0.0-alpha.218
  - @geekmidas/storage@10.0.0-alpha.218

## 10.0.0-alpha.217

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.217
  - @geekmidas/envkit@10.0.0-alpha.217
  - @geekmidas/events@10.0.0-alpha.217
  - @geekmidas/manifest@10.0.0-alpha.217
  - @geekmidas/storage@10.0.0-alpha.217

## 10.0.0-alpha.216

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.216
  - @geekmidas/envkit@10.0.0-alpha.216
  - @geekmidas/events@10.0.0-alpha.216
  - @geekmidas/manifest@10.0.0-alpha.216
  - @geekmidas/storage@10.0.0-alpha.216

## 10.0.0-alpha.215

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.215
  - @geekmidas/envkit@10.0.0-alpha.215
  - @geekmidas/events@10.0.0-alpha.215
  - @geekmidas/manifest@10.0.0-alpha.215
  - @geekmidas/storage@10.0.0-alpha.215

## 10.0.0-alpha.214

### Patch Changes

- [#611](https://github.com/geekmidas/toolbox/pull/611) [`5909738`](https://github.com/geekmidas/toolbox/commit/5909738c5a13efe69f6a052bf5be91c724e502b5) Thanks [@geekmidas](https://github.com/geekmidas)! - Return environment read metadata as an `Environment` record from handler
  `getEnvironment()` and CLI app sniffing. Generated handler metadata uses the same
  record. Check each entry's `required` field to identify optional reads. The
  `markOptional` and `--mark-optional` options were removed.

  For handwritten SST configuration, use an `Environment` record when a read is optional. An array of names represents required reads.

  Custom implementations of the structural `Construct` interface now implement `environment(reader)`. Return the environment values the requesting side receives, or an empty record when it receives none.

- Updated dependencies [[`5909738`](https://github.com/geekmidas/toolbox/commit/5909738c5a13efe69f6a052bf5be91c724e502b5)]:
  - @geekmidas/envkit@10.0.0-alpha.214
  - @geekmidas/manifest@10.0.0-alpha.214
  - @geekmidas/db@10.0.0-alpha.214
  - @geekmidas/events@10.0.0-alpha.214
  - @geekmidas/storage@10.0.0-alpha.214

## 10.0.0-alpha.213

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.213
  - @geekmidas/envkit@10.0.0-alpha.213
  - @geekmidas/events@10.0.0-alpha.213
  - @geekmidas/manifest@10.0.0-alpha.213
  - @geekmidas/storage@10.0.0-alpha.213

## 10.0.0-alpha.212

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.212
  - @geekmidas/envkit@10.0.0-alpha.212
  - @geekmidas/events@10.0.0-alpha.212
  - @geekmidas/manifest@10.0.0-alpha.212
  - @geekmidas/storage@10.0.0-alpha.212

## 10.0.0-alpha.211

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.211
  - @geekmidas/envkit@10.0.0-alpha.211
  - @geekmidas/events@10.0.0-alpha.211
  - @geekmidas/manifest@10.0.0-alpha.211
  - @geekmidas/storage@10.0.0-alpha.211

## 10.0.0-alpha.210

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.210
  - @geekmidas/envkit@10.0.0-alpha.210
  - @geekmidas/events@10.0.0-alpha.210
  - @geekmidas/manifest@10.0.0-alpha.210
  - @geekmidas/storage@10.0.0-alpha.210

## 10.0.0-alpha.209

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.209
  - @geekmidas/envkit@10.0.0-alpha.209
  - @geekmidas/events@10.0.0-alpha.209
  - @geekmidas/manifest@10.0.0-alpha.209
  - @geekmidas/storage@10.0.0-alpha.209

## 10.0.0-alpha.208

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.208
  - @geekmidas/envkit@10.0.0-alpha.208
  - @geekmidas/events@10.0.0-alpha.208
  - @geekmidas/manifest@10.0.0-alpha.208
  - @geekmidas/storage@10.0.0-alpha.208

## 10.0.0-alpha.207

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.207
  - @geekmidas/envkit@10.0.0-alpha.207
  - @geekmidas/events@10.0.0-alpha.207
  - @geekmidas/manifest@10.0.0-alpha.207
  - @geekmidas/storage@10.0.0-alpha.207

## 10.0.0-alpha.206

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.206
  - @geekmidas/envkit@10.0.0-alpha.206
  - @geekmidas/events@10.0.0-alpha.206
  - @geekmidas/manifest@10.0.0-alpha.206
  - @geekmidas/storage@10.0.0-alpha.206

## 10.0.0-alpha.205

### Patch Changes

- Updated dependencies [[`dca6c94`](https://github.com/geekmidas/toolbox/commit/dca6c942f9dad490fbc54fe6a789353acc3cb107)]:
  - @geekmidas/manifest@10.0.0-alpha.205
  - @geekmidas/db@10.0.0-alpha.205
  - @geekmidas/envkit@10.0.0-alpha.205
  - @geekmidas/events@10.0.0-alpha.205
  - @geekmidas/storage@10.0.0-alpha.205

## 10.0.0-alpha.204

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.204
  - @geekmidas/envkit@10.0.0-alpha.204
  - @geekmidas/events@10.0.0-alpha.204
  - @geekmidas/manifest@10.0.0-alpha.204
  - @geekmidas/storage@10.0.0-alpha.204

## 10.0.0-alpha.203

### Minor Changes

- [#589](https://github.com/geekmidas/toolbox/pull/589) [`4176b8f`](https://github.com/geekmidas/toolbox/commit/4176b8fdc7dfff8b83a34df216aeeea8fcd24f5f) Thanks [@geekmidas](https://github.com/geekmidas)! - Node.js 26 is the minimum. `engines` says `>=26`, CI and `.nvmrc` run 26.13.1, `gkm init` scaffolds `@types/node` 26 and generated CI workflows set up Node 26. SST Lambdas default to the `nodejs26.x` runtime.

  OpenTelemetry moves to SDK 3 (`@opentelemetry/api` 1.10, stable packages 3.1, experimental 0.301). `@opentelemetry/sdk-trace` replaces `@opentelemetry/sdk-trace-base` and `@opentelemetry/sdk-trace-node` in `@geekmidas/telescope`'s optional peers and in the packages a Telemetry construct needs installed — swap them in your app. `@geekmidas/logger` emits through the logs API in `@opentelemetry/api`, which absorbed `@opentelemetry/api-logs`.

  Security: `@hono/node-server` 2.1 (path-based access-control bypasses fixed in 1.19.10–2.1.6), `better-auth` 1.7.29, `hono` 4.13.23, `zod` 4.6.7, `nodemailer` 10.6, `node-forge` 1.4.4 and `qs` 6.17 — each past a published advisory against the version it replaces.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.203
  - @geekmidas/envkit@10.0.0-alpha.203
  - @geekmidas/events@10.0.0-alpha.203
  - @geekmidas/manifest@10.0.0-alpha.203
  - @geekmidas/storage@10.0.0-alpha.203

## 10.0.0-alpha.202

### Patch Changes

- Updated dependencies [[`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d), [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d)]:
  - @geekmidas/manifest@10.0.0-alpha.202
  - @geekmidas/events@10.0.0-alpha.202
  - @geekmidas/db@10.0.0-alpha.202
  - @geekmidas/envkit@10.0.0-alpha.202
  - @geekmidas/storage@10.0.0-alpha.202

## 10.0.0-alpha.201

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.201
  - @geekmidas/envkit@10.0.0-alpha.201
  - @geekmidas/events@10.0.0-alpha.201
  - @geekmidas/manifest@10.0.0-alpha.201
  - @geekmidas/storage@10.0.0-alpha.201

## 10.0.0-alpha.200

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.200
  - @geekmidas/envkit@10.0.0-alpha.200
  - @geekmidas/events@10.0.0-alpha.200
  - @geekmidas/manifest@10.0.0-alpha.200
  - @geekmidas/storage@10.0.0-alpha.200

## 10.0.0-alpha.199

### Patch Changes

- Updated dependencies [[`17018c9`](https://github.com/geekmidas/toolbox/commit/17018c9cedbd3d7da1e905f329609df442ff43e3)]:
  - @geekmidas/manifest@10.0.0-alpha.199
  - @geekmidas/db@10.0.0-alpha.199
  - @geekmidas/envkit@10.0.0-alpha.199
  - @geekmidas/events@10.0.0-alpha.199
  - @geekmidas/storage@10.0.0-alpha.199

## 10.0.0-alpha.198

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.198
  - @geekmidas/envkit@10.0.0-alpha.198
  - @geekmidas/events@10.0.0-alpha.198
  - @geekmidas/manifest@10.0.0-alpha.198
  - @geekmidas/storage@10.0.0-alpha.198

## 10.0.0-alpha.197

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.197
  - @geekmidas/envkit@10.0.0-alpha.197
  - @geekmidas/events@10.0.0-alpha.197
  - @geekmidas/manifest@10.0.0-alpha.197
  - @geekmidas/storage@10.0.0-alpha.197

## 10.0.0-alpha.196

### Patch Changes

- Updated dependencies [[`dfbdd8d`](https://github.com/geekmidas/toolbox/commit/dfbdd8d844e0bb302ee7a7d5ea5744d7dc057bfb)]:
  - @geekmidas/manifest@10.0.0-alpha.196
  - @geekmidas/db@10.0.0-alpha.196
  - @geekmidas/envkit@10.0.0-alpha.196
  - @geekmidas/events@10.0.0-alpha.196
  - @geekmidas/storage@10.0.0-alpha.196

## 10.0.0-alpha.195

### Patch Changes

- Updated dependencies [[`46bdbb3`](https://github.com/geekmidas/toolbox/commit/46bdbb36b1f6b7f42a5ac6f65addf7801895e36e)]:
  - @geekmidas/manifest@10.0.0-alpha.195
  - @geekmidas/db@10.0.0-alpha.195
  - @geekmidas/envkit@10.0.0-alpha.195
  - @geekmidas/events@10.0.0-alpha.195
  - @geekmidas/storage@10.0.0-alpha.195

## 10.0.0-alpha.194

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.194
  - @geekmidas/envkit@10.0.0-alpha.194
  - @geekmidas/events@10.0.0-alpha.194
  - @geekmidas/manifest@10.0.0-alpha.194
  - @geekmidas/storage@10.0.0-alpha.194

## 10.0.0-alpha.193

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.193
  - @geekmidas/envkit@10.0.0-alpha.193
  - @geekmidas/events@10.0.0-alpha.193
  - @geekmidas/manifest@10.0.0-alpha.193
  - @geekmidas/storage@10.0.0-alpha.193

## 10.0.0-alpha.192

### Patch Changes

- Updated dependencies [[`6022ce3`](https://github.com/geekmidas/toolbox/commit/6022ce3c5f6c69c9ef3799344fa43cc71eabd087)]:
  - @geekmidas/manifest@10.0.0-alpha.192
  - @geekmidas/db@10.0.0-alpha.192
  - @geekmidas/envkit@10.0.0-alpha.192
  - @geekmidas/events@10.0.0-alpha.192
  - @geekmidas/storage@10.0.0-alpha.192

## 10.0.0-alpha.191

### Patch Changes

- Updated dependencies [[`989e54d`](https://github.com/geekmidas/toolbox/commit/989e54d1796a730a215ce4fc3322b087371bcac1)]:
  - @geekmidas/manifest@10.0.0-alpha.191
  - @geekmidas/db@10.0.0-alpha.191
  - @geekmidas/envkit@10.0.0-alpha.191
  - @geekmidas/events@10.0.0-alpha.191
  - @geekmidas/storage@10.0.0-alpha.191

## 10.0.0-alpha.190

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.190
  - @geekmidas/envkit@10.0.0-alpha.190
  - @geekmidas/events@10.0.0-alpha.190
  - @geekmidas/manifest@10.0.0-alpha.190
  - @geekmidas/storage@10.0.0-alpha.190

## 10.0.0-alpha.189

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.189
  - @geekmidas/envkit@10.0.0-alpha.189
  - @geekmidas/events@10.0.0-alpha.189
  - @geekmidas/manifest@10.0.0-alpha.189
  - @geekmidas/storage@10.0.0-alpha.189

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

### Patch Changes

- Updated dependencies [[`076daf0`](https://github.com/geekmidas/toolbox/commit/076daf034063ae04877f5876cd6428238ad5a42d)]:
  - @geekmidas/manifest@10.0.0-alpha.188
  - @geekmidas/db@10.0.0-alpha.188
  - @geekmidas/envkit@10.0.0-alpha.188
  - @geekmidas/events@10.0.0-alpha.188
  - @geekmidas/storage@10.0.0-alpha.188

## 10.0.0-alpha.187

### Patch Changes

- Updated dependencies [[`243d10a`](https://github.com/geekmidas/toolbox/commit/243d10ad2a5a27ebe70d85c45c9869f3c3342f56)]:
  - @geekmidas/manifest@10.0.0-alpha.187
  - @geekmidas/db@10.0.0-alpha.187
  - @geekmidas/envkit@10.0.0-alpha.187
  - @geekmidas/events@10.0.0-alpha.187
  - @geekmidas/storage@10.0.0-alpha.187

## 10.0.0-alpha.186

### Patch Changes

- Updated dependencies [[`4011635`](https://github.com/geekmidas/toolbox/commit/4011635bbd9094fcdf5fee46512c4c9c2f0dbd1b)]:
  - @geekmidas/storage@10.0.0-alpha.186
  - @geekmidas/db@10.0.0-alpha.186
  - @geekmidas/envkit@10.0.0-alpha.186
  - @geekmidas/events@10.0.0-alpha.186
  - @geekmidas/manifest@10.0.0-alpha.186

## 10.0.0-alpha.185

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.185
  - @geekmidas/envkit@10.0.0-alpha.185
  - @geekmidas/events@10.0.0-alpha.185
  - @geekmidas/manifest@10.0.0-alpha.185
  - @geekmidas/storage@10.0.0-alpha.185

## 10.0.0-alpha.184

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.184
  - @geekmidas/envkit@10.0.0-alpha.184
  - @geekmidas/events@10.0.0-alpha.184
  - @geekmidas/manifest@10.0.0-alpha.184
  - @geekmidas/storage@10.0.0-alpha.184

## 10.0.0-alpha.183

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.183
  - @geekmidas/envkit@10.0.0-alpha.183
  - @geekmidas/events@10.0.0-alpha.183
  - @geekmidas/manifest@10.0.0-alpha.183
  - @geekmidas/storage@10.0.0-alpha.183

## 10.0.0-alpha.182

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.182
  - @geekmidas/envkit@10.0.0-alpha.182
  - @geekmidas/events@10.0.0-alpha.182
  - @geekmidas/manifest@10.0.0-alpha.182
  - @geekmidas/storage@10.0.0-alpha.182

## 10.0.0-alpha.181

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.181
  - @geekmidas/envkit@10.0.0-alpha.181
  - @geekmidas/events@10.0.0-alpha.181
  - @geekmidas/manifest@10.0.0-alpha.181
  - @geekmidas/storage@10.0.0-alpha.181

## 10.0.0-alpha.180

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.180
  - @geekmidas/envkit@10.0.0-alpha.180
  - @geekmidas/events@10.0.0-alpha.180
  - @geekmidas/manifest@10.0.0-alpha.180
  - @geekmidas/storage@10.0.0-alpha.180

## 10.0.0-alpha.179

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.179
  - @geekmidas/envkit@10.0.0-alpha.179
  - @geekmidas/events@10.0.0-alpha.179
  - @geekmidas/manifest@10.0.0-alpha.179
  - @geekmidas/storage@10.0.0-alpha.179

## 10.0.0-alpha.178

### Patch Changes

- Updated dependencies [[`8b944c3`](https://github.com/geekmidas/toolbox/commit/8b944c31c3839325cb7497f4573eedb4d81d0986)]:
  - @geekmidas/manifest@10.0.0-alpha.178
  - @geekmidas/db@10.0.0-alpha.178
  - @geekmidas/envkit@10.0.0-alpha.178
  - @geekmidas/events@10.0.0-alpha.178
  - @geekmidas/storage@10.0.0-alpha.178

## 10.0.0-alpha.177

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.177
  - @geekmidas/envkit@10.0.0-alpha.177
  - @geekmidas/events@10.0.0-alpha.177
  - @geekmidas/manifest@10.0.0-alpha.177
  - @geekmidas/storage@10.0.0-alpha.177

## 10.0.0-alpha.176

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.176
  - @geekmidas/envkit@10.0.0-alpha.176
  - @geekmidas/events@10.0.0-alpha.176
  - @geekmidas/manifest@10.0.0-alpha.176
  - @geekmidas/storage@10.0.0-alpha.176

## 10.0.0-alpha.175

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.175
  - @geekmidas/envkit@10.0.0-alpha.175
  - @geekmidas/events@10.0.0-alpha.175
  - @geekmidas/manifest@10.0.0-alpha.175
  - @geekmidas/storage@10.0.0-alpha.175

## 10.0.0-alpha.174

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.174
  - @geekmidas/envkit@10.0.0-alpha.174
  - @geekmidas/events@10.0.0-alpha.174
  - @geekmidas/manifest@10.0.0-alpha.174
  - @geekmidas/storage@10.0.0-alpha.174

## 10.0.0-alpha.173

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.173
  - @geekmidas/envkit@10.0.0-alpha.173
  - @geekmidas/events@10.0.0-alpha.173
  - @geekmidas/manifest@10.0.0-alpha.173
  - @geekmidas/storage@10.0.0-alpha.173

## 10.0.0-alpha.172

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.172
  - @geekmidas/envkit@10.0.0-alpha.172
  - @geekmidas/events@10.0.0-alpha.172
  - @geekmidas/manifest@10.0.0-alpha.172
  - @geekmidas/storage@10.0.0-alpha.172

## 10.0.0-alpha.171

### Patch Changes

- Updated dependencies [[`aa317b1`](https://github.com/geekmidas/toolbox/commit/aa317b1bf07ad85e1b9d7b4fdb373e60c1e1092e), [`abffb23`](https://github.com/geekmidas/toolbox/commit/abffb2309652bfd805e7d59b212e2df09b0a095c)]:
  - @geekmidas/manifest@10.0.0-alpha.171
  - @geekmidas/db@10.0.0-alpha.171
  - @geekmidas/envkit@10.0.0-alpha.171
  - @geekmidas/events@10.0.0-alpha.171
  - @geekmidas/storage@10.0.0-alpha.171

## 10.0.0-alpha.170

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.170
  - @geekmidas/envkit@10.0.0-alpha.170
  - @geekmidas/events@10.0.0-alpha.170
  - @geekmidas/manifest@10.0.0-alpha.170
  - @geekmidas/storage@10.0.0-alpha.170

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

- Updated dependencies [[`7c17e1b`](https://github.com/geekmidas/toolbox/commit/7c17e1bd26eef73575c333fcb6c56275648f1784), [`367b61e`](https://github.com/geekmidas/toolbox/commit/367b61e647ae7b00d2d9fe8413ceefbe835e867e)]:
  - @geekmidas/manifest@10.0.0-alpha.169
  - @geekmidas/db@10.0.0-alpha.169
  - @geekmidas/envkit@10.0.0-alpha.169
  - @geekmidas/events@10.0.0-alpha.169
  - @geekmidas/storage@10.0.0-alpha.169

## 10.0.0-alpha.168

### Patch Changes

- [#414](https://github.com/geekmidas/toolbox/pull/414) [`b9c695e`](https://github.com/geekmidas/toolbox/commit/b9c695e202205157619ab437cfe78dbc8ae69543) Thanks [@geekmidas](https://github.com/geekmidas)! - One derivation for every manifest value:
  - **`publicValues()`** is the one walk of a site's or app's edges that every target makes. `publicEnvFor`, `imageOriginSources` and the AWS target's site build now read it instead of each walking the edges themselves.
  - **`PublicDeclaration`** is the base a site and a mobile app share, with `isPublicDeclaration()` to test for one.
  - **`provideKey` is no longer exported** from `@geekmidas/manifest`. Every provided key comes from `providedKeyFor(id, kind, role)`, which knows each kind's naming rule. Code that imported `provideKey` moves to `providedKeyFor`, or to `environmentCase` for a name that isn't a provided key.

  No env key or value changes.

- Updated dependencies [[`b9c695e`](https://github.com/geekmidas/toolbox/commit/b9c695e202205157619ab437cfe78dbc8ae69543)]:
  - @geekmidas/manifest@10.0.0-alpha.168
  - @geekmidas/db@10.0.0-alpha.168
  - @geekmidas/envkit@10.0.0-alpha.168
  - @geekmidas/events@10.0.0-alpha.168
  - @geekmidas/storage@10.0.0-alpha.168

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

- Updated dependencies [[`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8), [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8), [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8)]:
  - @geekmidas/manifest@10.0.0-alpha.167
  - @geekmidas/envkit@10.0.0-alpha.167
  - @geekmidas/storage@10.0.0-alpha.167
  - @geekmidas/db@10.0.0-alpha.167
  - @geekmidas/events@10.0.0-alpha.167

## 10.0.0-alpha.166

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.166
  - @geekmidas/envkit@10.0.0-alpha.166
  - @geekmidas/events@10.0.0-alpha.166
  - @geekmidas/manifest@10.0.0-alpha.166
  - @geekmidas/storage@10.0.0-alpha.166

## 10.0.0-alpha.165

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.165
  - @geekmidas/envkit@10.0.0-alpha.165
  - @geekmidas/events@10.0.0-alpha.165
  - @geekmidas/manifest@10.0.0-alpha.165
  - @geekmidas/storage@10.0.0-alpha.165

## 10.0.0-alpha.164

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.164
  - @geekmidas/envkit@10.0.0-alpha.164
  - @geekmidas/events@10.0.0-alpha.164
  - @geekmidas/manifest@10.0.0-alpha.164
  - @geekmidas/storage@10.0.0-alpha.164

## 10.0.0-alpha.163

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.163
  - @geekmidas/envkit@10.0.0-alpha.163
  - @geekmidas/events@10.0.0-alpha.163
  - @geekmidas/manifest@10.0.0-alpha.163
  - @geekmidas/storage@10.0.0-alpha.163

## 10.0.0-alpha.162

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.162
  - @geekmidas/envkit@10.0.0-alpha.162
  - @geekmidas/events@10.0.0-alpha.162
  - @geekmidas/manifest@10.0.0-alpha.162
  - @geekmidas/storage@10.0.0-alpha.162

## 10.0.0-alpha.161

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.161
  - @geekmidas/envkit@10.0.0-alpha.161
  - @geekmidas/events@10.0.0-alpha.161
  - @geekmidas/manifest@10.0.0-alpha.161
  - @geekmidas/storage@10.0.0-alpha.161

## 10.0.0-alpha.160

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.160
  - @geekmidas/envkit@10.0.0-alpha.160
  - @geekmidas/events@10.0.0-alpha.160
  - @geekmidas/manifest@10.0.0-alpha.160
  - @geekmidas/storage@10.0.0-alpha.160

## 10.0.0-alpha.159

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.159
  - @geekmidas/envkit@10.0.0-alpha.159
  - @geekmidas/events@10.0.0-alpha.159
  - @geekmidas/manifest@10.0.0-alpha.159
  - @geekmidas/storage@10.0.0-alpha.159

## 10.0.0-alpha.158

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.158
  - @geekmidas/envkit@10.0.0-alpha.158
  - @geekmidas/events@10.0.0-alpha.158
  - @geekmidas/manifest@10.0.0-alpha.158
  - @geekmidas/storage@10.0.0-alpha.158

## 10.0.0-alpha.157

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.157
  - @geekmidas/envkit@10.0.0-alpha.157
  - @geekmidas/events@10.0.0-alpha.157
  - @geekmidas/manifest@10.0.0-alpha.157
  - @geekmidas/storage@10.0.0-alpha.157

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

### Patch Changes

- Updated dependencies [[`66e2a01`](https://github.com/geekmidas/toolbox/commit/66e2a010081a266441770f0a6fb70eb885f7f647), [`bd9cd6e`](https://github.com/geekmidas/toolbox/commit/bd9cd6e694622a6bd46b46b429fa14811a33a576), [`a9cc445`](https://github.com/geekmidas/toolbox/commit/a9cc44542412a86ab03f36de02358051058f21e8)]:
  - @geekmidas/events@10.0.0-alpha.156
  - @geekmidas/manifest@10.0.0-alpha.156
  - @geekmidas/envkit@10.0.0-alpha.156
  - @geekmidas/db@10.0.0-alpha.156
  - @geekmidas/storage@10.0.0-alpha.156

## 10.0.0-alpha.155

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.155
  - @geekmidas/envkit@10.0.0-alpha.155
  - @geekmidas/events@10.0.0-alpha.155
  - @geekmidas/manifest@10.0.0-alpha.155
  - @geekmidas/storage@10.0.0-alpha.155

## 10.0.0-alpha.154

### Patch Changes

- Updated dependencies [[`24c4648`](https://github.com/geekmidas/toolbox/commit/24c46483ef2d3e30eece1dddd2486cd39ad985b3)]:
  - @geekmidas/manifest@10.0.0-alpha.154
  - @geekmidas/db@10.0.0-alpha.154
  - @geekmidas/envkit@10.0.0-alpha.154
  - @geekmidas/events@10.0.0-alpha.154
  - @geekmidas/storage@10.0.0-alpha.154

## 10.0.0-alpha.153

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.153
  - @geekmidas/envkit@10.0.0-alpha.153
  - @geekmidas/events@10.0.0-alpha.153
  - @geekmidas/manifest@10.0.0-alpha.153
  - @geekmidas/storage@10.0.0-alpha.153

## 10.0.0-alpha.152

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.152
  - @geekmidas/envkit@10.0.0-alpha.152
  - @geekmidas/events@10.0.0-alpha.152
  - @geekmidas/manifest@10.0.0-alpha.152
  - @geekmidas/storage@10.0.0-alpha.152

## 10.0.0-alpha.151

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.151
  - @geekmidas/envkit@10.0.0-alpha.151
  - @geekmidas/events@10.0.0-alpha.151
  - @geekmidas/manifest@10.0.0-alpha.151
  - @geekmidas/storage@10.0.0-alpha.151

## 10.0.0-alpha.150

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.150
  - @geekmidas/envkit@10.0.0-alpha.150
  - @geekmidas/events@10.0.0-alpha.150
  - @geekmidas/manifest@10.0.0-alpha.150
  - @geekmidas/storage@10.0.0-alpha.150

## 10.0.0-alpha.149

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.149
  - @geekmidas/envkit@10.0.0-alpha.149
  - @geekmidas/events@10.0.0-alpha.149
  - @geekmidas/manifest@10.0.0-alpha.149
  - @geekmidas/storage@10.0.0-alpha.149

## 10.0.0-alpha.148

### Patch Changes

- Updated dependencies [[`74894c6`](https://github.com/geekmidas/toolbox/commit/74894c66a94574ff317cb8c52999c90ffca4a90a)]:
  - @geekmidas/manifest@10.0.0-alpha.148
  - @geekmidas/db@10.0.0-alpha.148
  - @geekmidas/envkit@10.0.0-alpha.148
  - @geekmidas/events@10.0.0-alpha.148
  - @geekmidas/storage@10.0.0-alpha.148

## 10.0.0-alpha.147

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.147
  - @geekmidas/envkit@10.0.0-alpha.147
  - @geekmidas/events@10.0.0-alpha.147
  - @geekmidas/manifest@10.0.0-alpha.147
  - @geekmidas/storage@10.0.0-alpha.147

## 10.0.0-alpha.146

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.146
  - @geekmidas/envkit@10.0.0-alpha.146
  - @geekmidas/events@10.0.0-alpha.146
  - @geekmidas/manifest@10.0.0-alpha.146
  - @geekmidas/storage@10.0.0-alpha.146

## 10.0.0-alpha.145

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.145
  - @geekmidas/envkit@10.0.0-alpha.145
  - @geekmidas/events@10.0.0-alpha.145
  - @geekmidas/manifest@10.0.0-alpha.145
  - @geekmidas/storage@10.0.0-alpha.145

## 10.0.0-alpha.144

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.144
  - @geekmidas/envkit@10.0.0-alpha.144
  - @geekmidas/events@10.0.0-alpha.144
  - @geekmidas/manifest@10.0.0-alpha.144
  - @geekmidas/storage@10.0.0-alpha.144

## 10.0.0-alpha.143

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.143
  - @geekmidas/envkit@10.0.0-alpha.143
  - @geekmidas/events@10.0.0-alpha.143
  - @geekmidas/manifest@10.0.0-alpha.143
  - @geekmidas/storage@10.0.0-alpha.143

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

### Patch Changes

- Updated dependencies [[`d0ea869`](https://github.com/geekmidas/toolbox/commit/d0ea8696743eab05747315ba622eec4e2754ad5b)]:
  - @geekmidas/envkit@10.0.0-alpha.142
  - @geekmidas/db@10.0.0-alpha.142
  - @geekmidas/events@10.0.0-alpha.142
  - @geekmidas/manifest@10.0.0-alpha.142
  - @geekmidas/storage@10.0.0-alpha.142

## 10.0.0-alpha.141

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.141
  - @geekmidas/envkit@10.0.0-alpha.141
  - @geekmidas/events@10.0.0-alpha.141
  - @geekmidas/manifest@10.0.0-alpha.141
  - @geekmidas/storage@10.0.0-alpha.141

## 10.0.0-alpha.140

### Patch Changes

- Updated dependencies [[`a452053`](https://github.com/geekmidas/toolbox/commit/a452053e6e9dcc7eab62639a55f1aa3ca2215088)]:
  - @geekmidas/manifest@10.0.0-alpha.140
  - @geekmidas/db@10.0.0-alpha.140
  - @geekmidas/envkit@10.0.0-alpha.140
  - @geekmidas/events@10.0.0-alpha.140
  - @geekmidas/storage@10.0.0-alpha.140

## 10.0.0-alpha.139

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.139
  - @geekmidas/envkit@10.0.0-alpha.139
  - @geekmidas/events@10.0.0-alpha.139
  - @geekmidas/manifest@10.0.0-alpha.139
  - @geekmidas/storage@10.0.0-alpha.139

## 10.0.0-alpha.138

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.138
  - @geekmidas/envkit@10.0.0-alpha.138
  - @geekmidas/events@10.0.0-alpha.138
  - @geekmidas/manifest@10.0.0-alpha.138
  - @geekmidas/storage@10.0.0-alpha.138

## 10.0.0-alpha.137

### Patch Changes

- 🔥 [#338](https://github.com/geekmidas/toolbox/pull/338) [`7feb207`](https://github.com/geekmidas/toolbox/commit/7feb20741487a09863fe6ee221b7a0b21c9eee8e) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: One manifest for every command: discovery nests every handler, `.calls()` is removed
  - **Discovery writes the whole application.** Every endpoint is nested in its surface, every WebSocket route in its socket (`routes`), every cron and function as its own node, and every queue consumer and subscriber where it runs — each with the edges its `.dependsOn([...])` declares, and `owner` naming the `Worker` that runs it. `gkm dev`, `gkm exec`, `gkm test`, `gkm build` and every deploy read the same graph. Before, a surface's endpoints reached the manifest only in a `gkm build --provider aws`, and every other command carried their edges beside it in a side map only some readers saw. So locally a bucket an endpoint used had no caller, and a phone was handed `localhost` links to it (#337).
  - **A handler is its source** — `apps/api/endpoints/users.ts#createUser` — until a build that generates one handler per function points it at the generated entry. That is the only thing a build changes in the manifest (`withHandlers`, replacing `withRoutes`).
  - 🔥 **`.calls()` is removed** from `RestApi`, `WebSocketApi` and `Worker`. A handler's `.dependsOn([...])` is the edge, and also hands it the client; a worker's process reaches the edges of everything it owns.
  - **A surface's `auth` is an edge**, `{ target, kind }`, read by `dependenciesOf` — not an id with a hidden `calls` copy beside it.
  - **An auth server says it serves itself** (`servesItself: true`) instead of being inferred from a surface that listed endpoints.
  - **A file server follows its bucket onto the LAN.** On a local stage with a mobile app, a `FileServer` whose bucket a phone-facing endpoint uses links on the LAN address too: the edge is to the bucket, so #336 never moved the server.

- Updated dependencies [[`7feb207`](https://github.com/geekmidas/toolbox/commit/7feb20741487a09863fe6ee221b7a0b21c9eee8e)]:
  - @geekmidas/manifest@10.0.0-alpha.137
  - @geekmidas/db@10.0.0-alpha.137
  - @geekmidas/envkit@10.0.0-alpha.137
  - @geekmidas/events@10.0.0-alpha.137
  - @geekmidas/storage@10.0.0-alpha.137

## 10.0.0-alpha.136

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.136
  - @geekmidas/envkit@10.0.0-alpha.136
  - @geekmidas/events@10.0.0-alpha.136
  - @geekmidas/manifest@10.0.0-alpha.136
  - @geekmidas/storage@10.0.0-alpha.136

## 10.0.0-alpha.135

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.135
  - @geekmidas/envkit@10.0.0-alpha.135
  - @geekmidas/events@10.0.0-alpha.135
  - @geekmidas/manifest@10.0.0-alpha.135
  - @geekmidas/storage@10.0.0-alpha.135

## 10.0.0-alpha.134

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.134
  - @geekmidas/envkit@10.0.0-alpha.134
  - @geekmidas/events@10.0.0-alpha.134
  - @geekmidas/manifest@10.0.0-alpha.134
  - @geekmidas/storage@10.0.0-alpha.134

## 10.0.0-alpha.133

### Patch Changes

- [#321](https://github.com/geekmidas/toolbox/pull/321) [`8ad65c1`](https://github.com/geekmidas/toolbox/commit/8ad65c11318fdd91fcc732293d835a31fb53e7ac) Thanks [@geekmidas](https://github.com/geekmidas)! - A site on every subdomain deploys to AWS

  A site declared `subdomain: '*'` is now one CloudFront distribution under
  `*.<domain>`. It gets a wildcard certificate in `us-east-1`, validated
  through the stack's Route 53 zone at deploy time, and one `*.<domain>` alias
  record. Nothing is created per tenant, and the site's `hosts` route answers an
  unknown tenant. Named hosts keep their own records, which Route 53 prefers over
  the wildcard.

  The stack needs the stage's domain (`new App({ domain, hostedZoneId })`). A
  wildcard site on a stack without a domain is refused as
  `WildcardSiteNeedsDomain`, which replaces `WildcardSiteNotSupported`.
  `gkm build` writes the protected labels into the manifest's `backends`, and
  the site gets them inlined as `<ID>_PROTECTED_SUBDOMAINS`, beside
  `<ID>_DOMAIN`.

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.133
  - @geekmidas/envkit@10.0.0-alpha.133
  - @geekmidas/events@10.0.0-alpha.133
  - @geekmidas/manifest@10.0.0-alpha.133
  - @geekmidas/storage@10.0.0-alpha.133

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

- Updated dependencies [[`2905a1f`](https://github.com/geekmidas/toolbox/commit/2905a1fcb778f0c283b5b4a6eddd56398d58b119)]:
  - @geekmidas/manifest@10.0.0-alpha.132
  - @geekmidas/db@10.0.0-alpha.132
  - @geekmidas/envkit@10.0.0-alpha.132
  - @geekmidas/events@10.0.0-alpha.132
  - @geekmidas/storage@10.0.0-alpha.132

## 10.0.0-alpha.131

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.131
  - @geekmidas/envkit@10.0.0-alpha.131
  - @geekmidas/events@10.0.0-alpha.131
  - @geekmidas/manifest@10.0.0-alpha.131
  - @geekmidas/storage@10.0.0-alpha.131

## 10.0.0-alpha.130

### Patch Changes

- Updated dependencies []:
  - @geekmidas/manifest@10.0.0-alpha.130
  - @geekmidas/db@10.0.0-alpha.130
  - @geekmidas/envkit@10.0.0-alpha.130
  - @geekmidas/events@10.0.0-alpha.130
  - @geekmidas/storage@10.0.0-alpha.130

## 10.0.0-alpha.129

### Patch Changes

- Updated dependencies [[`56cd171`](https://github.com/geekmidas/toolbox/commit/56cd171801e75c0390a85075661128f0d0535511)]:
  - @geekmidas/envkit@10.0.0-alpha.129
  - @geekmidas/db@10.0.0-alpha.129
  - @geekmidas/events@10.0.0-alpha.129
  - @geekmidas/manifest@10.0.0-alpha.129
  - @geekmidas/storage@10.0.0-alpha.129

## 10.0.0-alpha.128

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.128
  - @geekmidas/envkit@10.0.0-alpha.128
  - @geekmidas/events@10.0.0-alpha.128
  - @geekmidas/manifest@10.0.0-alpha.128
  - @geekmidas/storage@10.0.0-alpha.128

## 10.0.0-alpha.127

### Patch Changes

- Updated dependencies [[`7610ab0`](https://github.com/geekmidas/toolbox/commit/7610ab05775a09648a43a8c479bfeabf373a5e36)]:
  - @geekmidas/manifest@10.0.0-alpha.127
  - @geekmidas/db@10.0.0-alpha.127
  - @geekmidas/envkit@10.0.0-alpha.127
  - @geekmidas/events@10.0.0-alpha.127
  - @geekmidas/storage@10.0.0-alpha.127

## 10.0.0-alpha.126

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.126
  - @geekmidas/envkit@10.0.0-alpha.126
  - @geekmidas/events@10.0.0-alpha.126
  - @geekmidas/manifest@10.0.0-alpha.126
  - @geekmidas/storage@10.0.0-alpha.126

## 10.0.0-alpha.125

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`474d6e5`](https://github.com/geekmidas/toolbox/commit/474d6e57726faca5fb54733c152073200c35f49f), [`120f994`](https://github.com/geekmidas/toolbox/commit/120f9948a8bea9ab9a3616a281972c81931ba55c), [`92ba72c`](https://github.com/geekmidas/toolbox/commit/92ba72c3de6a5d65e1f699f5cb66b61eadb5f875)]:
  - @geekmidas/manifest@10.0.0-alpha.125
  - @geekmidas/db@10.0.0-alpha.125
  - @geekmidas/envkit@10.0.0-alpha.125
  - @geekmidas/events@10.0.0-alpha.125
  - @geekmidas/storage@10.0.0-alpha.125

## 10.0.0-alpha.124

### Patch Changes

- Updated dependencies [[`3e51741`](https://github.com/geekmidas/toolbox/commit/3e51741d5fd226622cd4be16749a482fd20d4e34), [`1f57386`](https://github.com/geekmidas/toolbox/commit/1f57386df433108f0e074512c41a3bcef8b4df71), [`935f5e2`](https://github.com/geekmidas/toolbox/commit/935f5e2449d9527da9a63465e0da30888e8114ff), [`e53270f`](https://github.com/geekmidas/toolbox/commit/e53270fd8ee151fa2c04412fb6a48e8355e4ec07)]:
  - @geekmidas/events@10.0.0-alpha.124
  - @geekmidas/manifest@10.0.0-alpha.124
  - @geekmidas/storage@10.0.0-alpha.124
  - @geekmidas/db@10.0.0-alpha.124
  - @geekmidas/envkit@10.0.0-alpha.124

## 10.0.0-alpha.123

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.123
  - @geekmidas/envkit@10.0.0-alpha.123
  - @geekmidas/events@10.0.0-alpha.123
  - @geekmidas/manifest@10.0.0-alpha.123
  - @geekmidas/storage@10.0.0-alpha.123

## 10.0.0-alpha.122

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.122
  - @geekmidas/envkit@10.0.0-alpha.122
  - @geekmidas/events@10.0.0-alpha.122
  - @geekmidas/manifest@10.0.0-alpha.122
  - @geekmidas/storage@10.0.0-alpha.122

## 10.0.0-alpha.121

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.121
  - @geekmidas/envkit@10.0.0-alpha.121
  - @geekmidas/events@10.0.0-alpha.121
  - @geekmidas/manifest@10.0.0-alpha.121
  - @geekmidas/storage@10.0.0-alpha.121

## 10.0.0-alpha.120

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.120
  - @geekmidas/envkit@10.0.0-alpha.120
  - @geekmidas/events@10.0.0-alpha.120
  - @geekmidas/manifest@10.0.0-alpha.120
  - @geekmidas/storage@10.0.0-alpha.120

## 10.0.0-alpha.119

### Patch Changes

- Updated dependencies [[`209a77d`](https://github.com/geekmidas/toolbox/commit/209a77dfca8c5522d2193a14d35ef2cad92d5701), [`7880ca2`](https://github.com/geekmidas/toolbox/commit/7880ca23699651af20f36d1ae947b60e5fd37282)]:
  - @geekmidas/manifest@10.0.0-alpha.119
  - @geekmidas/storage@10.0.0-alpha.119
  - @geekmidas/db@10.0.0-alpha.119
  - @geekmidas/envkit@10.0.0-alpha.119
  - @geekmidas/events@10.0.0-alpha.119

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

### Patch Changes

- Updated dependencies [[`eec2d62`](https://github.com/geekmidas/toolbox/commit/eec2d628f3d877490d5c8b67502c03bf6c28ccf1)]:
  - @geekmidas/manifest@10.0.0-alpha.118
  - @geekmidas/db@10.0.0-alpha.118
  - @geekmidas/envkit@10.0.0-alpha.118
  - @geekmidas/events@10.0.0-alpha.118
  - @geekmidas/storage@10.0.0-alpha.118

## 10.0.0-alpha.117

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.117
  - @geekmidas/envkit@10.0.0-alpha.117
  - @geekmidas/events@10.0.0-alpha.117
  - @geekmidas/manifest@10.0.0-alpha.117
  - @geekmidas/storage@10.0.0-alpha.117

## 10.0.0-alpha.116

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.116
  - @geekmidas/envkit@10.0.0-alpha.116
  - @geekmidas/events@10.0.0-alpha.116
  - @geekmidas/manifest@10.0.0-alpha.116
  - @geekmidas/storage@10.0.0-alpha.116

## 10.0.0-alpha.115

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.115
  - @geekmidas/envkit@10.0.0-alpha.115
  - @geekmidas/events@10.0.0-alpha.115
  - @geekmidas/manifest@10.0.0-alpha.115
  - @geekmidas/storage@10.0.0-alpha.115

## 10.0.0-alpha.114

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.114
  - @geekmidas/envkit@10.0.0-alpha.114
  - @geekmidas/events@10.0.0-alpha.114
  - @geekmidas/manifest@10.0.0-alpha.114
  - @geekmidas/storage@10.0.0-alpha.114

## 10.0.0-alpha.113

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.113
  - @geekmidas/envkit@10.0.0-alpha.113
  - @geekmidas/events@10.0.0-alpha.113
  - @geekmidas/manifest@10.0.0-alpha.113
  - @geekmidas/storage@10.0.0-alpha.113

## 10.0.0-alpha.112

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.112
  - @geekmidas/envkit@10.0.0-alpha.112
  - @geekmidas/events@10.0.0-alpha.112
  - @geekmidas/manifest@10.0.0-alpha.112
  - @geekmidas/storage@10.0.0-alpha.112

## 10.0.0-alpha.111

### Patch Changes

- Updated dependencies [[`6de4510`](https://github.com/geekmidas/toolbox/commit/6de4510a18c216b4be768db35d49e0d289b3ac3e)]:
  - @geekmidas/manifest@10.0.0-alpha.111
  - @geekmidas/db@10.0.0-alpha.111
  - @geekmidas/envkit@10.0.0-alpha.111
  - @geekmidas/events@10.0.0-alpha.111
  - @geekmidas/storage@10.0.0-alpha.111

## 10.0.0-alpha.110

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.110
  - @geekmidas/envkit@10.0.0-alpha.110
  - @geekmidas/events@10.0.0-alpha.110
  - @geekmidas/manifest@10.0.0-alpha.110
  - @geekmidas/storage@10.0.0-alpha.110

## 10.0.0-alpha.109

### Patch Changes

- Updated dependencies [[`dd481bf`](https://github.com/geekmidas/toolbox/commit/dd481bf8276273277218e493ffd026ebec080955)]:
  - @geekmidas/manifest@10.0.0-alpha.109
  - @geekmidas/db@10.0.0-alpha.109
  - @geekmidas/envkit@10.0.0-alpha.109
  - @geekmidas/events@10.0.0-alpha.109
  - @geekmidas/storage@10.0.0-alpha.109

## 10.0.0-alpha.108

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.108
  - @geekmidas/envkit@10.0.0-alpha.108
  - @geekmidas/events@10.0.0-alpha.108
  - @geekmidas/manifest@10.0.0-alpha.108
  - @geekmidas/storage@10.0.0-alpha.108

## 10.0.0-alpha.107

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.107
  - @geekmidas/envkit@10.0.0-alpha.107
  - @geekmidas/events@10.0.0-alpha.107
  - @geekmidas/manifest@10.0.0-alpha.107
  - @geekmidas/storage@10.0.0-alpha.107

## 10.0.0-alpha.106

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.106
  - @geekmidas/envkit@10.0.0-alpha.106
  - @geekmidas/events@10.0.0-alpha.106
  - @geekmidas/manifest@10.0.0-alpha.106
  - @geekmidas/storage@10.0.0-alpha.106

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

### Patch Changes

- Updated dependencies [[`8ed5716`](https://github.com/geekmidas/toolbox/commit/8ed571607584cd802c4f07bb679cb5d60f46a81c)]:
  - @geekmidas/manifest@10.0.0-alpha.105
  - @geekmidas/db@10.0.0-alpha.105
  - @geekmidas/envkit@10.0.0-alpha.105
  - @geekmidas/events@10.0.0-alpha.105
  - @geekmidas/storage@10.0.0-alpha.105

## 10.0.0-alpha.104

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.104
  - @geekmidas/envkit@10.0.0-alpha.104
  - @geekmidas/events@10.0.0-alpha.104
  - @geekmidas/manifest@10.0.0-alpha.104
  - @geekmidas/storage@10.0.0-alpha.104

## 10.0.0-alpha.103

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.103
  - @geekmidas/envkit@10.0.0-alpha.103
  - @geekmidas/events@10.0.0-alpha.103
  - @geekmidas/manifest@10.0.0-alpha.103
  - @geekmidas/storage@10.0.0-alpha.103

## 10.0.0-alpha.102

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.102
  - @geekmidas/envkit@10.0.0-alpha.102
  - @geekmidas/events@10.0.0-alpha.102
  - @geekmidas/manifest@10.0.0-alpha.102
  - @geekmidas/storage@10.0.0-alpha.102

## 10.0.0-alpha.101

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.101
  - @geekmidas/envkit@10.0.0-alpha.101
  - @geekmidas/events@10.0.0-alpha.101
  - @geekmidas/manifest@10.0.0-alpha.101
  - @geekmidas/storage@10.0.0-alpha.101

## 10.0.0-alpha.100

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.100
  - @geekmidas/envkit@10.0.0-alpha.100
  - @geekmidas/events@10.0.0-alpha.100
  - @geekmidas/manifest@10.0.0-alpha.100
  - @geekmidas/storage@10.0.0-alpha.100

## 10.0.0-alpha.99

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.99
  - @geekmidas/envkit@10.0.0-alpha.99
  - @geekmidas/events@10.0.0-alpha.99
  - @geekmidas/manifest@10.0.0-alpha.99
  - @geekmidas/storage@10.0.0-alpha.99

## 10.0.0-alpha.98

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.98
  - @geekmidas/envkit@10.0.0-alpha.98
  - @geekmidas/events@10.0.0-alpha.98
  - @geekmidas/manifest@10.0.0-alpha.98
  - @geekmidas/storage@10.0.0-alpha.98

## 10.0.0-alpha.97

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.97
  - @geekmidas/envkit@10.0.0-alpha.97
  - @geekmidas/events@10.0.0-alpha.97
  - @geekmidas/manifest@10.0.0-alpha.97
  - @geekmidas/storage@10.0.0-alpha.97

## 10.0.0-alpha.96

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.96
  - @geekmidas/envkit@10.0.0-alpha.96
  - @geekmidas/events@10.0.0-alpha.96
  - @geekmidas/manifest@10.0.0-alpha.96
  - @geekmidas/storage@10.0.0-alpha.96

## 10.0.0-alpha.95

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.95
  - @geekmidas/envkit@10.0.0-alpha.95
  - @geekmidas/events@10.0.0-alpha.95
  - @geekmidas/manifest@10.0.0-alpha.95
  - @geekmidas/storage@10.0.0-alpha.95

## 10.0.0-alpha.94

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.94
  - @geekmidas/envkit@10.0.0-alpha.94
  - @geekmidas/events@10.0.0-alpha.94
  - @geekmidas/manifest@10.0.0-alpha.94
  - @geekmidas/storage@10.0.0-alpha.94

## 10.0.0-alpha.93

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.93
  - @geekmidas/envkit@10.0.0-alpha.93
  - @geekmidas/events@10.0.0-alpha.93
  - @geekmidas/manifest@10.0.0-alpha.93
  - @geekmidas/storage@10.0.0-alpha.93

## 10.0.0-alpha.92

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.92
  - @geekmidas/envkit@10.0.0-alpha.92
  - @geekmidas/events@10.0.0-alpha.92
  - @geekmidas/manifest@10.0.0-alpha.92
  - @geekmidas/storage@10.0.0-alpha.92

## 10.0.0-alpha.91

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.91
  - @geekmidas/envkit@10.0.0-alpha.91
  - @geekmidas/events@10.0.0-alpha.91
  - @geekmidas/manifest@10.0.0-alpha.91
  - @geekmidas/storage@10.0.0-alpha.91

## 10.0.0-alpha.90

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.90
  - @geekmidas/envkit@10.0.0-alpha.90
  - @geekmidas/events@10.0.0-alpha.90
  - @geekmidas/manifest@10.0.0-alpha.90
  - @geekmidas/storage@10.0.0-alpha.90

## 10.0.0-alpha.89

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.89
  - @geekmidas/envkit@10.0.0-alpha.89
  - @geekmidas/events@10.0.0-alpha.89
  - @geekmidas/manifest@10.0.0-alpha.89
  - @geekmidas/storage@10.0.0-alpha.89

## 10.0.0-alpha.88

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.88
  - @geekmidas/envkit@10.0.0-alpha.88
  - @geekmidas/events@10.0.0-alpha.88
  - @geekmidas/manifest@10.0.0-alpha.88
  - @geekmidas/storage@10.0.0-alpha.88

## 10.0.0-alpha.87

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.87
  - @geekmidas/envkit@10.0.0-alpha.87
  - @geekmidas/events@10.0.0-alpha.87
  - @geekmidas/manifest@10.0.0-alpha.87
  - @geekmidas/storage@10.0.0-alpha.87

## 10.0.0-alpha.86

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.86
  - @geekmidas/envkit@10.0.0-alpha.86
  - @geekmidas/events@10.0.0-alpha.86
  - @geekmidas/manifest@10.0.0-alpha.86
  - @geekmidas/storage@10.0.0-alpha.86

## 10.0.0-alpha.85

### Patch Changes

- Updated dependencies [[`46f3d3d`](https://github.com/geekmidas/toolbox/commit/46f3d3d57682cae53ce315598fb9eeb6c3df8f2a)]:
  - @geekmidas/manifest@10.0.0-alpha.85
  - @geekmidas/db@10.0.0-alpha.85
  - @geekmidas/envkit@10.0.0-alpha.85
  - @geekmidas/events@10.0.0-alpha.85
  - @geekmidas/storage@10.0.0-alpha.85

## 10.0.0-alpha.84

### Patch Changes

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

- Updated dependencies [[`cbfe22e`](https://github.com/geekmidas/toolbox/commit/cbfe22e6cfa354c649a583ac6cc16ef8c524aeba)]:
  - @geekmidas/manifest@10.0.0-alpha.84
  - @geekmidas/db@10.0.0-alpha.84
  - @geekmidas/envkit@10.0.0-alpha.84
  - @geekmidas/events@10.0.0-alpha.84
  - @geekmidas/storage@10.0.0-alpha.84

## 10.0.0-alpha.83

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.83
  - @geekmidas/envkit@10.0.0-alpha.83
  - @geekmidas/events@10.0.0-alpha.83
  - @geekmidas/manifest@10.0.0-alpha.83
  - @geekmidas/storage@10.0.0-alpha.83

## 10.0.0-alpha.82

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.82
  - @geekmidas/envkit@10.0.0-alpha.82
  - @geekmidas/events@10.0.0-alpha.82
  - @geekmidas/manifest@10.0.0-alpha.82
  - @geekmidas/storage@10.0.0-alpha.82

## 10.0.0-alpha.81

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.81
  - @geekmidas/envkit@10.0.0-alpha.81
  - @geekmidas/events@10.0.0-alpha.81
  - @geekmidas/manifest@10.0.0-alpha.81
  - @geekmidas/storage@10.0.0-alpha.81

## 10.0.0-alpha.80

### Patch Changes

- Updated dependencies [[`f3638fb`](https://github.com/geekmidas/toolbox/commit/f3638fb116f7aeebbbb29c8f06deaa7813cc760e)]:
  - @geekmidas/events@10.0.0-alpha.80
  - @geekmidas/storage@10.0.0-alpha.80
  - @geekmidas/db@10.0.0-alpha.80
  - @geekmidas/envkit@10.0.0-alpha.80
  - @geekmidas/manifest@10.0.0-alpha.80

## 10.0.0-alpha.79

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.79
  - @geekmidas/envkit@10.0.0-alpha.79
  - @geekmidas/events@10.0.0-alpha.79
  - @geekmidas/manifest@10.0.0-alpha.79
  - @geekmidas/storage@10.0.0-alpha.79

## 10.0.0-alpha.78

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.78
  - @geekmidas/envkit@10.0.0-alpha.78
  - @geekmidas/events@10.0.0-alpha.78
  - @geekmidas/manifest@10.0.0-alpha.78
  - @geekmidas/storage@10.0.0-alpha.78

## 10.0.0-alpha.77

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.77
  - @geekmidas/envkit@10.0.0-alpha.77
  - @geekmidas/events@10.0.0-alpha.77
  - @geekmidas/manifest@10.0.0-alpha.77
  - @geekmidas/storage@10.0.0-alpha.77

## 10.0.0-alpha.76

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.76
  - @geekmidas/envkit@10.0.0-alpha.76
  - @geekmidas/events@10.0.0-alpha.76
  - @geekmidas/manifest@10.0.0-alpha.76
  - @geekmidas/storage@10.0.0-alpha.76

## 10.0.0-alpha.75

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.75
  - @geekmidas/envkit@10.0.0-alpha.75
  - @geekmidas/events@10.0.0-alpha.75
  - @geekmidas/manifest@10.0.0-alpha.75
  - @geekmidas/storage@10.0.0-alpha.75

## 10.0.0-alpha.74

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.74
  - @geekmidas/envkit@10.0.0-alpha.74
  - @geekmidas/events@10.0.0-alpha.74
  - @geekmidas/manifest@10.0.0-alpha.74
  - @geekmidas/storage@10.0.0-alpha.74

## 10.0.0-alpha.73

### Patch Changes

- Updated dependencies [[`5db7b84`](https://github.com/geekmidas/toolbox/commit/5db7b84aba6455989163abcd2c203b6dc28b7cb3)]:
  - @geekmidas/events@10.0.0-alpha.73
  - @geekmidas/manifest@10.0.0-alpha.73
  - @geekmidas/db@10.0.0-alpha.73
  - @geekmidas/envkit@10.0.0-alpha.73
  - @geekmidas/storage@10.0.0-alpha.73

## 10.0.0-alpha.72

### Patch Changes

- Updated dependencies [[`b55a94c`](https://github.com/geekmidas/toolbox/commit/b55a94ceb3d07f1e0b336fb34503a1566177e624)]:
  - @geekmidas/events@10.0.0-alpha.72
  - @geekmidas/db@10.0.0-alpha.72
  - @geekmidas/envkit@10.0.0-alpha.72
  - @geekmidas/manifest@10.0.0-alpha.72
  - @geekmidas/storage@10.0.0-alpha.72

## 10.0.0-alpha.71

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.71
  - @geekmidas/envkit@10.0.0-alpha.71
  - @geekmidas/events@10.0.0-alpha.71
  - @geekmidas/manifest@10.0.0-alpha.71
  - @geekmidas/storage@10.0.0-alpha.71

## 10.0.0-alpha.70

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.70
  - @geekmidas/envkit@10.0.0-alpha.70
  - @geekmidas/events@10.0.0-alpha.70
  - @geekmidas/manifest@10.0.0-alpha.70
  - @geekmidas/storage@10.0.0-alpha.70

## 10.0.0-alpha.69

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.69
  - @geekmidas/envkit@10.0.0-alpha.69
  - @geekmidas/events@10.0.0-alpha.69
  - @geekmidas/manifest@10.0.0-alpha.69
  - @geekmidas/storage@10.0.0-alpha.69

## 10.0.0-alpha.68

### Patch Changes

- Updated dependencies [[`871ba05`](https://github.com/geekmidas/toolbox/commit/871ba057aa0a0f69cf8233366b5f4c311359a7cc)]:
  - @geekmidas/storage@10.0.0-alpha.68
  - @geekmidas/db@10.0.0-alpha.68
  - @geekmidas/envkit@10.0.0-alpha.68
  - @geekmidas/events@10.0.0-alpha.68
  - @geekmidas/manifest@10.0.0-alpha.68

## 10.0.0-alpha.67

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.67
  - @geekmidas/envkit@10.0.0-alpha.67
  - @geekmidas/events@10.0.0-alpha.67
  - @geekmidas/manifest@10.0.0-alpha.67
  - @geekmidas/storage@10.0.0-alpha.67

## 10.0.0-alpha.66

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.66
  - @geekmidas/envkit@10.0.0-alpha.66
  - @geekmidas/events@10.0.0-alpha.66
  - @geekmidas/manifest@10.0.0-alpha.66
  - @geekmidas/storage@10.0.0-alpha.66

## 10.0.0-alpha.65

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.65
  - @geekmidas/envkit@10.0.0-alpha.65
  - @geekmidas/events@10.0.0-alpha.65
  - @geekmidas/manifest@10.0.0-alpha.65
  - @geekmidas/storage@10.0.0-alpha.65

## 10.0.0-alpha.64

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.64
  - @geekmidas/envkit@10.0.0-alpha.64
  - @geekmidas/events@10.0.0-alpha.64
  - @geekmidas/manifest@10.0.0-alpha.64
  - @geekmidas/storage@10.0.0-alpha.64

## 10.0.0-alpha.63

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.63
  - @geekmidas/envkit@10.0.0-alpha.63
  - @geekmidas/events@10.0.0-alpha.63
  - @geekmidas/manifest@10.0.0-alpha.63
  - @geekmidas/storage@10.0.0-alpha.63

## 10.0.0-alpha.62

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.62
  - @geekmidas/envkit@10.0.0-alpha.62
  - @geekmidas/events@10.0.0-alpha.62
  - @geekmidas/manifest@10.0.0-alpha.62
  - @geekmidas/storage@10.0.0-alpha.62

## 10.0.0-alpha.61

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.61
  - @geekmidas/envkit@10.0.0-alpha.61
  - @geekmidas/events@10.0.0-alpha.61
  - @geekmidas/manifest@10.0.0-alpha.61
  - @geekmidas/storage@10.0.0-alpha.61

## 10.0.0-alpha.60

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.60
  - @geekmidas/envkit@10.0.0-alpha.60
  - @geekmidas/events@10.0.0-alpha.60
  - @geekmidas/manifest@10.0.0-alpha.60
  - @geekmidas/storage@10.0.0-alpha.60

## 10.0.0-alpha.59

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.59
  - @geekmidas/envkit@10.0.0-alpha.59
  - @geekmidas/events@10.0.0-alpha.59
  - @geekmidas/manifest@10.0.0-alpha.59
  - @geekmidas/storage@10.0.0-alpha.59

## 10.0.0-alpha.58

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.58
  - @geekmidas/envkit@10.0.0-alpha.58
  - @geekmidas/events@10.0.0-alpha.58
  - @geekmidas/manifest@10.0.0-alpha.58
  - @geekmidas/storage@10.0.0-alpha.58

## 10.0.0-alpha.57

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.57
  - @geekmidas/envkit@10.0.0-alpha.57
  - @geekmidas/events@10.0.0-alpha.57
  - @geekmidas/manifest@10.0.0-alpha.57
  - @geekmidas/storage@10.0.0-alpha.57

## 10.0.0-alpha.56

### Patch Changes

- Updated dependencies [[`efd9019`](https://github.com/geekmidas/toolbox/commit/efd9019cd2d8ec93dea462675da3ded175e732ee)]:
  - @geekmidas/db@10.0.0-alpha.56
  - @geekmidas/envkit@10.0.0-alpha.56
  - @geekmidas/events@10.0.0-alpha.56
  - @geekmidas/manifest@10.0.0-alpha.56
  - @geekmidas/storage@10.0.0-alpha.56

## 10.0.0-alpha.55

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.55
  - @geekmidas/envkit@10.0.0-alpha.55
  - @geekmidas/events@10.0.0-alpha.55
  - @geekmidas/manifest@10.0.0-alpha.55
  - @geekmidas/storage@10.0.0-alpha.55

## 10.0.0-alpha.54

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.54
  - @geekmidas/envkit@10.0.0-alpha.54
  - @geekmidas/events@10.0.0-alpha.54
  - @geekmidas/manifest@10.0.0-alpha.54
  - @geekmidas/storage@10.0.0-alpha.54

## 10.0.0-alpha.53

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.53
  - @geekmidas/envkit@10.0.0-alpha.53
  - @geekmidas/events@10.0.0-alpha.53
  - @geekmidas/manifest@10.0.0-alpha.53
  - @geekmidas/storage@10.0.0-alpha.53

## 10.0.0-alpha.52

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.52
  - @geekmidas/envkit@10.0.0-alpha.52
  - @geekmidas/events@10.0.0-alpha.52
  - @geekmidas/manifest@10.0.0-alpha.52
  - @geekmidas/storage@10.0.0-alpha.52

## 10.0.0-alpha.51

### Minor Changes

- [#134](https://github.com/geekmidas/toolbox/pull/134) [`c0279b9`](https://github.com/geekmidas/toolbox/commit/c0279b98545445b1eceedc314d92d0fbd91953e3) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `fromManifest`'s overrides are typed from the manifest

  The overrides were `Record<string, Record<string, unknown>>`, so a misspelt id or a prop nothing reads went through without complaint, and a missing database `vpc` or mail `from` only showed up at synth, partway through a deploy. They are now `ManifestOverrides<typeof constructs, typeof backends>`:
  - **Keys:** only the manifest's own construct ids.
  - **Values:** what each construct's kind actually takes. Props the declaration already decides are left out, such as a database's `schema`, a queue's `fifo` or a site's `path`.
  - **Required:** what the synth won't guess. That means a database's `vpc` and mail's `from`. Some depend on the backend: ElastiCache needs `vpc`, and Resend or SMTP mail needs `url`.
  - **No key:** kinds with nothing to override, such as a database's reader or schema, a cache that lives in a database, functions and crons.

  `ComponentOverrides` is removed, and `overrides` is now a required argument (pass `{}` when there is nothing to say). A manifest typed only as `ConstructManifest` still accepts the untyped record. The synth-time checks stay for anything that isn't typed.

### Patch Changes

- Updated dependencies [[`1aa7b43`](https://github.com/geekmidas/toolbox/commit/1aa7b434e28ef24e4bdf057847b510fa9cfa1fcf)]:
  - @geekmidas/manifest@10.0.0-alpha.51
  - @geekmidas/db@10.0.0-alpha.51
  - @geekmidas/envkit@10.0.0-alpha.51
  - @geekmidas/events@10.0.0-alpha.51
  - @geekmidas/storage@10.0.0-alpha.51

## 10.0.0-alpha.50

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.50
  - @geekmidas/envkit@10.0.0-alpha.50
  - @geekmidas/events@10.0.0-alpha.50
  - @geekmidas/manifest@10.0.0-alpha.50
  - @geekmidas/storage@10.0.0-alpha.50

## 10.0.0-alpha.49

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.49
  - @geekmidas/envkit@10.0.0-alpha.49
  - @geekmidas/events@10.0.0-alpha.49
  - @geekmidas/manifest@10.0.0-alpha.49
  - @geekmidas/storage@10.0.0-alpha.49

## 10.0.0-alpha.48

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.48
  - @geekmidas/envkit@10.0.0-alpha.48
  - @geekmidas/events@10.0.0-alpha.48
  - @geekmidas/manifest@10.0.0-alpha.48
  - @geekmidas/storage@10.0.0-alpha.48

## 10.0.0-alpha.47

### Minor Changes

- [#124](https://github.com/geekmidas/toolbox/pull/124) [`10ef53d`](https://github.com/geekmidas/toolbox/commit/10ef53d921d519afa62c773a6682581e19c06b1e) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `Encryption` — a key that encrypts what the application stores

  `new Encryption('Pii')` gives a handler that `.dependsOn([pii])` `services.pii.encrypt`, `decrypt`, `index` (a blind index, so an encrypted column can still be looked up) and `reencrypt`. The app names no cipher: the construct provides one `PII_URL` whose scheme picks the backend.
  - **Locally and in tests**, an `aes256gcm://` keyring derived from the project and stage, like a secret — nothing to set.
  - **On a server stage**, a keyring generated into the stage's secrets on its first deploy and never replaced by a redeploy.
  - **On AWS**, envelope encryption under a KMS key that rotates yearly, and a KMS HMAC key for the index, each granted to exactly the functions that depend on the construct (`kms:GenerateDataKey`/`kms:Decrypt`, `kms:GenerateMac`). `@aws-sdk/client-kms` is an optional peer, loaded only for a `kms://` URL.

  Every ciphertext names the key that wrote it and is bound to its construct. `gkm encryption:rotate <Id> --stage <stage>` adds a key and keeps the old ones; after a `reencrypt` sweep, `gkm encryption:retire <Id> <key> --stage <stage>` removes one, and a value still under an old key warns the first time it is decrypted. The index key never rotates.

### Patch Changes

- Updated dependencies [[`f1fc3e7`](https://github.com/geekmidas/toolbox/commit/f1fc3e7e9a8fdc995e3a4b957e29ce451f6fd959), [`10ef53d`](https://github.com/geekmidas/toolbox/commit/10ef53d921d519afa62c773a6682581e19c06b1e)]:
  - @geekmidas/manifest@10.0.0-alpha.47
  - @geekmidas/envkit@10.0.0-alpha.47
  - @geekmidas/db@10.0.0-alpha.47
  - @geekmidas/events@10.0.0-alpha.47
  - @geekmidas/storage@10.0.0-alpha.47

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

### Patch Changes

- Updated dependencies [[`31585c5`](https://github.com/geekmidas/toolbox/commit/31585c55f294520ce77483c653c543a835133d6e)]:
  - @geekmidas/manifest@10.0.0-alpha.46
  - @geekmidas/db@10.0.0-alpha.46
  - @geekmidas/envkit@10.0.0-alpha.46
  - @geekmidas/events@10.0.0-alpha.46
  - @geekmidas/storage@10.0.0-alpha.46

## 10.0.0-alpha.45

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.45
  - @geekmidas/envkit@10.0.0-alpha.45
  - @geekmidas/events@10.0.0-alpha.45
  - @geekmidas/manifest@10.0.0-alpha.45
  - @geekmidas/storage@10.0.0-alpha.45

## 10.0.0-alpha.44

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.44
  - @geekmidas/envkit@10.0.0-alpha.44
  - @geekmidas/events@10.0.0-alpha.44
  - @geekmidas/manifest@10.0.0-alpha.44
  - @geekmidas/storage@10.0.0-alpha.44

## 10.0.0-alpha.43

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.43
  - @geekmidas/envkit@10.0.0-alpha.43
  - @geekmidas/events@10.0.0-alpha.43
  - @geekmidas/manifest@10.0.0-alpha.43
  - @geekmidas/storage@10.0.0-alpha.43

## 10.0.0-alpha.42

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.42
  - @geekmidas/envkit@10.0.0-alpha.42
  - @geekmidas/events@10.0.0-alpha.42
  - @geekmidas/manifest@10.0.0-alpha.42
  - @geekmidas/storage@10.0.0-alpha.42

## 10.0.0-alpha.41

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.41
  - @geekmidas/envkit@10.0.0-alpha.41
  - @geekmidas/events@10.0.0-alpha.41
  - @geekmidas/manifest@10.0.0-alpha.41
  - @geekmidas/storage@10.0.0-alpha.41

## 10.0.0-alpha.40

### Patch Changes

- Updated dependencies [[`e8d29dd`](https://github.com/geekmidas/toolbox/commit/e8d29dd29084e59b40a3b5bd1a2806c3b9c93f6d)]:
  - @geekmidas/events@10.0.0-alpha.40
  - @geekmidas/db@10.0.0-alpha.40
  - @geekmidas/envkit@10.0.0-alpha.40
  - @geekmidas/manifest@10.0.0-alpha.40
  - @geekmidas/storage@10.0.0-alpha.40

## 10.0.0-alpha.39

### Minor Changes

- [#111](https://github.com/geekmidas/toolbox/pull/111) [`087444c`](https://github.com/geekmidas/toolbox/commit/087444c16591656ab7d85b7713939982231cb1f2) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: Queues and topics are constructs, and events name their topic (#110)
  - A queue is built from a worker, `worker.queue('Emails').message(schema).handle(…)`: the queue and its one consumer, one construct. `q` and the public `QueueBuilder` export are gone. A producer depends on it, `.dependsOn([emails])`, and sends through `services.emails`.
  - ✨ A topic is `new Topic('Users', { events })`. `t` and `TopicBuilder` are gone.
  - 🔥 `.publisher(service)` is gone everywhere: from `RestApi`, endpoint, function, cron and subscriber builders, and `Worker`. A construct publishes with `.event(users, { type, payload, when? })`, repeatable across topics; each event goes through its own topic's publisher, and the topic lands in `services` exactly as `.dependsOn([users])` would put it. `Topic.publisher`, `Queue.publisher`, `derivedFrom` and `edgesWith` are deleted.
  - `TestEndpointAdaptor` / `TestFunctionAdaptor` / the MSW adaptor lose their `publisher` option: pass a recorder under the topic's name in `services`.
  - Discovery records what a worker-owned queue's consumer depends on under the worker.
  - SST: `fromManifest` subscribes each queue's consumer Lambda (`Queue.consume`), and skips `worker`, `cron` and `function` declarations instead of throwing `UnknownDeclarationKind`.

### Patch Changes

- Updated dependencies [[`087444c`](https://github.com/geekmidas/toolbox/commit/087444c16591656ab7d85b7713939982231cb1f2)]:
  - @geekmidas/manifest@10.0.0-alpha.39
  - @geekmidas/db@10.0.0-alpha.39
  - @geekmidas/envkit@10.0.0-alpha.39
  - @geekmidas/events@10.0.0-alpha.39
  - @geekmidas/storage@10.0.0-alpha.39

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

- Updated dependencies [[`5475a96`](https://github.com/geekmidas/toolbox/commit/5475a96d1d8ee0c99109c65cba76f7e269f42265)]:
  - @geekmidas/manifest@10.0.0-alpha.38
  - @geekmidas/envkit@10.0.0-alpha.38
  - @geekmidas/db@10.0.0-alpha.38
  - @geekmidas/events@10.0.0-alpha.38
  - @geekmidas/storage@10.0.0-alpha.38

## 10.0.0-alpha.37

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.37
  - @geekmidas/envkit@10.0.0-alpha.37
  - @geekmidas/events@10.0.0-alpha.37
  - @geekmidas/manifest@10.0.0-alpha.37
  - @geekmidas/storage@10.0.0-alpha.37

## 10.0.0-alpha.36

### Patch Changes

- Updated dependencies [[`95cef66`](https://github.com/geekmidas/toolbox/commit/95cef66e07893be917b5d560a06618c60504b94e)]:
  - @geekmidas/manifest@10.0.0-alpha.36
  - @geekmidas/db@10.0.0-alpha.36
  - @geekmidas/envkit@10.0.0-alpha.36
  - @geekmidas/events@10.0.0-alpha.36
  - @geekmidas/storage@10.0.0-alpha.36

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

- Updated dependencies [[`78d87ac`](https://github.com/geekmidas/toolbox/commit/78d87ace5e9a6027c8bba74e0bb40260431f7912)]:
  - @geekmidas/manifest@10.0.0-alpha.35
  - @geekmidas/db@10.0.0-alpha.35
  - @geekmidas/envkit@10.0.0-alpha.35
  - @geekmidas/events@10.0.0-alpha.35
  - @geekmidas/storage@10.0.0-alpha.35

## 10.0.0-alpha.34

### Patch Changes

- [#99](https://github.com/geekmidas/toolbox/pull/99) [`1e71b33`](https://github.com/geekmidas/toolbox/commit/1e71b33cf55a6eff0f458b3b8e80ab98d1058acc) Thanks [@geekmidas](https://github.com/geekmidas)! - A database's owner role can create trusted extensions

  A migration running `create extension if not exists citext` failed with
  `permission denied to create extension "citext"`. The extension is trusted, so
  a role without superuser may create it, but Postgres also requires `CREATE` on
  the database itself. Each construct's owner role (the one migrations run as)
  was confined to its own schema, and nothing granted that.

  `roleStatements` now takes `database` for a database construct's roles and
  adds `GRANT CREATE ON DATABASE <database> TO <owner>`. All three provisioners
  pass it for a database, and only for a database:
  - reconcile (`gkm dev`, `gkm test`, `gkm migrate`);
  - the Dokploy deploy;
  - the AWS bootstrap Lambda.

  A schema tenant's owner (`.schema('AuthDatabase')`) is unchanged and stays
  confined to its own schema. The app's runtime role is untouched.

  **Existing databases** get the grant on the next reconcile or deploy. The
  statement is idempotent.

- Updated dependencies [[`1e71b33`](https://github.com/geekmidas/toolbox/commit/1e71b33cf55a6eff0f458b3b8e80ab98d1058acc)]:
  - @geekmidas/db@10.0.0-alpha.34
  - @geekmidas/envkit@10.0.0-alpha.34
  - @geekmidas/events@10.0.0-alpha.34
  - @geekmidas/manifest@10.0.0-alpha.34
  - @geekmidas/storage@10.0.0-alpha.34

## 10.0.0-alpha.33

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.33
  - @geekmidas/envkit@10.0.0-alpha.33
  - @geekmidas/events@10.0.0-alpha.33
  - @geekmidas/manifest@10.0.0-alpha.33
  - @geekmidas/storage@10.0.0-alpha.33

## 10.0.0-alpha.32

### Patch Changes

- Updated dependencies [[`9b647d0`](https://github.com/geekmidas/toolbox/commit/9b647d09e28ba095178d33613ee4a9e91b8eb47d)]:
  - @geekmidas/manifest@10.0.0-alpha.32
  - @geekmidas/db@10.0.0-alpha.32
  - @geekmidas/envkit@10.0.0-alpha.32
  - @geekmidas/events@10.0.0-alpha.32
  - @geekmidas/storage@10.0.0-alpha.32

## 10.0.0-alpha.31

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.31
  - @geekmidas/envkit@10.0.0-alpha.31
  - @geekmidas/events@10.0.0-alpha.31
  - @geekmidas/manifest@10.0.0-alpha.31
  - @geekmidas/storage@10.0.0-alpha.31

## 10.0.0-alpha.30

### Patch Changes

- Updated dependencies [[`58eba5c`](https://github.com/geekmidas/toolbox/commit/58eba5cd5bc0e76565668bd9a48d836dd622ef98)]:
  - @geekmidas/manifest@10.0.0-alpha.30
  - @geekmidas/db@10.0.0-alpha.30
  - @geekmidas/envkit@10.0.0-alpha.30
  - @geekmidas/events@10.0.0-alpha.30
  - @geekmidas/storage@10.0.0-alpha.30

## 10.0.0-alpha.29

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.29
  - @geekmidas/envkit@10.0.0-alpha.29
  - @geekmidas/events@10.0.0-alpha.29
  - @geekmidas/manifest@10.0.0-alpha.29
  - @geekmidas/storage@10.0.0-alpha.29

## 10.0.0-alpha.28

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.28
  - @geekmidas/envkit@10.0.0-alpha.28
  - @geekmidas/events@10.0.0-alpha.28
  - @geekmidas/manifest@10.0.0-alpha.28
  - @geekmidas/storage@10.0.0-alpha.28

## 10.0.0-alpha.27

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.27
  - @geekmidas/envkit@10.0.0-alpha.27
  - @geekmidas/events@10.0.0-alpha.27
  - @geekmidas/manifest@10.0.0-alpha.27
  - @geekmidas/storage@10.0.0-alpha.27

## 10.0.0-alpha.26

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.26
  - @geekmidas/envkit@10.0.0-alpha.26
  - @geekmidas/events@10.0.0-alpha.26
  - @geekmidas/manifest@10.0.0-alpha.26
  - @geekmidas/storage@10.0.0-alpha.26

## 10.0.0-alpha.25

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.25
  - @geekmidas/envkit@10.0.0-alpha.25
  - @geekmidas/events@10.0.0-alpha.25
  - @geekmidas/manifest@10.0.0-alpha.25
  - @geekmidas/storage@10.0.0-alpha.25

## 10.0.0-alpha.24

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.24
  - @geekmidas/envkit@10.0.0-alpha.24
  - @geekmidas/events@10.0.0-alpha.24
  - @geekmidas/manifest@10.0.0-alpha.24
  - @geekmidas/storage@10.0.0-alpha.24

## 10.0.0-alpha.23

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.23
  - @geekmidas/envkit@10.0.0-alpha.23
  - @geekmidas/events@10.0.0-alpha.23
  - @geekmidas/manifest@10.0.0-alpha.23
  - @geekmidas/storage@10.0.0-alpha.23

## 10.0.0-alpha.22

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.22
  - @geekmidas/envkit@10.0.0-alpha.22
  - @geekmidas/events@10.0.0-alpha.22
  - @geekmidas/manifest@10.0.0-alpha.22
  - @geekmidas/storage@10.0.0-alpha.22

## 10.0.0-alpha.21

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.21
  - @geekmidas/envkit@10.0.0-alpha.21
  - @geekmidas/events@10.0.0-alpha.21
  - @geekmidas/manifest@10.0.0-alpha.21
  - @geekmidas/storage@10.0.0-alpha.21

## 10.0.0-alpha.20

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.20
  - @geekmidas/envkit@10.0.0-alpha.20
  - @geekmidas/events@10.0.0-alpha.20
  - @geekmidas/manifest@10.0.0-alpha.20
  - @geekmidas/storage@10.0.0-alpha.20

## 10.0.0-alpha.19

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.19
  - @geekmidas/envkit@10.0.0-alpha.19
  - @geekmidas/events@10.0.0-alpha.19
  - @geekmidas/manifest@10.0.0-alpha.19
  - @geekmidas/storage@10.0.0-alpha.19

## 10.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.18
  - @geekmidas/envkit@10.0.0-alpha.18
  - @geekmidas/events@10.0.0-alpha.18
  - @geekmidas/manifest@10.0.0-alpha.18
  - @geekmidas/storage@10.0.0-alpha.18

## 10.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.17
  - @geekmidas/envkit@10.0.0-alpha.17
  - @geekmidas/events@10.0.0-alpha.17
  - @geekmidas/manifest@10.0.0-alpha.17
  - @geekmidas/storage@10.0.0-alpha.17

## 10.0.0-alpha.16

### Patch Changes

- [#69](https://github.com/geekmidas/toolbox/pull/69) [`259cd9c`](https://github.com/geekmidas/toolbox/commit/259cd9ca0318d2da3193f989f0c78a4c62d774c8) Thanks [@geekmidas](https://github.com/geekmidas)! - Built and typechecked with TypeScript 7

  The packages now build with the native compiler; declarations are emitted by
  tsgo. Nothing in their public types changes.

  `@geekmidas/client` no longer ships `dist/openapi.*`: a stale spec from another
  app that no export named and nothing imported.

  `@geekmidas/cloud`'s `fromManifest` types a database's provider inputs as
  `DatabaseProps` — the `Vpc` component its bootstrap function needs — rather
  than RDS's wider `PostgresArgs`, which also accepts bare subnet ids.

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.16
  - @geekmidas/envkit@10.0.0-alpha.16
  - @geekmidas/events@10.0.0-alpha.16
  - @geekmidas/manifest@10.0.0-alpha.16
  - @geekmidas/storage@10.0.0-alpha.16

## 10.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.15
  - @geekmidas/envkit@10.0.0-alpha.15
  - @geekmidas/events@10.0.0-alpha.15
  - @geekmidas/manifest@10.0.0-alpha.15
  - @geekmidas/storage@10.0.0-alpha.15

## 10.0.0-alpha.14

### Patch Changes

- [#64](https://github.com/geekmidas/toolbox/pull/64) [`ce969d3`](https://github.com/geekmidas/toolbox/commit/ce969d39a79811f36622f07a2f797cc493a87d1b) Thanks [@geekmidas](https://github.com/geekmidas)! - Cloud and events failures are named errors, and a Dokploy failure during a deploy says what failed

  Every bare `throw new Error` in `@geekmidas/cloud` and `@geekmidas/events` is a
  named class now, matched by class rather than message text:
  - `@geekmidas/cloud`: `DokployCallFailed` (a Dokploy API call answered with an
    error status: `path`, `status`, `statusText`, `detail`) and
    `RoutesMissingEnvironment` (routes reading variables nothing links).
  - `@geekmidas/events`: `UnsupportedEventTransport` (every factory, for a
    scheme or connection nothing implements), `SnsQueueMissing`,
    `SqsBatchPartlyFailed` (with the refused entries), `RabbitMQChannelUnavailable`
    and `PgBossNotStarted`.

  The Dokploy provider is serialised into Pulumi state, and serialisation turned
  its error into an object with no message, no stack and no `Error` prototype —
  so a failed Dokploy call during a deploy reported nothing at all. The class now
  sets its message and stack itself and says how to print itself, and a test runs
  the serialised provider to keep that true. Whether a delete found the
  application already gone is decided by the status, not by matching "404" in a
  message.

- Updated dependencies [[`ce969d3`](https://github.com/geekmidas/toolbox/commit/ce969d39a79811f36622f07a2f797cc493a87d1b)]:
  - @geekmidas/events@10.0.0-alpha.14
  - @geekmidas/db@10.0.0-alpha.14
  - @geekmidas/envkit@10.0.0-alpha.14
  - @geekmidas/manifest@10.0.0-alpha.14
  - @geekmidas/storage@10.0.0-alpha.14

## 10.0.0-alpha.13

### Patch Changes

- Updated dependencies [[`07d1827`](https://github.com/geekmidas/toolbox/commit/07d1827bb0a2a76d04a0fc25a7517df282004137)]:
  - @geekmidas/db@10.0.0-alpha.13
  - @geekmidas/envkit@10.0.0-alpha.13
  - @geekmidas/events@10.0.0-alpha.13
  - @geekmidas/manifest@10.0.0-alpha.13
  - @geekmidas/storage@10.0.0-alpha.13

## 10.0.0-alpha.12

### Patch Changes

- 🔥 [#57](https://github.com/geekmidas/toolbox/pull/57) [`b4a95b6`](https://github.com/geekmidas/toolbox/commit/b4a95b68433c0906fcc06e6c5fdff1a80af06166) Thanks [@geekmidas](https://github.com/geekmidas)! - Delete the `services` block from `gkm.config`. Whether a resource exists is its
  construct; which backend serves it follows the deploy target (cache: a table on
  a server, Upstash on AWS; events: pg-boss on a server, SNS/SQS on AWS; storage:
  MinIO / S3); mail is whatever `MAIL_URL` names. The config schema is now strict,
  so a leftover `services` key — or any unknown key — fails to load instead of
  being ignored.

  Compose is now two files. `docker-compose.constructs.yml`, at the project root,
  is generated from the construct plan by `gkm dev`, `gkm test`, `gkm setup` and
  `gkm docker`, and is gitignored. The project's own `docker-compose.yml` is
  merged over it (`-f docker-compose.constructs.yml -f docker-compose.yml`), so
  image pins and extra services live there. `gkm docker` puts each app in the
  same file behind the `apps` profile, wired to every construct's own keys
  (`ORDERS_URL`, a schema tenant's URL) instead of a hardcoded `DATABASE_URL` /
  `REDIS_URL`. `docker.compose.services`, `generateDockerCompose` and
  `generateMinimalDockerCompose` are gone.

  `gkm init` asks which constructs to declare instead of which services to run,
  and writes no compose file. `trustLocalCa` is gone from the config: trusting
  the local CA is per machine — `gkm trust`, or `gkm setup --yes`.

  Migrating: delete `services` from `gkm.config.ts` and `docker.compose` from any
  app config; move image pins into a `docker-compose.yml`; add
  `docker-compose.constructs.yml` to `.gitignore`.

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.12
  - @geekmidas/envkit@10.0.0-alpha.12
  - @geekmidas/events@10.0.0-alpha.12
  - @geekmidas/manifest@10.0.0-alpha.12
  - @geekmidas/storage@10.0.0-alpha.12

## 10.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.11
  - @geekmidas/envkit@10.0.0-alpha.11
  - @geekmidas/events@10.0.0-alpha.11
  - @geekmidas/manifest@10.0.0-alpha.11
  - @geekmidas/storage@10.0.0-alpha.11

## 10.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.10
  - @geekmidas/envkit@10.0.0-alpha.10
  - @geekmidas/events@10.0.0-alpha.10
  - @geekmidas/manifest@10.0.0-alpha.10
  - @geekmidas/storage@10.0.0-alpha.10

## 10.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.9
  - @geekmidas/envkit@10.0.0-alpha.9
  - @geekmidas/events@10.0.0-alpha.9
  - @geekmidas/manifest@10.0.0-alpha.9
  - @geekmidas/storage@10.0.0-alpha.9

## 10.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.8
  - @geekmidas/envkit@10.0.0-alpha.8
  - @geekmidas/events@10.0.0-alpha.8
  - @geekmidas/manifest@10.0.0-alpha.8
  - @geekmidas/storage@10.0.0-alpha.8

## 10.0.0-alpha.7

### Patch Changes

- Updated dependencies [[`960425f`](https://github.com/geekmidas/toolbox/commit/960425f73bc99ab0304c8ef2d22c7e98ca8313a4)]:
  - @geekmidas/manifest@10.0.0-alpha.7
  - @geekmidas/db@10.0.0-alpha.7
  - @geekmidas/envkit@10.0.0-alpha.7
  - @geekmidas/events@10.0.0-alpha.7
  - @geekmidas/storage@10.0.0-alpha.7

## 10.0.0-alpha.6

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.6
  - @geekmidas/envkit@10.0.0-alpha.6
  - @geekmidas/events@10.0.0-alpha.6
  - @geekmidas/manifest@10.0.0-alpha.6
  - @geekmidas/storage@10.0.0-alpha.6

## 10.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.5
  - @geekmidas/envkit@10.0.0-alpha.5
  - @geekmidas/events@10.0.0-alpha.5
  - @geekmidas/manifest@10.0.0-alpha.5
  - @geekmidas/storage@10.0.0-alpha.5

## 10.0.0-alpha.4

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.4
  - @geekmidas/envkit@10.0.0-alpha.4
  - @geekmidas/events@10.0.0-alpha.4
  - @geekmidas/manifest@10.0.0-alpha.4
  - @geekmidas/storage@10.0.0-alpha.4

## 10.0.0-alpha.3

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.3
  - @geekmidas/envkit@10.0.0-alpha.3
  - @geekmidas/events@10.0.0-alpha.3
  - @geekmidas/manifest@10.0.0-alpha.3
  - @geekmidas/storage@10.0.0-alpha.3

## 10.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.2
  - @geekmidas/envkit@10.0.0-alpha.2
  - @geekmidas/events@10.0.0-alpha.2
  - @geekmidas/manifest@10.0.0-alpha.2
  - @geekmidas/storage@10.0.0-alpha.2

## 10.0.0-alpha.1

### Patch Changes

- Updated dependencies []:
  - @geekmidas/db@10.0.0-alpha.1
  - @geekmidas/envkit@10.0.0-alpha.1
  - @geekmidas/events@10.0.0-alpha.1
  - @geekmidas/manifest@10.0.0-alpha.1
  - @geekmidas/storage@10.0.0-alpha.1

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

### Patch Changes

- Updated dependencies [[`25f346f`](https://github.com/geekmidas/toolbox/commit/25f346fb240b2a51996f6f67bbbe39baff32569d)]:
  - @geekmidas/db@10.0.0-alpha.0
  - @geekmidas/envkit@10.0.0-alpha.0
  - @geekmidas/events@10.0.0-alpha.0
  - @geekmidas/manifest@10.0.0-alpha.0
  - @geekmidas/storage@10.0.0-alpha.0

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

- Updated dependencies [[`d53863a`](https://github.com/geekmidas/toolbox/commit/d53863a84db2e4ab5420e08f79128b637043fc42)]:
  - @geekmidas/envkit@9.0.2
  - @geekmidas/manifest@9.0.2

## 1.1.1

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.
- Updated dependencies [[`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309)]:
  - @geekmidas/envkit@1.1.1
  - @geekmidas/manifest@0.1.1

## 1.1.0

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

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`33c1dc9`](https://github.com/geekmidas/toolbox/commit/33c1dc95cacb507f8aa348bcb393f1597d6e3844) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(cloud): add Queue and Topic linkable constructs

  `Queue` (wraps `sst.aws.Queue`) and `Topic` (wraps `sst.aws.SnsTopic`) are
  linkable messaging resources. Linking one to a producer resolves a
  name-namespaced `<NAME>_PUBLISHER_CONNECTION_STRING` (plus `<NAME>_URL`/`_ARN`)
  that `@geekmidas/events`'s `Publisher.fromConnectionString` consumes. `Queue`
  overrides `getSSTLink` to also expose `arn` (SST's native link exposes only
  `url`). `QueueProps`/`TopicProps` extend the native `QueueArgs`/`SnsTopicArgs`.

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`a9532e8`](https://github.com/geekmidas/toolbox/commit/a9532e82e5f22070998e2d813532fbaff4399890) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(cloud): add the `@geekmidas/cloud/sst` constructs entry (first cut)

  Introduces a source-only `./sst` subpath for SST v4 (ion) constructs that map
  1:1 to deployable units and validate their environment before deploy.
  - 🔌 **`Api`** wraps `sst.aws.ApiGatewayV2`: `ApiProps` extends the native
    `ApiGatewayV2Args` (CORS/domain/etc. pass through untouched), with a typed
    route table, per-route env validation via `@geekmidas/envkit/sst`'s
    `EnvValidator`, least-privilege per-route linking, and a `nodejs24.x` runtime
    default that's overridable per route or API-wide.
  - Supporting `GkmLinkable`/`ResourceType` and a `StackType` context interface.
  - Distribution: `./sst` ships as raw TypeScript (it extends SST's ambient
    `.sst/platform` globals, which only exist after `sst install`), so it is
    excluded from the dist build. A `sst.config.ts` fixture + `sst install`
    postinstall + `tsconfig.sst.json` let `src/sst` type-check against the real
    SST v4 globals locally and in CI.
  - ✨ Bumps the `sst` peer dependency to `^4.15.2` and adds `@geekmidas/envkit`.

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`b966277`](https://github.com/geekmidas/toolbox/commit/b966277eb1fcd44d05edcd1ac46c9222443a89fa) Thanks [@geekmidas](https://github.com/geekmidas)! - feat(cloud): add the `Storage` construct

  `Storage` is a linkable `sst.aws.Bucket` (`ResourceType.Bucket`). Link it to a
  `Function`/`Api`/`Cron` and the runtime resolves a `<NAME>_NAME` environment
  variable holding the bucket's name — exactly what `@geekmidas/storage`'s
  `AmazonStorageClient.create({ bucket })` consumes. `StorageProps` extends
  `sst.aws.BucketArgs`, so native options pass through.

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

### Patch Changes

- Updated dependencies [[`b42e96b`](https://github.com/geekmidas/toolbox/commit/b42e96b9dd28d8926a1253a97aa553bd0e08bf56), [`7323f34`](https://github.com/geekmidas/toolbox/commit/7323f34176d63170dd53450889ac0b5959420c3c), [`79e2929`](https://github.com/geekmidas/toolbox/commit/79e292978d3dbc8927e25814bdb051d1c380600a), [`03b08fe`](https://github.com/geekmidas/toolbox/commit/03b08feba2e735539c43f95b77792c18a627b07d), [`0dad77e`](https://github.com/geekmidas/toolbox/commit/0dad77e574000e4018033b956ed4bb95935911a5)]:
  - @geekmidas/manifest@0.1.0
  - @geekmidas/envkit@1.1.0

## 1.0.1

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

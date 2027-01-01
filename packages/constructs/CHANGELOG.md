# @geekmidas/constructs

## 10.0.0-alpha.228

### Minor Changes

- [#694](https://github.com/geekmidas/toolbox/pull/694) [`7d1f9ba`](https://github.com/geekmidas/toolbox/commit/7d1f9bae907e00041b9f32095b1fb342969cb220) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm test --e2e` runs `.e2e.ts` files against every app

  For the few paths a product can't lose. The files live in `e2e/` at the root
  and import `test` from `#test/e2e`, which hands them the same `sites`,
  `factories` and `mailbox` a journey gets. The command starts every app on a
  stage of its own, opens the sites in Chrome, and drops that stage's databases
  when it ends. `gkm test` without `--e2e` never runs them.
  - **`e2e` is now a reserved stage name**, as `test` is. Rename a stage called
    `e2e`. Seeds run as it too, so a seed's `stage` can be `'e2e'`.
  - **`gkm dev` runs turbo with `--env-mode=loose`.** Turbo dropped every
    variable `turbo.json` doesn't list, so what `gkm dev` tells its apps, `--fake`
    among it, never reached them. Builds are unchanged.

- [#694](https://github.com/geekmidas/toolbox/pull/694) [`7d1f9ba`](https://github.com/geekmidas/toolbox/commit/7d1f9bae907e00041b9f32095b1fb342969cb220) Thanks [@geekmidas](https://github.com/geekmidas)! - `#test` draws a site's screens and opens it in Chrome

  A declared `StaticSite` turns it on; there is no setting.
  - **Screens.** `render(<Members />)` draws a screen in Vitest, inside the
    site's own providers, as whoever `browser` is signed in as. Its requests
    reach the real endpoints. Spread `screens()` from `@geekmidas/testkit/screen`
    into the site app's Vitest config.
  - **Journeys.** `sites.admin.signIn(admin)` signs in on the site's own sign-in
    page in Chrome, and `sites.admin.open('/members')` returns a Playwright
    `page`. The API that answers it is the real one, on the test's transaction,
    so what a journey saves is rolled back.
  - **`test/sites/<site>.ts`** says once, with `defineSite`, how somebody signs in
    on a site and what its screens are drawn inside.
  - `it.each` and `it.for` work on `#test`'s `it`.

  `gkm test` in a project with a site now needs `@playwright/test` and
  `happy-dom`, and Testing Library for a React site. It names what is missing
  and the command that installs it.

### Patch Changes

- [#694](https://github.com/geekmidas/toolbox/pull/694) [`7d1f9ba`](https://github.com/geekmidas/toolbox/commit/7d1f9bae907e00041b9f32095b1fb342969cb220) Thanks [@geekmidas](https://github.com/geekmidas)! - A test reads its own email, and a second browser is its own person

  Every test shares one inbox. `mailbox(address)` searched it by address, so two
  tests mailing the same address at once read each other's email — and clearing
  after one deleted the other's. A `#test` mailbox now holds only what its own
  test sent, by the message id each send returned. `createMailbox` takes the same
  narrowing as `{ sent }` for a harness of your own; without it, it reads by
  address as before.

  `new Browser()` inside a feature test sent its requests through the browser the
  test already had installed, so it shared that one's cookies: signing in as a
  second person signed the first one out. It now starts signed out, and the two
  stay separate.

- Updated dependencies [[`7d1f9ba`](https://github.com/geekmidas/toolbox/commit/7d1f9bae907e00041b9f32095b1fb342969cb220), [`7d1f9ba`](https://github.com/geekmidas/toolbox/commit/7d1f9bae907e00041b9f32095b1fb342969cb220)]:
  - @geekmidas/testkit@10.0.0-alpha.228
  - @geekmidas/audit@10.0.0-alpha.228
  - @geekmidas/auth@10.0.0-alpha.228
  - @geekmidas/cache@10.0.0-alpha.228
  - @geekmidas/db@10.0.0-alpha.228
  - @geekmidas/emailkit@10.0.0-alpha.228
  - @geekmidas/envkit@10.0.0-alpha.228
  - @geekmidas/errors@10.0.0-alpha.228
  - @geekmidas/events@10.0.0-alpha.228
  - @geekmidas/logger@10.0.0-alpha.228
  - @geekmidas/manifest@10.0.0-alpha.228
  - @geekmidas/rate-limit@10.0.0-alpha.228
  - @geekmidas/schema@10.0.0-alpha.228
  - @geekmidas/services@10.0.0-alpha.228
  - @geekmidas/storage@10.0.0-alpha.228
  - @geekmidas/telescope@10.0.0-alpha.228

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
  - @geekmidas/audit@10.0.0-alpha.227
  - @geekmidas/auth@10.0.0-alpha.227
  - @geekmidas/cache@10.0.0-alpha.227
  - @geekmidas/db@10.0.0-alpha.227
  - @geekmidas/emailkit@10.0.0-alpha.227
  - @geekmidas/errors@10.0.0-alpha.227
  - @geekmidas/events@10.0.0-alpha.227
  - @geekmidas/logger@10.0.0-alpha.227
  - @geekmidas/rate-limit@10.0.0-alpha.227
  - @geekmidas/schema@10.0.0-alpha.227
  - @geekmidas/services@10.0.0-alpha.227
  - @geekmidas/storage@10.0.0-alpha.227
  - @geekmidas/telescope@10.0.0-alpha.227
  - @geekmidas/testkit@10.0.0-alpha.227

## 10.0.0-alpha.226

### Minor Changes

- [#693](https://github.com/geekmidas/toolbox/pull/693) [`0f88de1`](https://github.com/geekmidas/toolbox/commit/0f88de16833c2dca5887b2224e0e33a3c4b9c17f) Thanks [@geekmidas](https://github.com/geekmidas)! - Require MSW 3, and keep feature tests off the real network
  - **`@geekmidas/constructs/testing` needs `msw@^3.0.9`.** MSW 2 is no longer
    supported. `gkm init` gives new projects MSW 3.
  - **A `featureTest` request nothing answers now fails.** It fails with
    `UnhandledTestRequest`, which names the method and URL. Before, it reached
    the real network. Services on this machine are still let through, now by any
    of its addresses, so requests to a test bucket at the LAN address are too.

  In your own tests, rename MSW's `onUnhandledRequest` to `onUnhandledFrame`:
  MSW 3 ignores the old name without an error, so a server listening with
  `onUnhandledRequest: 'error'` lets unmocked requests through.

### Patch Changes

- [#693](https://github.com/geekmidas/toolbox/pull/693) [`0f88de1`](https://github.com/geekmidas/toolbox/commit/0f88de16833c2dca5887b2224e0e33a3c4b9c17f) Thanks [@geekmidas](https://github.com/geekmidas)! - Raise `hono` to 4.13.28 and `ws` to 8.23.4, past published advisories against
  the versions before them. The peer ranges start there too, so
  `gkm upgrade --all` moves a project's own copies.
- Updated dependencies [[`0f88de1`](https://github.com/geekmidas/toolbox/commit/0f88de16833c2dca5887b2224e0e33a3c4b9c17f)]:
  - @geekmidas/auth@10.0.0-alpha.226
  - @geekmidas/telescope@10.0.0-alpha.226
  - @geekmidas/audit@10.0.0-alpha.226
  - @geekmidas/cache@10.0.0-alpha.226
  - @geekmidas/db@10.0.0-alpha.226
  - @geekmidas/emailkit@10.0.0-alpha.226
  - @geekmidas/envkit@10.0.0-alpha.226
  - @geekmidas/errors@10.0.0-alpha.226
  - @geekmidas/events@10.0.0-alpha.226
  - @geekmidas/logger@10.0.0-alpha.226
  - @geekmidas/manifest@10.0.0-alpha.226
  - @geekmidas/rate-limit@10.0.0-alpha.226
  - @geekmidas/schema@10.0.0-alpha.226
  - @geekmidas/services@10.0.0-alpha.226
  - @geekmidas/storage@10.0.0-alpha.226
  - @geekmidas/testkit@10.0.0-alpha.226

## 10.0.0-alpha.225

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.225
  - @geekmidas/auth@10.0.0-alpha.225
  - @geekmidas/cache@10.0.0-alpha.225
  - @geekmidas/db@10.0.0-alpha.225
  - @geekmidas/emailkit@10.0.0-alpha.225
  - @geekmidas/envkit@10.0.0-alpha.225
  - @geekmidas/errors@10.0.0-alpha.225
  - @geekmidas/events@10.0.0-alpha.225
  - @geekmidas/logger@10.0.0-alpha.225
  - @geekmidas/manifest@10.0.0-alpha.225
  - @geekmidas/rate-limit@10.0.0-alpha.225
  - @geekmidas/schema@10.0.0-alpha.225
  - @geekmidas/services@10.0.0-alpha.225
  - @geekmidas/storage@10.0.0-alpha.225
  - @geekmidas/telescope@10.0.0-alpha.225
  - @geekmidas/testkit@10.0.0-alpha.225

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

### Patch Changes

- Updated dependencies [[`710cc7c`](https://github.com/geekmidas/toolbox/commit/710cc7ce62283ff80b76b0603b78a308505d49c6)]:
  - @geekmidas/manifest@10.0.0-alpha.224
  - @geekmidas/audit@10.0.0-alpha.224
  - @geekmidas/auth@10.0.0-alpha.224
  - @geekmidas/cache@10.0.0-alpha.224
  - @geekmidas/db@10.0.0-alpha.224
  - @geekmidas/emailkit@10.0.0-alpha.224
  - @geekmidas/envkit@10.0.0-alpha.224
  - @geekmidas/errors@10.0.0-alpha.224
  - @geekmidas/events@10.0.0-alpha.224
  - @geekmidas/logger@10.0.0-alpha.224
  - @geekmidas/rate-limit@10.0.0-alpha.224
  - @geekmidas/schema@10.0.0-alpha.224
  - @geekmidas/services@10.0.0-alpha.224
  - @geekmidas/storage@10.0.0-alpha.224
  - @geekmidas/telescope@10.0.0-alpha.224
  - @geekmidas/testkit@10.0.0-alpha.224

## 10.0.0-alpha.223

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.223
  - @geekmidas/auth@10.0.0-alpha.223
  - @geekmidas/cache@10.0.0-alpha.223
  - @geekmidas/db@10.0.0-alpha.223
  - @geekmidas/emailkit@10.0.0-alpha.223
  - @geekmidas/envkit@10.0.0-alpha.223
  - @geekmidas/errors@10.0.0-alpha.223
  - @geekmidas/events@10.0.0-alpha.223
  - @geekmidas/logger@10.0.0-alpha.223
  - @geekmidas/manifest@10.0.0-alpha.223
  - @geekmidas/rate-limit@10.0.0-alpha.223
  - @geekmidas/schema@10.0.0-alpha.223
  - @geekmidas/services@10.0.0-alpha.223
  - @geekmidas/storage@10.0.0-alpha.223
  - @geekmidas/telescope@10.0.0-alpha.223
  - @geekmidas/testkit@10.0.0-alpha.223

## 10.0.0-alpha.222

### Patch Changes

- [#674](https://github.com/geekmidas/toolbox/pull/674) [`786f571`](https://github.com/geekmidas/toolbox/commit/786f5711f3cbbc0a0e21159b8ad6b5276a1727c1) Thanks [@geekmidas](https://github.com/geekmidas)! - Webhooks refuse an IPv4 address written inside IPv6

  A webhook URL such as `https://[::ffff:127.0.0.1]/` was accepted and
  delivered to. A URL writes that host as `::ffff:7f00:1`, and the address check
  only recognised the dotted spelling, so loopback, the private ranges and the
  cloud metadata address (`169.254.169.254`) could all be reached by spelling
  them in IPv6. A name whose AAAA record held such an address got through the
  same way at delivery.

  IPv6 addresses are now read by their groups rather than their spelling. One
  that carries an IPv4 address is judged by the address it reaches: mapped
  (`::ffff:0:0/96`, either spelling), IPv4-compatible (`::/96`), NAT64
  (`64:ff9b::/96`) and 6to4 (`2002::/16`). Teredo, local-use NAT64, site-local
  (`fec0::/10`), discard and documentation ranges are refused outright.

  `isPrivateAddress` reads the hex spelling of a mapped address too, so the
  proxies a REST API, an auth server or a WebSocket API trusts are recognised
  however their address is written.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.222
  - @geekmidas/auth@10.0.0-alpha.222
  - @geekmidas/cache@10.0.0-alpha.222
  - @geekmidas/db@10.0.0-alpha.222
  - @geekmidas/emailkit@10.0.0-alpha.222
  - @geekmidas/envkit@10.0.0-alpha.222
  - @geekmidas/errors@10.0.0-alpha.222
  - @geekmidas/events@10.0.0-alpha.222
  - @geekmidas/logger@10.0.0-alpha.222
  - @geekmidas/manifest@10.0.0-alpha.222
  - @geekmidas/rate-limit@10.0.0-alpha.222
  - @geekmidas/schema@10.0.0-alpha.222
  - @geekmidas/services@10.0.0-alpha.222
  - @geekmidas/storage@10.0.0-alpha.222
  - @geekmidas/telescope@10.0.0-alpha.222
  - @geekmidas/testkit@10.0.0-alpha.222

## 10.0.0-alpha.221

### Patch Changes

- [#661](https://github.com/geekmidas/toolbox/pull/661) [`11ba9b9`](https://github.com/geekmidas/toolbox/commit/11ba9b94212c9a69ffea742277a8b64dcffabcac) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare a refusal's message with its code and throw named HTTP errors with the code and details. The response and OpenAPI use the declared message, and generated clients narrow details by code. Development and tests diagnose undeclared codes, and production uses the configured fallback for the status.

- [#663](https://github.com/geekmidas/toolbox/pull/663) [`c8ce334`](https://github.com/geekmidas/toolbox/commit/c8ce334a3653d232bb3c8632fddcf87bf52385b4) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare API error documentation on a site with `.documentsErrorsOf(api, { path })`. Error responses and OpenAPI use the site’s planned URL for the current stage without adding an app dependency. Migrate the alpha object form of `typeBase` to the site's declaration; string prefixes for external documentation still work.

- [#659](https://github.com/geekmidas/toolbox/pull/659) [`48d02f8`](https://github.com/geekmidas/toolbox/commit/48d02f863dd79787396bbf6fed20700866e6be88) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare a REST API's problem-details format with `.problems()`. Every router and the generated OpenAPI document share the format. The constructor option is deprecated and continues to work.

- [#662](https://github.com/geekmidas/toolbox/pull/662) [`6cc1da1`](https://github.com/geekmidas/toolbox/commit/6cc1da1c0960ac9d4da9b2c7da1449986497c949) Thanks [@geekmidas](https://github.com/geekmidas)! - Declare authentication and authorization refusals on REST surfaces. Require sessions, check typed permissions, roles or scopes, and keep resource assignments scoped to the requested resource. Generated OpenAPI documents the applicable refusals and named access requirements.

- Updated dependencies [[`11ba9b9`](https://github.com/geekmidas/toolbox/commit/11ba9b94212c9a69ffea742277a8b64dcffabcac), [`c8ce334`](https://github.com/geekmidas/toolbox/commit/c8ce334a3653d232bb3c8632fddcf87bf52385b4), [`6cc1da1`](https://github.com/geekmidas/toolbox/commit/6cc1da1c0960ac9d4da9b2c7da1449986497c949)]:
  - @geekmidas/errors@10.0.0-alpha.221
  - @geekmidas/manifest@10.0.0-alpha.221
  - @geekmidas/audit@10.0.0-alpha.221
  - @geekmidas/auth@10.0.0-alpha.221
  - @geekmidas/cache@10.0.0-alpha.221
  - @geekmidas/db@10.0.0-alpha.221
  - @geekmidas/emailkit@10.0.0-alpha.221
  - @geekmidas/envkit@10.0.0-alpha.221
  - @geekmidas/events@10.0.0-alpha.221
  - @geekmidas/logger@10.0.0-alpha.221
  - @geekmidas/rate-limit@10.0.0-alpha.221
  - @geekmidas/schema@10.0.0-alpha.221
  - @geekmidas/services@10.0.0-alpha.221
  - @geekmidas/storage@10.0.0-alpha.221
  - @geekmidas/telescope@10.0.0-alpha.221
  - @geekmidas/testkit@10.0.0-alpha.221

## 10.0.0-alpha.220

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.220
  - @geekmidas/auth@10.0.0-alpha.220
  - @geekmidas/cache@10.0.0-alpha.220
  - @geekmidas/db@10.0.0-alpha.220
  - @geekmidas/emailkit@10.0.0-alpha.220
  - @geekmidas/envkit@10.0.0-alpha.220
  - @geekmidas/errors@10.0.0-alpha.220
  - @geekmidas/events@10.0.0-alpha.220
  - @geekmidas/logger@10.0.0-alpha.220
  - @geekmidas/manifest@10.0.0-alpha.220
  - @geekmidas/rate-limit@10.0.0-alpha.220
  - @geekmidas/schema@10.0.0-alpha.220
  - @geekmidas/services@10.0.0-alpha.220
  - @geekmidas/storage@10.0.0-alpha.220
  - @geekmidas/telescope@10.0.0-alpha.220
  - @geekmidas/testkit@10.0.0-alpha.220

## 10.0.0-alpha.219

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.219
  - @geekmidas/auth@10.0.0-alpha.219
  - @geekmidas/cache@10.0.0-alpha.219
  - @geekmidas/db@10.0.0-alpha.219
  - @geekmidas/emailkit@10.0.0-alpha.219
  - @geekmidas/envkit@10.0.0-alpha.219
  - @geekmidas/errors@10.0.0-alpha.219
  - @geekmidas/events@10.0.0-alpha.219
  - @geekmidas/logger@10.0.0-alpha.219
  - @geekmidas/manifest@10.0.0-alpha.219
  - @geekmidas/rate-limit@10.0.0-alpha.219
  - @geekmidas/schema@10.0.0-alpha.219
  - @geekmidas/services@10.0.0-alpha.219
  - @geekmidas/storage@10.0.0-alpha.219
  - @geekmidas/telescope@10.0.0-alpha.219
  - @geekmidas/testkit@10.0.0-alpha.219

## 10.0.0-alpha.218

### Patch Changes

- [`716dfba`](https://github.com/geekmidas/toolbox/commit/716dfba959083eb27a6417e37f7bbfdc4d03c7c3) Thanks [@geekmidas](https://github.com/geekmidas)! - Use a declared site's public URL as the problem type base for REST APIs and Better Auth. Export the stage's OpenAPI JSON with `gkm openapi --stage <stage>`.

- Updated dependencies [[`716dfba`](https://github.com/geekmidas/toolbox/commit/716dfba959083eb27a6417e37f7bbfdc4d03c7c3)]:
  - @geekmidas/manifest@10.0.0-alpha.218
  - @geekmidas/audit@10.0.0-alpha.218
  - @geekmidas/auth@10.0.0-alpha.218
  - @geekmidas/cache@10.0.0-alpha.218
  - @geekmidas/db@10.0.0-alpha.218
  - @geekmidas/emailkit@10.0.0-alpha.218
  - @geekmidas/envkit@10.0.0-alpha.218
  - @geekmidas/errors@10.0.0-alpha.218
  - @geekmidas/events@10.0.0-alpha.218
  - @geekmidas/logger@10.0.0-alpha.218
  - @geekmidas/rate-limit@10.0.0-alpha.218
  - @geekmidas/schema@10.0.0-alpha.218
  - @geekmidas/services@10.0.0-alpha.218
  - @geekmidas/storage@10.0.0-alpha.218
  - @geekmidas/telescope@10.0.0-alpha.218
  - @geekmidas/testkit@10.0.0-alpha.218

## 10.0.0-alpha.217

### Patch Changes

- [#627](https://github.com/geekmidas/toolbox/pull/627) [`4323d2b`](https://github.com/geekmidas/toolbox/commit/4323d2bf9559767c7099f7eeb91525532c28eb8e) Thanks [@geekmidas](https://github.com/geekmidas)! - Configure problem details on REST APIs and Better Auth, and expose auth response headers through CORS. Document file bodies as multipart uploads and send them as FormData from the generated client. Feature-test sign-in supports MSW 2.15 and MSW 3.0.9 or later in the 3.x line.

- Updated dependencies [[`4323d2b`](https://github.com/geekmidas/toolbox/commit/4323d2bf9559767c7099f7eeb91525532c28eb8e)]:
  - @geekmidas/testkit@10.0.0-alpha.217
  - @geekmidas/audit@10.0.0-alpha.217
  - @geekmidas/auth@10.0.0-alpha.217
  - @geekmidas/cache@10.0.0-alpha.217
  - @geekmidas/db@10.0.0-alpha.217
  - @geekmidas/emailkit@10.0.0-alpha.217
  - @geekmidas/envkit@10.0.0-alpha.217
  - @geekmidas/errors@10.0.0-alpha.217
  - @geekmidas/events@10.0.0-alpha.217
  - @geekmidas/logger@10.0.0-alpha.217
  - @geekmidas/manifest@10.0.0-alpha.217
  - @geekmidas/rate-limit@10.0.0-alpha.217
  - @geekmidas/schema@10.0.0-alpha.217
  - @geekmidas/services@10.0.0-alpha.217
  - @geekmidas/storage@10.0.0-alpha.217
  - @geekmidas/telescope@10.0.0-alpha.217

## 10.0.0-alpha.216

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.216
  - @geekmidas/auth@10.0.0-alpha.216
  - @geekmidas/cache@10.0.0-alpha.216
  - @geekmidas/db@10.0.0-alpha.216
  - @geekmidas/emailkit@10.0.0-alpha.216
  - @geekmidas/envkit@10.0.0-alpha.216
  - @geekmidas/errors@10.0.0-alpha.216
  - @geekmidas/events@10.0.0-alpha.216
  - @geekmidas/logger@10.0.0-alpha.216
  - @geekmidas/manifest@10.0.0-alpha.216
  - @geekmidas/rate-limit@10.0.0-alpha.216
  - @geekmidas/schema@10.0.0-alpha.216
  - @geekmidas/services@10.0.0-alpha.216
  - @geekmidas/storage@10.0.0-alpha.216
  - @geekmidas/telescope@10.0.0-alpha.216
  - @geekmidas/testkit@10.0.0-alpha.216

## 10.0.0-alpha.215

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.215
  - @geekmidas/auth@10.0.0-alpha.215
  - @geekmidas/cache@10.0.0-alpha.215
  - @geekmidas/db@10.0.0-alpha.215
  - @geekmidas/emailkit@10.0.0-alpha.215
  - @geekmidas/envkit@10.0.0-alpha.215
  - @geekmidas/errors@10.0.0-alpha.215
  - @geekmidas/events@10.0.0-alpha.215
  - @geekmidas/logger@10.0.0-alpha.215
  - @geekmidas/manifest@10.0.0-alpha.215
  - @geekmidas/rate-limit@10.0.0-alpha.215
  - @geekmidas/schema@10.0.0-alpha.215
  - @geekmidas/services@10.0.0-alpha.215
  - @geekmidas/storage@10.0.0-alpha.215
  - @geekmidas/telescope@10.0.0-alpha.215
  - @geekmidas/testkit@10.0.0-alpha.215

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
  - @geekmidas/audit@10.0.0-alpha.214
  - @geekmidas/auth@10.0.0-alpha.214
  - @geekmidas/cache@10.0.0-alpha.214
  - @geekmidas/db@10.0.0-alpha.214
  - @geekmidas/emailkit@10.0.0-alpha.214
  - @geekmidas/errors@10.0.0-alpha.214
  - @geekmidas/events@10.0.0-alpha.214
  - @geekmidas/logger@10.0.0-alpha.214
  - @geekmidas/rate-limit@10.0.0-alpha.214
  - @geekmidas/schema@10.0.0-alpha.214
  - @geekmidas/services@10.0.0-alpha.214
  - @geekmidas/storage@10.0.0-alpha.214
  - @geekmidas/telescope@10.0.0-alpha.214
  - @geekmidas/testkit@10.0.0-alpha.214

## 10.0.0-alpha.213

### Patch Changes

- 🐛 [#610](https://github.com/geekmidas/toolbox/pull/610) [`3075409`](https://github.com/geekmidas/toolbox/commit/3075409173735edc66f69cd8e707b8ef6490a731) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix startup for Redis-backed WebSocket servers in split production bundles by loading the ioredis constructor from its default export.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.213
  - @geekmidas/auth@10.0.0-alpha.213
  - @geekmidas/cache@10.0.0-alpha.213
  - @geekmidas/db@10.0.0-alpha.213
  - @geekmidas/emailkit@10.0.0-alpha.213
  - @geekmidas/envkit@10.0.0-alpha.213
  - @geekmidas/errors@10.0.0-alpha.213
  - @geekmidas/events@10.0.0-alpha.213
  - @geekmidas/logger@10.0.0-alpha.213
  - @geekmidas/manifest@10.0.0-alpha.213
  - @geekmidas/rate-limit@10.0.0-alpha.213
  - @geekmidas/schema@10.0.0-alpha.213
  - @geekmidas/services@10.0.0-alpha.213
  - @geekmidas/storage@10.0.0-alpha.213
  - @geekmidas/telescope@10.0.0-alpha.213
  - @geekmidas/testkit@10.0.0-alpha.213

## 10.0.0-alpha.212

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.212
  - @geekmidas/auth@10.0.0-alpha.212
  - @geekmidas/cache@10.0.0-alpha.212
  - @geekmidas/db@10.0.0-alpha.212
  - @geekmidas/emailkit@10.0.0-alpha.212
  - @geekmidas/envkit@10.0.0-alpha.212
  - @geekmidas/errors@10.0.0-alpha.212
  - @geekmidas/events@10.0.0-alpha.212
  - @geekmidas/logger@10.0.0-alpha.212
  - @geekmidas/manifest@10.0.0-alpha.212
  - @geekmidas/rate-limit@10.0.0-alpha.212
  - @geekmidas/schema@10.0.0-alpha.212
  - @geekmidas/services@10.0.0-alpha.212
  - @geekmidas/storage@10.0.0-alpha.212
  - @geekmidas/telescope@10.0.0-alpha.212
  - @geekmidas/testkit@10.0.0-alpha.212

## 10.0.0-alpha.211

### Patch Changes

- Updated dependencies [[`bde1138`](https://github.com/geekmidas/toolbox/commit/bde1138735c29d571447d7dddcd6b41549c8c320)]:
  - @geekmidas/emailkit@10.0.0-alpha.211
  - @geekmidas/audit@10.0.0-alpha.211
  - @geekmidas/auth@10.0.0-alpha.211
  - @geekmidas/cache@10.0.0-alpha.211
  - @geekmidas/db@10.0.0-alpha.211
  - @geekmidas/envkit@10.0.0-alpha.211
  - @geekmidas/errors@10.0.0-alpha.211
  - @geekmidas/events@10.0.0-alpha.211
  - @geekmidas/logger@10.0.0-alpha.211
  - @geekmidas/manifest@10.0.0-alpha.211
  - @geekmidas/rate-limit@10.0.0-alpha.211
  - @geekmidas/schema@10.0.0-alpha.211
  - @geekmidas/services@10.0.0-alpha.211
  - @geekmidas/storage@10.0.0-alpha.211
  - @geekmidas/telescope@10.0.0-alpha.211
  - @geekmidas/testkit@10.0.0-alpha.211

## 10.0.0-alpha.210

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.210
  - @geekmidas/auth@10.0.0-alpha.210
  - @geekmidas/cache@10.0.0-alpha.210
  - @geekmidas/db@10.0.0-alpha.210
  - @geekmidas/emailkit@10.0.0-alpha.210
  - @geekmidas/envkit@10.0.0-alpha.210
  - @geekmidas/errors@10.0.0-alpha.210
  - @geekmidas/events@10.0.0-alpha.210
  - @geekmidas/logger@10.0.0-alpha.210
  - @geekmidas/manifest@10.0.0-alpha.210
  - @geekmidas/rate-limit@10.0.0-alpha.210
  - @geekmidas/schema@10.0.0-alpha.210
  - @geekmidas/services@10.0.0-alpha.210
  - @geekmidas/storage@10.0.0-alpha.210
  - @geekmidas/telescope@10.0.0-alpha.210
  - @geekmidas/testkit@10.0.0-alpha.210

## 10.0.0-alpha.209

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.209
  - @geekmidas/auth@10.0.0-alpha.209
  - @geekmidas/cache@10.0.0-alpha.209
  - @geekmidas/db@10.0.0-alpha.209
  - @geekmidas/emailkit@10.0.0-alpha.209
  - @geekmidas/envkit@10.0.0-alpha.209
  - @geekmidas/errors@10.0.0-alpha.209
  - @geekmidas/events@10.0.0-alpha.209
  - @geekmidas/logger@10.0.0-alpha.209
  - @geekmidas/manifest@10.0.0-alpha.209
  - @geekmidas/rate-limit@10.0.0-alpha.209
  - @geekmidas/schema@10.0.0-alpha.209
  - @geekmidas/services@10.0.0-alpha.209
  - @geekmidas/storage@10.0.0-alpha.209
  - @geekmidas/telescope@10.0.0-alpha.209
  - @geekmidas/testkit@10.0.0-alpha.209

## 10.0.0-alpha.208

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.208
  - @geekmidas/auth@10.0.0-alpha.208
  - @geekmidas/cache@10.0.0-alpha.208
  - @geekmidas/db@10.0.0-alpha.208
  - @geekmidas/emailkit@10.0.0-alpha.208
  - @geekmidas/envkit@10.0.0-alpha.208
  - @geekmidas/errors@10.0.0-alpha.208
  - @geekmidas/events@10.0.0-alpha.208
  - @geekmidas/logger@10.0.0-alpha.208
  - @geekmidas/manifest@10.0.0-alpha.208
  - @geekmidas/rate-limit@10.0.0-alpha.208
  - @geekmidas/schema@10.0.0-alpha.208
  - @geekmidas/services@10.0.0-alpha.208
  - @geekmidas/storage@10.0.0-alpha.208
  - @geekmidas/telescope@10.0.0-alpha.208
  - @geekmidas/testkit@10.0.0-alpha.208

## 10.0.0-alpha.207

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.207
  - @geekmidas/auth@10.0.0-alpha.207
  - @geekmidas/cache@10.0.0-alpha.207
  - @geekmidas/db@10.0.0-alpha.207
  - @geekmidas/emailkit@10.0.0-alpha.207
  - @geekmidas/envkit@10.0.0-alpha.207
  - @geekmidas/errors@10.0.0-alpha.207
  - @geekmidas/events@10.0.0-alpha.207
  - @geekmidas/logger@10.0.0-alpha.207
  - @geekmidas/manifest@10.0.0-alpha.207
  - @geekmidas/rate-limit@10.0.0-alpha.207
  - @geekmidas/schema@10.0.0-alpha.207
  - @geekmidas/services@10.0.0-alpha.207
  - @geekmidas/storage@10.0.0-alpha.207
  - @geekmidas/telescope@10.0.0-alpha.207
  - @geekmidas/testkit@10.0.0-alpha.207

## 10.0.0-alpha.206

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.206
  - @geekmidas/auth@10.0.0-alpha.206
  - @geekmidas/cache@10.0.0-alpha.206
  - @geekmidas/db@10.0.0-alpha.206
  - @geekmidas/emailkit@10.0.0-alpha.206
  - @geekmidas/envkit@10.0.0-alpha.206
  - @geekmidas/errors@10.0.0-alpha.206
  - @geekmidas/events@10.0.0-alpha.206
  - @geekmidas/logger@10.0.0-alpha.206
  - @geekmidas/manifest@10.0.0-alpha.206
  - @geekmidas/rate-limit@10.0.0-alpha.206
  - @geekmidas/schema@10.0.0-alpha.206
  - @geekmidas/services@10.0.0-alpha.206
  - @geekmidas/storage@10.0.0-alpha.206
  - @geekmidas/telescope@10.0.0-alpha.206
  - @geekmidas/testkit@10.0.0-alpha.206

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

### Patch Changes

- Updated dependencies [[`dca6c94`](https://github.com/geekmidas/toolbox/commit/dca6c942f9dad490fbc54fe6a789353acc3cb107)]:
  - @geekmidas/manifest@10.0.0-alpha.205
  - @geekmidas/audit@10.0.0-alpha.205
  - @geekmidas/auth@10.0.0-alpha.205
  - @geekmidas/cache@10.0.0-alpha.205
  - @geekmidas/db@10.0.0-alpha.205
  - @geekmidas/emailkit@10.0.0-alpha.205
  - @geekmidas/envkit@10.0.0-alpha.205
  - @geekmidas/errors@10.0.0-alpha.205
  - @geekmidas/events@10.0.0-alpha.205
  - @geekmidas/logger@10.0.0-alpha.205
  - @geekmidas/rate-limit@10.0.0-alpha.205
  - @geekmidas/schema@10.0.0-alpha.205
  - @geekmidas/services@10.0.0-alpha.205
  - @geekmidas/storage@10.0.0-alpha.205
  - @geekmidas/telescope@10.0.0-alpha.205
  - @geekmidas/testkit@10.0.0-alpha.205

## 10.0.0-alpha.204

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.204
  - @geekmidas/auth@10.0.0-alpha.204
  - @geekmidas/cache@10.0.0-alpha.204
  - @geekmidas/db@10.0.0-alpha.204
  - @geekmidas/emailkit@10.0.0-alpha.204
  - @geekmidas/envkit@10.0.0-alpha.204
  - @geekmidas/errors@10.0.0-alpha.204
  - @geekmidas/events@10.0.0-alpha.204
  - @geekmidas/logger@10.0.0-alpha.204
  - @geekmidas/manifest@10.0.0-alpha.204
  - @geekmidas/rate-limit@10.0.0-alpha.204
  - @geekmidas/schema@10.0.0-alpha.204
  - @geekmidas/services@10.0.0-alpha.204
  - @geekmidas/storage@10.0.0-alpha.204
  - @geekmidas/telescope@10.0.0-alpha.204
  - @geekmidas/testkit@10.0.0-alpha.204

## 10.0.0-alpha.203

### Minor Changes

- [#589](https://github.com/geekmidas/toolbox/pull/589) [`4176b8f`](https://github.com/geekmidas/toolbox/commit/4176b8fdc7dfff8b83a34df216aeeea8fcd24f5f) Thanks [@geekmidas](https://github.com/geekmidas)! - Node.js 26 is the minimum. `engines` says `>=26`, CI and `.nvmrc` run 26.13.1, `gkm init` scaffolds `@types/node` 26 and generated CI workflows set up Node 26. SST Lambdas default to the `nodejs26.x` runtime.

  OpenTelemetry moves to SDK 3 (`@opentelemetry/api` 1.10, stable packages 3.1, experimental 0.301). `@opentelemetry/sdk-trace` replaces `@opentelemetry/sdk-trace-base` and `@opentelemetry/sdk-trace-node` in `@geekmidas/telescope`'s optional peers and in the packages a Telemetry construct needs installed — swap them in your app. `@geekmidas/logger` emits through the logs API in `@opentelemetry/api`, which absorbed `@opentelemetry/api-logs`.

  Security: `@hono/node-server` 2.1 (path-based access-control bypasses fixed in 1.19.10–2.1.6), `better-auth` 1.7.29, `hono` 4.13.23, `zod` 4.6.7, `nodemailer` 10.6, `node-forge` 1.4.4 and `qs` 6.17 — each past a published advisory against the version it replaces.

### Patch Changes

- Updated dependencies [[`4176b8f`](https://github.com/geekmidas/toolbox/commit/4176b8fdc7dfff8b83a34df216aeeea8fcd24f5f)]:
  - @geekmidas/telescope@10.0.0-alpha.203
  - @geekmidas/logger@10.0.0-alpha.203
  - @geekmidas/emailkit@10.0.0-alpha.203
  - @geekmidas/audit@10.0.0-alpha.203
  - @geekmidas/auth@10.0.0-alpha.203
  - @geekmidas/cache@10.0.0-alpha.203
  - @geekmidas/db@10.0.0-alpha.203
  - @geekmidas/envkit@10.0.0-alpha.203
  - @geekmidas/errors@10.0.0-alpha.203
  - @geekmidas/events@10.0.0-alpha.203
  - @geekmidas/manifest@10.0.0-alpha.203
  - @geekmidas/rate-limit@10.0.0-alpha.203
  - @geekmidas/schema@10.0.0-alpha.203
  - @geekmidas/services@10.0.0-alpha.203
  - @geekmidas/storage@10.0.0-alpha.203
  - @geekmidas/testkit@10.0.0-alpha.203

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

- [#587](https://github.com/geekmidas/toolbox/pull/587) [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d) Thanks [@geekmidas](https://github.com/geekmidas)! - Webhooks are delivered, signed, retried and recorded

  `worker.webhooks(billingHooks)` returns `{ deliver, sweep }`, exported as
  `export const { deliver: deliverBilling, sweep: retryBilling } = …`. `deliver`
  subscribes to the construct's topic and, in one transaction, writes a pending
  delivery for each active subscription that wants the event, then attempts it.
  `sweep` is a cron (`rate(1 minute)` unless given) that claims due deliveries
  `FOR UPDATE SKIP LOCKED` and tries them again: at once, then 1m, 5m, 30m, 2h,
  5h, 10h and 10h, after which a delivery is abandoned.

  Requests are signed per Standard Webhooks (`webhook-id`, `webhook-timestamp`,
  `webhook-signature`, both secrets during a rotation) with a
  `{ id, type, occurredAt, payload }` body. The default transport refuses
  private and reserved addresses as it connects, follows no redirect, times out
  after 10 s and reads 64 KiB at most. A 2xx delivers, a 410 disables the
  subscription, and five abandoned deliveries in a row (`disableAfter`) disable
  it too. Every attempt is recorded. `services.<hooks>.deliveries()` lists them
  and `redeliver(id)` sends one again under the same id.

  The construct publishes its lifecycle on a topic it owns, `hooks.events`:
  `delivery.succeeded`, `delivery.failed`, `delivery.abandoned`,
  `subscription.disabled` and `secret.rotated`. The delivered event types moved
  from `hooks.events` to `hooks.eventTypes`. Time comes from `hooks.clock` and
  requests go through `hooks.transport`, both swappable in tests. `deliverEvent`
  and `sweepDue` are exported from `@geekmidas/constructs/webhooks`.

  `verifyWebhook(secret, request)` from `@geekmidas/client/webhooks` checks a
  delivery with WebCrypto and returns its typed event.

  Each message a topic publishes now carries an `id`, stamped once by the
  topic's publisher: a broker's redelivery keeps it, and a second occurrence with
  the same payload gets its own. A webhook delivery is keyed on it, so each
  occurrence is sent once to each subscription — never dropped as a duplicate of
  an earlier one, never sent twice because the broker redelivered it.

- [#587](https://github.com/geekmidas/toolbox/pull/587) [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d) Thanks [@geekmidas](https://github.com/geekmidas)! - An API's OpenAPI document lists the webhooks it owns

  `api.webhooks('BillingHooks', { topic, … })` records the construct on the API
  that built it, and that API's document lists each event it delivers under
  `webhooks`: the envelope actually sent (`{ id, type, occurredAt, payload }`,
  the payload's schema from the topic), the three Standard Webhooks headers
  (`webhook-id`, `webhook-timestamp`, `webhook-signature`), the retry schedule,
  and the `2XX` and `410` answers. `.auth()` copies keep the list. An endpoint on
  another API that `.dependsOn([billingHooks])` does not make that API's
  document list them. Two `Webhooks` delivering the same event type to one
  document are refused with `WebhookEventDeclaredTwice`.

  The generated client's `webhooks` interface is built from the same owned
  constructs, each event typed as the envelope a receiver is sent.

  **Removed:** the deprecated `api.webhooks(topic, { signature, events,
description })`, which only documented a topic's events, together with
  `WebhookOptions`, `WebhookSignature` and the `Webhook` type. Build the
  webhooks from the API instead — `api.webhooks(id, { topic, events, database,
encryption })` — which stores, signs and delivers them as well as documenting
  them.

- [#587](https://github.com/geekmidas/toolbox/pull/587) [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d) Thanks [@geekmidas](https://github.com/geekmidas)! - A `featureTest` runs an app's webhooks in-process, on MSW and the test's clock

  A `Webhooks` construct is loaded with the app's other constructs, and its
  tenant is bound to the test's transaction even when the app does not export it
  on its own. Two seams are replaced, and nothing else:
  - ✨ `hooks.transport` sends through `fetch`, which MSW intercepts. The new `msw`
    fixture adds handlers for one test (`msw.use(http.post(url, …))`). A delivery
    nothing answers never leaves the process: it fails as a connection would,
    with `WebhookReceiverNotFaked` (a `TypeError`).
  - ✨ `hooks.clock`, a new field defaulting to `() => new Date()`, reads the new
    `clock` fixture: frozen at the test's start, moved by `clock.advance('1m')`
    (`ms`/`s`/`m`/`h`/`d` or milliseconds) and `clock.set(date)`. No global fake
    timers, so Postgres and pg-boss are unaffected. The subscription client's
    rotation overlap is reckoned by it too.

  The new `cron(c).run()` fixture runs a cron on demand, as the server side of
  the test, and delivers what it published before resolving to its output.

### Patch Changes

- Updated dependencies [[`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d), [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d)]:
  - @geekmidas/manifest@10.0.0-alpha.202
  - @geekmidas/events@10.0.0-alpha.202
  - @geekmidas/audit@10.0.0-alpha.202
  - @geekmidas/auth@10.0.0-alpha.202
  - @geekmidas/cache@10.0.0-alpha.202
  - @geekmidas/db@10.0.0-alpha.202
  - @geekmidas/emailkit@10.0.0-alpha.202
  - @geekmidas/envkit@10.0.0-alpha.202
  - @geekmidas/errors@10.0.0-alpha.202
  - @geekmidas/logger@10.0.0-alpha.202
  - @geekmidas/rate-limit@10.0.0-alpha.202
  - @geekmidas/schema@10.0.0-alpha.202
  - @geekmidas/services@10.0.0-alpha.202
  - @geekmidas/storage@10.0.0-alpha.202
  - @geekmidas/telescope@10.0.0-alpha.202
  - @geekmidas/testkit@10.0.0-alpha.202

## 10.0.0-alpha.201

### Minor Changes

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - An endpoint documents its refusals, and can answer them as RFC 9457 problem details
  - **`.error(status, code, { description?, details? })`** on an endpoint, and
    on a branch (`api.session(…).error(401, 'SIGNED_OUT')`), declares a refusal.
    The OpenAPI document lists each status under `responses`. Its body is
    `application/problem+json`: `allOf` a shared `Problem` component, with
    `code` narrowed to the codes declared for that status.
  - ✨ **`new RestApi('Api', { errors: 'problem' })`** answers every failure, on
    Hono and on API Gateway, as `application/problem+json`:
    `{ type, title, status, detail, code, details }`. A request that its input
    schemas reject is a 422 `VALIDATION_FAILED`, with the issues as its
    `details`. A 5xx keeps its `details` out of the response outside `gkm dev`.
    Without the option, a surface answers with the body it always has.
  - **The generated client** types each declared status under `responses`.
  - **`createHttpError(409, msg, { code })`** keeps the `code` and the `cause`.
    Before, the subclasses it builds dropped both. `412`, `413` and `415` now
    have their reason phrases.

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

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - An optional request body is documented, and accepted, as optional

  A `.body()` schema that accepts `undefined` — `z.object({…}).optional()` —
  is now `requestBody.required: false` in the OpenAPI document and an optional
  `requestBody?` in the generated `paths`, so the client lets a caller leave
  `body` out. A Hono server hands such an endpoint `undefined` when the request
  sends no body, where it used to hand the schema `{}` and refuse it for the
  fields an empty object lacks. Every body used to be documented as required.

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - The OpenAPI document says which scopes an endpoint needs, and every way to call it
  - **Scopes.** `.authorizer('partners', { scopes: ['orders:write'] })` documents
    `security: [{ partners: ['orders:write'] }]`; before, scopes were always
    `[]`. A branch takes them too: `api.authorizer('partners', { scopes })`.
  - **Alternatives.** `.authorizers(['session', { name: 'partners', scopes }])`
    is an endpoint that accepts either, documented as
    `security: [{ session: [] }, { partners: [...] }]`. `endpoint.authorizer`
    is still the first, which is what API Gateway and the manifest read;
    `endpoint.security` lists them all.
  - **OAuth 2 schemes.** `oauth2ClientCredentials({ tokenUrl, scopes })`
    (RFC 6749 §4.4) and `oauth2AuthorizationCode({ authorizationUrl, tokenUrl,
scopes })`, with PKCE by default as `x-usePkce: 'SHA-256'` (RFC 7636),
    declared with `RestApi`'s new `securitySchemes` option.
  - **Generated client.** `gkm openapi --ts` collects every alternative's scheme.
    `endpointAuth` lists an endpoint's alternatives (`['session', 'partners']`)
    and still writes a single scheme as a string. The auth fetcher sends the
    first alternative it has a strategy for, and `authStrategies` requires a
    strategy only for a scheme some endpoint accepts on its own.
  - An unknown authorizer throws `AuthorizerNotAvailable`, and an empty
    `.authorizers([])` `NoAuthorizersGiven`, rather than a bare `Error`.

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - An OpenAPI document lists its servers, contact and licence

  A surface's document now lists `servers`, one per stage in the workspace's
  `domains`, at the surface's label under that stage's domain —
  `https://api.staging.myapp.com`, `https://api.myapp.com`. The served
  `/__docs` document and the generated client's `apiInfo.servers` both carry
  them.

  `new RestApi(id, { contact, license })` fills the document's `info.contact`
  and `info.license`, and the generated client's `apiInfo`.

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - An endpoint documents every response it answers: `.response(status, content)`

  A handler could answer another status with `response.status()`, but the
  document named one status and one content type. `.response(status, content,
{ description })` declares another beside the default `.output()`/`.status()`/
  `.responseType()` — repeatable. `content` is a schema (JSON) or a schema per
  content type (`{ 'application/json': Report, 'text/csv': z.string(),
'application/pdf': binary() }`); `binary()` declares an opaque body.
  - **Document:** each status and content type appears under the operation's
    `responses`.
  - **Runtime:** a body answered with a declared status is checked against that
    response, not `.output()`, in the content type the handler set with
    `response.header('content-type', …)` or the first listed. A content type
    other than JSON is emitted as-is; on API Gateway, bytes are base64-encoded.
    One the response does not list fails with `UndeclaredResponseContentType`.
    Declared events and audits follow `.output()` and are not sent for another
    status.
  - **Client:** the handler may return any declared body; the generated client
    and `InferOpenApi` type each status and content type, and a call resolves to
    the union of every 2xx JSON body rather than only the 200's (or the 201's).
    The generated client also types `.output()` under the status it answers
    rather than always 200.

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

- [#580](https://github.com/geekmidas/toolbox/pull/580) [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19) Thanks [@geekmidas](https://github.com/geekmidas)! - The OpenAPI document describes what a service sends: webhooks and callbacks

  **Webhooks.** `api.webhooks(topic, { signature, events?, description? })`
  documents a topic's events as the requests a service delivers to the URLs its
  users register. Each appears under the document's `webhooks` (OpenAPI 3.1) as
  a `POST` with a `{ type, payload }` body — the payload's schema from the topic
  — and the signature header a receiver checks. The list lives on the surface,
  so every endpoint built from it reaches the document, whenever the topic was
  registered. Two delivered topics carrying the same event type are refused
  (`WebhookEventDeclaredTwice`), as is an `events` entry the topic does not carry
  (`WebhookEventNotOnTopic`).

  **Callbacks.** `.callback(name, { url, method?, body?, response? })` on an
  endpoint, repeatable, documents a request it makes back to a URL its caller
  gave it under the operation's `callbacks`. `url` is a runtime expression such
  as `{$request.body#/callbackUrl}`. A name declared twice is refused
  (`CallbackDeclaredTwice`).

  **The generated client** exports a `webhooks` interface, event type → the
  body a receiver is sent, so a receiver can type its handler.

### Patch Changes

- Updated dependencies [[`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19), [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19), [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19)]:
  - @geekmidas/errors@10.0.0-alpha.201
  - @geekmidas/schema@10.0.0-alpha.201
  - @geekmidas/audit@10.0.0-alpha.201
  - @geekmidas/auth@10.0.0-alpha.201
  - @geekmidas/cache@10.0.0-alpha.201
  - @geekmidas/db@10.0.0-alpha.201
  - @geekmidas/emailkit@10.0.0-alpha.201
  - @geekmidas/envkit@10.0.0-alpha.201
  - @geekmidas/events@10.0.0-alpha.201
  - @geekmidas/logger@10.0.0-alpha.201
  - @geekmidas/manifest@10.0.0-alpha.201
  - @geekmidas/rate-limit@10.0.0-alpha.201
  - @geekmidas/services@10.0.0-alpha.201
  - @geekmidas/storage@10.0.0-alpha.201
  - @geekmidas/telescope@10.0.0-alpha.201
  - @geekmidas/testkit@10.0.0-alpha.201

## 10.0.0-alpha.200

### Minor Changes

- [#563](https://github.com/geekmidas/toolbox/pull/563) [`c72af42`](https://github.com/geekmidas/toolbox/commit/c72af42695f85f65232a8593cacedbc3aeffb811) Thanks [@geekmidas](https://github.com/geekmidas)! - A `Maps` hands a server process a client, a test a fake, and a phone its native config

  **A typed client.** `services.maps` was a bare key. It is now a client for
  the web services the construct declares: `geocode` and `reverseGeocode`
  (`geocoding`), `searchPlaces` and `placeDetails` (Places API (New)),
  `computeRoutes` (Routes API) and `staticMapUrl` (`static-maps`). Only the
  declared APIs exist on its type, so a call the key is not restricted to does
  not build. A refused call throws `MapsRequestFailed`, each call is traced like
  an `ExternalApi`'s, and `apiKey` is still there for anything not covered.

  **A fake under `gkm test`.** The test stage hands a `Maps` a fake key, and
  Google's Maps hosts are answered in-process by a built-in, deterministic fake
  (`@geekmidas/constructs/maps/fake`). A project can replace it with
  `mapsFake(handler)` at `test/fakes/<id>.ts`. `gkm dev --fake` does not fake
  Maps.

  **Native config for a phone.** `react-native-maps` reads its keys from native
  config, not JavaScript. The config plugin `@geekmidas/constructs/maps/expo`
  puts the `EXPO_PUBLIC_` keys there, and `gkm eas:sync` refuses, with
  `MapsKeysNotInNativeConfig`, an app that depends on a `Maps` and never hands
  them over.

  `gkm init` writes a mobile app's `android.package` and `ios.bundleIdentifier`
  on its `MobileApp`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.200
  - @geekmidas/auth@10.0.0-alpha.200
  - @geekmidas/cache@10.0.0-alpha.200
  - @geekmidas/db@10.0.0-alpha.200
  - @geekmidas/emailkit@10.0.0-alpha.200
  - @geekmidas/envkit@10.0.0-alpha.200
  - @geekmidas/errors@10.0.0-alpha.200
  - @geekmidas/events@10.0.0-alpha.200
  - @geekmidas/logger@10.0.0-alpha.200
  - @geekmidas/manifest@10.0.0-alpha.200
  - @geekmidas/rate-limit@10.0.0-alpha.200
  - @geekmidas/schema@10.0.0-alpha.200
  - @geekmidas/services@10.0.0-alpha.200
  - @geekmidas/storage@10.0.0-alpha.200
  - @geekmidas/telescope@10.0.0-alpha.200
  - @geekmidas/testkit@10.0.0-alpha.200

## 10.0.0-alpha.199

### Patch Changes

- Updated dependencies [[`17018c9`](https://github.com/geekmidas/toolbox/commit/17018c9cedbd3d7da1e905f329609df442ff43e3)]:
  - @geekmidas/manifest@10.0.0-alpha.199
  - @geekmidas/audit@10.0.0-alpha.199
  - @geekmidas/auth@10.0.0-alpha.199
  - @geekmidas/cache@10.0.0-alpha.199
  - @geekmidas/db@10.0.0-alpha.199
  - @geekmidas/emailkit@10.0.0-alpha.199
  - @geekmidas/envkit@10.0.0-alpha.199
  - @geekmidas/errors@10.0.0-alpha.199
  - @geekmidas/events@10.0.0-alpha.199
  - @geekmidas/logger@10.0.0-alpha.199
  - @geekmidas/rate-limit@10.0.0-alpha.199
  - @geekmidas/schema@10.0.0-alpha.199
  - @geekmidas/services@10.0.0-alpha.199
  - @geekmidas/storage@10.0.0-alpha.199
  - @geekmidas/telescope@10.0.0-alpha.199
  - @geekmidas/testkit@10.0.0-alpha.199

## 10.0.0-alpha.198

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.198
  - @geekmidas/auth@10.0.0-alpha.198
  - @geekmidas/cache@10.0.0-alpha.198
  - @geekmidas/db@10.0.0-alpha.198
  - @geekmidas/emailkit@10.0.0-alpha.198
  - @geekmidas/envkit@10.0.0-alpha.198
  - @geekmidas/errors@10.0.0-alpha.198
  - @geekmidas/events@10.0.0-alpha.198
  - @geekmidas/logger@10.0.0-alpha.198
  - @geekmidas/manifest@10.0.0-alpha.198
  - @geekmidas/rate-limit@10.0.0-alpha.198
  - @geekmidas/schema@10.0.0-alpha.198
  - @geekmidas/services@10.0.0-alpha.198
  - @geekmidas/storage@10.0.0-alpha.198
  - @geekmidas/telescope@10.0.0-alpha.198
  - @geekmidas/testkit@10.0.0-alpha.198

## 10.0.0-alpha.197

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.197
  - @geekmidas/auth@10.0.0-alpha.197
  - @geekmidas/cache@10.0.0-alpha.197
  - @geekmidas/db@10.0.0-alpha.197
  - @geekmidas/emailkit@10.0.0-alpha.197
  - @geekmidas/envkit@10.0.0-alpha.197
  - @geekmidas/errors@10.0.0-alpha.197
  - @geekmidas/events@10.0.0-alpha.197
  - @geekmidas/logger@10.0.0-alpha.197
  - @geekmidas/manifest@10.0.0-alpha.197
  - @geekmidas/rate-limit@10.0.0-alpha.197
  - @geekmidas/schema@10.0.0-alpha.197
  - @geekmidas/services@10.0.0-alpha.197
  - @geekmidas/storage@10.0.0-alpha.197
  - @geekmidas/telescope@10.0.0-alpha.197
  - @geekmidas/testkit@10.0.0-alpha.197

## 10.0.0-alpha.196

### Minor Changes

- [#559](https://github.com/geekmidas/toolbox/pull/559) [`dfbdd8d`](https://github.com/geekmidas/toolbox/commit/dfbdd8d844e0bb302ee7a7d5ea5744d7dc057bfb) Thanks [@geekmidas](https://github.com/geekmidas)! - `Maps`: a construct whose keys are restricted by what calls it, made by the deploy in a Google Cloud project
  - ✨ **`new Maps('Maps', { apis: ['maps', 'places'] })`** from `@geekmidas/constructs/maps`. `apis` is what the app calls — `maps`, `static-maps`, `places`, `geocoding`, `routes` — and every key is restricted to them.
  - **A key per kind of caller, read off the graph.** A server process that depends on it holds `MAPS_API_KEY` (`services.maps.apiKey`); a site `MAPS_BROWSER_KEY`, inlined under its bundle prefix; a mobile app `MAPS_ANDROID_KEY` and `MAPS_IOS_KEY`. Each caller is handed only its own (`mapsRolesFor`, `mapsCallers` in `@geekmidas/manifest`).
  - **`deploy.maps.<stage> = { provider: 'google', project?, android? }`.** Every deploy finds or creates the project, turns on the APIs, stops with `MapsBillingDisabled` when no billing account is linked (gkm never links one), and makes each key: the browser key restricted to the calling sites' hosts, the Android key to the `MobileApp`'s `android.package` and the stage's `android.sha1` certificates, the iOS key to its `ios.bundleIdentifier`. Restrictions follow the graph on every deploy; `--rotate-keys` rotates them like every provider's keys. A key the stage set by hand is used as it is.
  - **`MobileApp` declares `ios: { bundleIdentifier }`** beside `android: { package }`: the construct is where a deploy reads an app's identity, so no Expo config is evaluated to find it.
  - `stageClouds` reports Google for a stage whose maps are made there.

### Patch Changes

- Updated dependencies [[`dfbdd8d`](https://github.com/geekmidas/toolbox/commit/dfbdd8d844e0bb302ee7a7d5ea5744d7dc057bfb)]:
  - @geekmidas/manifest@10.0.0-alpha.196
  - @geekmidas/audit@10.0.0-alpha.196
  - @geekmidas/auth@10.0.0-alpha.196
  - @geekmidas/cache@10.0.0-alpha.196
  - @geekmidas/db@10.0.0-alpha.196
  - @geekmidas/emailkit@10.0.0-alpha.196
  - @geekmidas/envkit@10.0.0-alpha.196
  - @geekmidas/errors@10.0.0-alpha.196
  - @geekmidas/events@10.0.0-alpha.196
  - @geekmidas/logger@10.0.0-alpha.196
  - @geekmidas/rate-limit@10.0.0-alpha.196
  - @geekmidas/schema@10.0.0-alpha.196
  - @geekmidas/services@10.0.0-alpha.196
  - @geekmidas/storage@10.0.0-alpha.196
  - @geekmidas/telescope@10.0.0-alpha.196
  - @geekmidas/testkit@10.0.0-alpha.196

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

### Patch Changes

- Updated dependencies [[`46bdbb3`](https://github.com/geekmidas/toolbox/commit/46bdbb36b1f6b7f42a5ac6f65addf7801895e36e)]:
  - @geekmidas/manifest@10.0.0-alpha.195
  - @geekmidas/audit@10.0.0-alpha.195
  - @geekmidas/auth@10.0.0-alpha.195
  - @geekmidas/cache@10.0.0-alpha.195
  - @geekmidas/db@10.0.0-alpha.195
  - @geekmidas/emailkit@10.0.0-alpha.195
  - @geekmidas/envkit@10.0.0-alpha.195
  - @geekmidas/errors@10.0.0-alpha.195
  - @geekmidas/events@10.0.0-alpha.195
  - @geekmidas/logger@10.0.0-alpha.195
  - @geekmidas/rate-limit@10.0.0-alpha.195
  - @geekmidas/schema@10.0.0-alpha.195
  - @geekmidas/services@10.0.0-alpha.195
  - @geekmidas/storage@10.0.0-alpha.195
  - @geekmidas/telescope@10.0.0-alpha.195
  - @geekmidas/testkit@10.0.0-alpha.195

## 10.0.0-alpha.194

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.194
  - @geekmidas/auth@10.0.0-alpha.194
  - @geekmidas/cache@10.0.0-alpha.194
  - @geekmidas/db@10.0.0-alpha.194
  - @geekmidas/emailkit@10.0.0-alpha.194
  - @geekmidas/envkit@10.0.0-alpha.194
  - @geekmidas/errors@10.0.0-alpha.194
  - @geekmidas/events@10.0.0-alpha.194
  - @geekmidas/logger@10.0.0-alpha.194
  - @geekmidas/manifest@10.0.0-alpha.194
  - @geekmidas/rate-limit@10.0.0-alpha.194
  - @geekmidas/schema@10.0.0-alpha.194
  - @geekmidas/services@10.0.0-alpha.194
  - @geekmidas/storage@10.0.0-alpha.194
  - @geekmidas/telescope@10.0.0-alpha.194
  - @geekmidas/testkit@10.0.0-alpha.194

## 10.0.0-alpha.193

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.193
  - @geekmidas/auth@10.0.0-alpha.193
  - @geekmidas/cache@10.0.0-alpha.193
  - @geekmidas/db@10.0.0-alpha.193
  - @geekmidas/emailkit@10.0.0-alpha.193
  - @geekmidas/envkit@10.0.0-alpha.193
  - @geekmidas/errors@10.0.0-alpha.193
  - @geekmidas/events@10.0.0-alpha.193
  - @geekmidas/logger@10.0.0-alpha.193
  - @geekmidas/manifest@10.0.0-alpha.193
  - @geekmidas/rate-limit@10.0.0-alpha.193
  - @geekmidas/schema@10.0.0-alpha.193
  - @geekmidas/services@10.0.0-alpha.193
  - @geekmidas/storage@10.0.0-alpha.193
  - @geekmidas/telescope@10.0.0-alpha.193
  - @geekmidas/testkit@10.0.0-alpha.193

## 10.0.0-alpha.192

### Minor Changes

- ✨ [#550](https://github.com/geekmidas/toolbox/pull/550) [`6022ce3`](https://github.com/geekmidas/toolbox/commit/6022ce3c5f6c69c9ef3799344fa43cc71eabd087) Thanks [@geekmidas](https://github.com/geekmidas)! - `Email` takes a `subdomain`: the label of the stage's domain the application sends mail from. `new Email('Mail', { templates, from: 'info', subdomain: 'mail' })` sends as `info@mail.<stage domain>` (`info@mail.localhost` locally). With `deploy.email: { provider: 'ses' }` the deploy verifies `mail.<stage domain>` as the SES identity and writes its DKIM records under it, so the bare domain's own mail setup is left alone. `senderDomain` in `@geekmidas/manifest` is the one place the sending domain is derived.

### Patch Changes

- Updated dependencies [[`6022ce3`](https://github.com/geekmidas/toolbox/commit/6022ce3c5f6c69c9ef3799344fa43cc71eabd087)]:
  - @geekmidas/manifest@10.0.0-alpha.192
  - @geekmidas/audit@10.0.0-alpha.192
  - @geekmidas/auth@10.0.0-alpha.192
  - @geekmidas/cache@10.0.0-alpha.192
  - @geekmidas/db@10.0.0-alpha.192
  - @geekmidas/emailkit@10.0.0-alpha.192
  - @geekmidas/envkit@10.0.0-alpha.192
  - @geekmidas/errors@10.0.0-alpha.192
  - @geekmidas/events@10.0.0-alpha.192
  - @geekmidas/logger@10.0.0-alpha.192
  - @geekmidas/rate-limit@10.0.0-alpha.192
  - @geekmidas/schema@10.0.0-alpha.192
  - @geekmidas/services@10.0.0-alpha.192
  - @geekmidas/storage@10.0.0-alpha.192
  - @geekmidas/telescope@10.0.0-alpha.192
  - @geekmidas/testkit@10.0.0-alpha.192

## 10.0.0-alpha.191

### Minor Changes

- [#549](https://github.com/geekmidas/toolbox/pull/549) [`989e54d`](https://github.com/geekmidas/toolbox/commit/989e54d1796a730a215ce4fc3322b087371bcac1) Thanks [@geekmidas](https://github.com/geekmidas)! - `Inbox` takes `subdomain: 'in'` to receive at `<address>@in.<domain>`. The deploy verifies `in.<domain>` with SES and writes its MX only, so the apex's MX stays with the team's own mail provider. `<ID>_DOMAIN` (and `InboxClient.domain`) is `in.<domain>` on every stage, `in.<project>.localhost` under `gkm dev`. `subdomain` beside `subdomains: true` is refused at construction with `InboxSubdomainConflict`.

### Patch Changes

- Updated dependencies [[`989e54d`](https://github.com/geekmidas/toolbox/commit/989e54d1796a730a215ce4fc3322b087371bcac1)]:
  - @geekmidas/manifest@10.0.0-alpha.191
  - @geekmidas/audit@10.0.0-alpha.191
  - @geekmidas/auth@10.0.0-alpha.191
  - @geekmidas/cache@10.0.0-alpha.191
  - @geekmidas/db@10.0.0-alpha.191
  - @geekmidas/emailkit@10.0.0-alpha.191
  - @geekmidas/envkit@10.0.0-alpha.191
  - @geekmidas/errors@10.0.0-alpha.191
  - @geekmidas/events@10.0.0-alpha.191
  - @geekmidas/logger@10.0.0-alpha.191
  - @geekmidas/rate-limit@10.0.0-alpha.191
  - @geekmidas/schema@10.0.0-alpha.191
  - @geekmidas/services@10.0.0-alpha.191
  - @geekmidas/storage@10.0.0-alpha.191
  - @geekmidas/telescope@10.0.0-alpha.191
  - @geekmidas/testkit@10.0.0-alpha.191

## 10.0.0-alpha.190

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.190
  - @geekmidas/auth@10.0.0-alpha.190
  - @geekmidas/cache@10.0.0-alpha.190
  - @geekmidas/db@10.0.0-alpha.190
  - @geekmidas/emailkit@10.0.0-alpha.190
  - @geekmidas/envkit@10.0.0-alpha.190
  - @geekmidas/errors@10.0.0-alpha.190
  - @geekmidas/events@10.0.0-alpha.190
  - @geekmidas/logger@10.0.0-alpha.190
  - @geekmidas/manifest@10.0.0-alpha.190
  - @geekmidas/rate-limit@10.0.0-alpha.190
  - @geekmidas/schema@10.0.0-alpha.190
  - @geekmidas/services@10.0.0-alpha.190
  - @geekmidas/storage@10.0.0-alpha.190
  - @geekmidas/telescope@10.0.0-alpha.190
  - @geekmidas/testkit@10.0.0-alpha.190

## 10.0.0-alpha.189

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.189
  - @geekmidas/auth@10.0.0-alpha.189
  - @geekmidas/cache@10.0.0-alpha.189
  - @geekmidas/db@10.0.0-alpha.189
  - @geekmidas/emailkit@10.0.0-alpha.189
  - @geekmidas/envkit@10.0.0-alpha.189
  - @geekmidas/errors@10.0.0-alpha.189
  - @geekmidas/events@10.0.0-alpha.189
  - @geekmidas/logger@10.0.0-alpha.189
  - @geekmidas/manifest@10.0.0-alpha.189
  - @geekmidas/rate-limit@10.0.0-alpha.189
  - @geekmidas/schema@10.0.0-alpha.189
  - @geekmidas/services@10.0.0-alpha.189
  - @geekmidas/storage@10.0.0-alpha.189
  - @geekmidas/telescope@10.0.0-alpha.189
  - @geekmidas/testkit@10.0.0-alpha.189

## 10.0.0-alpha.188

### Patch Changes

- Updated dependencies [[`076daf0`](https://github.com/geekmidas/toolbox/commit/076daf034063ae04877f5876cd6428238ad5a42d)]:
  - @geekmidas/manifest@10.0.0-alpha.188
  - @geekmidas/audit@10.0.0-alpha.188
  - @geekmidas/auth@10.0.0-alpha.188
  - @geekmidas/cache@10.0.0-alpha.188
  - @geekmidas/db@10.0.0-alpha.188
  - @geekmidas/emailkit@10.0.0-alpha.188
  - @geekmidas/envkit@10.0.0-alpha.188
  - @geekmidas/errors@10.0.0-alpha.188
  - @geekmidas/events@10.0.0-alpha.188
  - @geekmidas/logger@10.0.0-alpha.188
  - @geekmidas/rate-limit@10.0.0-alpha.188
  - @geekmidas/schema@10.0.0-alpha.188
  - @geekmidas/services@10.0.0-alpha.188
  - @geekmidas/storage@10.0.0-alpha.188
  - @geekmidas/telescope@10.0.0-alpha.188
  - @geekmidas/testkit@10.0.0-alpha.188

## 10.0.0-alpha.187

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`243d10a`](https://github.com/geekmidas/toolbox/commit/243d10ad2a5a27ebe70d85c45c9869f3c3342f56)]:
  - @geekmidas/manifest@10.0.0-alpha.187
  - @geekmidas/audit@10.0.0-alpha.187
  - @geekmidas/auth@10.0.0-alpha.187
  - @geekmidas/cache@10.0.0-alpha.187
  - @geekmidas/db@10.0.0-alpha.187
  - @geekmidas/emailkit@10.0.0-alpha.187
  - @geekmidas/envkit@10.0.0-alpha.187
  - @geekmidas/errors@10.0.0-alpha.187
  - @geekmidas/events@10.0.0-alpha.187
  - @geekmidas/logger@10.0.0-alpha.187
  - @geekmidas/rate-limit@10.0.0-alpha.187
  - @geekmidas/schema@10.0.0-alpha.187
  - @geekmidas/services@10.0.0-alpha.187
  - @geekmidas/storage@10.0.0-alpha.187
  - @geekmidas/telescope@10.0.0-alpha.187
  - @geekmidas/testkit@10.0.0-alpha.187

## 10.0.0-alpha.186

### Minor Changes

- [#528](https://github.com/geekmidas/toolbox/pull/528) [`4011635`](https://github.com/geekmidas/toolbox/commit/4011635bbd9094fcdf5fee46512c4c9c2f0dbd1b) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: A processor's `object.size()` and `object.metadata()`, and `StorageClient.head(key)`, read an object's metadata with a HEAD rather than downloading it (#467)

  `StorageClient` gains `head(key)`: `{ size, contentType?, etag?, lastModified?, custom }` from one `HeadObject`, or `undefined` when nothing is at the key. It records a `storage.head` span.

  A file server processor's `SourceObject` gains `size()` and `metadata()`, backed by one memoised HEAD, so a size guard no longer downloads what it guards against. `contentType()` answers from the body's response when it was already read and from the HEAD otherwise, so asking for the type no longer downloads the body. A missing object throws `ProcessorSourceMissing` from any of them and is answered `404`.

  A custom `StorageClient` implementation must now implement `head`.

### Patch Changes

- Updated dependencies [[`4011635`](https://github.com/geekmidas/toolbox/commit/4011635bbd9094fcdf5fee46512c4c9c2f0dbd1b)]:
  - @geekmidas/storage@10.0.0-alpha.186
  - @geekmidas/audit@10.0.0-alpha.186
  - @geekmidas/auth@10.0.0-alpha.186
  - @geekmidas/cache@10.0.0-alpha.186
  - @geekmidas/db@10.0.0-alpha.186
  - @geekmidas/emailkit@10.0.0-alpha.186
  - @geekmidas/envkit@10.0.0-alpha.186
  - @geekmidas/errors@10.0.0-alpha.186
  - @geekmidas/events@10.0.0-alpha.186
  - @geekmidas/logger@10.0.0-alpha.186
  - @geekmidas/manifest@10.0.0-alpha.186
  - @geekmidas/rate-limit@10.0.0-alpha.186
  - @geekmidas/schema@10.0.0-alpha.186
  - @geekmidas/services@10.0.0-alpha.186
  - @geekmidas/telescope@10.0.0-alpha.186
  - @geekmidas/testkit@10.0.0-alpha.186

## 10.0.0-alpha.185

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.185
  - @geekmidas/auth@10.0.0-alpha.185
  - @geekmidas/cache@10.0.0-alpha.185
  - @geekmidas/db@10.0.0-alpha.185
  - @geekmidas/emailkit@10.0.0-alpha.185
  - @geekmidas/envkit@10.0.0-alpha.185
  - @geekmidas/errors@10.0.0-alpha.185
  - @geekmidas/events@10.0.0-alpha.185
  - @geekmidas/logger@10.0.0-alpha.185
  - @geekmidas/manifest@10.0.0-alpha.185
  - @geekmidas/rate-limit@10.0.0-alpha.185
  - @geekmidas/schema@10.0.0-alpha.185
  - @geekmidas/services@10.0.0-alpha.185
  - @geekmidas/storage@10.0.0-alpha.185
  - @geekmidas/telescope@10.0.0-alpha.185
  - @geekmidas/testkit@10.0.0-alpha.185

## 10.0.0-alpha.184

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.184
  - @geekmidas/auth@10.0.0-alpha.184
  - @geekmidas/cache@10.0.0-alpha.184
  - @geekmidas/db@10.0.0-alpha.184
  - @geekmidas/emailkit@10.0.0-alpha.184
  - @geekmidas/envkit@10.0.0-alpha.184
  - @geekmidas/errors@10.0.0-alpha.184
  - @geekmidas/events@10.0.0-alpha.184
  - @geekmidas/logger@10.0.0-alpha.184
  - @geekmidas/manifest@10.0.0-alpha.184
  - @geekmidas/rate-limit@10.0.0-alpha.184
  - @geekmidas/schema@10.0.0-alpha.184
  - @geekmidas/services@10.0.0-alpha.184
  - @geekmidas/storage@10.0.0-alpha.184
  - @geekmidas/telescope@10.0.0-alpha.184
  - @geekmidas/testkit@10.0.0-alpha.184

## 10.0.0-alpha.183

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.183
  - @geekmidas/auth@10.0.0-alpha.183
  - @geekmidas/cache@10.0.0-alpha.183
  - @geekmidas/db@10.0.0-alpha.183
  - @geekmidas/emailkit@10.0.0-alpha.183
  - @geekmidas/envkit@10.0.0-alpha.183
  - @geekmidas/errors@10.0.0-alpha.183
  - @geekmidas/events@10.0.0-alpha.183
  - @geekmidas/logger@10.0.0-alpha.183
  - @geekmidas/manifest@10.0.0-alpha.183
  - @geekmidas/rate-limit@10.0.0-alpha.183
  - @geekmidas/schema@10.0.0-alpha.183
  - @geekmidas/services@10.0.0-alpha.183
  - @geekmidas/storage@10.0.0-alpha.183
  - @geekmidas/telescope@10.0.0-alpha.183
  - @geekmidas/testkit@10.0.0-alpha.183

## 10.0.0-alpha.182

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.182
  - @geekmidas/auth@10.0.0-alpha.182
  - @geekmidas/cache@10.0.0-alpha.182
  - @geekmidas/db@10.0.0-alpha.182
  - @geekmidas/emailkit@10.0.0-alpha.182
  - @geekmidas/envkit@10.0.0-alpha.182
  - @geekmidas/errors@10.0.0-alpha.182
  - @geekmidas/events@10.0.0-alpha.182
  - @geekmidas/logger@10.0.0-alpha.182
  - @geekmidas/manifest@10.0.0-alpha.182
  - @geekmidas/rate-limit@10.0.0-alpha.182
  - @geekmidas/schema@10.0.0-alpha.182
  - @geekmidas/services@10.0.0-alpha.182
  - @geekmidas/storage@10.0.0-alpha.182
  - @geekmidas/telescope@10.0.0-alpha.182
  - @geekmidas/testkit@10.0.0-alpha.182

## 10.0.0-alpha.181

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.181
  - @geekmidas/auth@10.0.0-alpha.181
  - @geekmidas/cache@10.0.0-alpha.181
  - @geekmidas/db@10.0.0-alpha.181
  - @geekmidas/emailkit@10.0.0-alpha.181
  - @geekmidas/envkit@10.0.0-alpha.181
  - @geekmidas/errors@10.0.0-alpha.181
  - @geekmidas/events@10.0.0-alpha.181
  - @geekmidas/logger@10.0.0-alpha.181
  - @geekmidas/manifest@10.0.0-alpha.181
  - @geekmidas/rate-limit@10.0.0-alpha.181
  - @geekmidas/schema@10.0.0-alpha.181
  - @geekmidas/services@10.0.0-alpha.181
  - @geekmidas/storage@10.0.0-alpha.181
  - @geekmidas/telescope@10.0.0-alpha.181
  - @geekmidas/testkit@10.0.0-alpha.181

## 10.0.0-alpha.180

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.180
  - @geekmidas/auth@10.0.0-alpha.180
  - @geekmidas/cache@10.0.0-alpha.180
  - @geekmidas/db@10.0.0-alpha.180
  - @geekmidas/emailkit@10.0.0-alpha.180
  - @geekmidas/envkit@10.0.0-alpha.180
  - @geekmidas/errors@10.0.0-alpha.180
  - @geekmidas/events@10.0.0-alpha.180
  - @geekmidas/logger@10.0.0-alpha.180
  - @geekmidas/manifest@10.0.0-alpha.180
  - @geekmidas/rate-limit@10.0.0-alpha.180
  - @geekmidas/schema@10.0.0-alpha.180
  - @geekmidas/services@10.0.0-alpha.180
  - @geekmidas/storage@10.0.0-alpha.180
  - @geekmidas/telescope@10.0.0-alpha.180
  - @geekmidas/testkit@10.0.0-alpha.180

## 10.0.0-alpha.179

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.179
  - @geekmidas/auth@10.0.0-alpha.179
  - @geekmidas/cache@10.0.0-alpha.179
  - @geekmidas/db@10.0.0-alpha.179
  - @geekmidas/emailkit@10.0.0-alpha.179
  - @geekmidas/envkit@10.0.0-alpha.179
  - @geekmidas/errors@10.0.0-alpha.179
  - @geekmidas/events@10.0.0-alpha.179
  - @geekmidas/logger@10.0.0-alpha.179
  - @geekmidas/manifest@10.0.0-alpha.179
  - @geekmidas/rate-limit@10.0.0-alpha.179
  - @geekmidas/schema@10.0.0-alpha.179
  - @geekmidas/services@10.0.0-alpha.179
  - @geekmidas/storage@10.0.0-alpha.179
  - @geekmidas/telescope@10.0.0-alpha.179
  - @geekmidas/testkit@10.0.0-alpha.179

## 10.0.0-alpha.178

### Patch Changes

- Updated dependencies [[`8b944c3`](https://github.com/geekmidas/toolbox/commit/8b944c31c3839325cb7497f4573eedb4d81d0986)]:
  - @geekmidas/manifest@10.0.0-alpha.178
  - @geekmidas/audit@10.0.0-alpha.178
  - @geekmidas/auth@10.0.0-alpha.178
  - @geekmidas/cache@10.0.0-alpha.178
  - @geekmidas/db@10.0.0-alpha.178
  - @geekmidas/emailkit@10.0.0-alpha.178
  - @geekmidas/envkit@10.0.0-alpha.178
  - @geekmidas/errors@10.0.0-alpha.178
  - @geekmidas/events@10.0.0-alpha.178
  - @geekmidas/logger@10.0.0-alpha.178
  - @geekmidas/rate-limit@10.0.0-alpha.178
  - @geekmidas/schema@10.0.0-alpha.178
  - @geekmidas/services@10.0.0-alpha.178
  - @geekmidas/storage@10.0.0-alpha.178
  - @geekmidas/telescope@10.0.0-alpha.178
  - @geekmidas/testkit@10.0.0-alpha.178

## 10.0.0-alpha.177

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.177
  - @geekmidas/auth@10.0.0-alpha.177
  - @geekmidas/cache@10.0.0-alpha.177
  - @geekmidas/db@10.0.0-alpha.177
  - @geekmidas/emailkit@10.0.0-alpha.177
  - @geekmidas/envkit@10.0.0-alpha.177
  - @geekmidas/errors@10.0.0-alpha.177
  - @geekmidas/events@10.0.0-alpha.177
  - @geekmidas/logger@10.0.0-alpha.177
  - @geekmidas/manifest@10.0.0-alpha.177
  - @geekmidas/rate-limit@10.0.0-alpha.177
  - @geekmidas/schema@10.0.0-alpha.177
  - @geekmidas/services@10.0.0-alpha.177
  - @geekmidas/storage@10.0.0-alpha.177
  - @geekmidas/telescope@10.0.0-alpha.177
  - @geekmidas/testkit@10.0.0-alpha.177

## 10.0.0-alpha.176

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.176
  - @geekmidas/auth@10.0.0-alpha.176
  - @geekmidas/cache@10.0.0-alpha.176
  - @geekmidas/db@10.0.0-alpha.176
  - @geekmidas/emailkit@10.0.0-alpha.176
  - @geekmidas/envkit@10.0.0-alpha.176
  - @geekmidas/errors@10.0.0-alpha.176
  - @geekmidas/events@10.0.0-alpha.176
  - @geekmidas/logger@10.0.0-alpha.176
  - @geekmidas/manifest@10.0.0-alpha.176
  - @geekmidas/rate-limit@10.0.0-alpha.176
  - @geekmidas/schema@10.0.0-alpha.176
  - @geekmidas/services@10.0.0-alpha.176
  - @geekmidas/storage@10.0.0-alpha.176
  - @geekmidas/telescope@10.0.0-alpha.176
  - @geekmidas/testkit@10.0.0-alpha.176

## 10.0.0-alpha.175

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.175
  - @geekmidas/auth@10.0.0-alpha.175
  - @geekmidas/cache@10.0.0-alpha.175
  - @geekmidas/db@10.0.0-alpha.175
  - @geekmidas/emailkit@10.0.0-alpha.175
  - @geekmidas/envkit@10.0.0-alpha.175
  - @geekmidas/errors@10.0.0-alpha.175
  - @geekmidas/events@10.0.0-alpha.175
  - @geekmidas/logger@10.0.0-alpha.175
  - @geekmidas/manifest@10.0.0-alpha.175
  - @geekmidas/rate-limit@10.0.0-alpha.175
  - @geekmidas/schema@10.0.0-alpha.175
  - @geekmidas/services@10.0.0-alpha.175
  - @geekmidas/storage@10.0.0-alpha.175
  - @geekmidas/telescope@10.0.0-alpha.175
  - @geekmidas/testkit@10.0.0-alpha.175

## 10.0.0-alpha.174

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.174
  - @geekmidas/auth@10.0.0-alpha.174
  - @geekmidas/cache@10.0.0-alpha.174
  - @geekmidas/db@10.0.0-alpha.174
  - @geekmidas/emailkit@10.0.0-alpha.174
  - @geekmidas/envkit@10.0.0-alpha.174
  - @geekmidas/errors@10.0.0-alpha.174
  - @geekmidas/events@10.0.0-alpha.174
  - @geekmidas/logger@10.0.0-alpha.174
  - @geekmidas/manifest@10.0.0-alpha.174
  - @geekmidas/rate-limit@10.0.0-alpha.174
  - @geekmidas/schema@10.0.0-alpha.174
  - @geekmidas/services@10.0.0-alpha.174
  - @geekmidas/storage@10.0.0-alpha.174
  - @geekmidas/telescope@10.0.0-alpha.174
  - @geekmidas/testkit@10.0.0-alpha.174

## 10.0.0-alpha.173

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.173
  - @geekmidas/auth@10.0.0-alpha.173
  - @geekmidas/cache@10.0.0-alpha.173
  - @geekmidas/db@10.0.0-alpha.173
  - @geekmidas/emailkit@10.0.0-alpha.173
  - @geekmidas/envkit@10.0.0-alpha.173
  - @geekmidas/errors@10.0.0-alpha.173
  - @geekmidas/events@10.0.0-alpha.173
  - @geekmidas/logger@10.0.0-alpha.173
  - @geekmidas/manifest@10.0.0-alpha.173
  - @geekmidas/rate-limit@10.0.0-alpha.173
  - @geekmidas/schema@10.0.0-alpha.173
  - @geekmidas/services@10.0.0-alpha.173
  - @geekmidas/storage@10.0.0-alpha.173
  - @geekmidas/telescope@10.0.0-alpha.173
  - @geekmidas/testkit@10.0.0-alpha.173

## 10.0.0-alpha.172

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.172
  - @geekmidas/auth@10.0.0-alpha.172
  - @geekmidas/cache@10.0.0-alpha.172
  - @geekmidas/db@10.0.0-alpha.172
  - @geekmidas/emailkit@10.0.0-alpha.172
  - @geekmidas/envkit@10.0.0-alpha.172
  - @geekmidas/errors@10.0.0-alpha.172
  - @geekmidas/events@10.0.0-alpha.172
  - @geekmidas/logger@10.0.0-alpha.172
  - @geekmidas/manifest@10.0.0-alpha.172
  - @geekmidas/rate-limit@10.0.0-alpha.172
  - @geekmidas/schema@10.0.0-alpha.172
  - @geekmidas/services@10.0.0-alpha.172
  - @geekmidas/storage@10.0.0-alpha.172
  - @geekmidas/telescope@10.0.0-alpha.172
  - @geekmidas/testkit@10.0.0-alpha.172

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

- Updated dependencies [[`aa317b1`](https://github.com/geekmidas/toolbox/commit/aa317b1bf07ad85e1b9d7b4fdb373e60c1e1092e), [`abffb23`](https://github.com/geekmidas/toolbox/commit/abffb2309652bfd805e7d59b212e2df09b0a095c)]:
  - @geekmidas/manifest@10.0.0-alpha.171
  - @geekmidas/audit@10.0.0-alpha.171
  - @geekmidas/auth@10.0.0-alpha.171
  - @geekmidas/cache@10.0.0-alpha.171
  - @geekmidas/db@10.0.0-alpha.171
  - @geekmidas/emailkit@10.0.0-alpha.171
  - @geekmidas/envkit@10.0.0-alpha.171
  - @geekmidas/errors@10.0.0-alpha.171
  - @geekmidas/events@10.0.0-alpha.171
  - @geekmidas/logger@10.0.0-alpha.171
  - @geekmidas/rate-limit@10.0.0-alpha.171
  - @geekmidas/schema@10.0.0-alpha.171
  - @geekmidas/services@10.0.0-alpha.171
  - @geekmidas/storage@10.0.0-alpha.171
  - @geekmidas/telescope@10.0.0-alpha.171
  - @geekmidas/testkit@10.0.0-alpha.171

## 10.0.0-alpha.170

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.170
  - @geekmidas/auth@10.0.0-alpha.170
  - @geekmidas/cache@10.0.0-alpha.170
  - @geekmidas/db@10.0.0-alpha.170
  - @geekmidas/emailkit@10.0.0-alpha.170
  - @geekmidas/envkit@10.0.0-alpha.170
  - @geekmidas/errors@10.0.0-alpha.170
  - @geekmidas/events@10.0.0-alpha.170
  - @geekmidas/logger@10.0.0-alpha.170
  - @geekmidas/manifest@10.0.0-alpha.170
  - @geekmidas/rate-limit@10.0.0-alpha.170
  - @geekmidas/schema@10.0.0-alpha.170
  - @geekmidas/services@10.0.0-alpha.170
  - @geekmidas/storage@10.0.0-alpha.170
  - @geekmidas/telescope@10.0.0-alpha.170
  - @geekmidas/testkit@10.0.0-alpha.170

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

- Updated dependencies [[`7c17e1b`](https://github.com/geekmidas/toolbox/commit/7c17e1bd26eef73575c333fcb6c56275648f1784), [`367b61e`](https://github.com/geekmidas/toolbox/commit/367b61e647ae7b00d2d9fe8413ceefbe835e867e)]:
  - @geekmidas/manifest@10.0.0-alpha.169
  - @geekmidas/audit@10.0.0-alpha.169
  - @geekmidas/auth@10.0.0-alpha.169
  - @geekmidas/cache@10.0.0-alpha.169
  - @geekmidas/db@10.0.0-alpha.169
  - @geekmidas/emailkit@10.0.0-alpha.169
  - @geekmidas/envkit@10.0.0-alpha.169
  - @geekmidas/errors@10.0.0-alpha.169
  - @geekmidas/events@10.0.0-alpha.169
  - @geekmidas/logger@10.0.0-alpha.169
  - @geekmidas/rate-limit@10.0.0-alpha.169
  - @geekmidas/schema@10.0.0-alpha.169
  - @geekmidas/services@10.0.0-alpha.169
  - @geekmidas/storage@10.0.0-alpha.169
  - @geekmidas/telescope@10.0.0-alpha.169
  - @geekmidas/testkit@10.0.0-alpha.169

## 10.0.0-alpha.168

### Patch Changes

- [#414](https://github.com/geekmidas/toolbox/pull/414) [`b9c695e`](https://github.com/geekmidas/toolbox/commit/b9c695e202205157619ab437cfe78dbc8ae69543) Thanks [@geekmidas](https://github.com/geekmidas)! - One derivation for every manifest value:
  - **`publicValues()`** is the one walk of a site's or app's edges that every target makes. `publicEnvFor`, `imageOriginSources` and the AWS target's site build now read it instead of each walking the edges themselves.
  - **`PublicDeclaration`** is the base a site and a mobile app share, with `isPublicDeclaration()` to test for one.
  - **`provideKey` is no longer exported** from `@geekmidas/manifest`. Every provided key comes from `providedKeyFor(id, kind, role)`, which knows each kind's naming rule. Code that imported `provideKey` moves to `providedKeyFor`, or to `environmentCase` for a name that isn't a provided key.

  No env key or value changes.

- Updated dependencies [[`b9c695e`](https://github.com/geekmidas/toolbox/commit/b9c695e202205157619ab437cfe78dbc8ae69543)]:
  - @geekmidas/manifest@10.0.0-alpha.168
  - @geekmidas/audit@10.0.0-alpha.168
  - @geekmidas/auth@10.0.0-alpha.168
  - @geekmidas/cache@10.0.0-alpha.168
  - @geekmidas/db@10.0.0-alpha.168
  - @geekmidas/emailkit@10.0.0-alpha.168
  - @geekmidas/envkit@10.0.0-alpha.168
  - @geekmidas/errors@10.0.0-alpha.168
  - @geekmidas/events@10.0.0-alpha.168
  - @geekmidas/logger@10.0.0-alpha.168
  - @geekmidas/rate-limit@10.0.0-alpha.168
  - @geekmidas/schema@10.0.0-alpha.168
  - @geekmidas/services@10.0.0-alpha.168
  - @geekmidas/storage@10.0.0-alpha.168
  - @geekmidas/telescope@10.0.0-alpha.168
  - @geekmidas/testkit@10.0.0-alpha.168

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

- Updated dependencies [[`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8), [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8), [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8)]:
  - @geekmidas/manifest@10.0.0-alpha.167
  - @geekmidas/envkit@10.0.0-alpha.167
  - @geekmidas/storage@10.0.0-alpha.167
  - @geekmidas/audit@10.0.0-alpha.167
  - @geekmidas/auth@10.0.0-alpha.167
  - @geekmidas/cache@10.0.0-alpha.167
  - @geekmidas/db@10.0.0-alpha.167
  - @geekmidas/emailkit@10.0.0-alpha.167
  - @geekmidas/errors@10.0.0-alpha.167
  - @geekmidas/events@10.0.0-alpha.167
  - @geekmidas/logger@10.0.0-alpha.167
  - @geekmidas/rate-limit@10.0.0-alpha.167
  - @geekmidas/schema@10.0.0-alpha.167
  - @geekmidas/services@10.0.0-alpha.167
  - @geekmidas/telescope@10.0.0-alpha.167
  - @geekmidas/testkit@10.0.0-alpha.167

## 10.0.0-alpha.166

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.166
  - @geekmidas/auth@10.0.0-alpha.166
  - @geekmidas/cache@10.0.0-alpha.166
  - @geekmidas/db@10.0.0-alpha.166
  - @geekmidas/emailkit@10.0.0-alpha.166
  - @geekmidas/envkit@10.0.0-alpha.166
  - @geekmidas/errors@10.0.0-alpha.166
  - @geekmidas/events@10.0.0-alpha.166
  - @geekmidas/logger@10.0.0-alpha.166
  - @geekmidas/manifest@10.0.0-alpha.166
  - @geekmidas/rate-limit@10.0.0-alpha.166
  - @geekmidas/schema@10.0.0-alpha.166
  - @geekmidas/services@10.0.0-alpha.166
  - @geekmidas/storage@10.0.0-alpha.166
  - @geekmidas/telescope@10.0.0-alpha.166
  - @geekmidas/testkit@10.0.0-alpha.166

## 10.0.0-alpha.165

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.165
  - @geekmidas/auth@10.0.0-alpha.165
  - @geekmidas/cache@10.0.0-alpha.165
  - @geekmidas/db@10.0.0-alpha.165
  - @geekmidas/emailkit@10.0.0-alpha.165
  - @geekmidas/envkit@10.0.0-alpha.165
  - @geekmidas/errors@10.0.0-alpha.165
  - @geekmidas/events@10.0.0-alpha.165
  - @geekmidas/logger@10.0.0-alpha.165
  - @geekmidas/manifest@10.0.0-alpha.165
  - @geekmidas/rate-limit@10.0.0-alpha.165
  - @geekmidas/schema@10.0.0-alpha.165
  - @geekmidas/services@10.0.0-alpha.165
  - @geekmidas/storage@10.0.0-alpha.165
  - @geekmidas/telescope@10.0.0-alpha.165
  - @geekmidas/testkit@10.0.0-alpha.165

## 10.0.0-alpha.164

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.164
  - @geekmidas/auth@10.0.0-alpha.164
  - @geekmidas/cache@10.0.0-alpha.164
  - @geekmidas/db@10.0.0-alpha.164
  - @geekmidas/emailkit@10.0.0-alpha.164
  - @geekmidas/envkit@10.0.0-alpha.164
  - @geekmidas/errors@10.0.0-alpha.164
  - @geekmidas/events@10.0.0-alpha.164
  - @geekmidas/logger@10.0.0-alpha.164
  - @geekmidas/manifest@10.0.0-alpha.164
  - @geekmidas/rate-limit@10.0.0-alpha.164
  - @geekmidas/schema@10.0.0-alpha.164
  - @geekmidas/services@10.0.0-alpha.164
  - @geekmidas/storage@10.0.0-alpha.164
  - @geekmidas/telescope@10.0.0-alpha.164
  - @geekmidas/testkit@10.0.0-alpha.164

## 10.0.0-alpha.163

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.163
  - @geekmidas/auth@10.0.0-alpha.163
  - @geekmidas/cache@10.0.0-alpha.163
  - @geekmidas/db@10.0.0-alpha.163
  - @geekmidas/emailkit@10.0.0-alpha.163
  - @geekmidas/envkit@10.0.0-alpha.163
  - @geekmidas/errors@10.0.0-alpha.163
  - @geekmidas/events@10.0.0-alpha.163
  - @geekmidas/logger@10.0.0-alpha.163
  - @geekmidas/manifest@10.0.0-alpha.163
  - @geekmidas/rate-limit@10.0.0-alpha.163
  - @geekmidas/schema@10.0.0-alpha.163
  - @geekmidas/services@10.0.0-alpha.163
  - @geekmidas/storage@10.0.0-alpha.163
  - @geekmidas/telescope@10.0.0-alpha.163
  - @geekmidas/testkit@10.0.0-alpha.163

## 10.0.0-alpha.162

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.162
  - @geekmidas/auth@10.0.0-alpha.162
  - @geekmidas/cache@10.0.0-alpha.162
  - @geekmidas/db@10.0.0-alpha.162
  - @geekmidas/emailkit@10.0.0-alpha.162
  - @geekmidas/envkit@10.0.0-alpha.162
  - @geekmidas/errors@10.0.0-alpha.162
  - @geekmidas/events@10.0.0-alpha.162
  - @geekmidas/logger@10.0.0-alpha.162
  - @geekmidas/manifest@10.0.0-alpha.162
  - @geekmidas/rate-limit@10.0.0-alpha.162
  - @geekmidas/schema@10.0.0-alpha.162
  - @geekmidas/services@10.0.0-alpha.162
  - @geekmidas/storage@10.0.0-alpha.162
  - @geekmidas/telescope@10.0.0-alpha.162
  - @geekmidas/testkit@10.0.0-alpha.162

## 10.0.0-alpha.161

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.161
  - @geekmidas/auth@10.0.0-alpha.161
  - @geekmidas/cache@10.0.0-alpha.161
  - @geekmidas/db@10.0.0-alpha.161
  - @geekmidas/emailkit@10.0.0-alpha.161
  - @geekmidas/envkit@10.0.0-alpha.161
  - @geekmidas/errors@10.0.0-alpha.161
  - @geekmidas/events@10.0.0-alpha.161
  - @geekmidas/logger@10.0.0-alpha.161
  - @geekmidas/manifest@10.0.0-alpha.161
  - @geekmidas/rate-limit@10.0.0-alpha.161
  - @geekmidas/schema@10.0.0-alpha.161
  - @geekmidas/services@10.0.0-alpha.161
  - @geekmidas/storage@10.0.0-alpha.161
  - @geekmidas/telescope@10.0.0-alpha.161
  - @geekmidas/testkit@10.0.0-alpha.161

## 10.0.0-alpha.160

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.160
  - @geekmidas/auth@10.0.0-alpha.160
  - @geekmidas/cache@10.0.0-alpha.160
  - @geekmidas/db@10.0.0-alpha.160
  - @geekmidas/emailkit@10.0.0-alpha.160
  - @geekmidas/envkit@10.0.0-alpha.160
  - @geekmidas/errors@10.0.0-alpha.160
  - @geekmidas/events@10.0.0-alpha.160
  - @geekmidas/logger@10.0.0-alpha.160
  - @geekmidas/manifest@10.0.0-alpha.160
  - @geekmidas/rate-limit@10.0.0-alpha.160
  - @geekmidas/schema@10.0.0-alpha.160
  - @geekmidas/services@10.0.0-alpha.160
  - @geekmidas/storage@10.0.0-alpha.160
  - @geekmidas/telescope@10.0.0-alpha.160
  - @geekmidas/testkit@10.0.0-alpha.160

## 10.0.0-alpha.159

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.159
  - @geekmidas/auth@10.0.0-alpha.159
  - @geekmidas/cache@10.0.0-alpha.159
  - @geekmidas/db@10.0.0-alpha.159
  - @geekmidas/emailkit@10.0.0-alpha.159
  - @geekmidas/envkit@10.0.0-alpha.159
  - @geekmidas/errors@10.0.0-alpha.159
  - @geekmidas/events@10.0.0-alpha.159
  - @geekmidas/logger@10.0.0-alpha.159
  - @geekmidas/manifest@10.0.0-alpha.159
  - @geekmidas/rate-limit@10.0.0-alpha.159
  - @geekmidas/schema@10.0.0-alpha.159
  - @geekmidas/services@10.0.0-alpha.159
  - @geekmidas/storage@10.0.0-alpha.159
  - @geekmidas/telescope@10.0.0-alpha.159
  - @geekmidas/testkit@10.0.0-alpha.159

## 10.0.0-alpha.158

### Patch Changes

- [#396](https://github.com/geekmidas/toolbox/pull/396) [`b01bd17`](https://github.com/geekmidas/toolbox/commit/b01bd17a6ae63513589b227d4fcf957e36f829f2) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: **Telemetry exports metrics.** Every process with a `Telemetry` edge now sends
  OTLP metrics to the same collector as its traces and logs — OpenObserve under
  `gkm dev` and `gkm compose`, or the stage's `otlp` endpoint:
  - `http.server.request.duration` (seconds, the semantic conventions' buckets),
    recorded by `honoTelemetryMiddleware`, the Lambda `telemetryMiddleware` and
    `OTelTelemetry`, by `http.request.method`, `http.route` (the matched route,
    left off when none matched), `http.response.status_code`, `url.scheme`, and
    `error.type` on a 5xx. Not sampled: every request is counted.
  - The Node.js runtime's metrics and outgoing requests'
    `http.client.request.duration`, from the auto-instrumentation.

  `setupTelemetry` builds the reader itself: `<endpoint>/metrics` for an explicit
  endpoint, `/v1/metrics` from `OTEL_EXPORTER_OTLP_ENDPOINT`, and none with no
  collector — the SDK left to itself exported to `localhost:4318` whether or not
  anything listened. `metrics: false` or `OTEL_METRICS_EXPORTER=none` turns them
  off; `OTEL_METRIC_EXPORT_INTERVAL` sets the interval (60s). `flushTelemetry()`
  flushes metrics too, so a Lambda exports them before it freezes. New exports:
  `recordHttpServerRequest`, `HTTP_SERVER_REQUEST_DURATION`,
  `setGlobalMetricReader`, `MetricFlushTimeout`.

  :boom: `@opentelemetry/exporter-metrics-otlp-http` and `@opentelemetry/sdk-metrics` join
  the instrumentation's optional peers and `TELEMETRY_PACKAGES`: an app with the
  construct adds them, or `gkm build` fails with `TelemetryPackagesMissing`.

  **The Hono adaptor logs a request it rejects before the handler.** A body,
  query or params that fails its schema (`'Request validation failed'`, with an
  `UnprocessableEntityError` under `err` and the `part`) and a body that cannot be
  read (`'Request body could not be read'`) are logged at `error` through the
  request's logger, as the Lambda adaptors already did — they returned a 422
  without a line. The response carries the same `X-Request-ID` the line does.

- Updated dependencies [[`b01bd17`](https://github.com/geekmidas/toolbox/commit/b01bd17a6ae63513589b227d4fcf957e36f829f2)]:
  - @geekmidas/telescope@10.0.0-alpha.158
  - @geekmidas/audit@10.0.0-alpha.158
  - @geekmidas/auth@10.0.0-alpha.158
  - @geekmidas/cache@10.0.0-alpha.158
  - @geekmidas/db@10.0.0-alpha.158
  - @geekmidas/emailkit@10.0.0-alpha.158
  - @geekmidas/envkit@10.0.0-alpha.158
  - @geekmidas/errors@10.0.0-alpha.158
  - @geekmidas/events@10.0.0-alpha.158
  - @geekmidas/logger@10.0.0-alpha.158
  - @geekmidas/manifest@10.0.0-alpha.158
  - @geekmidas/rate-limit@10.0.0-alpha.158
  - @geekmidas/schema@10.0.0-alpha.158
  - @geekmidas/services@10.0.0-alpha.158
  - @geekmidas/storage@10.0.0-alpha.158
  - @geekmidas/testkit@10.0.0-alpha.158

## 10.0.0-alpha.157

### Minor Changes

- [#388](https://github.com/geekmidas/toolbox/pull/388) [`cbd3747`](https://github.com/geekmidas/toolbox/commit/cbd37473f936a8d9305d4087e3e4249a60d9cd71) Thanks [@geekmidas](https://github.com/geekmidas)! - A WebSocketApi on API Gateway is its own adaptor: `@geekmidas/constructs/aws-websocket`

  `AmazonApiGatewayWebSocket`, `ApiGatewaySink` and `DynamoConnectionTable` moved
  out of `@geekmidas/constructs/aws` into an entry that imports what it is built
  on — `@aws-sdk/client-apigatewaymanagementapi`, `@aws-sdk/client-dynamodb` and
  `electrodb` — directly. They are needed only by a project that serves a surface
  from API Gateway, and stay optional peers of the package as a whole.
  - The connection table is an ElectroDB entity. `DynamoConnectionTable` and
    `ApiGatewaySink` take their clients in the constructor; `create()` builds
    them from connection details.
  - `services.<surface>` reaches an `apigateway://` publisher string through a
    sink driver the entry registers (`registerWebSocketSinkDriver`), as events
    and KMS ciphers are. `gkm build --provider aws` registers it in every entry
    that reaches a WebSocketApi; anywhere else the string fails with
    `UnregisteredWebSocketScheme`, naming the build to use.
  - Connection ids keep their case. ElectroDB lowercases keys by default, which
    sent every post to an id API Gateway did not know: a 410, and the row was
    dropped as gone.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.157
  - @geekmidas/auth@10.0.0-alpha.157
  - @geekmidas/cache@10.0.0-alpha.157
  - @geekmidas/db@10.0.0-alpha.157
  - @geekmidas/emailkit@10.0.0-alpha.157
  - @geekmidas/envkit@10.0.0-alpha.157
  - @geekmidas/errors@10.0.0-alpha.157
  - @geekmidas/events@10.0.0-alpha.157
  - @geekmidas/logger@10.0.0-alpha.157
  - @geekmidas/manifest@10.0.0-alpha.157
  - @geekmidas/rate-limit@10.0.0-alpha.157
  - @geekmidas/schema@10.0.0-alpha.157
  - @geekmidas/services@10.0.0-alpha.157
  - @geekmidas/storage@10.0.0-alpha.157
  - @geekmidas/telescope@10.0.0-alpha.157
  - @geekmidas/testkit@10.0.0-alpha.157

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

### Patch Changes

- [#389](https://github.com/geekmidas/toolbox/pull/389) [`d7cdb04`](https://github.com/geekmidas/toolbox/commit/d7cdb04aa9d88991140770b363415b193d2abee2) Thanks [@geekmidas](https://github.com/geekmidas)! - The API Gateway WebSocket adaptor imports `OptionalPeerMissing` from where it now lives, so `@geekmidas/constructs` builds again.

- 🐛 [#384](https://github.com/geekmidas/toolbox/pull/384) [`66e2a01`](https://github.com/geekmidas/toolbox/commit/66e2a010081a266441770f0a6fb70eb885f7f647) Thanks [@geekmidas](https://github.com/geekmidas)! - Optional peers are imported only by the entry that needs them, and alpha ranges no longer resolve to the stray `10.0.0` (#371)
  - 🐛 **The alpha line stays on the alpha line.** `@geekmidas/*@10.0.0`, published by mistake from the v9 branch, outranks every `10.0.0-alpha.N`, so `~10.0.0-alpha.N` and `^10.0.0-alpha.N` resolved to it, deprecated or not. A prerelease now names its `@geekmidas` siblings as `>=10.0.0-alpha.N <10.0.0` in the published manifest, `gkm init` writes the same range, and `gkm upgrade` moves a project's `~`/`^` alpha ranges to it.
  - **A release can't leave the wrong branch.** The publish step refuses a version that is not a prerelease while the packages are in prerelease mode, and a version outside the major a `vN` branch is named for.
  - **`@geekmidas/constructs`**: `./aws`, `./crons`, `./endpoints`, `./subscribers`, `./worker`, `./websocket-api`, `./database/kysely`, `./cache`, `./email` and `./testing` no longer import `@geekmidas/audit`, `@geekmidas/db`, `@geekmidas/cache`, `@geekmidas/emailkit`, `@geekmidas/storage`, `hono`, `ws`, `ioredis`, `better-auth` or the AWS SNS/SQS SDKs when they load. Each is loaded when the construct that uses it runs, and a missing one throws `OptionalPeerMissing` naming the package to install. SNS push subscribers verify messages through `@geekmidas/events/sns/message`, which needs no AWS SDK.
  - ✨ **`@geekmidas/events`**: new `./sns/message` entry, receiving what SNS pushes to an HTTP endpoint (verify, confirm, `toSnsEvent`) without the AWS SDK. `./sns` still exports all of it.
  - **`@geekmidas/audit`**: `./memory` no longer needs `@geekmidas/cache`.
  - **`@geekmidas/telescope`**: `./hono` and `./server/hono` flush telemetry only when OpenTelemetry is installed.
  - **`@geekmidas/testkit`**: `./mailbox` loads `@geekmidas/emailkit` only when it reads mail, and throws `MailboxNeedsEmailkit` without it.
  - Each package README lists which entries need which optional peers.

- Updated dependencies [[`66e2a01`](https://github.com/geekmidas/toolbox/commit/66e2a010081a266441770f0a6fb70eb885f7f647), [`bd9cd6e`](https://github.com/geekmidas/toolbox/commit/bd9cd6e694622a6bd46b46b429fa14811a33a576), [`a9cc445`](https://github.com/geekmidas/toolbox/commit/a9cc44542412a86ab03f36de02358051058f21e8)]:
  - @geekmidas/audit@10.0.0-alpha.156
  - @geekmidas/events@10.0.0-alpha.156
  - @geekmidas/telescope@10.0.0-alpha.156
  - @geekmidas/testkit@10.0.0-alpha.156
  - @geekmidas/manifest@10.0.0-alpha.156
  - @geekmidas/envkit@10.0.0-alpha.156
  - @geekmidas/auth@10.0.0-alpha.156
  - @geekmidas/cache@10.0.0-alpha.156
  - @geekmidas/db@10.0.0-alpha.156
  - @geekmidas/emailkit@10.0.0-alpha.156
  - @geekmidas/errors@10.0.0-alpha.156
  - @geekmidas/logger@10.0.0-alpha.156
  - @geekmidas/rate-limit@10.0.0-alpha.156
  - @geekmidas/schema@10.0.0-alpha.156
  - @geekmidas/services@10.0.0-alpha.156
  - @geekmidas/storage@10.0.0-alpha.156

## 10.0.0-alpha.155

### Minor Changes

- [#385](https://github.com/geekmidas/toolbox/pull/385) [`15f845f`](https://github.com/geekmidas/toolbox/commit/15f845f06dfc95726bf4e78226418d1246057f10) Thanks [@geekmidas](https://github.com/geekmidas)! - A `WebSocketApi` has a test harness: `route.request()`, a recording publisher, and an MSW adaptor
  - **`route.request()`** runs a route's handler through the surface's core,
    with no server or socket, as `endpoint.request()` runs an endpoint.
    `connect.request({ connectionId?, headers?, query?, session?, services? })`
    resolves with the connection's `data`, or rejects with the `HttpError` that
    refused it. `say.request({ connection?, body, services? })` checks `body`
    against the route's schema and resolves with the handler's return.
    `fullRequest()` also returns every frame written back. `disconnect.request()`
    rejects with what the handler threw. A refused body rejects with
    `InvalidWebSocketRequest`. Requests are typed by the route: its body
    schema, its `.dependsOn()` services and its handler's return.
  - **`surface.testPublisher()`** returns a `TestWebSocketPublisher`, of the
    type `services.<surface>` is. It records `sent`, `broadcasts` and `closed`,
    each send checked by the declared `messages` and carrying the encoded
    `frame`.
  - **`featureTest`** hands each test a recorder per surface: `sockets(realtime)`
    reads what its handlers sent. `UnknownWebSocketApi` is thrown for a surface
    the manifest does not declare.
  - **`createMswWebSocketHandlers(surface, modules, { url })`** (from
    `@geekmidas/constructs/testing`) serves the real routes behind MSW's
    `ws.link()`. The context travels as `TEST_CONTEXT_PARAM`, a refusal closes
    with `4000 + status`, and `publisher` / `connectionString` reach the
    intercepted sockets over an in-process channel.
  - **`surface.publisher(sink)`** is the surface's typed publisher over an
    adaptor's own sink.

  A route now carries the surface it was built from (`route.surface` is the
  `WebSocketApi`, still with its `id`), and `WebSocketRoute` takes type
  parameters for its kind, body schema, services and return. They all default,
  so a bare `WebSocketRoute` still means any route.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.155
  - @geekmidas/auth@10.0.0-alpha.155
  - @geekmidas/cache@10.0.0-alpha.155
  - @geekmidas/db@10.0.0-alpha.155
  - @geekmidas/emailkit@10.0.0-alpha.155
  - @geekmidas/envkit@10.0.0-alpha.155
  - @geekmidas/errors@10.0.0-alpha.155
  - @geekmidas/events@10.0.0-alpha.155
  - @geekmidas/logger@10.0.0-alpha.155
  - @geekmidas/manifest@10.0.0-alpha.155
  - @geekmidas/rate-limit@10.0.0-alpha.155
  - @geekmidas/schema@10.0.0-alpha.155
  - @geekmidas/services@10.0.0-alpha.155
  - @geekmidas/storage@10.0.0-alpha.155
  - @geekmidas/telescope@10.0.0-alpha.155
  - @geekmidas/testkit@10.0.0-alpha.155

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

- Updated dependencies [[`24c4648`](https://github.com/geekmidas/toolbox/commit/24c46483ef2d3e30eece1dddd2486cd39ad985b3)]:
  - @geekmidas/manifest@10.0.0-alpha.154
  - @geekmidas/audit@10.0.0-alpha.154
  - @geekmidas/auth@10.0.0-alpha.154
  - @geekmidas/cache@10.0.0-alpha.154
  - @geekmidas/db@10.0.0-alpha.154
  - @geekmidas/emailkit@10.0.0-alpha.154
  - @geekmidas/envkit@10.0.0-alpha.154
  - @geekmidas/errors@10.0.0-alpha.154
  - @geekmidas/events@10.0.0-alpha.154
  - @geekmidas/logger@10.0.0-alpha.154
  - @geekmidas/rate-limit@10.0.0-alpha.154
  - @geekmidas/schema@10.0.0-alpha.154
  - @geekmidas/services@10.0.0-alpha.154
  - @geekmidas/storage@10.0.0-alpha.154
  - @geekmidas/telescope@10.0.0-alpha.154
  - @geekmidas/testkit@10.0.0-alpha.154

## 10.0.0-alpha.153

### Minor Changes

- [#380](https://github.com/geekmidas/toolbox/pull/380) [`7606df6`](https://github.com/geekmidas/toolbox/commit/7606df643fb502012f7309f7d629bfa8126c84ad) Thanks [@geekmidas](https://github.com/geekmidas)! - WebSocketApi: one transport-agnostic core, served by the Node adaptor

  A `WebSocketApi`'s route dispatch, connect/disconnect handling and service
  injection now live in a `WebSocketCore` with no socket in it.
  `realtime.core({ envParser, sink, modules })` returns it, and a runtime calls
  `connect({ connectionId, headers, query, session? })`,
  `message(connection, raw, write)` and `disconnect(connection, { code, reason })`
  on it. Each returns an outcome (accepted or refused with a status; the reply
  or the `$error` and what was thrown) rather than writing to a socket itself.
  Each also takes `{ services }` to hand in what it would otherwise register.

  `WebSocketSurfaceServer`, what `realtime.server()` runs, is now the Node
  adaptor over the core. It keeps the upgrade, the Origin check, connection ids,
  the heartbeat and backpressure, and behaves as before.

  The publisher sends through a `WebSocketSink` (`send`, `broadcast`, `close` of
  encoded frames) instead of a transport. `TransportSink` is the one over
  Redis/memory that `services.<surface>` and the Node adaptor use, so an API
  Gateway sink (`postToConnection`) or a recording one for tests can sit in the
  same place.

  **Migrating:** `DuplicateWebSocketRoute` is thrown by the core; it is still
  exported from `@geekmidas/constructs/websocket-api`.
  `WebSocketServerOptions` takes `core: (sink) => WebSocketCore` in place of
  `surface`, `routes`, `messages`, `frame`, `envParser`, `logger` and
  `authenticator`. `new WebSocketPublisher(sink, declared, frame)` takes a sink
  where it took a transport and a local deliverer.

### Patch Changes

- [#379](https://github.com/geekmidas/toolbox/pull/379) [`f0dfde2`](https://github.com/geekmidas/toolbox/commit/f0dfde2106baeebfde8a4536d419ebe9c6364dc7) Thanks [@geekmidas](https://github.com/geekmidas)! - A `WebSocketApi` route's `.dependsOn()` types its handler's `services`

  `.dependsOn([database])` on `connect()`, `disconnect()` or `route()` typed
  `services` as empty, so `services.database` was a type error even though the
  service was there at runtime. The constructs are inferred as a readonly tuple,
  and the route builder only kept their services when that tuple extended the
  mutable `Service[]`, which it never does. It now appends them as an endpoint's
  `.dependsOn()` does, and repeated calls accumulate.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.153
  - @geekmidas/auth@10.0.0-alpha.153
  - @geekmidas/cache@10.0.0-alpha.153
  - @geekmidas/db@10.0.0-alpha.153
  - @geekmidas/emailkit@10.0.0-alpha.153
  - @geekmidas/envkit@10.0.0-alpha.153
  - @geekmidas/errors@10.0.0-alpha.153
  - @geekmidas/events@10.0.0-alpha.153
  - @geekmidas/logger@10.0.0-alpha.153
  - @geekmidas/manifest@10.0.0-alpha.153
  - @geekmidas/rate-limit@10.0.0-alpha.153
  - @geekmidas/schema@10.0.0-alpha.153
  - @geekmidas/services@10.0.0-alpha.153
  - @geekmidas/storage@10.0.0-alpha.153
  - @geekmidas/telescope@10.0.0-alpha.153
  - @geekmidas/testkit@10.0.0-alpha.153

## 10.0.0-alpha.152

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.152
  - @geekmidas/auth@10.0.0-alpha.152
  - @geekmidas/cache@10.0.0-alpha.152
  - @geekmidas/db@10.0.0-alpha.152
  - @geekmidas/emailkit@10.0.0-alpha.152
  - @geekmidas/envkit@10.0.0-alpha.152
  - @geekmidas/errors@10.0.0-alpha.152
  - @geekmidas/events@10.0.0-alpha.152
  - @geekmidas/logger@10.0.0-alpha.152
  - @geekmidas/manifest@10.0.0-alpha.152
  - @geekmidas/rate-limit@10.0.0-alpha.152
  - @geekmidas/schema@10.0.0-alpha.152
  - @geekmidas/services@10.0.0-alpha.152
  - @geekmidas/storage@10.0.0-alpha.152
  - @geekmidas/telescope@10.0.0-alpha.152
  - @geekmidas/testkit@10.0.0-alpha.152

## 10.0.0-alpha.151

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.151
  - @geekmidas/auth@10.0.0-alpha.151
  - @geekmidas/cache@10.0.0-alpha.151
  - @geekmidas/db@10.0.0-alpha.151
  - @geekmidas/emailkit@10.0.0-alpha.151
  - @geekmidas/envkit@10.0.0-alpha.151
  - @geekmidas/errors@10.0.0-alpha.151
  - @geekmidas/events@10.0.0-alpha.151
  - @geekmidas/logger@10.0.0-alpha.151
  - @geekmidas/manifest@10.0.0-alpha.151
  - @geekmidas/rate-limit@10.0.0-alpha.151
  - @geekmidas/schema@10.0.0-alpha.151
  - @geekmidas/services@10.0.0-alpha.151
  - @geekmidas/storage@10.0.0-alpha.151
  - @geekmidas/telescope@10.0.0-alpha.151
  - @geekmidas/testkit@10.0.0-alpha.151

## 10.0.0-alpha.150

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.150
  - @geekmidas/auth@10.0.0-alpha.150
  - @geekmidas/cache@10.0.0-alpha.150
  - @geekmidas/db@10.0.0-alpha.150
  - @geekmidas/emailkit@10.0.0-alpha.150
  - @geekmidas/envkit@10.0.0-alpha.150
  - @geekmidas/errors@10.0.0-alpha.150
  - @geekmidas/events@10.0.0-alpha.150
  - @geekmidas/logger@10.0.0-alpha.150
  - @geekmidas/manifest@10.0.0-alpha.150
  - @geekmidas/rate-limit@10.0.0-alpha.150
  - @geekmidas/schema@10.0.0-alpha.150
  - @geekmidas/services@10.0.0-alpha.150
  - @geekmidas/storage@10.0.0-alpha.150
  - @geekmidas/telescope@10.0.0-alpha.150
  - @geekmidas/testkit@10.0.0-alpha.150

## 10.0.0-alpha.149

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.149
  - @geekmidas/auth@10.0.0-alpha.149
  - @geekmidas/cache@10.0.0-alpha.149
  - @geekmidas/db@10.0.0-alpha.149
  - @geekmidas/emailkit@10.0.0-alpha.149
  - @geekmidas/envkit@10.0.0-alpha.149
  - @geekmidas/errors@10.0.0-alpha.149
  - @geekmidas/events@10.0.0-alpha.149
  - @geekmidas/logger@10.0.0-alpha.149
  - @geekmidas/manifest@10.0.0-alpha.149
  - @geekmidas/rate-limit@10.0.0-alpha.149
  - @geekmidas/schema@10.0.0-alpha.149
  - @geekmidas/services@10.0.0-alpha.149
  - @geekmidas/storage@10.0.0-alpha.149
  - @geekmidas/telescope@10.0.0-alpha.149
  - @geekmidas/testkit@10.0.0-alpha.149

## 10.0.0-alpha.148

### Patch Changes

- [#364](https://github.com/geekmidas/toolbox/pull/364) [`74894c6`](https://github.com/geekmidas/toolbox/commit/74894c66a94574ff317cb8c52999c90ffca4a90a) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Depend on a site's or an API's public URL

  `StaticSite` and `RestApi` now have a `service`: their public `<ID>_URL`, as a
  string. A worker's cron or an endpoint that builds links — an email's sign-in
  link, a payment callback — declares `.dependsOn([web, api])` and reads
  `services.web` / `services.api`, rather than an undeclared `WEB_URL`. The edge
  is what puts the key in its process's environment.

  An API's session check (`services.auth`) now forwards the request's `Origin`
  to the auth server. It reaches the auth server at its public address, through
  the edge, so the origin is what lets the auth server continue the API's trace
  for a request from a site both trust.

- 🐛 [#364](https://github.com/geekmidas/toolbox/pull/364) [`74894c6`](https://github.com/geekmidas/toolbox/commit/74894c66a94574ff317cb8c52999c90ffca4a90a) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: A session check through the edge keeps the client's address

  An API calls its auth server at its public address, through the stack's edge,
  which removed `x-gkm-client-ip` from every request — so the auth server
  rate-limited every session check by the API's address. Each stack now has a
  token (`GKM_EDGE_TOKEN`, derived from the stage's seed and handed to every
  process), which the session check sends as `x-gkm-edge-token`. Caddy, the
  shared Traefik and the `gkm dev` edge keep `x-gkm-client-ip` only on a request
  carrying it and strip it from every other; the auth server believes the header
  only from an internal caller or a request carrying its own token.

- Updated dependencies [[`74894c6`](https://github.com/geekmidas/toolbox/commit/74894c66a94574ff317cb8c52999c90ffca4a90a)]:
  - @geekmidas/manifest@10.0.0-alpha.148
  - @geekmidas/audit@10.0.0-alpha.148
  - @geekmidas/auth@10.0.0-alpha.148
  - @geekmidas/cache@10.0.0-alpha.148
  - @geekmidas/db@10.0.0-alpha.148
  - @geekmidas/emailkit@10.0.0-alpha.148
  - @geekmidas/envkit@10.0.0-alpha.148
  - @geekmidas/errors@10.0.0-alpha.148
  - @geekmidas/events@10.0.0-alpha.148
  - @geekmidas/logger@10.0.0-alpha.148
  - @geekmidas/rate-limit@10.0.0-alpha.148
  - @geekmidas/schema@10.0.0-alpha.148
  - @geekmidas/services@10.0.0-alpha.148
  - @geekmidas/storage@10.0.0-alpha.148
  - @geekmidas/telescope@10.0.0-alpha.148
  - @geekmidas/testkit@10.0.0-alpha.148

## 10.0.0-alpha.147

### Minor Changes

- [#356](https://github.com/geekmidas/toolbox/pull/356) [`e37a723`](https://github.com/geekmidas/toolbox/commit/e37a72350a295750bfb28c2f0704223a5052a87a) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: A `WebSocketApi` can speak flat frames — `frame: { discriminator: 'type' }` — and trusts its own origin
  - **`frame: { discriminator }`** makes the surface's frames flat both ways: outbound `{ [discriminator]: action, ...data }` (data still checked by the action's schema first), inbound routed on the same key with every other field as the body, and `$error` replies in the same shape. Absent, frames stay `{ action, data }`. `send(ids, action, data)` is typed the same in both modes, and `realtime.frame` exposes the shape for a client to decode by.
  - **Refused when the surface is built:** with a discriminator, a message schema that isn't an object throws `WebSocketMessageNotAnObject`, and one that declares the discriminator field throws `WebSocketMessageDeclaresDiscriminator`. A surface without `messages` checks at send time (`WebSocketDataNotAnObject`, `WebSocketDataHasDiscriminator`).
  - **The surface trusts the origin of its own address** (`<ID>_URL`), as well as `<ID>_TRUSTED_ORIGINS`: React Native's `WebSocket` sends the socket's own origin (`https://` for `wss://`) as `Origin`, which was refused with 403.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.147
  - @geekmidas/auth@10.0.0-alpha.147
  - @geekmidas/cache@10.0.0-alpha.147
  - @geekmidas/db@10.0.0-alpha.147
  - @geekmidas/emailkit@10.0.0-alpha.147
  - @geekmidas/envkit@10.0.0-alpha.147
  - @geekmidas/errors@10.0.0-alpha.147
  - @geekmidas/events@10.0.0-alpha.147
  - @geekmidas/logger@10.0.0-alpha.147
  - @geekmidas/manifest@10.0.0-alpha.147
  - @geekmidas/rate-limit@10.0.0-alpha.147
  - @geekmidas/schema@10.0.0-alpha.147
  - @geekmidas/services@10.0.0-alpha.147
  - @geekmidas/storage@10.0.0-alpha.147
  - @geekmidas/telescope@10.0.0-alpha.147
  - @geekmidas/testkit@10.0.0-alpha.147

## 10.0.0-alpha.146

### Patch Changes

- 🐛 [#359](https://github.com/geekmidas/toolbox/pull/359) [`159ca7e`](https://github.com/geekmidas/toolbox/commit/159ca7eab16548facd75f3891c38474fd2010a04) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: A server bundle builds without `@geekmidas/emailkit` installed

  The worker loads emailkit lazily, but bundling a server (`gkm build`, esbuild) still failed with `Could not resolve "@geekmidas/emailkit/autoSubmitted"`. That broke every app that does not install emailkit. A missing emailkit is now left to run time. It is bundled in as before wherever it is installed. A worker that receives inbox mail without it throws `InboxNeedsEmailkit`, which says to install it.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.146
  - @geekmidas/auth@10.0.0-alpha.146
  - @geekmidas/cache@10.0.0-alpha.146
  - @geekmidas/db@10.0.0-alpha.146
  - @geekmidas/emailkit@10.0.0-alpha.146
  - @geekmidas/envkit@10.0.0-alpha.146
  - @geekmidas/errors@10.0.0-alpha.146
  - @geekmidas/events@10.0.0-alpha.146
  - @geekmidas/logger@10.0.0-alpha.146
  - @geekmidas/manifest@10.0.0-alpha.146
  - @geekmidas/rate-limit@10.0.0-alpha.146
  - @geekmidas/schema@10.0.0-alpha.146
  - @geekmidas/services@10.0.0-alpha.146
  - @geekmidas/storage@10.0.0-alpha.146
  - @geekmidas/telescope@10.0.0-alpha.146
  - @geekmidas/testkit@10.0.0-alpha.146

## 10.0.0-alpha.145

### Patch Changes

- [#360](https://github.com/geekmidas/toolbox/pull/360) [`b5f47e0`](https://github.com/geekmidas/toolbox/commit/b5f47e00a143f605c0367eab7a36b3224a9fed7e) Thanks [@geekmidas](https://github.com/geekmidas)! - A `Worker` starts without `@geekmidas/emailkit` installed

  Since inbox subscribers stopped reply loops, `@geekmidas/constructs/worker` imported `@geekmidas/emailkit` when it loaded, so a project without that optional peer crashed on start, and its image build failed. The inbox subscriber now loads emailkit's `Auto-Submitted` helpers when it receives mail, which only a project with an `Inbox` (and so with emailkit) does.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.145
  - @geekmidas/auth@10.0.0-alpha.145
  - @geekmidas/cache@10.0.0-alpha.145
  - @geekmidas/db@10.0.0-alpha.145
  - @geekmidas/emailkit@10.0.0-alpha.145
  - @geekmidas/envkit@10.0.0-alpha.145
  - @geekmidas/errors@10.0.0-alpha.145
  - @geekmidas/events@10.0.0-alpha.145
  - @geekmidas/logger@10.0.0-alpha.145
  - @geekmidas/manifest@10.0.0-alpha.145
  - @geekmidas/rate-limit@10.0.0-alpha.145
  - @geekmidas/schema@10.0.0-alpha.145
  - @geekmidas/services@10.0.0-alpha.145
  - @geekmidas/storage@10.0.0-alpha.145
  - @geekmidas/telescope@10.0.0-alpha.145
  - @geekmidas/testkit@10.0.0-alpha.145

## 10.0.0-alpha.144

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.144
  - @geekmidas/auth@10.0.0-alpha.144
  - @geekmidas/cache@10.0.0-alpha.144
  - @geekmidas/db@10.0.0-alpha.144
  - @geekmidas/emailkit@10.0.0-alpha.144
  - @geekmidas/envkit@10.0.0-alpha.144
  - @geekmidas/errors@10.0.0-alpha.144
  - @geekmidas/events@10.0.0-alpha.144
  - @geekmidas/logger@10.0.0-alpha.144
  - @geekmidas/manifest@10.0.0-alpha.144
  - @geekmidas/rate-limit@10.0.0-alpha.144
  - @geekmidas/schema@10.0.0-alpha.144
  - @geekmidas/services@10.0.0-alpha.144
  - @geekmidas/storage@10.0.0-alpha.144
  - @geekmidas/telescope@10.0.0-alpha.144
  - @geekmidas/testkit@10.0.0-alpha.144

## 10.0.0-alpha.143

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.143
  - @geekmidas/auth@10.0.0-alpha.143
  - @geekmidas/cache@10.0.0-alpha.143
  - @geekmidas/db@10.0.0-alpha.143
  - @geekmidas/emailkit@10.0.0-alpha.143
  - @geekmidas/envkit@10.0.0-alpha.143
  - @geekmidas/errors@10.0.0-alpha.143
  - @geekmidas/events@10.0.0-alpha.143
  - @geekmidas/logger@10.0.0-alpha.143
  - @geekmidas/manifest@10.0.0-alpha.143
  - @geekmidas/rate-limit@10.0.0-alpha.143
  - @geekmidas/schema@10.0.0-alpha.143
  - @geekmidas/services@10.0.0-alpha.143
  - @geekmidas/storage@10.0.0-alpha.143
  - @geekmidas/telescope@10.0.0-alpha.143
  - @geekmidas/testkit@10.0.0-alpha.143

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
  - @geekmidas/emailkit@10.0.0-alpha.142
  - @geekmidas/testkit@10.0.0-alpha.142
  - @geekmidas/envkit@10.0.0-alpha.142
  - @geekmidas/audit@10.0.0-alpha.142
  - @geekmidas/auth@10.0.0-alpha.142
  - @geekmidas/cache@10.0.0-alpha.142
  - @geekmidas/db@10.0.0-alpha.142
  - @geekmidas/errors@10.0.0-alpha.142
  - @geekmidas/events@10.0.0-alpha.142
  - @geekmidas/logger@10.0.0-alpha.142
  - @geekmidas/manifest@10.0.0-alpha.142
  - @geekmidas/rate-limit@10.0.0-alpha.142
  - @geekmidas/schema@10.0.0-alpha.142
  - @geekmidas/services@10.0.0-alpha.142
  - @geekmidas/storage@10.0.0-alpha.142
  - @geekmidas/telescope@10.0.0-alpha.142

## 10.0.0-alpha.141

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.141
  - @geekmidas/auth@10.0.0-alpha.141
  - @geekmidas/cache@10.0.0-alpha.141
  - @geekmidas/db@10.0.0-alpha.141
  - @geekmidas/emailkit@10.0.0-alpha.141
  - @geekmidas/envkit@10.0.0-alpha.141
  - @geekmidas/errors@10.0.0-alpha.141
  - @geekmidas/events@10.0.0-alpha.141
  - @geekmidas/logger@10.0.0-alpha.141
  - @geekmidas/manifest@10.0.0-alpha.141
  - @geekmidas/rate-limit@10.0.0-alpha.141
  - @geekmidas/schema@10.0.0-alpha.141
  - @geekmidas/services@10.0.0-alpha.141
  - @geekmidas/storage@10.0.0-alpha.141
  - @geekmidas/telescope@10.0.0-alpha.141
  - @geekmidas/testkit@10.0.0-alpha.141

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

### Patch Changes

- Updated dependencies [[`a452053`](https://github.com/geekmidas/toolbox/commit/a452053e6e9dcc7eab62639a55f1aa3ca2215088)]:
  - @geekmidas/manifest@10.0.0-alpha.140
  - @geekmidas/emailkit@10.0.0-alpha.140
  - @geekmidas/testkit@10.0.0-alpha.140
  - @geekmidas/audit@10.0.0-alpha.140
  - @geekmidas/auth@10.0.0-alpha.140
  - @geekmidas/cache@10.0.0-alpha.140
  - @geekmidas/db@10.0.0-alpha.140
  - @geekmidas/envkit@10.0.0-alpha.140
  - @geekmidas/errors@10.0.0-alpha.140
  - @geekmidas/events@10.0.0-alpha.140
  - @geekmidas/logger@10.0.0-alpha.140
  - @geekmidas/rate-limit@10.0.0-alpha.140
  - @geekmidas/schema@10.0.0-alpha.140
  - @geekmidas/services@10.0.0-alpha.140
  - @geekmidas/storage@10.0.0-alpha.140
  - @geekmidas/telescope@10.0.0-alpha.140

## 10.0.0-alpha.139

### Patch Changes

- Updated dependencies [[`044f04e`](https://github.com/geekmidas/toolbox/commit/044f04e44508c32976a795172c036b21631d1f43)]:
  - @geekmidas/schema@10.0.0-alpha.139
  - @geekmidas/errors@10.0.0-alpha.139
  - @geekmidas/audit@10.0.0-alpha.139
  - @geekmidas/auth@10.0.0-alpha.139
  - @geekmidas/cache@10.0.0-alpha.139
  - @geekmidas/db@10.0.0-alpha.139
  - @geekmidas/emailkit@10.0.0-alpha.139
  - @geekmidas/envkit@10.0.0-alpha.139
  - @geekmidas/events@10.0.0-alpha.139
  - @geekmidas/logger@10.0.0-alpha.139
  - @geekmidas/manifest@10.0.0-alpha.139
  - @geekmidas/rate-limit@10.0.0-alpha.139
  - @geekmidas/services@10.0.0-alpha.139
  - @geekmidas/storage@10.0.0-alpha.139
  - @geekmidas/telescope@10.0.0-alpha.139
  - @geekmidas/testkit@10.0.0-alpha.139

## 10.0.0-alpha.138

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.138
  - @geekmidas/auth@10.0.0-alpha.138
  - @geekmidas/cache@10.0.0-alpha.138
  - @geekmidas/db@10.0.0-alpha.138
  - @geekmidas/emailkit@10.0.0-alpha.138
  - @geekmidas/envkit@10.0.0-alpha.138
  - @geekmidas/errors@10.0.0-alpha.138
  - @geekmidas/events@10.0.0-alpha.138
  - @geekmidas/logger@10.0.0-alpha.138
  - @geekmidas/manifest@10.0.0-alpha.138
  - @geekmidas/rate-limit@10.0.0-alpha.138
  - @geekmidas/schema@10.0.0-alpha.138
  - @geekmidas/services@10.0.0-alpha.138
  - @geekmidas/storage@10.0.0-alpha.138
  - @geekmidas/telescope@10.0.0-alpha.138
  - @geekmidas/testkit@10.0.0-alpha.138

## 10.0.0-alpha.137

### Minor Changes

- 🔥 [#338](https://github.com/geekmidas/toolbox/pull/338) [`7feb207`](https://github.com/geekmidas/toolbox/commit/7feb20741487a09863fe6ee221b7a0b21c9eee8e) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: One manifest for every command: discovery nests every handler, `.calls()` is removed
  - **Discovery writes the whole application.** Every endpoint is nested in its surface, every WebSocket route in its socket (`routes`), every cron and function as its own node, and every queue consumer and subscriber where it runs — each with the edges its `.dependsOn([...])` declares, and `owner` naming the `Worker` that runs it. `gkm dev`, `gkm exec`, `gkm test`, `gkm build` and every deploy read the same graph. Before, a surface's endpoints reached the manifest only in a `gkm build --provider aws`, and every other command carried their edges beside it in a side map only some readers saw. So locally a bucket an endpoint used had no caller, and a phone was handed `localhost` links to it (#337).
  - **A handler is its source** — `apps/api/endpoints/users.ts#createUser` — until a build that generates one handler per function points it at the generated entry. That is the only thing a build changes in the manifest (`withHandlers`, replacing `withRoutes`).
  - 🔥 **`.calls()` is removed** from `RestApi`, `WebSocketApi` and `Worker`. A handler's `.dependsOn([...])` is the edge, and also hands it the client; a worker's process reaches the edges of everything it owns.
  - **A surface's `auth` is an edge**, `{ target, kind }`, read by `dependenciesOf` — not an id with a hidden `calls` copy beside it.
  - **An auth server says it serves itself** (`servesItself: true`) instead of being inferred from a surface that listed endpoints.
  - **A file server follows its bucket onto the LAN.** On a local stage with a mobile app, a `FileServer` whose bucket a phone-facing endpoint uses links on the LAN address too: the edge is to the bucket, so #336 never moved the server.

### Patch Changes

- Updated dependencies [[`7feb207`](https://github.com/geekmidas/toolbox/commit/7feb20741487a09863fe6ee221b7a0b21c9eee8e)]:
  - @geekmidas/manifest@10.0.0-alpha.137
  - @geekmidas/audit@10.0.0-alpha.137
  - @geekmidas/auth@10.0.0-alpha.137
  - @geekmidas/cache@10.0.0-alpha.137
  - @geekmidas/db@10.0.0-alpha.137
  - @geekmidas/emailkit@10.0.0-alpha.137
  - @geekmidas/envkit@10.0.0-alpha.137
  - @geekmidas/errors@10.0.0-alpha.137
  - @geekmidas/events@10.0.0-alpha.137
  - @geekmidas/logger@10.0.0-alpha.137
  - @geekmidas/rate-limit@10.0.0-alpha.137
  - @geekmidas/schema@10.0.0-alpha.137
  - @geekmidas/services@10.0.0-alpha.137
  - @geekmidas/storage@10.0.0-alpha.137
  - @geekmidas/telescope@10.0.0-alpha.137
  - @geekmidas/testkit@10.0.0-alpha.137

## 10.0.0-alpha.136

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.136
  - @geekmidas/auth@10.0.0-alpha.136
  - @geekmidas/cache@10.0.0-alpha.136
  - @geekmidas/db@10.0.0-alpha.136
  - @geekmidas/emailkit@10.0.0-alpha.136
  - @geekmidas/envkit@10.0.0-alpha.136
  - @geekmidas/errors@10.0.0-alpha.136
  - @geekmidas/events@10.0.0-alpha.136
  - @geekmidas/logger@10.0.0-alpha.136
  - @geekmidas/manifest@10.0.0-alpha.136
  - @geekmidas/rate-limit@10.0.0-alpha.136
  - @geekmidas/schema@10.0.0-alpha.136
  - @geekmidas/services@10.0.0-alpha.136
  - @geekmidas/storage@10.0.0-alpha.136
  - @geekmidas/telescope@10.0.0-alpha.136
  - @geekmidas/testkit@10.0.0-alpha.136

## 10.0.0-alpha.135

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.135
  - @geekmidas/auth@10.0.0-alpha.135
  - @geekmidas/cache@10.0.0-alpha.135
  - @geekmidas/db@10.0.0-alpha.135
  - @geekmidas/emailkit@10.0.0-alpha.135
  - @geekmidas/envkit@10.0.0-alpha.135
  - @geekmidas/errors@10.0.0-alpha.135
  - @geekmidas/events@10.0.0-alpha.135
  - @geekmidas/logger@10.0.0-alpha.135
  - @geekmidas/manifest@10.0.0-alpha.135
  - @geekmidas/rate-limit@10.0.0-alpha.135
  - @geekmidas/schema@10.0.0-alpha.135
  - @geekmidas/services@10.0.0-alpha.135
  - @geekmidas/storage@10.0.0-alpha.135
  - @geekmidas/telescope@10.0.0-alpha.135
  - @geekmidas/testkit@10.0.0-alpha.135

## 10.0.0-alpha.134

### Patch Changes

- [#322](https://github.com/geekmidas/toolbox/pull/322) [`cc75544`](https://github.com/geekmidas/toolbox/commit/cc7554418fe7d1f8aad5f5d7e681a33b166ba9e7) Thanks [@geekmidas](https://github.com/geekmidas)! - A site on every subdomain in `gkm dev` and `gkm test`: `*.<project>.localhost`
  - The dev edge refuses every protected label (each app's own, and the
    workspace's `protectedSubdomains`) before the wildcard site sees it, and
    asks the site's `hosts` endpoint about every other host. A slug that is not
    a tenant gets that endpoint's own answer, as it will deployed.
  - `gkm dev` prints the wildcard site's address with a tenant to open:
    `https://*.shop.localhost:8443 -> http://localhost:3001 (open a tenant: https://acme.shop.localhost:8443)`.
  - `browser.on('acme')` in a feature test is the same browser on a tenant's
    host. It keeps the same cookies, address and clients, and sends that host as
    `Origin`, so a test signs in once and acts as two tenants. A testkit
    `Browser` takes the wildcard address as `site`.

- Updated dependencies [[`cc75544`](https://github.com/geekmidas/toolbox/commit/cc7554418fe7d1f8aad5f5d7e681a33b166ba9e7)]:
  - @geekmidas/testkit@10.0.0-alpha.134
  - @geekmidas/audit@10.0.0-alpha.134
  - @geekmidas/auth@10.0.0-alpha.134
  - @geekmidas/cache@10.0.0-alpha.134
  - @geekmidas/db@10.0.0-alpha.134
  - @geekmidas/emailkit@10.0.0-alpha.134
  - @geekmidas/envkit@10.0.0-alpha.134
  - @geekmidas/errors@10.0.0-alpha.134
  - @geekmidas/events@10.0.0-alpha.134
  - @geekmidas/logger@10.0.0-alpha.134
  - @geekmidas/manifest@10.0.0-alpha.134
  - @geekmidas/rate-limit@10.0.0-alpha.134
  - @geekmidas/schema@10.0.0-alpha.134
  - @geekmidas/services@10.0.0-alpha.134
  - @geekmidas/storage@10.0.0-alpha.134
  - @geekmidas/telescope@10.0.0-alpha.134

## 10.0.0-alpha.133

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.133
  - @geekmidas/auth@10.0.0-alpha.133
  - @geekmidas/cache@10.0.0-alpha.133
  - @geekmidas/db@10.0.0-alpha.133
  - @geekmidas/emailkit@10.0.0-alpha.133
  - @geekmidas/envkit@10.0.0-alpha.133
  - @geekmidas/errors@10.0.0-alpha.133
  - @geekmidas/events@10.0.0-alpha.133
  - @geekmidas/logger@10.0.0-alpha.133
  - @geekmidas/manifest@10.0.0-alpha.133
  - @geekmidas/rate-limit@10.0.0-alpha.133
  - @geekmidas/schema@10.0.0-alpha.133
  - @geekmidas/services@10.0.0-alpha.133
  - @geekmidas/storage@10.0.0-alpha.133
  - @geekmidas/telescope@10.0.0-alpha.133
  - @geekmidas/testkit@10.0.0-alpha.133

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
  - @geekmidas/telescope@10.0.0-alpha.132
  - @geekmidas/audit@10.0.0-alpha.132
  - @geekmidas/auth@10.0.0-alpha.132
  - @geekmidas/cache@10.0.0-alpha.132
  - @geekmidas/db@10.0.0-alpha.132
  - @geekmidas/emailkit@10.0.0-alpha.132
  - @geekmidas/envkit@10.0.0-alpha.132
  - @geekmidas/errors@10.0.0-alpha.132
  - @geekmidas/events@10.0.0-alpha.132
  - @geekmidas/logger@10.0.0-alpha.132
  - @geekmidas/rate-limit@10.0.0-alpha.132
  - @geekmidas/schema@10.0.0-alpha.132
  - @geekmidas/services@10.0.0-alpha.132
  - @geekmidas/storage@10.0.0-alpha.132
  - @geekmidas/testkit@10.0.0-alpha.132

## 10.0.0-alpha.131

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.131
  - @geekmidas/auth@10.0.0-alpha.131
  - @geekmidas/cache@10.0.0-alpha.131
  - @geekmidas/db@10.0.0-alpha.131
  - @geekmidas/emailkit@10.0.0-alpha.131
  - @geekmidas/envkit@10.0.0-alpha.131
  - @geekmidas/errors@10.0.0-alpha.131
  - @geekmidas/events@10.0.0-alpha.131
  - @geekmidas/logger@10.0.0-alpha.131
  - @geekmidas/manifest@10.0.0-alpha.131
  - @geekmidas/rate-limit@10.0.0-alpha.131
  - @geekmidas/schema@10.0.0-alpha.131
  - @geekmidas/services@10.0.0-alpha.131
  - @geekmidas/storage@10.0.0-alpha.131
  - @geekmidas/telescope@10.0.0-alpha.131
  - @geekmidas/testkit@10.0.0-alpha.131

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

### Patch Changes

- Updated dependencies []:
  - @geekmidas/manifest@10.0.0-alpha.130
  - @geekmidas/audit@10.0.0-alpha.130
  - @geekmidas/auth@10.0.0-alpha.130
  - @geekmidas/cache@10.0.0-alpha.130
  - @geekmidas/db@10.0.0-alpha.130
  - @geekmidas/emailkit@10.0.0-alpha.130
  - @geekmidas/envkit@10.0.0-alpha.130
  - @geekmidas/errors@10.0.0-alpha.130
  - @geekmidas/events@10.0.0-alpha.130
  - @geekmidas/logger@10.0.0-alpha.130
  - @geekmidas/rate-limit@10.0.0-alpha.130
  - @geekmidas/schema@10.0.0-alpha.130
  - @geekmidas/services@10.0.0-alpha.130
  - @geekmidas/storage@10.0.0-alpha.130
  - @geekmidas/telescope@10.0.0-alpha.130
  - @geekmidas/testkit@10.0.0-alpha.130

## 10.0.0-alpha.129

### Patch Changes

- 🐛 [#326](https://github.com/geekmidas/toolbox/pull/326) [`56cd171`](https://github.com/geekmidas/toolbox/commit/56cd171801e75c0390a85075661128f0d0535511) Thanks [@geekmidas](https://github.com/geekmidas)! - No longer depend on `lodash.pick` and `lodash.set`, which are affected by GHSA-p6mc-m468-83gw and have no fixed release. Native code does the same work, and constructs no longer bundles either module into its dist.

- Updated dependencies [[`56cd171`](https://github.com/geekmidas/toolbox/commit/56cd171801e75c0390a85075661128f0d0535511)]:
  - @geekmidas/envkit@10.0.0-alpha.129
  - @geekmidas/audit@10.0.0-alpha.129
  - @geekmidas/auth@10.0.0-alpha.129
  - @geekmidas/cache@10.0.0-alpha.129
  - @geekmidas/db@10.0.0-alpha.129
  - @geekmidas/emailkit@10.0.0-alpha.129
  - @geekmidas/errors@10.0.0-alpha.129
  - @geekmidas/events@10.0.0-alpha.129
  - @geekmidas/logger@10.0.0-alpha.129
  - @geekmidas/manifest@10.0.0-alpha.129
  - @geekmidas/rate-limit@10.0.0-alpha.129
  - @geekmidas/schema@10.0.0-alpha.129
  - @geekmidas/services@10.0.0-alpha.129
  - @geekmidas/storage@10.0.0-alpha.129
  - @geekmidas/telescope@10.0.0-alpha.129
  - @geekmidas/testkit@10.0.0-alpha.129

## 10.0.0-alpha.128

### Patch Changes

- [#311](https://github.com/geekmidas/toolbox/pull/311) [`dd06610`](https://github.com/geekmidas/toolbox/commit/dd0661010a647e7abc3b77d06d8499038c262476) Thanks [@geekmidas](https://github.com/geekmidas)! - Seeds are handed the stage's env

  `gkm seed` and `gkm dev --seed` resolved the stage's env and used it only for the owner connection. Seeds got `{ stage }`, and `process.env` was never filled, so a seed building a construct's service had no URLs to give its `EnvironmentParser` and failed with `ASSETS_URL: expected string, received undefined`. `SeedContext` now carries `env`, the stage's resolved environment, so a seed calls `register({ envParser: new EnvironmentParser(env), context })` the way a handler's service is built. `gkm exec -- gkm seed` is no longer needed as a workaround.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.128
  - @geekmidas/auth@10.0.0-alpha.128
  - @geekmidas/cache@10.0.0-alpha.128
  - @geekmidas/db@10.0.0-alpha.128
  - @geekmidas/emailkit@10.0.0-alpha.128
  - @geekmidas/envkit@10.0.0-alpha.128
  - @geekmidas/errors@10.0.0-alpha.128
  - @geekmidas/events@10.0.0-alpha.128
  - @geekmidas/logger@10.0.0-alpha.128
  - @geekmidas/manifest@10.0.0-alpha.128
  - @geekmidas/rate-limit@10.0.0-alpha.128
  - @geekmidas/schema@10.0.0-alpha.128
  - @geekmidas/services@10.0.0-alpha.128
  - @geekmidas/storage@10.0.0-alpha.128
  - @geekmidas/telescope@10.0.0-alpha.128
  - @geekmidas/testkit@10.0.0-alpha.128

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

### Patch Changes

- Updated dependencies [[`7610ab0`](https://github.com/geekmidas/toolbox/commit/7610ab05775a09648a43a8c479bfeabf373a5e36)]:
  - @geekmidas/manifest@10.0.0-alpha.127
  - @geekmidas/audit@10.0.0-alpha.127
  - @geekmidas/auth@10.0.0-alpha.127
  - @geekmidas/cache@10.0.0-alpha.127
  - @geekmidas/db@10.0.0-alpha.127
  - @geekmidas/emailkit@10.0.0-alpha.127
  - @geekmidas/envkit@10.0.0-alpha.127
  - @geekmidas/errors@10.0.0-alpha.127
  - @geekmidas/events@10.0.0-alpha.127
  - @geekmidas/logger@10.0.0-alpha.127
  - @geekmidas/rate-limit@10.0.0-alpha.127
  - @geekmidas/schema@10.0.0-alpha.127
  - @geekmidas/services@10.0.0-alpha.127
  - @geekmidas/storage@10.0.0-alpha.127
  - @geekmidas/telescope@10.0.0-alpha.127
  - @geekmidas/testkit@10.0.0-alpha.127

## 10.0.0-alpha.126

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.126
  - @geekmidas/auth@10.0.0-alpha.126
  - @geekmidas/cache@10.0.0-alpha.126
  - @geekmidas/db@10.0.0-alpha.126
  - @geekmidas/emailkit@10.0.0-alpha.126
  - @geekmidas/envkit@10.0.0-alpha.126
  - @geekmidas/errors@10.0.0-alpha.126
  - @geekmidas/events@10.0.0-alpha.126
  - @geekmidas/logger@10.0.0-alpha.126
  - @geekmidas/manifest@10.0.0-alpha.126
  - @geekmidas/rate-limit@10.0.0-alpha.126
  - @geekmidas/schema@10.0.0-alpha.126
  - @geekmidas/services@10.0.0-alpha.126
  - @geekmidas/storage@10.0.0-alpha.126
  - @geekmidas/telescope@10.0.0-alpha.126
  - @geekmidas/testkit@10.0.0-alpha.126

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

### Patch Changes

- Updated dependencies [[`474d6e5`](https://github.com/geekmidas/toolbox/commit/474d6e57726faca5fb54733c152073200c35f49f), [`120f994`](https://github.com/geekmidas/toolbox/commit/120f9948a8bea9ab9a3616a281972c81931ba55c), [`92ba72c`](https://github.com/geekmidas/toolbox/commit/92ba72c3de6a5d65e1f699f5cb66b61eadb5f875)]:
  - @geekmidas/manifest@10.0.0-alpha.125
  - @geekmidas/audit@10.0.0-alpha.125
  - @geekmidas/auth@10.0.0-alpha.125
  - @geekmidas/cache@10.0.0-alpha.125
  - @geekmidas/db@10.0.0-alpha.125
  - @geekmidas/emailkit@10.0.0-alpha.125
  - @geekmidas/envkit@10.0.0-alpha.125
  - @geekmidas/errors@10.0.0-alpha.125
  - @geekmidas/events@10.0.0-alpha.125
  - @geekmidas/logger@10.0.0-alpha.125
  - @geekmidas/rate-limit@10.0.0-alpha.125
  - @geekmidas/schema@10.0.0-alpha.125
  - @geekmidas/services@10.0.0-alpha.125
  - @geekmidas/storage@10.0.0-alpha.125
  - @geekmidas/telescope@10.0.0-alpha.125
  - @geekmidas/testkit@10.0.0-alpha.125

## 10.0.0-alpha.124

### Minor Changes

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`3e51741`](https://github.com/geekmidas/toolbox/commit/3e51741d5fd226622cd4be16749a482fd20d4e34) Thanks [@geekmidas](https://github.com/geekmidas)! - Against SNS itself, the deploy owns a server's push subscriptions

  A server subscribed its own routes to SNS at startup and confirmed each by
  visiting its `SubscribeURL`. That needed `sns:Subscribe`, `Unsubscribe` and
  `SetSubscriptionAttributes` at runtime, and a subscription confirmed that way
  can be removed by anyone holding the `UnsubscribeURL` every notification
  carries.

  **Behaviour change:** against SNS itself (an `sns://` string with no
  `endpoint`), a server no longer subscribes anything. It mounts a subscriber's
  route only when `GKM_SNS_SUBSCRIPTIONS` — a JSON object of subscriber export →
  subscription ARN, handed over by the deploy — has one for it; a subscriber
  without one is logged and reported as failed. Confirmations go through the
  `ConfirmSubscription` API with `AuthenticateOnUnsubscribe`, so only the
  topic's owner can unsubscribe a route, and the runtime needs only
  `sns:ConfirmSubscription` on its topic. A notification whose
  `x-amz-sns-subscription-arn` header names another subscription is refused
  (defence in depth: SNS does not sign its headers). Against an emulator nothing
  changes: the server still subscribes itself.
  - `@geekmidas/events/sns`: `reconcileHttpSubscriptions(connection, { endpoints,
ownedHost })` converges a topic's HTTP subscriptions for a deploy and answers
    `{ subscriptions, pending, removed }`. ARNs are answered while still pending
    and stay stable across runs, and a re-run resends pending confirmations. It
    also removes this host's subscriptions that are no longer wanted.
    `confirmSubscription(connection, message)` confirms as the topic owner.
    `subscribeHttpEndpoint` and the reconciler take an explicit `filterPolicy`
    and `filterPolicyScope` (`MessageBody` for messages with no `type`
    attribute).
  - `@geekmidas/constructs/subscribers`: `SnsPushSubscriberAdaptor` takes
    `subscriptionArn` and a `confirm` hook, and `handle(body, { subscriptionArn })`.
  - `gkm compose`: a worker SNS pushes to is handed `GKM_SNS_SUBSCRIPTIONS` from
    the stack's new `pushSubscriptions` input in place of
    `GKM_SUBSCRIBER_PUSH_URL`, and a pushed subscriber without a recorded ARN
    fails with `PushSubscriptionMissing`.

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

- Updated dependencies [[`3e51741`](https://github.com/geekmidas/toolbox/commit/3e51741d5fd226622cd4be16749a482fd20d4e34), [`1f57386`](https://github.com/geekmidas/toolbox/commit/1f57386df433108f0e074512c41a3bcef8b4df71), [`935f5e2`](https://github.com/geekmidas/toolbox/commit/935f5e2449d9527da9a63465e0da30888e8114ff), [`e53270f`](https://github.com/geekmidas/toolbox/commit/e53270fd8ee151fa2c04412fb6a48e8355e4ec07)]:
  - @geekmidas/events@10.0.0-alpha.124
  - @geekmidas/manifest@10.0.0-alpha.124
  - @geekmidas/storage@10.0.0-alpha.124
  - @geekmidas/audit@10.0.0-alpha.124
  - @geekmidas/auth@10.0.0-alpha.124
  - @geekmidas/cache@10.0.0-alpha.124
  - @geekmidas/db@10.0.0-alpha.124
  - @geekmidas/emailkit@10.0.0-alpha.124
  - @geekmidas/envkit@10.0.0-alpha.124
  - @geekmidas/errors@10.0.0-alpha.124
  - @geekmidas/logger@10.0.0-alpha.124
  - @geekmidas/rate-limit@10.0.0-alpha.124
  - @geekmidas/schema@10.0.0-alpha.124
  - @geekmidas/services@10.0.0-alpha.124
  - @geekmidas/telescope@10.0.0-alpha.124
  - @geekmidas/testkit@10.0.0-alpha.124

## 10.0.0-alpha.123

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.123
  - @geekmidas/auth@10.0.0-alpha.123
  - @geekmidas/cache@10.0.0-alpha.123
  - @geekmidas/db@10.0.0-alpha.123
  - @geekmidas/emailkit@10.0.0-alpha.123
  - @geekmidas/envkit@10.0.0-alpha.123
  - @geekmidas/errors@10.0.0-alpha.123
  - @geekmidas/events@10.0.0-alpha.123
  - @geekmidas/logger@10.0.0-alpha.123
  - @geekmidas/manifest@10.0.0-alpha.123
  - @geekmidas/rate-limit@10.0.0-alpha.123
  - @geekmidas/schema@10.0.0-alpha.123
  - @geekmidas/services@10.0.0-alpha.123
  - @geekmidas/storage@10.0.0-alpha.123
  - @geekmidas/telescope@10.0.0-alpha.123
  - @geekmidas/testkit@10.0.0-alpha.123

## 10.0.0-alpha.122

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.122
  - @geekmidas/auth@10.0.0-alpha.122
  - @geekmidas/cache@10.0.0-alpha.122
  - @geekmidas/db@10.0.0-alpha.122
  - @geekmidas/emailkit@10.0.0-alpha.122
  - @geekmidas/envkit@10.0.0-alpha.122
  - @geekmidas/errors@10.0.0-alpha.122
  - @geekmidas/events@10.0.0-alpha.122
  - @geekmidas/logger@10.0.0-alpha.122
  - @geekmidas/manifest@10.0.0-alpha.122
  - @geekmidas/rate-limit@10.0.0-alpha.122
  - @geekmidas/schema@10.0.0-alpha.122
  - @geekmidas/services@10.0.0-alpha.122
  - @geekmidas/storage@10.0.0-alpha.122
  - @geekmidas/telescope@10.0.0-alpha.122
  - @geekmidas/testkit@10.0.0-alpha.122

## 10.0.0-alpha.121

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.121
  - @geekmidas/auth@10.0.0-alpha.121
  - @geekmidas/cache@10.0.0-alpha.121
  - @geekmidas/db@10.0.0-alpha.121
  - @geekmidas/emailkit@10.0.0-alpha.121
  - @geekmidas/envkit@10.0.0-alpha.121
  - @geekmidas/errors@10.0.0-alpha.121
  - @geekmidas/events@10.0.0-alpha.121
  - @geekmidas/logger@10.0.0-alpha.121
  - @geekmidas/manifest@10.0.0-alpha.121
  - @geekmidas/rate-limit@10.0.0-alpha.121
  - @geekmidas/schema@10.0.0-alpha.121
  - @geekmidas/services@10.0.0-alpha.121
  - @geekmidas/storage@10.0.0-alpha.121
  - @geekmidas/telescope@10.0.0-alpha.121
  - @geekmidas/testkit@10.0.0-alpha.121

## 10.0.0-alpha.120

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.120
  - @geekmidas/auth@10.0.0-alpha.120
  - @geekmidas/cache@10.0.0-alpha.120
  - @geekmidas/db@10.0.0-alpha.120
  - @geekmidas/emailkit@10.0.0-alpha.120
  - @geekmidas/envkit@10.0.0-alpha.120
  - @geekmidas/errors@10.0.0-alpha.120
  - @geekmidas/events@10.0.0-alpha.120
  - @geekmidas/logger@10.0.0-alpha.120
  - @geekmidas/manifest@10.0.0-alpha.120
  - @geekmidas/rate-limit@10.0.0-alpha.120
  - @geekmidas/schema@10.0.0-alpha.120
  - @geekmidas/services@10.0.0-alpha.120
  - @geekmidas/storage@10.0.0-alpha.120
  - @geekmidas/telescope@10.0.0-alpha.120
  - @geekmidas/testkit@10.0.0-alpha.120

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

### Patch Changes

- Updated dependencies [[`209a77d`](https://github.com/geekmidas/toolbox/commit/209a77dfca8c5522d2193a14d35ef2cad92d5701), [`7880ca2`](https://github.com/geekmidas/toolbox/commit/7880ca23699651af20f36d1ae947b60e5fd37282)]:
  - @geekmidas/manifest@10.0.0-alpha.119
  - @geekmidas/storage@10.0.0-alpha.119
  - @geekmidas/schema@10.0.0-alpha.119
  - @geekmidas/audit@10.0.0-alpha.119
  - @geekmidas/auth@10.0.0-alpha.119
  - @geekmidas/cache@10.0.0-alpha.119
  - @geekmidas/db@10.0.0-alpha.119
  - @geekmidas/emailkit@10.0.0-alpha.119
  - @geekmidas/envkit@10.0.0-alpha.119
  - @geekmidas/errors@10.0.0-alpha.119
  - @geekmidas/events@10.0.0-alpha.119
  - @geekmidas/logger@10.0.0-alpha.119
  - @geekmidas/rate-limit@10.0.0-alpha.119
  - @geekmidas/services@10.0.0-alpha.119
  - @geekmidas/telescope@10.0.0-alpha.119
  - @geekmidas/testkit@10.0.0-alpha.119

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
  - @geekmidas/audit@10.0.0-alpha.118
  - @geekmidas/auth@10.0.0-alpha.118
  - @geekmidas/cache@10.0.0-alpha.118
  - @geekmidas/emailkit@10.0.0-alpha.118
  - @geekmidas/envkit@10.0.0-alpha.118
  - @geekmidas/errors@10.0.0-alpha.118
  - @geekmidas/events@10.0.0-alpha.118
  - @geekmidas/logger@10.0.0-alpha.118
  - @geekmidas/rate-limit@10.0.0-alpha.118
  - @geekmidas/schema@10.0.0-alpha.118
  - @geekmidas/services@10.0.0-alpha.118
  - @geekmidas/storage@10.0.0-alpha.118
  - @geekmidas/telescope@10.0.0-alpha.118
  - @geekmidas/testkit@10.0.0-alpha.118

## 10.0.0-alpha.117

### Patch Changes

- [#269](https://github.com/geekmidas/toolbox/pull/269) [`3e4f89f`](https://github.com/geekmidas/toolbox/commit/3e4f89fc7a229dfca713bc2db8735e4e09a334f5) Thanks [@geekmidas](https://github.com/geekmidas)! - The KMS cipher is a driver, registered only by an entry built for AWS. `Encryption` no longer loads `@aws-sdk/client-kms` itself: `registerCipherDriver(kmsCipherDriver)` from `@geekmidas/constructs/encryption/kms` is in the generated entry of an AWS build that reaches an `Encryption`, and nowhere else — so a server app with `aes256gcm://` keys neither bundles nor imports the SDK. A `kms://` key with no driver registered fails with `UnregisteredEncryptionScheme`.

  `gkm build` no longer leaves missing optional peers external (from alpha.116): that hoisted `@aws-sdk/client-kms` to a static import and the server crashed on start. A bundle that needs a package nothing installed fails the build again.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.117
  - @geekmidas/auth@10.0.0-alpha.117
  - @geekmidas/cache@10.0.0-alpha.117
  - @geekmidas/db@10.0.0-alpha.117
  - @geekmidas/emailkit@10.0.0-alpha.117
  - @geekmidas/envkit@10.0.0-alpha.117
  - @geekmidas/errors@10.0.0-alpha.117
  - @geekmidas/events@10.0.0-alpha.117
  - @geekmidas/logger@10.0.0-alpha.117
  - @geekmidas/manifest@10.0.0-alpha.117
  - @geekmidas/rate-limit@10.0.0-alpha.117
  - @geekmidas/schema@10.0.0-alpha.117
  - @geekmidas/services@10.0.0-alpha.117
  - @geekmidas/storage@10.0.0-alpha.117
  - @geekmidas/telescope@10.0.0-alpha.117
  - @geekmidas/testkit@10.0.0-alpha.117

## 10.0.0-alpha.116

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.116
  - @geekmidas/auth@10.0.0-alpha.116
  - @geekmidas/cache@10.0.0-alpha.116
  - @geekmidas/db@10.0.0-alpha.116
  - @geekmidas/emailkit@10.0.0-alpha.116
  - @geekmidas/envkit@10.0.0-alpha.116
  - @geekmidas/errors@10.0.0-alpha.116
  - @geekmidas/events@10.0.0-alpha.116
  - @geekmidas/logger@10.0.0-alpha.116
  - @geekmidas/manifest@10.0.0-alpha.116
  - @geekmidas/rate-limit@10.0.0-alpha.116
  - @geekmidas/schema@10.0.0-alpha.116
  - @geekmidas/services@10.0.0-alpha.116
  - @geekmidas/storage@10.0.0-alpha.116
  - @geekmidas/telescope@10.0.0-alpha.116
  - @geekmidas/testkit@10.0.0-alpha.116

## 10.0.0-alpha.115

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.115
  - @geekmidas/auth@10.0.0-alpha.115
  - @geekmidas/cache@10.0.0-alpha.115
  - @geekmidas/db@10.0.0-alpha.115
  - @geekmidas/emailkit@10.0.0-alpha.115
  - @geekmidas/envkit@10.0.0-alpha.115
  - @geekmidas/errors@10.0.0-alpha.115
  - @geekmidas/events@10.0.0-alpha.115
  - @geekmidas/logger@10.0.0-alpha.115
  - @geekmidas/manifest@10.0.0-alpha.115
  - @geekmidas/rate-limit@10.0.0-alpha.115
  - @geekmidas/schema@10.0.0-alpha.115
  - @geekmidas/services@10.0.0-alpha.115
  - @geekmidas/storage@10.0.0-alpha.115
  - @geekmidas/telescope@10.0.0-alpha.115
  - @geekmidas/testkit@10.0.0-alpha.115

## 10.0.0-alpha.114

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.114
  - @geekmidas/auth@10.0.0-alpha.114
  - @geekmidas/cache@10.0.0-alpha.114
  - @geekmidas/db@10.0.0-alpha.114
  - @geekmidas/emailkit@10.0.0-alpha.114
  - @geekmidas/envkit@10.0.0-alpha.114
  - @geekmidas/errors@10.0.0-alpha.114
  - @geekmidas/events@10.0.0-alpha.114
  - @geekmidas/logger@10.0.0-alpha.114
  - @geekmidas/manifest@10.0.0-alpha.114
  - @geekmidas/rate-limit@10.0.0-alpha.114
  - @geekmidas/schema@10.0.0-alpha.114
  - @geekmidas/services@10.0.0-alpha.114
  - @geekmidas/storage@10.0.0-alpha.114
  - @geekmidas/telescope@10.0.0-alpha.114
  - @geekmidas/testkit@10.0.0-alpha.114

## 10.0.0-alpha.113

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.113
  - @geekmidas/auth@10.0.0-alpha.113
  - @geekmidas/cache@10.0.0-alpha.113
  - @geekmidas/db@10.0.0-alpha.113
  - @geekmidas/emailkit@10.0.0-alpha.113
  - @geekmidas/envkit@10.0.0-alpha.113
  - @geekmidas/errors@10.0.0-alpha.113
  - @geekmidas/events@10.0.0-alpha.113
  - @geekmidas/logger@10.0.0-alpha.113
  - @geekmidas/manifest@10.0.0-alpha.113
  - @geekmidas/rate-limit@10.0.0-alpha.113
  - @geekmidas/schema@10.0.0-alpha.113
  - @geekmidas/services@10.0.0-alpha.113
  - @geekmidas/storage@10.0.0-alpha.113
  - @geekmidas/telescope@10.0.0-alpha.113
  - @geekmidas/testkit@10.0.0-alpha.113

## 10.0.0-alpha.112

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.112
  - @geekmidas/auth@10.0.0-alpha.112
  - @geekmidas/cache@10.0.0-alpha.112
  - @geekmidas/db@10.0.0-alpha.112
  - @geekmidas/emailkit@10.0.0-alpha.112
  - @geekmidas/envkit@10.0.0-alpha.112
  - @geekmidas/errors@10.0.0-alpha.112
  - @geekmidas/events@10.0.0-alpha.112
  - @geekmidas/logger@10.0.0-alpha.112
  - @geekmidas/manifest@10.0.0-alpha.112
  - @geekmidas/rate-limit@10.0.0-alpha.112
  - @geekmidas/schema@10.0.0-alpha.112
  - @geekmidas/services@10.0.0-alpha.112
  - @geekmidas/storage@10.0.0-alpha.112
  - @geekmidas/telescope@10.0.0-alpha.112
  - @geekmidas/testkit@10.0.0-alpha.112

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

### Patch Changes

- Updated dependencies [[`6de4510`](https://github.com/geekmidas/toolbox/commit/6de4510a18c216b4be768db35d49e0d289b3ac3e)]:
  - @geekmidas/manifest@10.0.0-alpha.111
  - @geekmidas/audit@10.0.0-alpha.111
  - @geekmidas/auth@10.0.0-alpha.111
  - @geekmidas/cache@10.0.0-alpha.111
  - @geekmidas/db@10.0.0-alpha.111
  - @geekmidas/emailkit@10.0.0-alpha.111
  - @geekmidas/envkit@10.0.0-alpha.111
  - @geekmidas/errors@10.0.0-alpha.111
  - @geekmidas/events@10.0.0-alpha.111
  - @geekmidas/logger@10.0.0-alpha.111
  - @geekmidas/rate-limit@10.0.0-alpha.111
  - @geekmidas/schema@10.0.0-alpha.111
  - @geekmidas/services@10.0.0-alpha.111
  - @geekmidas/storage@10.0.0-alpha.111
  - @geekmidas/telescope@10.0.0-alpha.111
  - @geekmidas/testkit@10.0.0-alpha.111

## 10.0.0-alpha.110

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.110
  - @geekmidas/auth@10.0.0-alpha.110
  - @geekmidas/cache@10.0.0-alpha.110
  - @geekmidas/db@10.0.0-alpha.110
  - @geekmidas/emailkit@10.0.0-alpha.110
  - @geekmidas/envkit@10.0.0-alpha.110
  - @geekmidas/errors@10.0.0-alpha.110
  - @geekmidas/events@10.0.0-alpha.110
  - @geekmidas/logger@10.0.0-alpha.110
  - @geekmidas/manifest@10.0.0-alpha.110
  - @geekmidas/rate-limit@10.0.0-alpha.110
  - @geekmidas/schema@10.0.0-alpha.110
  - @geekmidas/services@10.0.0-alpha.110
  - @geekmidas/storage@10.0.0-alpha.110
  - @geekmidas/telescope@10.0.0-alpha.110
  - @geekmidas/testkit@10.0.0-alpha.110

## 10.0.0-alpha.109

### Patch Changes

- Updated dependencies [[`dd481bf`](https://github.com/geekmidas/toolbox/commit/dd481bf8276273277218e493ffd026ebec080955)]:
  - @geekmidas/manifest@10.0.0-alpha.109
  - @geekmidas/audit@10.0.0-alpha.109
  - @geekmidas/auth@10.0.0-alpha.109
  - @geekmidas/cache@10.0.0-alpha.109
  - @geekmidas/db@10.0.0-alpha.109
  - @geekmidas/emailkit@10.0.0-alpha.109
  - @geekmidas/envkit@10.0.0-alpha.109
  - @geekmidas/errors@10.0.0-alpha.109
  - @geekmidas/events@10.0.0-alpha.109
  - @geekmidas/logger@10.0.0-alpha.109
  - @geekmidas/rate-limit@10.0.0-alpha.109
  - @geekmidas/schema@10.0.0-alpha.109
  - @geekmidas/services@10.0.0-alpha.109
  - @geekmidas/storage@10.0.0-alpha.109
  - @geekmidas/telescope@10.0.0-alpha.109
  - @geekmidas/testkit@10.0.0-alpha.109

## 10.0.0-alpha.108

### Minor Changes

- [#242](https://github.com/geekmidas/toolbox/pull/242) [`349342a`](https://github.com/geekmidas/toolbox/commit/349342a9dbd4f308d8984077a0117b56d61a7e44) Thanks [@geekmidas](https://github.com/geekmidas)! - A request knows who it is for: its logs, its services and its trace say so

  When `auth.getSession()` verifies a session on a surface with `.auth(…)`, the
  request is identified:
  - **Context:** `serviceContext.getUser()` returns `{ id, sessionId }` for the rest
    of the request, across every `await`, and never in another request.
  - **Logs:** the request's logger is rebound with `userId` and `sessionId`. Every
    line the handler logs carries them, and so does every line a service logs
    through `serviceContext.getLogger()`, including a service that captured the
    logger once for every request.
  - **Trace:** the request's span gets OpenTelemetry's `enduser.id` and `session.id`,
    so its trace can be found by who made it.

  Only ids are bound, never an email address. A session read another way can
  identify the request with `identifyRequest` from `@geekmidas/services`.

  Every adaptor now builds one logger per request, through one helper. It carries
  `requestId`, `endpoint`, `route`, `method`, `host` and `path`, plus the Lambda and
  API Gateway context on AWS. The handler, the request context and every service all
  log through it. On API Gateway, a service's logs used to carry only the request
  id; they now carry the route as well.

### Patch Changes

- Updated dependencies [[`349342a`](https://github.com/geekmidas/toolbox/commit/349342a9dbd4f308d8984077a0117b56d61a7e44)]:
  - @geekmidas/services@10.0.0-alpha.108
  - @geekmidas/audit@10.0.0-alpha.108
  - @geekmidas/auth@10.0.0-alpha.108
  - @geekmidas/cache@10.0.0-alpha.108
  - @geekmidas/db@10.0.0-alpha.108
  - @geekmidas/emailkit@10.0.0-alpha.108
  - @geekmidas/envkit@10.0.0-alpha.108
  - @geekmidas/errors@10.0.0-alpha.108
  - @geekmidas/events@10.0.0-alpha.108
  - @geekmidas/logger@10.0.0-alpha.108
  - @geekmidas/manifest@10.0.0-alpha.108
  - @geekmidas/rate-limit@10.0.0-alpha.108
  - @geekmidas/schema@10.0.0-alpha.108
  - @geekmidas/storage@10.0.0-alpha.108
  - @geekmidas/telescope@10.0.0-alpha.108
  - @geekmidas/testkit@10.0.0-alpha.108

## 10.0.0-alpha.107

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.107
  - @geekmidas/auth@10.0.0-alpha.107
  - @geekmidas/cache@10.0.0-alpha.107
  - @geekmidas/db@10.0.0-alpha.107
  - @geekmidas/emailkit@10.0.0-alpha.107
  - @geekmidas/envkit@10.0.0-alpha.107
  - @geekmidas/errors@10.0.0-alpha.107
  - @geekmidas/events@10.0.0-alpha.107
  - @geekmidas/logger@10.0.0-alpha.107
  - @geekmidas/manifest@10.0.0-alpha.107
  - @geekmidas/rate-limit@10.0.0-alpha.107
  - @geekmidas/schema@10.0.0-alpha.107
  - @geekmidas/services@10.0.0-alpha.107
  - @geekmidas/storage@10.0.0-alpha.107
  - @geekmidas/telescope@10.0.0-alpha.107
  - @geekmidas/testkit@10.0.0-alpha.107

## 10.0.0-alpha.106

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.106
  - @geekmidas/auth@10.0.0-alpha.106
  - @geekmidas/cache@10.0.0-alpha.106
  - @geekmidas/db@10.0.0-alpha.106
  - @geekmidas/emailkit@10.0.0-alpha.106
  - @geekmidas/envkit@10.0.0-alpha.106
  - @geekmidas/errors@10.0.0-alpha.106
  - @geekmidas/events@10.0.0-alpha.106
  - @geekmidas/logger@10.0.0-alpha.106
  - @geekmidas/manifest@10.0.0-alpha.106
  - @geekmidas/rate-limit@10.0.0-alpha.106
  - @geekmidas/schema@10.0.0-alpha.106
  - @geekmidas/services@10.0.0-alpha.106
  - @geekmidas/storage@10.0.0-alpha.106
  - @geekmidas/telescope@10.0.0-alpha.106
  - @geekmidas/testkit@10.0.0-alpha.106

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
  - @geekmidas/audit@10.0.0-alpha.105
  - @geekmidas/auth@10.0.0-alpha.105
  - @geekmidas/cache@10.0.0-alpha.105
  - @geekmidas/db@10.0.0-alpha.105
  - @geekmidas/emailkit@10.0.0-alpha.105
  - @geekmidas/envkit@10.0.0-alpha.105
  - @geekmidas/errors@10.0.0-alpha.105
  - @geekmidas/events@10.0.0-alpha.105
  - @geekmidas/logger@10.0.0-alpha.105
  - @geekmidas/rate-limit@10.0.0-alpha.105
  - @geekmidas/schema@10.0.0-alpha.105
  - @geekmidas/services@10.0.0-alpha.105
  - @geekmidas/storage@10.0.0-alpha.105
  - @geekmidas/telescope@10.0.0-alpha.105
  - @geekmidas/testkit@10.0.0-alpha.105

## 10.0.0-alpha.104

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.104
  - @geekmidas/auth@10.0.0-alpha.104
  - @geekmidas/cache@10.0.0-alpha.104
  - @geekmidas/db@10.0.0-alpha.104
  - @geekmidas/emailkit@10.0.0-alpha.104
  - @geekmidas/envkit@10.0.0-alpha.104
  - @geekmidas/errors@10.0.0-alpha.104
  - @geekmidas/events@10.0.0-alpha.104
  - @geekmidas/logger@10.0.0-alpha.104
  - @geekmidas/manifest@10.0.0-alpha.104
  - @geekmidas/rate-limit@10.0.0-alpha.104
  - @geekmidas/schema@10.0.0-alpha.104
  - @geekmidas/services@10.0.0-alpha.104
  - @geekmidas/storage@10.0.0-alpha.104
  - @geekmidas/telescope@10.0.0-alpha.104
  - @geekmidas/testkit@10.0.0-alpha.104

## 10.0.0-alpha.103

### Minor Changes

- [#237](https://github.com/geekmidas/toolbox/pull/237) [`add2c78`](https://github.com/geekmidas/toolbox/commit/add2c7839a574808b5b531eb992d7ac1970f7e3c) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: A `Credential` gets a test value from `test/fakes/<id>.ts`, and `gkm test` names one that has none
  - **`fake.credential(value)`** (from `@geekmidas/constructs/credential`, and `/external-api` beside `fake.app`/`fake.image`), default-exported from `test/fakes/<id>.ts` — the folder an `ExternalApi`'s fake lives in — is the credential's `<ID>_CREDENTIALS` on the test stage and under `gkm dev --fake`. `fake.credential<typeof construct>(…)` checks it against the schema's input. A test stage set up fresh (CI's auto-setup) stores no third party's credentials, so a feature test resolving such a credential failed with a `ZodError` in the handler that first asked.
  - **`gkm test` (and `--prepare`, and the Vitest global setup) refuses a credential with neither a fake nor a stored value** before any test runs: `CredentialHasNoTestValue`, naming the key and the fake file to create. A stored value is still used when there is no fake, and a fake wins over one, as an external API's does.
  - **A credential's value survives the sniffed-env filter** in `gkm test`, since it is read inside the construct where no walk of the app sees it.
  - Deployed stages never read a fake: a deploy still refuses a stage without the real key.

### Patch Changes

- 🐛 [#237](https://github.com/geekmidas/toolbox/pull/237) [`add2c78`](https://github.com/geekmidas/toolbox/commit/add2c7839a574808b5b531eb992d7ac1970f7e3c) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: An endpoint over its `.rateLimit()` answers 429 with `Retry-After`, not 500
  - **`TooManyRequestsError` is `@geekmidas/errors`' 429.** The limiter's own error carried `statusCode = 429` but was not an `HttpError`, so every adaptor's `wrapError` turned it into a 500 "Internal Server Error". `@geekmidas/rate-limit` now throws (and re-exports) the errors package's class, carrying `Retry-After` — the seconds until the window resets — and the `X-RateLimit-Limit`/`-Remaining`/`-Reset` headers.
  - **An `HttpError` says which headers its response carries** (`headers`, set by an option on `HttpError` and by `TooManyRequestsError`'s `retryAfter`), and the Hono and API Gateway adaptors set them on the error response.
  - **Every adaptor checks the limit**: API Gateway Lambdas and `TestEndpointAdaptor` ignored `.rateLimit()`; they now check it after authorization, as Hono does, and put `X-RateLimit-*` on a success.
  - **`wrapError` has one rule**: an `HttpError` passes through; anything else — a `statusCode` field included — is a 500.

- Updated dependencies [[`add2c78`](https://github.com/geekmidas/toolbox/commit/add2c7839a574808b5b531eb992d7ac1970f7e3c)]:
  - @geekmidas/rate-limit@10.0.0-alpha.103
  - @geekmidas/errors@10.0.0-alpha.103
  - @geekmidas/audit@10.0.0-alpha.103
  - @geekmidas/auth@10.0.0-alpha.103
  - @geekmidas/cache@10.0.0-alpha.103
  - @geekmidas/db@10.0.0-alpha.103
  - @geekmidas/emailkit@10.0.0-alpha.103
  - @geekmidas/envkit@10.0.0-alpha.103
  - @geekmidas/events@10.0.0-alpha.103
  - @geekmidas/logger@10.0.0-alpha.103
  - @geekmidas/manifest@10.0.0-alpha.103
  - @geekmidas/schema@10.0.0-alpha.103
  - @geekmidas/services@10.0.0-alpha.103
  - @geekmidas/storage@10.0.0-alpha.103
  - @geekmidas/telescope@10.0.0-alpha.103
  - @geekmidas/testkit@10.0.0-alpha.103

## 10.0.0-alpha.102

### Minor Changes

- [#236](https://github.com/geekmidas/toolbox/pull/236) [`19968b9`](https://github.com/geekmidas/toolbox/commit/19968b93962002bdcd1f7dbc2a31cd2a0837c807) Thanks [@geekmidas](https://github.com/geekmidas)! - HTML form bodies and redirects for endpoints

  An endpoint's body is now read by its `Content-Type` into the same `.body()`
  schema, in one place every adaptor uses (`readRequestBody`):
  `application/json` as before; `application/x-www-form-urlencoded` and
  `multipart/form-data` as an object of fields — a repeated field, or one named
  `field[]`, is an array, and a file part is a `File`; `text/*` as its text. Any
  other type is answered `415` (`UnsupportedRequestContentType`), and malformed
  JSON `400` (`MalformedRequestBody`). A Hono server (and so `gkm dev`, a built
  server, `createMswHandlers` and `featureTest`) used to hand a form post to the
  schema as `{}`.

  On API Gateway, a form body used to reach the schema as its raw string; it is
  now its fields, like everywhere else (`new URLSearchParams(body)` rebuilds the
  string). A base64 body is decoded as bytes, so a multipart file survives. An
  endpoint without a `.body()` schema no longer reads the body at all.

  `response.redirect(url, status = 303)` sets `Location` and a 3xx and sends no
  body; `.status()` and `response.status()` take a 3xx (`RedirectStatus`). A
  redirect skips the `.output()` schema, and the declared events and audits that
  are derived from the output. A handler may now return a value or a
  `response.*` result from the same promise. `SuccessStatus`, `RedirectStatus`
  and `EndpointStatus` are exported from `@geekmidas/constructs/endpoints`.
  `TestEndpointAdaptor` answers with the endpoint's `.status()` when the handler
  sets none, instead of 200.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.102
  - @geekmidas/auth@10.0.0-alpha.102
  - @geekmidas/cache@10.0.0-alpha.102
  - @geekmidas/db@10.0.0-alpha.102
  - @geekmidas/emailkit@10.0.0-alpha.102
  - @geekmidas/envkit@10.0.0-alpha.102
  - @geekmidas/errors@10.0.0-alpha.102
  - @geekmidas/events@10.0.0-alpha.102
  - @geekmidas/logger@10.0.0-alpha.102
  - @geekmidas/manifest@10.0.0-alpha.102
  - @geekmidas/rate-limit@10.0.0-alpha.102
  - @geekmidas/schema@10.0.0-alpha.102
  - @geekmidas/services@10.0.0-alpha.102
  - @geekmidas/storage@10.0.0-alpha.102
  - @geekmidas/telescope@10.0.0-alpha.102
  - @geekmidas/testkit@10.0.0-alpha.102

## 10.0.0-alpha.101

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.101
  - @geekmidas/auth@10.0.0-alpha.101
  - @geekmidas/cache@10.0.0-alpha.101
  - @geekmidas/db@10.0.0-alpha.101
  - @geekmidas/emailkit@10.0.0-alpha.101
  - @geekmidas/envkit@10.0.0-alpha.101
  - @geekmidas/errors@10.0.0-alpha.101
  - @geekmidas/events@10.0.0-alpha.101
  - @geekmidas/logger@10.0.0-alpha.101
  - @geekmidas/manifest@10.0.0-alpha.101
  - @geekmidas/rate-limit@10.0.0-alpha.101
  - @geekmidas/schema@10.0.0-alpha.101
  - @geekmidas/services@10.0.0-alpha.101
  - @geekmidas/storage@10.0.0-alpha.101
  - @geekmidas/telescope@10.0.0-alpha.101
  - @geekmidas/testkit@10.0.0-alpha.101

## 10.0.0-alpha.100

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.100
  - @geekmidas/auth@10.0.0-alpha.100
  - @geekmidas/cache@10.0.0-alpha.100
  - @geekmidas/db@10.0.0-alpha.100
  - @geekmidas/emailkit@10.0.0-alpha.100
  - @geekmidas/envkit@10.0.0-alpha.100
  - @geekmidas/errors@10.0.0-alpha.100
  - @geekmidas/events@10.0.0-alpha.100
  - @geekmidas/logger@10.0.0-alpha.100
  - @geekmidas/manifest@10.0.0-alpha.100
  - @geekmidas/rate-limit@10.0.0-alpha.100
  - @geekmidas/schema@10.0.0-alpha.100
  - @geekmidas/services@10.0.0-alpha.100
  - @geekmidas/storage@10.0.0-alpha.100
  - @geekmidas/telescope@10.0.0-alpha.100
  - @geekmidas/testkit@10.0.0-alpha.100

## 10.0.0-alpha.99

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.99
  - @geekmidas/auth@10.0.0-alpha.99
  - @geekmidas/cache@10.0.0-alpha.99
  - @geekmidas/db@10.0.0-alpha.99
  - @geekmidas/emailkit@10.0.0-alpha.99
  - @geekmidas/envkit@10.0.0-alpha.99
  - @geekmidas/errors@10.0.0-alpha.99
  - @geekmidas/events@10.0.0-alpha.99
  - @geekmidas/logger@10.0.0-alpha.99
  - @geekmidas/manifest@10.0.0-alpha.99
  - @geekmidas/rate-limit@10.0.0-alpha.99
  - @geekmidas/schema@10.0.0-alpha.99
  - @geekmidas/services@10.0.0-alpha.99
  - @geekmidas/storage@10.0.0-alpha.99
  - @geekmidas/telescope@10.0.0-alpha.99
  - @geekmidas/testkit@10.0.0-alpha.99

## 10.0.0-alpha.98

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.98
  - @geekmidas/auth@10.0.0-alpha.98
  - @geekmidas/cache@10.0.0-alpha.98
  - @geekmidas/db@10.0.0-alpha.98
  - @geekmidas/emailkit@10.0.0-alpha.98
  - @geekmidas/envkit@10.0.0-alpha.98
  - @geekmidas/errors@10.0.0-alpha.98
  - @geekmidas/events@10.0.0-alpha.98
  - @geekmidas/logger@10.0.0-alpha.98
  - @geekmidas/manifest@10.0.0-alpha.98
  - @geekmidas/rate-limit@10.0.0-alpha.98
  - @geekmidas/schema@10.0.0-alpha.98
  - @geekmidas/services@10.0.0-alpha.98
  - @geekmidas/storage@10.0.0-alpha.98
  - @geekmidas/telescope@10.0.0-alpha.98
  - @geekmidas/testkit@10.0.0-alpha.98

## 10.0.0-alpha.97

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.97
  - @geekmidas/auth@10.0.0-alpha.97
  - @geekmidas/cache@10.0.0-alpha.97
  - @geekmidas/db@10.0.0-alpha.97
  - @geekmidas/emailkit@10.0.0-alpha.97
  - @geekmidas/envkit@10.0.0-alpha.97
  - @geekmidas/errors@10.0.0-alpha.97
  - @geekmidas/events@10.0.0-alpha.97
  - @geekmidas/logger@10.0.0-alpha.97
  - @geekmidas/manifest@10.0.0-alpha.97
  - @geekmidas/rate-limit@10.0.0-alpha.97
  - @geekmidas/schema@10.0.0-alpha.97
  - @geekmidas/services@10.0.0-alpha.97
  - @geekmidas/storage@10.0.0-alpha.97
  - @geekmidas/telescope@10.0.0-alpha.97
  - @geekmidas/testkit@10.0.0-alpha.97

## 10.0.0-alpha.96

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.96
  - @geekmidas/auth@10.0.0-alpha.96
  - @geekmidas/cache@10.0.0-alpha.96
  - @geekmidas/db@10.0.0-alpha.96
  - @geekmidas/emailkit@10.0.0-alpha.96
  - @geekmidas/envkit@10.0.0-alpha.96
  - @geekmidas/errors@10.0.0-alpha.96
  - @geekmidas/events@10.0.0-alpha.96
  - @geekmidas/logger@10.0.0-alpha.96
  - @geekmidas/manifest@10.0.0-alpha.96
  - @geekmidas/rate-limit@10.0.0-alpha.96
  - @geekmidas/schema@10.0.0-alpha.96
  - @geekmidas/services@10.0.0-alpha.96
  - @geekmidas/storage@10.0.0-alpha.96
  - @geekmidas/telescope@10.0.0-alpha.96
  - @geekmidas/testkit@10.0.0-alpha.96

## 10.0.0-alpha.95

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.95
  - @geekmidas/auth@10.0.0-alpha.95
  - @geekmidas/cache@10.0.0-alpha.95
  - @geekmidas/db@10.0.0-alpha.95
  - @geekmidas/emailkit@10.0.0-alpha.95
  - @geekmidas/envkit@10.0.0-alpha.95
  - @geekmidas/errors@10.0.0-alpha.95
  - @geekmidas/events@10.0.0-alpha.95
  - @geekmidas/logger@10.0.0-alpha.95
  - @geekmidas/manifest@10.0.0-alpha.95
  - @geekmidas/rate-limit@10.0.0-alpha.95
  - @geekmidas/schema@10.0.0-alpha.95
  - @geekmidas/services@10.0.0-alpha.95
  - @geekmidas/storage@10.0.0-alpha.95
  - @geekmidas/telescope@10.0.0-alpha.95
  - @geekmidas/testkit@10.0.0-alpha.95

## 10.0.0-alpha.94

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.94
  - @geekmidas/auth@10.0.0-alpha.94
  - @geekmidas/cache@10.0.0-alpha.94
  - @geekmidas/db@10.0.0-alpha.94
  - @geekmidas/emailkit@10.0.0-alpha.94
  - @geekmidas/envkit@10.0.0-alpha.94
  - @geekmidas/errors@10.0.0-alpha.94
  - @geekmidas/events@10.0.0-alpha.94
  - @geekmidas/logger@10.0.0-alpha.94
  - @geekmidas/manifest@10.0.0-alpha.94
  - @geekmidas/rate-limit@10.0.0-alpha.94
  - @geekmidas/schema@10.0.0-alpha.94
  - @geekmidas/services@10.0.0-alpha.94
  - @geekmidas/storage@10.0.0-alpha.94
  - @geekmidas/telescope@10.0.0-alpha.94
  - @geekmidas/testkit@10.0.0-alpha.94

## 10.0.0-alpha.93

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.93
  - @geekmidas/auth@10.0.0-alpha.93
  - @geekmidas/cache@10.0.0-alpha.93
  - @geekmidas/db@10.0.0-alpha.93
  - @geekmidas/emailkit@10.0.0-alpha.93
  - @geekmidas/envkit@10.0.0-alpha.93
  - @geekmidas/errors@10.0.0-alpha.93
  - @geekmidas/events@10.0.0-alpha.93
  - @geekmidas/logger@10.0.0-alpha.93
  - @geekmidas/manifest@10.0.0-alpha.93
  - @geekmidas/rate-limit@10.0.0-alpha.93
  - @geekmidas/schema@10.0.0-alpha.93
  - @geekmidas/services@10.0.0-alpha.93
  - @geekmidas/storage@10.0.0-alpha.93
  - @geekmidas/telescope@10.0.0-alpha.93
  - @geekmidas/testkit@10.0.0-alpha.93

## 10.0.0-alpha.92

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.92
  - @geekmidas/auth@10.0.0-alpha.92
  - @geekmidas/cache@10.0.0-alpha.92
  - @geekmidas/db@10.0.0-alpha.92
  - @geekmidas/emailkit@10.0.0-alpha.92
  - @geekmidas/envkit@10.0.0-alpha.92
  - @geekmidas/errors@10.0.0-alpha.92
  - @geekmidas/events@10.0.0-alpha.92
  - @geekmidas/logger@10.0.0-alpha.92
  - @geekmidas/manifest@10.0.0-alpha.92
  - @geekmidas/rate-limit@10.0.0-alpha.92
  - @geekmidas/schema@10.0.0-alpha.92
  - @geekmidas/services@10.0.0-alpha.92
  - @geekmidas/storage@10.0.0-alpha.92
  - @geekmidas/telescope@10.0.0-alpha.92
  - @geekmidas/testkit@10.0.0-alpha.92

## 10.0.0-alpha.91

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.91
  - @geekmidas/auth@10.0.0-alpha.91
  - @geekmidas/cache@10.0.0-alpha.91
  - @geekmidas/db@10.0.0-alpha.91
  - @geekmidas/emailkit@10.0.0-alpha.91
  - @geekmidas/envkit@10.0.0-alpha.91
  - @geekmidas/errors@10.0.0-alpha.91
  - @geekmidas/events@10.0.0-alpha.91
  - @geekmidas/logger@10.0.0-alpha.91
  - @geekmidas/manifest@10.0.0-alpha.91
  - @geekmidas/rate-limit@10.0.0-alpha.91
  - @geekmidas/schema@10.0.0-alpha.91
  - @geekmidas/services@10.0.0-alpha.91
  - @geekmidas/storage@10.0.0-alpha.91
  - @geekmidas/telescope@10.0.0-alpha.91
  - @geekmidas/testkit@10.0.0-alpha.91

## 10.0.0-alpha.90

### Patch Changes

- Updated dependencies [[`c9f94cc`](https://github.com/geekmidas/toolbox/commit/c9f94cce43ac3e424826cac76917dfa7af1cc83c)]:
  - @geekmidas/testkit@10.0.0-alpha.90
  - @geekmidas/audit@10.0.0-alpha.90
  - @geekmidas/auth@10.0.0-alpha.90
  - @geekmidas/cache@10.0.0-alpha.90
  - @geekmidas/db@10.0.0-alpha.90
  - @geekmidas/emailkit@10.0.0-alpha.90
  - @geekmidas/envkit@10.0.0-alpha.90
  - @geekmidas/errors@10.0.0-alpha.90
  - @geekmidas/events@10.0.0-alpha.90
  - @geekmidas/logger@10.0.0-alpha.90
  - @geekmidas/manifest@10.0.0-alpha.90
  - @geekmidas/rate-limit@10.0.0-alpha.90
  - @geekmidas/schema@10.0.0-alpha.90
  - @geekmidas/services@10.0.0-alpha.90
  - @geekmidas/storage@10.0.0-alpha.90
  - @geekmidas/telescope@10.0.0-alpha.90

## 10.0.0-alpha.89

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.89
  - @geekmidas/auth@10.0.0-alpha.89
  - @geekmidas/cache@10.0.0-alpha.89
  - @geekmidas/db@10.0.0-alpha.89
  - @geekmidas/emailkit@10.0.0-alpha.89
  - @geekmidas/envkit@10.0.0-alpha.89
  - @geekmidas/errors@10.0.0-alpha.89
  - @geekmidas/events@10.0.0-alpha.89
  - @geekmidas/logger@10.0.0-alpha.89
  - @geekmidas/manifest@10.0.0-alpha.89
  - @geekmidas/rate-limit@10.0.0-alpha.89
  - @geekmidas/schema@10.0.0-alpha.89
  - @geekmidas/services@10.0.0-alpha.89
  - @geekmidas/storage@10.0.0-alpha.89
  - @geekmidas/telescope@10.0.0-alpha.89
  - @geekmidas/testkit@10.0.0-alpha.89

## 10.0.0-alpha.88

### Minor Changes

- [#219](https://github.com/geekmidas/toolbox/pull/219) [`06047cc`](https://github.com/geekmidas/toolbox/commit/06047cc82da9076a73e60d706612a2e25eadf08d) Thanks [@geekmidas](https://github.com/geekmidas)! - Stage names are typed from the declared stages

  A stage name written outside `gkm.config.ts` was a bare `string`, so a typo
  was never caught: an `ExternalApi` keyed `prodution` silently fell back to
  `default`, and a seed's `stage === 'prodution'` branch silently never ran.

  `gkm dev`, `gkm build` and `gkm test --prepare` now write `.gkm/stages.d.ts`
  from the loaded workspace:

  ```ts
  declare module "@geekmidas/constructs" {
    interface Stages {
      local: "dev";
      deployed: "staging" | "prod";
    }
  }
  ```

  `@geekmidas/constructs` exports the `Stages` interface and the types read
  from it: `LocalStage`, `DeployedStage`, `TestStage` (`'test'`) and `AnyStage`.
  Without the file, before the first run, each of them is `string`, so nothing
  fails to compile for want of it.

  What they type:
  - `ExternalApi`'s `url` map (`ExternalApiUrl`): keys are the local and
    deployed stages plus `default`.
  - A seed's second argument, `SeedContext` (now exported from
    `@geekmidas/constructs`): `stage` is `AnyStage`.
  - The test manifest's `stage`, `TestStage`.

  TypeScript never matches a dot folder with a wildcard, so the tsconfig names
  the file: `gkm init` adds `.gkm/stages.d.ts` to each API's (and the root's)
  `include`. An existing project adds it by hand. Nothing changes at runtime.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.88
  - @geekmidas/auth@10.0.0-alpha.88
  - @geekmidas/cache@10.0.0-alpha.88
  - @geekmidas/db@10.0.0-alpha.88
  - @geekmidas/emailkit@10.0.0-alpha.88
  - @geekmidas/envkit@10.0.0-alpha.88
  - @geekmidas/errors@10.0.0-alpha.88
  - @geekmidas/events@10.0.0-alpha.88
  - @geekmidas/logger@10.0.0-alpha.88
  - @geekmidas/manifest@10.0.0-alpha.88
  - @geekmidas/rate-limit@10.0.0-alpha.88
  - @geekmidas/schema@10.0.0-alpha.88
  - @geekmidas/services@10.0.0-alpha.88
  - @geekmidas/storage@10.0.0-alpha.88
  - @geekmidas/telescope@10.0.0-alpha.88
  - @geekmidas/testkit@10.0.0-alpha.88

## 10.0.0-alpha.87

### Patch Changes

- 🐛 [#218](https://github.com/geekmidas/toolbox/pull/218) [`8bcea8e`](https://github.com/geekmidas/toolbox/commit/8bcea8eb2a8c6f70210e9b77236f3f72aef50ae8) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: A feature test's session checks keep each browser's address again
  - **In-process requests present a loopback peer.** `featureTest` hands each request to a surface's or auth server's Hono app with no socket, so the auth server, which only believes `x-gkm-client-ip` from an internal caller, dropped it, and every session check in every test counted against one `rateLimit` row. Two checks in one test raced to insert it, and one aborted the test's transaction. Tests running at the same time queued on each other's uncommitted rows until they timed out. `featureTest` and `createMswHandlers` now dispatch with the bindings `@hono/node-server` gives a request from this machine (`incoming.socket.remoteAddress = '127.0.0.1'`), exported as `inProcessBindings()` from `@geekmidas/constructs/testing`. The browser's `x-forwarded-for` still marks its own requests as outside traffic, and the API's session check passes that address on as `x-gkm-client-ip`, intact. A request with no peer outside a test, such as on Lambda or Bun, is still not an internal caller.
  - **A failed statement in a test fails alone.** Outside a transaction, the bound test connection now wraps each statement in a savepoint. A duplicate key from two concurrent requests then fails only that insert, as it would deployed, instead of aborting everything after it in the test. Better Auth's rate limiter depends on this behaviour, so two parallel session checks from one browser in one test now succeed. Code that opens its own transaction behaves as before.
  - **`gkm setup --stage <deployed>`** names the stage it is provisioning (`Provisioning the 'prod' stage (dry run)...`). It no longer says it is setting up the local environment.

- Updated dependencies [[`8bcea8e`](https://github.com/geekmidas/toolbox/commit/8bcea8eb2a8c6f70210e9b77236f3f72aef50ae8)]:
  - @geekmidas/testkit@10.0.0-alpha.87
  - @geekmidas/audit@10.0.0-alpha.87
  - @geekmidas/auth@10.0.0-alpha.87
  - @geekmidas/cache@10.0.0-alpha.87
  - @geekmidas/db@10.0.0-alpha.87
  - @geekmidas/emailkit@10.0.0-alpha.87
  - @geekmidas/envkit@10.0.0-alpha.87
  - @geekmidas/errors@10.0.0-alpha.87
  - @geekmidas/events@10.0.0-alpha.87
  - @geekmidas/logger@10.0.0-alpha.87
  - @geekmidas/manifest@10.0.0-alpha.87
  - @geekmidas/rate-limit@10.0.0-alpha.87
  - @geekmidas/schema@10.0.0-alpha.87
  - @geekmidas/services@10.0.0-alpha.87
  - @geekmidas/storage@10.0.0-alpha.87
  - @geekmidas/telescope@10.0.0-alpha.87

## 10.0.0-alpha.86

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.86
  - @geekmidas/auth@10.0.0-alpha.86
  - @geekmidas/cache@10.0.0-alpha.86
  - @geekmidas/db@10.0.0-alpha.86
  - @geekmidas/emailkit@10.0.0-alpha.86
  - @geekmidas/envkit@10.0.0-alpha.86
  - @geekmidas/errors@10.0.0-alpha.86
  - @geekmidas/events@10.0.0-alpha.86
  - @geekmidas/logger@10.0.0-alpha.86
  - @geekmidas/manifest@10.0.0-alpha.86
  - @geekmidas/rate-limit@10.0.0-alpha.86
  - @geekmidas/schema@10.0.0-alpha.86
  - @geekmidas/services@10.0.0-alpha.86
  - @geekmidas/storage@10.0.0-alpha.86
  - @geekmidas/telescope@10.0.0-alpha.86
  - @geekmidas/testkit@10.0.0-alpha.86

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

### Patch Changes

- Updated dependencies [[`46f3d3d`](https://github.com/geekmidas/toolbox/commit/46f3d3d57682cae53ce315598fb9eeb6c3df8f2a)]:
  - @geekmidas/manifest@10.0.0-alpha.85
  - @geekmidas/audit@10.0.0-alpha.85
  - @geekmidas/auth@10.0.0-alpha.85
  - @geekmidas/cache@10.0.0-alpha.85
  - @geekmidas/db@10.0.0-alpha.85
  - @geekmidas/emailkit@10.0.0-alpha.85
  - @geekmidas/envkit@10.0.0-alpha.85
  - @geekmidas/errors@10.0.0-alpha.85
  - @geekmidas/events@10.0.0-alpha.85
  - @geekmidas/logger@10.0.0-alpha.85
  - @geekmidas/rate-limit@10.0.0-alpha.85
  - @geekmidas/schema@10.0.0-alpha.85
  - @geekmidas/services@10.0.0-alpha.85
  - @geekmidas/storage@10.0.0-alpha.85
  - @geekmidas/telescope@10.0.0-alpha.85
  - @geekmidas/testkit@10.0.0-alpha.85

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

### Patch Changes

- Updated dependencies [[`cbfe22e`](https://github.com/geekmidas/toolbox/commit/cbfe22e6cfa354c649a583ac6cc16ef8c524aeba)]:
  - @geekmidas/manifest@10.0.0-alpha.84
  - @geekmidas/audit@10.0.0-alpha.84
  - @geekmidas/auth@10.0.0-alpha.84
  - @geekmidas/cache@10.0.0-alpha.84
  - @geekmidas/db@10.0.0-alpha.84
  - @geekmidas/emailkit@10.0.0-alpha.84
  - @geekmidas/envkit@10.0.0-alpha.84
  - @geekmidas/errors@10.0.0-alpha.84
  - @geekmidas/events@10.0.0-alpha.84
  - @geekmidas/logger@10.0.0-alpha.84
  - @geekmidas/rate-limit@10.0.0-alpha.84
  - @geekmidas/schema@10.0.0-alpha.84
  - @geekmidas/services@10.0.0-alpha.84
  - @geekmidas/storage@10.0.0-alpha.84
  - @geekmidas/telescope@10.0.0-alpha.84
  - @geekmidas/testkit@10.0.0-alpha.84

## 10.0.0-alpha.83

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.83
  - @geekmidas/auth@10.0.0-alpha.83
  - @geekmidas/cache@10.0.0-alpha.83
  - @geekmidas/db@10.0.0-alpha.83
  - @geekmidas/emailkit@10.0.0-alpha.83
  - @geekmidas/envkit@10.0.0-alpha.83
  - @geekmidas/errors@10.0.0-alpha.83
  - @geekmidas/events@10.0.0-alpha.83
  - @geekmidas/logger@10.0.0-alpha.83
  - @geekmidas/manifest@10.0.0-alpha.83
  - @geekmidas/rate-limit@10.0.0-alpha.83
  - @geekmidas/schema@10.0.0-alpha.83
  - @geekmidas/services@10.0.0-alpha.83
  - @geekmidas/storage@10.0.0-alpha.83
  - @geekmidas/telescope@10.0.0-alpha.83
  - @geekmidas/testkit@10.0.0-alpha.83

## 10.0.0-alpha.82

### Patch Changes

- Updated dependencies [[`7b7732a`](https://github.com/geekmidas/toolbox/commit/7b7732aae2d094f53a0da66527851ec112820cde)]:
  - @geekmidas/telescope@10.0.0-alpha.82
  - @geekmidas/audit@10.0.0-alpha.82
  - @geekmidas/auth@10.0.0-alpha.82
  - @geekmidas/cache@10.0.0-alpha.82
  - @geekmidas/db@10.0.0-alpha.82
  - @geekmidas/emailkit@10.0.0-alpha.82
  - @geekmidas/envkit@10.0.0-alpha.82
  - @geekmidas/errors@10.0.0-alpha.82
  - @geekmidas/events@10.0.0-alpha.82
  - @geekmidas/logger@10.0.0-alpha.82
  - @geekmidas/manifest@10.0.0-alpha.82
  - @geekmidas/rate-limit@10.0.0-alpha.82
  - @geekmidas/schema@10.0.0-alpha.82
  - @geekmidas/services@10.0.0-alpha.82
  - @geekmidas/storage@10.0.0-alpha.82
  - @geekmidas/testkit@10.0.0-alpha.82

## 10.0.0-alpha.81

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.81
  - @geekmidas/auth@10.0.0-alpha.81
  - @geekmidas/cache@10.0.0-alpha.81
  - @geekmidas/db@10.0.0-alpha.81
  - @geekmidas/emailkit@10.0.0-alpha.81
  - @geekmidas/envkit@10.0.0-alpha.81
  - @geekmidas/errors@10.0.0-alpha.81
  - @geekmidas/events@10.0.0-alpha.81
  - @geekmidas/logger@10.0.0-alpha.81
  - @geekmidas/manifest@10.0.0-alpha.81
  - @geekmidas/rate-limit@10.0.0-alpha.81
  - @geekmidas/schema@10.0.0-alpha.81
  - @geekmidas/services@10.0.0-alpha.81
  - @geekmidas/storage@10.0.0-alpha.81
  - @geekmidas/telescope@10.0.0-alpha.81
  - @geekmidas/testkit@10.0.0-alpha.81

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

### Patch Changes

- Updated dependencies [[`f3638fb`](https://github.com/geekmidas/toolbox/commit/f3638fb116f7aeebbbb29c8f06deaa7813cc760e)]:
  - @geekmidas/events@10.0.0-alpha.80
  - @geekmidas/cache@10.0.0-alpha.80
  - @geekmidas/storage@10.0.0-alpha.80
  - @geekmidas/emailkit@10.0.0-alpha.80
  - @geekmidas/audit@10.0.0-alpha.80
  - @geekmidas/auth@10.0.0-alpha.80
  - @geekmidas/db@10.0.0-alpha.80
  - @geekmidas/envkit@10.0.0-alpha.80
  - @geekmidas/errors@10.0.0-alpha.80
  - @geekmidas/logger@10.0.0-alpha.80
  - @geekmidas/manifest@10.0.0-alpha.80
  - @geekmidas/rate-limit@10.0.0-alpha.80
  - @geekmidas/schema@10.0.0-alpha.80
  - @geekmidas/services@10.0.0-alpha.80
  - @geekmidas/telescope@10.0.0-alpha.80
  - @geekmidas/testkit@10.0.0-alpha.80

## 10.0.0-alpha.79

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.79
  - @geekmidas/auth@10.0.0-alpha.79
  - @geekmidas/cache@10.0.0-alpha.79
  - @geekmidas/db@10.0.0-alpha.79
  - @geekmidas/emailkit@10.0.0-alpha.79
  - @geekmidas/envkit@10.0.0-alpha.79
  - @geekmidas/errors@10.0.0-alpha.79
  - @geekmidas/events@10.0.0-alpha.79
  - @geekmidas/logger@10.0.0-alpha.79
  - @geekmidas/manifest@10.0.0-alpha.79
  - @geekmidas/rate-limit@10.0.0-alpha.79
  - @geekmidas/schema@10.0.0-alpha.79
  - @geekmidas/services@10.0.0-alpha.79
  - @geekmidas/storage@10.0.0-alpha.79
  - @geekmidas/telescope@10.0.0-alpha.79
  - @geekmidas/testkit@10.0.0-alpha.79

## 10.0.0-alpha.78

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.78
  - @geekmidas/auth@10.0.0-alpha.78
  - @geekmidas/cache@10.0.0-alpha.78
  - @geekmidas/db@10.0.0-alpha.78
  - @geekmidas/emailkit@10.0.0-alpha.78
  - @geekmidas/envkit@10.0.0-alpha.78
  - @geekmidas/errors@10.0.0-alpha.78
  - @geekmidas/events@10.0.0-alpha.78
  - @geekmidas/logger@10.0.0-alpha.78
  - @geekmidas/manifest@10.0.0-alpha.78
  - @geekmidas/rate-limit@10.0.0-alpha.78
  - @geekmidas/schema@10.0.0-alpha.78
  - @geekmidas/services@10.0.0-alpha.78
  - @geekmidas/storage@10.0.0-alpha.78
  - @geekmidas/telescope@10.0.0-alpha.78
  - @geekmidas/testkit@10.0.0-alpha.78

## 10.0.0-alpha.77

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.77
  - @geekmidas/auth@10.0.0-alpha.77
  - @geekmidas/cache@10.0.0-alpha.77
  - @geekmidas/db@10.0.0-alpha.77
  - @geekmidas/emailkit@10.0.0-alpha.77
  - @geekmidas/envkit@10.0.0-alpha.77
  - @geekmidas/errors@10.0.0-alpha.77
  - @geekmidas/events@10.0.0-alpha.77
  - @geekmidas/logger@10.0.0-alpha.77
  - @geekmidas/manifest@10.0.0-alpha.77
  - @geekmidas/rate-limit@10.0.0-alpha.77
  - @geekmidas/schema@10.0.0-alpha.77
  - @geekmidas/services@10.0.0-alpha.77
  - @geekmidas/storage@10.0.0-alpha.77
  - @geekmidas/telescope@10.0.0-alpha.77
  - @geekmidas/testkit@10.0.0-alpha.77

## 10.0.0-alpha.76

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.76
  - @geekmidas/auth@10.0.0-alpha.76
  - @geekmidas/cache@10.0.0-alpha.76
  - @geekmidas/db@10.0.0-alpha.76
  - @geekmidas/emailkit@10.0.0-alpha.76
  - @geekmidas/envkit@10.0.0-alpha.76
  - @geekmidas/errors@10.0.0-alpha.76
  - @geekmidas/events@10.0.0-alpha.76
  - @geekmidas/logger@10.0.0-alpha.76
  - @geekmidas/manifest@10.0.0-alpha.76
  - @geekmidas/rate-limit@10.0.0-alpha.76
  - @geekmidas/schema@10.0.0-alpha.76
  - @geekmidas/services@10.0.0-alpha.76
  - @geekmidas/storage@10.0.0-alpha.76
  - @geekmidas/telescope@10.0.0-alpha.76
  - @geekmidas/testkit@10.0.0-alpha.76

## 10.0.0-alpha.75

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.75
  - @geekmidas/auth@10.0.0-alpha.75
  - @geekmidas/cache@10.0.0-alpha.75
  - @geekmidas/db@10.0.0-alpha.75
  - @geekmidas/emailkit@10.0.0-alpha.75
  - @geekmidas/envkit@10.0.0-alpha.75
  - @geekmidas/errors@10.0.0-alpha.75
  - @geekmidas/events@10.0.0-alpha.75
  - @geekmidas/logger@10.0.0-alpha.75
  - @geekmidas/manifest@10.0.0-alpha.75
  - @geekmidas/rate-limit@10.0.0-alpha.75
  - @geekmidas/schema@10.0.0-alpha.75
  - @geekmidas/services@10.0.0-alpha.75
  - @geekmidas/storage@10.0.0-alpha.75
  - @geekmidas/telescope@10.0.0-alpha.75
  - @geekmidas/testkit@10.0.0-alpha.75

## 10.0.0-alpha.74

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.74
  - @geekmidas/auth@10.0.0-alpha.74
  - @geekmidas/cache@10.0.0-alpha.74
  - @geekmidas/db@10.0.0-alpha.74
  - @geekmidas/emailkit@10.0.0-alpha.74
  - @geekmidas/envkit@10.0.0-alpha.74
  - @geekmidas/errors@10.0.0-alpha.74
  - @geekmidas/events@10.0.0-alpha.74
  - @geekmidas/logger@10.0.0-alpha.74
  - @geekmidas/manifest@10.0.0-alpha.74
  - @geekmidas/rate-limit@10.0.0-alpha.74
  - @geekmidas/schema@10.0.0-alpha.74
  - @geekmidas/services@10.0.0-alpha.74
  - @geekmidas/storage@10.0.0-alpha.74
  - @geekmidas/telescope@10.0.0-alpha.74
  - @geekmidas/testkit@10.0.0-alpha.74

## 10.0.0-alpha.73

### Patch Changes

- [#196](https://github.com/geekmidas/toolbox/pull/196) [`5db7b84`](https://github.com/geekmidas/toolbox/commit/5db7b84aba6455989163abcd2c203b6dc28b7cb3) Thanks [@geekmidas](https://github.com/geekmidas)! - A Worker is its own deploy unit on a server target

  `gkm build --provider server --production` now writes an entry for each `Worker` that has crons, queue consumers or topic subscribers, in the app whose directory holds that work, and bundles it to `.gkm/server/dist/worker-<worker>.mjs`. It registers the drivers its target needs, starts every cron (through pg-boss), consumer and subscriber the worker owns, and serves only `GET /health` on `PORT`: `200` when every consumer started and every broker connection answers, `503` otherwise. On `SIGTERM` it stops pulling messages and scheduling crons, lets the handlers in flight finish, closes its broker connections and database pools, and exits `0` within `GKM_SHUTDOWN_TIMEOUT_MS` (default 8000), or `1` at the deadline.

  `gkm docker` writes a Dockerfile per worker (`.gkm/docker/Dockerfile.<worker>`), built inside Docker like a backend's, with credentials from the `gkm_credentials` BuildKit secret; the runner is the bundle on `node` with `tini` and a `HEALTHCHECK` on `/health`.

  `gkm compose` runs each worker as a service with no Caddy route and no published port, `restart: unless-stopped`, log rotation, its own `0600` env file holding exactly the keys its constructs read, and `depends_on` the stack's infrastructure; it starts after migrations, the plan lists it, and `verify` waits for its Docker health check. Dokploy deploys each worker as an application with no domain after the backends, checked by Dokploy's status and rolled back like any app. A worker with topic subscribers in a build whose broker is SNS fails with `WorkerSubscribersNeedPush`.

  The generated `queues.ts`, `subscribers.ts` and `crons.ts` no longer install their own `SIGTERM` handlers; they export `stopQueues`, `stopSubscribers` and `stopCrons`, and a status function each, for the entry that runs them. pg-boss connections name themselves to Postgres with `GKM_APP_NAME` when it is set.

- Updated dependencies [[`5db7b84`](https://github.com/geekmidas/toolbox/commit/5db7b84aba6455989163abcd2c203b6dc28b7cb3)]:
  - @geekmidas/events@10.0.0-alpha.73
  - @geekmidas/manifest@10.0.0-alpha.73
  - @geekmidas/audit@10.0.0-alpha.73
  - @geekmidas/auth@10.0.0-alpha.73
  - @geekmidas/cache@10.0.0-alpha.73
  - @geekmidas/db@10.0.0-alpha.73
  - @geekmidas/emailkit@10.0.0-alpha.73
  - @geekmidas/envkit@10.0.0-alpha.73
  - @geekmidas/errors@10.0.0-alpha.73
  - @geekmidas/logger@10.0.0-alpha.73
  - @geekmidas/rate-limit@10.0.0-alpha.73
  - @geekmidas/schema@10.0.0-alpha.73
  - @geekmidas/services@10.0.0-alpha.73
  - @geekmidas/storage@10.0.0-alpha.73
  - @geekmidas/telescope@10.0.0-alpha.73
  - @geekmidas/testkit@10.0.0-alpha.73

## 10.0.0-alpha.72

### Patch Changes

- Updated dependencies [[`b55a94c`](https://github.com/geekmidas/toolbox/commit/b55a94ceb3d07f1e0b336fb34503a1566177e624)]:
  - @geekmidas/events@10.0.0-alpha.72
  - @geekmidas/audit@10.0.0-alpha.72
  - @geekmidas/auth@10.0.0-alpha.72
  - @geekmidas/cache@10.0.0-alpha.72
  - @geekmidas/db@10.0.0-alpha.72
  - @geekmidas/emailkit@10.0.0-alpha.72
  - @geekmidas/envkit@10.0.0-alpha.72
  - @geekmidas/errors@10.0.0-alpha.72
  - @geekmidas/logger@10.0.0-alpha.72
  - @geekmidas/manifest@10.0.0-alpha.72
  - @geekmidas/rate-limit@10.0.0-alpha.72
  - @geekmidas/schema@10.0.0-alpha.72
  - @geekmidas/services@10.0.0-alpha.72
  - @geekmidas/storage@10.0.0-alpha.72
  - @geekmidas/telescope@10.0.0-alpha.72
  - @geekmidas/testkit@10.0.0-alpha.72

## 10.0.0-alpha.71

### Minor Changes

- [#191](https://github.com/geekmidas/toolbox/pull/191) [`5b5cc7b`](https://github.com/geekmidas/toolbox/commit/5b5cc7bf2141558b03418d4338de4f5ac6b4be6c) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `.dependsOn([auth])` outside the auth app now yields an HTTP client, not the server
  - ✨ **`BetterAuth.service` is an `AuthClient`.** A handler's `services.auth` used to be the Better Auth server itself, built in whichever process asked: it read `AUTH_SECRET`, opened the auth tenant and wired the mailer, so an API that only checked sessions crashed wherever it was (rightly) not given the auth app's secret. It is now `{ api: { getSession({ headers }) } }`, which asks `GET <AUTH_URL><basePath>/get-session` with the request's `cookie`, `authorization` and `x-forwarded-for`, and answers Better Auth's `{ user, session }` or `null` (for a `null` body or a 401). A failure answer throws `SessionCheckFailed`; a server it cannot reach throws the new `AuthServerUnreachable`. `getSession` is the one call the client makes — other server `api` calls belong to the auth app.
  - **The server is only `auth.server()`**, which the auth app's generated entry calls, and which now also returns the better-auth instance as `auth`. Which one a process holds follows from how it reaches the construct, not from where it runs.
  - `verify()` — what a surface's `.auth(auth)` calls — is the same request, and also reads a 401 as signed out.
  - better-auth is imported only when the server is built, so a process holding the client never loads it to get one.
  - **The Hono adaptor loads `@geekmidas/audit`, `@geekmidas/rate-limit` and `@geekmidas/db/rls` only for an endpoint that uses them.** They are optional peers, but the adaptor imported them at the top, so an app without them could not bundle a production server (or start `gkm dev`). A missing one now fails the request that needs it with `OptionalPeerMissing`, naming the package.
  - An endpoint's error answer no longer carries the stack outside `gkm dev` (`NODE_ENV=development`), and a 5xx no longer carries the error it wrapped (`details.originalError` — a missing variable's name, a failed query). Both go to the log, which the adaptor now writes under `err`, so a ZodError is serialized with its stack instead of being spread into the line.
  - 🤕 Errors are logged under `err` rather than `error` (database pool, subscriber, Lambda and SNS adaptors), so a pino logger serializes them.

### Patch Changes

- Updated dependencies [[`20264e6`](https://github.com/geekmidas/toolbox/commit/20264e62b0fcd1f9e3c523197cf4bf9828c8ced1)]:
  - @geekmidas/logger@10.0.0-alpha.71
  - @geekmidas/audit@10.0.0-alpha.71
  - @geekmidas/auth@10.0.0-alpha.71
  - @geekmidas/cache@10.0.0-alpha.71
  - @geekmidas/db@10.0.0-alpha.71
  - @geekmidas/emailkit@10.0.0-alpha.71
  - @geekmidas/envkit@10.0.0-alpha.71
  - @geekmidas/errors@10.0.0-alpha.71
  - @geekmidas/events@10.0.0-alpha.71
  - @geekmidas/manifest@10.0.0-alpha.71
  - @geekmidas/rate-limit@10.0.0-alpha.71
  - @geekmidas/schema@10.0.0-alpha.71
  - @geekmidas/services@10.0.0-alpha.71
  - @geekmidas/storage@10.0.0-alpha.71
  - @geekmidas/telescope@10.0.0-alpha.71
  - @geekmidas/testkit@10.0.0-alpha.71

## 10.0.0-alpha.70

### Patch Changes

- [#189](https://github.com/geekmidas/toolbox/pull/189) [`42e6e4e`](https://github.com/geekmidas/toolbox/commit/42e6e4ef52b465df702c927758be58120b9a5976) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm compose` can run a log UI, every target passes `OTEL_*` to its backends, and Docker logs are rotated

  **`OTEL_*` reach the backends.** A production server exports traces and pino
  logs over OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set, but each backend's
  environment held only the keys its constructs declare, so a stage's telemetry
  settings never arrived. Now the standard variables the stage's secrets hold —
  the exporter's endpoint, headers, protocol, timeout and compression (for all
  signals or one), the sampler and its argument, resource attributes and the
  service name — go to every backend on `gkm compose` and on Dokploy, with
  `OTEL_SERVICE_NAME` defaulting to the app's name. They are matched by a
  pattern over the `OTEL_` prefix, not the bare prefix, so an unrelated
  `OTEL_LOG_LEVEL` is not forwarded. Sites get none: their environment ends up
  in a browser bundle.

  **`deploy.compose.logs`** runs OpenObserve (`v1.0.4`, pinned) in a compose
  stack and points every backend's telemetry at it:

  ```ts
  deploy: {
    compose: {
      logs: true;
    }
  }
  // or { port?: number; retentionDays?: number; public?: { allow: string[] } }
  ```

  - Published on `127.0.0.1:5080` only, because Docker opens a port published
    on every interface past ufw. The run ends with the `ssh -N -L` line that
    reaches it, and a `logs.ready` event.
  - `public: { allow: [...] }` serves it at `https://logs.<stage domain>`
    through Caddy instead, to those IPs and CIDRs only (403 otherwise), with no
    host port.
  - Its root password is generated once per deployed stage and kept in the
    stage's secrets as `ZO_ROOT_USER_PASSWORD`; the local stage uses a fixed
    one. Data is kept 30 days (`retentionDays`, at least 3).
  - `verify` checks it is healthy; `--down` keeps its volume.
  - A stage that also sets its own OTLP endpoint fails with
    `LogsEndpointConflict`; a bad config with `LogsAllowEmpty`,
    `LogsAllowEntryInvalid`, `LogsRetentionInvalid` or `LogsPortInvalid`.
  - Dokploy never reads it.

  **Docker's logs are rotated.** Every service a compose stack runs — apps,
  Caddy, Postgres, Mailpit, MinIO, OpenObserve — logs through `json-file` with
  `max-size: 10m` and `max-file: 3`. Docker never rotates that driver by
  default, and a busy container filled a small server's disk.

  **`docker-compose.<stage>.yml`** at the workspace root, where there is one, is
  merged over the generated stack — on every run and on `--down` — for what the
  generated file cannot know, such as a port bound to a tailnet address or
  another `logging` block.

  **Request spans and logs from a bundled server.** A production server is one
  bundled file, where OpenTelemetry's load-time hooks see neither pino nor
  `node:http`, so only DNS, TCP and `fetch` spans arrived. The server now mounts
  telescope's `honoTelemetryMiddleware` ahead of every route: a SERVER span per
  request named `GET /users/:id`, with method, route, status code, `url.path`,
  `url.scheme` and user agent — never the query string or headers — `ERROR` on a
  5xx or a thrown error (the exception recorded; a 4xx is not an error), an
  incoming `traceparent` continued, and the handler run inside it. Logs come from
  `@geekmidas/logger`'s own bridge, in the request's trace. The generated setup
  turns `@opentelemetry/instrumentation-pino` and the http instrumentation's
  incoming spans off, so nothing is sent twice where they can hook. `pg` is
  bundled too, so there are no query spans yet.

  The middleware itself changed to fit: it names the span after the matched
  route once the handler has run (it used the raw path), drops `url.full`, sets
  `ERROR` only on a 5xx, and records the error Hono hands `onError`.
  `setupTelemetry` takes `incomingHttpSpans: false`. An endpoint whose handler
  fails with a 5xx leaves the error on `c.error` for middleware.

- Updated dependencies [[`42e6e4e`](https://github.com/geekmidas/toolbox/commit/42e6e4ef52b465df702c927758be58120b9a5976), [`f3114d7`](https://github.com/geekmidas/toolbox/commit/f3114d70a385d28908167d42e29cd846bb3f4fcc)]:
  - @geekmidas/telescope@10.0.0-alpha.70
  - @geekmidas/logger@10.0.0-alpha.70
  - @geekmidas/audit@10.0.0-alpha.70
  - @geekmidas/auth@10.0.0-alpha.70
  - @geekmidas/cache@10.0.0-alpha.70
  - @geekmidas/db@10.0.0-alpha.70
  - @geekmidas/emailkit@10.0.0-alpha.70
  - @geekmidas/envkit@10.0.0-alpha.70
  - @geekmidas/errors@10.0.0-alpha.70
  - @geekmidas/events@10.0.0-alpha.70
  - @geekmidas/manifest@10.0.0-alpha.70
  - @geekmidas/rate-limit@10.0.0-alpha.70
  - @geekmidas/schema@10.0.0-alpha.70
  - @geekmidas/services@10.0.0-alpha.70
  - @geekmidas/storage@10.0.0-alpha.70
  - @geekmidas/testkit@10.0.0-alpha.70

## 10.0.0-alpha.69

### Minor Changes

- [#188](https://github.com/geekmidas/toolbox/pull/188) [`f209d09`](https://github.com/geekmidas/toolbox/commit/f209d09a763538fdb843833a7519f744647239e4) Thanks [@geekmidas](https://github.com/geekmidas)! - `ExternalApi` and `Credential` expose their credentials schema as `credentialsSchema`, so a tool can check a value, and describe its fields, before it is stored. `decodeCredentials` — how a stored `<ID>_CREDENTIALS` value is read (JSON when it is JSON, the string otherwise, `json:` to keep a JSON string a string) — is exported from `@geekmidas/constructs/credential`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.69
  - @geekmidas/auth@10.0.0-alpha.69
  - @geekmidas/cache@10.0.0-alpha.69
  - @geekmidas/db@10.0.0-alpha.69
  - @geekmidas/emailkit@10.0.0-alpha.69
  - @geekmidas/envkit@10.0.0-alpha.69
  - @geekmidas/errors@10.0.0-alpha.69
  - @geekmidas/events@10.0.0-alpha.69
  - @geekmidas/logger@10.0.0-alpha.69
  - @geekmidas/manifest@10.0.0-alpha.69
  - @geekmidas/rate-limit@10.0.0-alpha.69
  - @geekmidas/schema@10.0.0-alpha.69
  - @geekmidas/services@10.0.0-alpha.69
  - @geekmidas/storage@10.0.0-alpha.69
  - @geekmidas/telescope@10.0.0-alpha.69
  - @geekmidas/testkit@10.0.0-alpha.69

## 10.0.0-alpha.68

### Patch Changes

- Updated dependencies [[`871ba05`](https://github.com/geekmidas/toolbox/commit/871ba057aa0a0f69cf8233366b5f4c311359a7cc), [`871ba05`](https://github.com/geekmidas/toolbox/commit/871ba057aa0a0f69cf8233366b5f4c311359a7cc)]:
  - @geekmidas/logger@10.0.0-alpha.68
  - @geekmidas/storage@10.0.0-alpha.68
  - @geekmidas/audit@10.0.0-alpha.68
  - @geekmidas/auth@10.0.0-alpha.68
  - @geekmidas/cache@10.0.0-alpha.68
  - @geekmidas/db@10.0.0-alpha.68
  - @geekmidas/emailkit@10.0.0-alpha.68
  - @geekmidas/envkit@10.0.0-alpha.68
  - @geekmidas/errors@10.0.0-alpha.68
  - @geekmidas/events@10.0.0-alpha.68
  - @geekmidas/manifest@10.0.0-alpha.68
  - @geekmidas/rate-limit@10.0.0-alpha.68
  - @geekmidas/schema@10.0.0-alpha.68
  - @geekmidas/services@10.0.0-alpha.68
  - @geekmidas/telescope@10.0.0-alpha.68
  - @geekmidas/testkit@10.0.0-alpha.68

## 10.0.0-alpha.67

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.67
  - @geekmidas/auth@10.0.0-alpha.67
  - @geekmidas/cache@10.0.0-alpha.67
  - @geekmidas/db@10.0.0-alpha.67
  - @geekmidas/emailkit@10.0.0-alpha.67
  - @geekmidas/envkit@10.0.0-alpha.67
  - @geekmidas/errors@10.0.0-alpha.67
  - @geekmidas/events@10.0.0-alpha.67
  - @geekmidas/logger@10.0.0-alpha.67
  - @geekmidas/manifest@10.0.0-alpha.67
  - @geekmidas/rate-limit@10.0.0-alpha.67
  - @geekmidas/schema@10.0.0-alpha.67
  - @geekmidas/services@10.0.0-alpha.67
  - @geekmidas/storage@10.0.0-alpha.67
  - @geekmidas/telescope@10.0.0-alpha.67
  - @geekmidas/testkit@10.0.0-alpha.67

## 10.0.0-alpha.66

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.66
  - @geekmidas/auth@10.0.0-alpha.66
  - @geekmidas/cache@10.0.0-alpha.66
  - @geekmidas/db@10.0.0-alpha.66
  - @geekmidas/emailkit@10.0.0-alpha.66
  - @geekmidas/envkit@10.0.0-alpha.66
  - @geekmidas/errors@10.0.0-alpha.66
  - @geekmidas/events@10.0.0-alpha.66
  - @geekmidas/logger@10.0.0-alpha.66
  - @geekmidas/manifest@10.0.0-alpha.66
  - @geekmidas/rate-limit@10.0.0-alpha.66
  - @geekmidas/schema@10.0.0-alpha.66
  - @geekmidas/services@10.0.0-alpha.66
  - @geekmidas/storage@10.0.0-alpha.66
  - @geekmidas/telescope@10.0.0-alpha.66
  - @geekmidas/testkit@10.0.0-alpha.66

## 10.0.0-alpha.65

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.65
  - @geekmidas/auth@10.0.0-alpha.65
  - @geekmidas/cache@10.0.0-alpha.65
  - @geekmidas/db@10.0.0-alpha.65
  - @geekmidas/emailkit@10.0.0-alpha.65
  - @geekmidas/envkit@10.0.0-alpha.65
  - @geekmidas/errors@10.0.0-alpha.65
  - @geekmidas/events@10.0.0-alpha.65
  - @geekmidas/logger@10.0.0-alpha.65
  - @geekmidas/manifest@10.0.0-alpha.65
  - @geekmidas/rate-limit@10.0.0-alpha.65
  - @geekmidas/schema@10.0.0-alpha.65
  - @geekmidas/services@10.0.0-alpha.65
  - @geekmidas/storage@10.0.0-alpha.65
  - @geekmidas/telescope@10.0.0-alpha.65
  - @geekmidas/testkit@10.0.0-alpha.65

## 10.0.0-alpha.64

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.64
  - @geekmidas/auth@10.0.0-alpha.64
  - @geekmidas/cache@10.0.0-alpha.64
  - @geekmidas/db@10.0.0-alpha.64
  - @geekmidas/emailkit@10.0.0-alpha.64
  - @geekmidas/envkit@10.0.0-alpha.64
  - @geekmidas/errors@10.0.0-alpha.64
  - @geekmidas/events@10.0.0-alpha.64
  - @geekmidas/logger@10.0.0-alpha.64
  - @geekmidas/manifest@10.0.0-alpha.64
  - @geekmidas/rate-limit@10.0.0-alpha.64
  - @geekmidas/schema@10.0.0-alpha.64
  - @geekmidas/services@10.0.0-alpha.64
  - @geekmidas/storage@10.0.0-alpha.64
  - @geekmidas/telescope@10.0.0-alpha.64
  - @geekmidas/testkit@10.0.0-alpha.64

## 10.0.0-alpha.63

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.63
  - @geekmidas/auth@10.0.0-alpha.63
  - @geekmidas/cache@10.0.0-alpha.63
  - @geekmidas/db@10.0.0-alpha.63
  - @geekmidas/emailkit@10.0.0-alpha.63
  - @geekmidas/envkit@10.0.0-alpha.63
  - @geekmidas/errors@10.0.0-alpha.63
  - @geekmidas/events@10.0.0-alpha.63
  - @geekmidas/logger@10.0.0-alpha.63
  - @geekmidas/manifest@10.0.0-alpha.63
  - @geekmidas/rate-limit@10.0.0-alpha.63
  - @geekmidas/schema@10.0.0-alpha.63
  - @geekmidas/services@10.0.0-alpha.63
  - @geekmidas/storage@10.0.0-alpha.63
  - @geekmidas/telescope@10.0.0-alpha.63
  - @geekmidas/testkit@10.0.0-alpha.63

## 10.0.0-alpha.62

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.62
  - @geekmidas/auth@10.0.0-alpha.62
  - @geekmidas/cache@10.0.0-alpha.62
  - @geekmidas/db@10.0.0-alpha.62
  - @geekmidas/emailkit@10.0.0-alpha.62
  - @geekmidas/envkit@10.0.0-alpha.62
  - @geekmidas/errors@10.0.0-alpha.62
  - @geekmidas/events@10.0.0-alpha.62
  - @geekmidas/logger@10.0.0-alpha.62
  - @geekmidas/manifest@10.0.0-alpha.62
  - @geekmidas/rate-limit@10.0.0-alpha.62
  - @geekmidas/schema@10.0.0-alpha.62
  - @geekmidas/services@10.0.0-alpha.62
  - @geekmidas/storage@10.0.0-alpha.62
  - @geekmidas/telescope@10.0.0-alpha.62
  - @geekmidas/testkit@10.0.0-alpha.62

## 10.0.0-alpha.61

### Patch Changes

- [#177](https://github.com/geekmidas/toolbox/pull/177) [`7aece20`](https://github.com/geekmidas/toolbox/commit/7aece20749fef144a790a8f3077dc3de2055e0de) Thanks [@geekmidas](https://github.com/geekmidas)! - Production images: an auth server gets a server, a session reaches its endpoint, an HttpError keeps its status, and a site gets its URLs at build time
  - `gkm build --production` for a surface that serves itself — a `BetterAuth` server — now writes and bundles a server that listens on `PORT`, answers `/health` and drains on SIGTERM. It wrote only the dev entry, so its image had no bundle to run.
  - ⚡️ An endpoint built from a factory's `.session()` with no authorizer was handed `undefined` for its session in a production build, and its session under `gkm dev`. The optimized handlers now read the session whenever one is configured (`Endpoint.hasSession`).
  - An `HttpError` thrown by a handler or a session callback answered 500 from a production server; it now answers with its own status, as under `gkm dev`, without the stack.
  - `gkm docker`: a site's public URLs (`VITE_*`, `NEXT_PUBLIC_*`) are build args in `docker-compose.constructs.yml` rather than runtime environment, which a built bundle never reads, and its Dockerfile declares an `ARG` for every one its declaration implies. A site gets no server environment and waits on no infrastructure, and the app services address each other on the compose network rather than through the local edge's hostnames.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.61
  - @geekmidas/auth@10.0.0-alpha.61
  - @geekmidas/cache@10.0.0-alpha.61
  - @geekmidas/db@10.0.0-alpha.61
  - @geekmidas/emailkit@10.0.0-alpha.61
  - @geekmidas/envkit@10.0.0-alpha.61
  - @geekmidas/errors@10.0.0-alpha.61
  - @geekmidas/events@10.0.0-alpha.61
  - @geekmidas/logger@10.0.0-alpha.61
  - @geekmidas/manifest@10.0.0-alpha.61
  - @geekmidas/rate-limit@10.0.0-alpha.61
  - @geekmidas/schema@10.0.0-alpha.61
  - @geekmidas/services@10.0.0-alpha.61
  - @geekmidas/storage@10.0.0-alpha.61
  - @geekmidas/telescope@10.0.0-alpha.61
  - @geekmidas/testkit@10.0.0-alpha.61

## 10.0.0-alpha.60

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.60
  - @geekmidas/auth@10.0.0-alpha.60
  - @geekmidas/cache@10.0.0-alpha.60
  - @geekmidas/db@10.0.0-alpha.60
  - @geekmidas/emailkit@10.0.0-alpha.60
  - @geekmidas/envkit@10.0.0-alpha.60
  - @geekmidas/errors@10.0.0-alpha.60
  - @geekmidas/events@10.0.0-alpha.60
  - @geekmidas/logger@10.0.0-alpha.60
  - @geekmidas/manifest@10.0.0-alpha.60
  - @geekmidas/rate-limit@10.0.0-alpha.60
  - @geekmidas/schema@10.0.0-alpha.60
  - @geekmidas/services@10.0.0-alpha.60
  - @geekmidas/storage@10.0.0-alpha.60
  - @geekmidas/telescope@10.0.0-alpha.60
  - @geekmidas/testkit@10.0.0-alpha.60

## 10.0.0-alpha.59

### Patch Changes

- Updated dependencies [[`57eea44`](https://github.com/geekmidas/toolbox/commit/57eea445c114acbb398d4dfedc86f1c22dab3f10)]:
  - @geekmidas/logger@10.0.0-alpha.59
  - @geekmidas/audit@10.0.0-alpha.59
  - @geekmidas/auth@10.0.0-alpha.59
  - @geekmidas/cache@10.0.0-alpha.59
  - @geekmidas/db@10.0.0-alpha.59
  - @geekmidas/emailkit@10.0.0-alpha.59
  - @geekmidas/envkit@10.0.0-alpha.59
  - @geekmidas/errors@10.0.0-alpha.59
  - @geekmidas/events@10.0.0-alpha.59
  - @geekmidas/manifest@10.0.0-alpha.59
  - @geekmidas/rate-limit@10.0.0-alpha.59
  - @geekmidas/schema@10.0.0-alpha.59
  - @geekmidas/services@10.0.0-alpha.59
  - @geekmidas/storage@10.0.0-alpha.59
  - @geekmidas/telescope@10.0.0-alpha.59
  - @geekmidas/testkit@10.0.0-alpha.59

## 10.0.0-alpha.58

### Patch Changes

- Updated dependencies [[`476aeda`](https://github.com/geekmidas/toolbox/commit/476aedab3128ec29948df93f9776dae4e42d3488)]:
  - @geekmidas/telescope@10.0.0-alpha.58
  - @geekmidas/logger@10.0.0-alpha.58
  - @geekmidas/audit@10.0.0-alpha.58
  - @geekmidas/auth@10.0.0-alpha.58
  - @geekmidas/cache@10.0.0-alpha.58
  - @geekmidas/db@10.0.0-alpha.58
  - @geekmidas/emailkit@10.0.0-alpha.58
  - @geekmidas/envkit@10.0.0-alpha.58
  - @geekmidas/errors@10.0.0-alpha.58
  - @geekmidas/events@10.0.0-alpha.58
  - @geekmidas/manifest@10.0.0-alpha.58
  - @geekmidas/rate-limit@10.0.0-alpha.58
  - @geekmidas/schema@10.0.0-alpha.58
  - @geekmidas/services@10.0.0-alpha.58
  - @geekmidas/storage@10.0.0-alpha.58
  - @geekmidas/testkit@10.0.0-alpha.58

## 10.0.0-alpha.57

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.57
  - @geekmidas/auth@10.0.0-alpha.57
  - @geekmidas/cache@10.0.0-alpha.57
  - @geekmidas/db@10.0.0-alpha.57
  - @geekmidas/emailkit@10.0.0-alpha.57
  - @geekmidas/envkit@10.0.0-alpha.57
  - @geekmidas/errors@10.0.0-alpha.57
  - @geekmidas/events@10.0.0-alpha.57
  - @geekmidas/logger@10.0.0-alpha.57
  - @geekmidas/manifest@10.0.0-alpha.57
  - @geekmidas/rate-limit@10.0.0-alpha.57
  - @geekmidas/schema@10.0.0-alpha.57
  - @geekmidas/services@10.0.0-alpha.57
  - @geekmidas/storage@10.0.0-alpha.57
  - @geekmidas/telescope@10.0.0-alpha.57
  - @geekmidas/testkit@10.0.0-alpha.57

## 10.0.0-alpha.56

### Patch Changes

- Updated dependencies [[`efd9019`](https://github.com/geekmidas/toolbox/commit/efd9019cd2d8ec93dea462675da3ded175e732ee)]:
  - @geekmidas/telescope@10.0.0-alpha.56
  - @geekmidas/db@10.0.0-alpha.56
  - @geekmidas/audit@10.0.0-alpha.56
  - @geekmidas/auth@10.0.0-alpha.56
  - @geekmidas/cache@10.0.0-alpha.56
  - @geekmidas/emailkit@10.0.0-alpha.56
  - @geekmidas/envkit@10.0.0-alpha.56
  - @geekmidas/errors@10.0.0-alpha.56
  - @geekmidas/events@10.0.0-alpha.56
  - @geekmidas/logger@10.0.0-alpha.56
  - @geekmidas/manifest@10.0.0-alpha.56
  - @geekmidas/rate-limit@10.0.0-alpha.56
  - @geekmidas/schema@10.0.0-alpha.56
  - @geekmidas/services@10.0.0-alpha.56
  - @geekmidas/storage@10.0.0-alpha.56
  - @geekmidas/testkit@10.0.0-alpha.56

## 10.0.0-alpha.55

### Minor Changes

- [#142](https://github.com/geekmidas/toolbox/pull/142) [`eedac53`](https://github.com/geekmidas/toolbox/commit/eedac53aeec2d88d46a74ec9f3d4a55e2845b2b2) Thanks [@geekmidas](https://github.com/geekmidas)! - Database connections say who holds them, and queries say what ran them
  - **`application_name` on every connection** — the Lambda function's name, or the surface's id on a server (`GKM_APP_NAME`, set by the generated entry), or the app under `gkm dev`. A fallback: `PGAPPNAME` or `?application_name=` in the URL still win. `pg_stat_activity` can now say which function or app is holding connections.
  - ✨ **Query tags.** A query run inside an endpoint, subscriber, queue or cron ends in a sqlcommenter comment, `/*operation='POST /orders',request_id='…'*/`, visible in `pg_stat_activity` and the server's logs. `pg_stat_statements` ignores it. Off with `new KyselyDatabase(id, { queryTags: false })`.
  - **An idle connection ended by the server no longer crashes the process.** Pools had no `'error'` listener, so `idle_session_timeout` or a failover surfaced as an uncaught exception.
  - ✨ **Production servers close their pools on shutdown.** On `SIGTERM` the server stops taking requests, lets in-flight ones finish, and runs `runShutdownHooks()` (new, from `@geekmidas/constructs`) before exiting, instead of waiting 30s with every connection still open. It exits by `GKM_SHUTDOWN_TIMEOUT_MS` (8s by default, under Docker's 10s stop timeout), with code 1 if it had to cut a request off.
  - `@geekmidas/services`: the request context carries the `operation` it is for; `currentRequestContext()` reads it without throwing outside a request.

### Patch Changes

- Updated dependencies [[`eedac53`](https://github.com/geekmidas/toolbox/commit/eedac53aeec2d88d46a74ec9f3d4a55e2845b2b2)]:
  - @geekmidas/services@10.0.0-alpha.55
  - @geekmidas/audit@10.0.0-alpha.55
  - @geekmidas/auth@10.0.0-alpha.55
  - @geekmidas/cache@10.0.0-alpha.55
  - @geekmidas/db@10.0.0-alpha.55
  - @geekmidas/emailkit@10.0.0-alpha.55
  - @geekmidas/envkit@10.0.0-alpha.55
  - @geekmidas/errors@10.0.0-alpha.55
  - @geekmidas/events@10.0.0-alpha.55
  - @geekmidas/logger@10.0.0-alpha.55
  - @geekmidas/manifest@10.0.0-alpha.55
  - @geekmidas/rate-limit@10.0.0-alpha.55
  - @geekmidas/schema@10.0.0-alpha.55
  - @geekmidas/storage@10.0.0-alpha.55
  - @geekmidas/telescope@10.0.0-alpha.55
  - @geekmidas/testkit@10.0.0-alpha.55

## 10.0.0-alpha.54

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.54
  - @geekmidas/auth@10.0.0-alpha.54
  - @geekmidas/cache@10.0.0-alpha.54
  - @geekmidas/db@10.0.0-alpha.54
  - @geekmidas/emailkit@10.0.0-alpha.54
  - @geekmidas/envkit@10.0.0-alpha.54
  - @geekmidas/errors@10.0.0-alpha.54
  - @geekmidas/events@10.0.0-alpha.54
  - @geekmidas/logger@10.0.0-alpha.54
  - @geekmidas/manifest@10.0.0-alpha.54
  - @geekmidas/rate-limit@10.0.0-alpha.54
  - @geekmidas/schema@10.0.0-alpha.54
  - @geekmidas/services@10.0.0-alpha.54
  - @geekmidas/storage@10.0.0-alpha.54
  - @geekmidas/telescope@10.0.0-alpha.54
  - @geekmidas/testkit@10.0.0-alpha.54

## 10.0.0-alpha.53

### Minor Changes

- [#139](https://github.com/geekmidas/toolbox/pull/139) [`6fb1ce4`](https://github.com/geekmidas/toolbox/commit/6fb1ce4406c4dc8517b65923190af169c2aa70a7) Thanks [@geekmidas](https://github.com/geekmidas)! - SNS topic subscribers start under `gkm dev` without `@middy/core`

  `SnsPushSubscriberAdaptor` handed each pushed notification to `AWSLambdaSubscriber`, which imports `@middy/core`. middy is an optional peer that only Lambda needs, so a project that doesn't deploy to Lambda didn't install it, and every SNS subscriber logged `Failed to set up subscriber` with `ERR_MODULE_NOT_FOUND`. The push adaptor now runs the subscriber directly, with the same parsing, services, database and error handling as the Lambda adaptor. middy stays in the Lambda wrapper only.
  - 💥 **Breaking (alpha):** `SnsPushSubscriberAdaptor` moved from `@geekmidas/constructs/aws` to `@geekmidas/constructs/subscribers`. Every other export of `/aws` loads middy.
  - A subscriber that fails to set up now logs the error's message, which names the missing module.
  - A subscriber whose output fails its `.output()` schema throws `SubscriberOutputInvalid` instead of a bare `Error`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.53
  - @geekmidas/auth@10.0.0-alpha.53
  - @geekmidas/cache@10.0.0-alpha.53
  - @geekmidas/db@10.0.0-alpha.53
  - @geekmidas/emailkit@10.0.0-alpha.53
  - @geekmidas/envkit@10.0.0-alpha.53
  - @geekmidas/errors@10.0.0-alpha.53
  - @geekmidas/events@10.0.0-alpha.53
  - @geekmidas/logger@10.0.0-alpha.53
  - @geekmidas/manifest@10.0.0-alpha.53
  - @geekmidas/rate-limit@10.0.0-alpha.53
  - @geekmidas/schema@10.0.0-alpha.53
  - @geekmidas/services@10.0.0-alpha.53
  - @geekmidas/storage@10.0.0-alpha.53
  - @geekmidas/telescope@10.0.0-alpha.53
  - @geekmidas/testkit@10.0.0-alpha.53

## 10.0.0-alpha.52

### Minor Changes

- [#136](https://github.com/geekmidas/toolbox/pull/136) [`0eb2628`](https://github.com/geekmidas/toolbox/commit/0eb2628f0fc00dc65543f6c6fe64400cd3bbd6b5) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm dev` runs crons and queue consumers it was silently skipping
  - ✨ **Crons under `gkm dev` on the SST target.** Server crons are scheduled through pg-boss. A project that deploys to AWS has no pg-boss locally, so `setupCrons` logged one error and scheduled nothing. Under `gkm dev`, which is one process, crons now run in-process on their schedule, in UTC, via the new `scheduleInProcess` in `@geekmidas/constructs/crons`. Outside `gkm dev` it is still an error, because a timer in each deployed replica would fire every job once per replica.
  - ✨ **Server-target crons never ran their handler.** The generated `run` called `cron.handler()`, which a `Cron` doesn't have, so every firing logged "Cron failed", on pg-boss too. Crons now run through the new `runCron`, with the same steps as the Lambda adaptor: services, the worker's database as `db`, an auditor if declared, parsed output, and published events.
  - 🐛 **The S3 driver for a workspace that installs `@geekmidas/storage` at its root.** The entry registered the S3 driver only when the app's own `package.json` listed storage. In a workspace that lists it once at the root, any service that injected a bucket threw `UnregisteredStorageScheme`. A queue consumer that depended on a bucket logged that once and was never polled, so its messages sat on the queue. The dependency is now found the way Node resolves it: the app's `package.json` or any directory above it.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.52
  - @geekmidas/auth@10.0.0-alpha.52
  - @geekmidas/cache@10.0.0-alpha.52
  - @geekmidas/db@10.0.0-alpha.52
  - @geekmidas/emailkit@10.0.0-alpha.52
  - @geekmidas/envkit@10.0.0-alpha.52
  - @geekmidas/errors@10.0.0-alpha.52
  - @geekmidas/events@10.0.0-alpha.52
  - @geekmidas/logger@10.0.0-alpha.52
  - @geekmidas/manifest@10.0.0-alpha.52
  - @geekmidas/rate-limit@10.0.0-alpha.52
  - @geekmidas/schema@10.0.0-alpha.52
  - @geekmidas/services@10.0.0-alpha.52
  - @geekmidas/storage@10.0.0-alpha.52
  - @geekmidas/telescope@10.0.0-alpha.52
  - @geekmidas/testkit@10.0.0-alpha.52

## 10.0.0-alpha.51

### Minor Changes

- [#133](https://github.com/geekmidas/toolbox/pull/133) [`1aa7b43`](https://github.com/geekmidas/toolbox/commit/1aa7b434e28ef24e4bdf057847b510fa9cfa1fcf) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: `deploy.domains` for every target, a `subdomain` on each surface, and each `RestApi` on its own host
  - ✨ **`deploy.dokploy.domains` is now `deploy.domains`.** A stage's base domain is a fact about the deployment, not about Dokploy, so every target reads it. Move the block up one level: `deploy: { domains: { production: 'myapp.com' }, dokploy: { endpoint, registry } }`. A stage with no domain fails with `NoDomainForStage`, naming the stage and where to add it.
  - ✨ **`subdomain` on `RestApi`, `BetterAuth` and `StaticSite`.** A surface answers on `{subdomain}.{domain}` — `new RestApi('Api', { path: 'apps/api', subdomain: 'v1' })` is `v1.myapp.com` — and on the same label locally, `v1.shop.localhost`. Absent, the id kebab-cased, as before.
  - **Each `RestApi` on its own host.** A deploy handed every surface the first backend's address, so a workspace with two APIs pointed both at one. Each now gets its own app's URL.

### Patch Changes

- Updated dependencies [[`1aa7b43`](https://github.com/geekmidas/toolbox/commit/1aa7b434e28ef24e4bdf057847b510fa9cfa1fcf)]:
  - @geekmidas/manifest@10.0.0-alpha.51
  - @geekmidas/audit@10.0.0-alpha.51
  - @geekmidas/auth@10.0.0-alpha.51
  - @geekmidas/cache@10.0.0-alpha.51
  - @geekmidas/db@10.0.0-alpha.51
  - @geekmidas/emailkit@10.0.0-alpha.51
  - @geekmidas/envkit@10.0.0-alpha.51
  - @geekmidas/errors@10.0.0-alpha.51
  - @geekmidas/events@10.0.0-alpha.51
  - @geekmidas/logger@10.0.0-alpha.51
  - @geekmidas/rate-limit@10.0.0-alpha.51
  - @geekmidas/schema@10.0.0-alpha.51
  - @geekmidas/services@10.0.0-alpha.51
  - @geekmidas/storage@10.0.0-alpha.51
  - @geekmidas/telescope@10.0.0-alpha.51
  - @geekmidas/testkit@10.0.0-alpha.51

## 10.0.0-alpha.50

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.50
  - @geekmidas/auth@10.0.0-alpha.50
  - @geekmidas/cache@10.0.0-alpha.50
  - @geekmidas/db@10.0.0-alpha.50
  - @geekmidas/emailkit@10.0.0-alpha.50
  - @geekmidas/envkit@10.0.0-alpha.50
  - @geekmidas/errors@10.0.0-alpha.50
  - @geekmidas/events@10.0.0-alpha.50
  - @geekmidas/logger@10.0.0-alpha.50
  - @geekmidas/manifest@10.0.0-alpha.50
  - @geekmidas/rate-limit@10.0.0-alpha.50
  - @geekmidas/schema@10.0.0-alpha.50
  - @geekmidas/services@10.0.0-alpha.50
  - @geekmidas/storage@10.0.0-alpha.50
  - @geekmidas/telescope@10.0.0-alpha.50
  - @geekmidas/testkit@10.0.0-alpha.50

## 10.0.0-alpha.49

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.49
  - @geekmidas/auth@10.0.0-alpha.49
  - @geekmidas/cache@10.0.0-alpha.49
  - @geekmidas/db@10.0.0-alpha.49
  - @geekmidas/emailkit@10.0.0-alpha.49
  - @geekmidas/envkit@10.0.0-alpha.49
  - @geekmidas/errors@10.0.0-alpha.49
  - @geekmidas/events@10.0.0-alpha.49
  - @geekmidas/logger@10.0.0-alpha.49
  - @geekmidas/manifest@10.0.0-alpha.49
  - @geekmidas/rate-limit@10.0.0-alpha.49
  - @geekmidas/schema@10.0.0-alpha.49
  - @geekmidas/services@10.0.0-alpha.49
  - @geekmidas/storage@10.0.0-alpha.49
  - @geekmidas/telescope@10.0.0-alpha.49
  - @geekmidas/testkit@10.0.0-alpha.49

## 10.0.0-alpha.48

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.48
  - @geekmidas/auth@10.0.0-alpha.48
  - @geekmidas/cache@10.0.0-alpha.48
  - @geekmidas/db@10.0.0-alpha.48
  - @geekmidas/emailkit@10.0.0-alpha.48
  - @geekmidas/envkit@10.0.0-alpha.48
  - @geekmidas/errors@10.0.0-alpha.48
  - @geekmidas/events@10.0.0-alpha.48
  - @geekmidas/logger@10.0.0-alpha.48
  - @geekmidas/manifest@10.0.0-alpha.48
  - @geekmidas/rate-limit@10.0.0-alpha.48
  - @geekmidas/schema@10.0.0-alpha.48
  - @geekmidas/services@10.0.0-alpha.48
  - @geekmidas/storage@10.0.0-alpha.48
  - @geekmidas/telescope@10.0.0-alpha.48
  - @geekmidas/testkit@10.0.0-alpha.48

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
  - @geekmidas/audit@10.0.0-alpha.47
  - @geekmidas/auth@10.0.0-alpha.47
  - @geekmidas/cache@10.0.0-alpha.47
  - @geekmidas/db@10.0.0-alpha.47
  - @geekmidas/emailkit@10.0.0-alpha.47
  - @geekmidas/errors@10.0.0-alpha.47
  - @geekmidas/events@10.0.0-alpha.47
  - @geekmidas/logger@10.0.0-alpha.47
  - @geekmidas/rate-limit@10.0.0-alpha.47
  - @geekmidas/schema@10.0.0-alpha.47
  - @geekmidas/services@10.0.0-alpha.47
  - @geekmidas/storage@10.0.0-alpha.47
  - @geekmidas/telescope@10.0.0-alpha.47
  - @geekmidas/testkit@10.0.0-alpha.47

## 10.0.0-alpha.46

### Patch Changes

- Updated dependencies [[`31585c5`](https://github.com/geekmidas/toolbox/commit/31585c55f294520ce77483c653c543a835133d6e)]:
  - @geekmidas/manifest@10.0.0-alpha.46
  - @geekmidas/audit@10.0.0-alpha.46
  - @geekmidas/auth@10.0.0-alpha.46
  - @geekmidas/cache@10.0.0-alpha.46
  - @geekmidas/db@10.0.0-alpha.46
  - @geekmidas/emailkit@10.0.0-alpha.46
  - @geekmidas/envkit@10.0.0-alpha.46
  - @geekmidas/errors@10.0.0-alpha.46
  - @geekmidas/events@10.0.0-alpha.46
  - @geekmidas/logger@10.0.0-alpha.46
  - @geekmidas/rate-limit@10.0.0-alpha.46
  - @geekmidas/schema@10.0.0-alpha.46
  - @geekmidas/services@10.0.0-alpha.46
  - @geekmidas/storage@10.0.0-alpha.46
  - @geekmidas/telescope@10.0.0-alpha.46
  - @geekmidas/testkit@10.0.0-alpha.46

## 10.0.0-alpha.45

### Patch Changes

- 🐛 [#121](https://github.com/geekmidas/toolbox/pull/121) [`8dbf325`](https://github.com/geekmidas/toolbox/commit/8dbf325495de962ea5889459b31e2700dc4d6726) Thanks [@geekmidas](https://github.com/geekmidas)! - :bug: Each test's browser connects from its own address, and a session check carries the client's
  - ✨ **`Browser` has an `address`** — a fresh private one by default, or `new Browser({ address })` — sent as `x-forwarded-for` on its requests, the way a proxy in front of the app adds it. Each browser is a different person on a different connection. Without it every test was the same client to Better Auth (`127.0.0.1` in tests), so its rate limit counted every test in one row: concurrent tests queued on each other's uncommitted inserts into `rateLimit` until they ended — sign-ins refused and timeouts, more of them the bigger the suite. A request that sets the header itself keeps its own.
  - **A surface's session check forwards `x-forwarded-for`** with the session headers. Better Auth rate-limits `/get-session` too, by client; without the address every user's session check came from the surface itself — one shared bucket, so enough traffic from anyone turned session checks into 429s (`SessionCheckFailed`).

- Updated dependencies [[`8dbf325`](https://github.com/geekmidas/toolbox/commit/8dbf325495de962ea5889459b31e2700dc4d6726)]:
  - @geekmidas/testkit@10.0.0-alpha.45
  - @geekmidas/audit@10.0.0-alpha.45
  - @geekmidas/auth@10.0.0-alpha.45
  - @geekmidas/cache@10.0.0-alpha.45
  - @geekmidas/db@10.0.0-alpha.45
  - @geekmidas/emailkit@10.0.0-alpha.45
  - @geekmidas/envkit@10.0.0-alpha.45
  - @geekmidas/errors@10.0.0-alpha.45
  - @geekmidas/events@10.0.0-alpha.45
  - @geekmidas/logger@10.0.0-alpha.45
  - @geekmidas/manifest@10.0.0-alpha.45
  - @geekmidas/rate-limit@10.0.0-alpha.45
  - @geekmidas/schema@10.0.0-alpha.45
  - @geekmidas/services@10.0.0-alpha.45
  - @geekmidas/storage@10.0.0-alpha.45
  - @geekmidas/telescope@10.0.0-alpha.45

## 10.0.0-alpha.44

### Minor Changes

- [#120](https://github.com/geekmidas/toolbox/pull/120) [`067b7a9`](https://github.com/geekmidas/toolbox/commit/067b7a9b3ede9e2de4f52b9d4fdf5af008abc269) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `featureTest`: a `services` fixture — assert through the client a handler gets, with the fake behind it hidden (#119)

  `await services.get('shipping')` returns what a handler depending on that construct is handed, resolved the way the test's endpoints resolve it: an external API's client aimed at whatever the test stage resolved (its fake, which the test never sees), a topic or queue as its recorder, a database as the test's transaction. The generated harness types it per service name (`ClientOf<typeof shipping>`); a name the app does not declare is a type error, and `UnknownService` at runtime.

  A test asserts on an external API through the provider's own contract — the fake implements the provider's read endpoints too — so the same assertion holds against the provider's sandbox. Fakes stay hidden: tests no longer import a fake's module to read its state.

  The delivery errors from #115 (`DeliveryFailed`, `MessageRejected`, `DeliveryDidNotSettle`) are now exported from `@geekmidas/constructs/testing`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.44
  - @geekmidas/auth@10.0.0-alpha.44
  - @geekmidas/cache@10.0.0-alpha.44
  - @geekmidas/db@10.0.0-alpha.44
  - @geekmidas/emailkit@10.0.0-alpha.44
  - @geekmidas/envkit@10.0.0-alpha.44
  - @geekmidas/errors@10.0.0-alpha.44
  - @geekmidas/events@10.0.0-alpha.44
  - @geekmidas/logger@10.0.0-alpha.44
  - @geekmidas/manifest@10.0.0-alpha.44
  - @geekmidas/rate-limit@10.0.0-alpha.44
  - @geekmidas/schema@10.0.0-alpha.44
  - @geekmidas/services@10.0.0-alpha.44
  - @geekmidas/storage@10.0.0-alpha.44
  - @geekmidas/telescope@10.0.0-alpha.44
  - @geekmidas/testkit@10.0.0-alpha.44

## 10.0.0-alpha.43

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.43
  - @geekmidas/auth@10.0.0-alpha.43
  - @geekmidas/cache@10.0.0-alpha.43
  - @geekmidas/db@10.0.0-alpha.43
  - @geekmidas/emailkit@10.0.0-alpha.43
  - @geekmidas/envkit@10.0.0-alpha.43
  - @geekmidas/errors@10.0.0-alpha.43
  - @geekmidas/events@10.0.0-alpha.43
  - @geekmidas/logger@10.0.0-alpha.43
  - @geekmidas/manifest@10.0.0-alpha.43
  - @geekmidas/rate-limit@10.0.0-alpha.43
  - @geekmidas/schema@10.0.0-alpha.43
  - @geekmidas/services@10.0.0-alpha.43
  - @geekmidas/storage@10.0.0-alpha.43
  - @geekmidas/telescope@10.0.0-alpha.43
  - @geekmidas/testkit@10.0.0-alpha.43

## 10.0.0-alpha.42

### Minor Changes

- [#116](https://github.com/geekmidas/toolbox/pull/116) [`9917e96`](https://github.com/geekmidas/toolbox/commit/9917e9608582a11170d289f14476c5ed72d18d3b) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: `featureTest` delivers what a test publishes to its consumers, end to end without a broker (#115)

  Once each request a test makes has answered, what it published reaches the consumers that would receive it deployed: a queue's messages its one consumer, a topic's events every subscriber that named them, and only those. Each payload is checked against the consumer's schema first (`MessageRejected`); consumers run in the test's transaction, so they see the endpoint's rows and their writes roll back; what they publish is delivered in turn until nothing is left (`DeliveryDidNotSettle`); and a consumer that throws fails the test (`DeliveryFailed`). `published(...)` still records, and `queue(q).invoke()` / `subscriber(s).invoke()` deliver what they publish too.

  `gkm test` now records each topic subscriber in the test manifest (`subscribers`).

- [#117](https://github.com/geekmidas/toolbox/pull/117) [`9d96389`](https://github.com/geekmidas/toolbox/commit/9d9638977a5b24dd64bb8135d6bcdc1ed182b594) Thanks [@geekmidas](https://github.com/geekmidas)! - `worker.database(db)` is now the default database for everything built from the worker: crons, queues, subscribers and functions receive it as `db`, typed from the construct, and it still names where a server keeps cron schedules. `.database(other)` on a cron, queue or subscriber overrides it — retyping `db` and replacing the manifest edge rather than adding to it. Queues and subscribers gain `.database()`, carry `databaseService`, and contribute the database's env; the Lambda, test and generated server runtimes (`queues.ts`, `subscribers.ts`, SNS push) pass `db` to their handlers.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.42
  - @geekmidas/auth@10.0.0-alpha.42
  - @geekmidas/cache@10.0.0-alpha.42
  - @geekmidas/db@10.0.0-alpha.42
  - @geekmidas/emailkit@10.0.0-alpha.42
  - @geekmidas/envkit@10.0.0-alpha.42
  - @geekmidas/errors@10.0.0-alpha.42
  - @geekmidas/events@10.0.0-alpha.42
  - @geekmidas/logger@10.0.0-alpha.42
  - @geekmidas/manifest@10.0.0-alpha.42
  - @geekmidas/rate-limit@10.0.0-alpha.42
  - @geekmidas/schema@10.0.0-alpha.42
  - @geekmidas/services@10.0.0-alpha.42
  - @geekmidas/storage@10.0.0-alpha.42
  - @geekmidas/telescope@10.0.0-alpha.42
  - @geekmidas/testkit@10.0.0-alpha.42

## 10.0.0-alpha.41

### Patch Changes

- Updated dependencies [[`ec054c3`](https://github.com/geekmidas/toolbox/commit/ec054c3c54f7ca7913c3d0552c961d4d08ac1595)]:
  - @geekmidas/testkit@10.0.0-alpha.41
  - @geekmidas/audit@10.0.0-alpha.41
  - @geekmidas/auth@10.0.0-alpha.41
  - @geekmidas/cache@10.0.0-alpha.41
  - @geekmidas/db@10.0.0-alpha.41
  - @geekmidas/emailkit@10.0.0-alpha.41
  - @geekmidas/envkit@10.0.0-alpha.41
  - @geekmidas/errors@10.0.0-alpha.41
  - @geekmidas/events@10.0.0-alpha.41
  - @geekmidas/logger@10.0.0-alpha.41
  - @geekmidas/manifest@10.0.0-alpha.41
  - @geekmidas/rate-limit@10.0.0-alpha.41
  - @geekmidas/schema@10.0.0-alpha.41
  - @geekmidas/services@10.0.0-alpha.41
  - @geekmidas/storage@10.0.0-alpha.41
  - @geekmidas/telescope@10.0.0-alpha.41

## 10.0.0-alpha.40

### Minor Changes

- [#113](https://github.com/geekmidas/toolbox/pull/113) [`e8d29dd`](https://github.com/geekmidas/toolbox/commit/e8d29dd29084e59b40a3b5bd1a2806c3b9c93f6d) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Topic subscribers on SNS are pushed to over HTTP; each consumer reaches its own topic or queue; topics fan out on pg-boss (#112)
  - ⬆️ **SNS push.** On SNS a topic subscriber is no longer polled. The server mounts `POST /__gkm/subscribers/<name>` and, once listening, subscribes it to the topic with a filter policy of the events the subscriber names, so SNS fans out to each subscriber. Confirmations are handled, signatures verified (skipped only against an emulator), and startup converges: a stuck-pending subscription is replaced and a changed event list updates the filter. The route runs the subscriber through the same adaptor as Lambda. `GKM_SUBSCRIBER_PUSH_URL` is where SNS pushes; locally it defaults to `host.docker.internal`.
  - **`@geekmidas/events/sns`**: `verifySnsMessage`, `confirmSnsSubscription`, `subscribeHttpEndpoint`, `toSnsEvent`. **`@geekmidas/constructs/aws`**: `SnsPushSubscriberAdaptor`.
  - 🔥 **Each consumer reaches what it consumes**, through that topic's or queue's own `<ID>_PUBLISHER_CONNECTION_STRING`. `EVENT_SUBSCRIBER_CONNECTION_STRING` is deleted: it was built from the first queue or topic in the plan, so every other consumer polled the wrong place. Crons schedule through `EVENT_PUBLISHER_CONNECTION_STRING`.
  - **pg-boss fans out.** A topic's message is published as `<topic>/<type>` and each subscriber drains a queue of its own, so every subscriber sees every message; replicas of one subscriber share it. Subscribers used to compete for one queue per event type, and two topics with an event of the same name shared it. `Publisher.fromConnectionString(url, { topic })`, `Subscriber.fromConnection(connection, { topic, subscription })`.
  - **Local SNS works.** On an AWS target `gkm dev` creates each topic and queue on the floci emulator and composes their addresses, instead of throwing `UnprovisionedEventsBackend`. The emulator's healthcheck no longer calls `curl`, which the image does not ship.
  - **`gkm dev --no-subscribers`** runs no topic subscribers. Fan-out is the default.
  - A queue consumer that fails now leaves its message for a retry instead of acknowledging it.

### Patch Changes

- Updated dependencies [[`e8d29dd`](https://github.com/geekmidas/toolbox/commit/e8d29dd29084e59b40a3b5bd1a2806c3b9c93f6d)]:
  - @geekmidas/events@10.0.0-alpha.40
  - @geekmidas/audit@10.0.0-alpha.40
  - @geekmidas/auth@10.0.0-alpha.40
  - @geekmidas/cache@10.0.0-alpha.40
  - @geekmidas/db@10.0.0-alpha.40
  - @geekmidas/emailkit@10.0.0-alpha.40
  - @geekmidas/envkit@10.0.0-alpha.40
  - @geekmidas/errors@10.0.0-alpha.40
  - @geekmidas/logger@10.0.0-alpha.40
  - @geekmidas/manifest@10.0.0-alpha.40
  - @geekmidas/rate-limit@10.0.0-alpha.40
  - @geekmidas/schema@10.0.0-alpha.40
  - @geekmidas/services@10.0.0-alpha.40
  - @geekmidas/storage@10.0.0-alpha.40
  - @geekmidas/telescope@10.0.0-alpha.40
  - @geekmidas/testkit@10.0.0-alpha.40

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

- Updated dependencies [[`9bfd949`](https://github.com/geekmidas/toolbox/commit/9bfd94997337b1990a5413d3127717cbf560be91), [`087444c`](https://github.com/geekmidas/toolbox/commit/087444c16591656ab7d85b7713939982231cb1f2)]:
  - @geekmidas/testkit@10.0.0-alpha.39
  - @geekmidas/manifest@10.0.0-alpha.39
  - @geekmidas/audit@10.0.0-alpha.39
  - @geekmidas/auth@10.0.0-alpha.39
  - @geekmidas/cache@10.0.0-alpha.39
  - @geekmidas/db@10.0.0-alpha.39
  - @geekmidas/emailkit@10.0.0-alpha.39
  - @geekmidas/envkit@10.0.0-alpha.39
  - @geekmidas/errors@10.0.0-alpha.39
  - @geekmidas/events@10.0.0-alpha.39
  - @geekmidas/logger@10.0.0-alpha.39
  - @geekmidas/rate-limit@10.0.0-alpha.39
  - @geekmidas/schema@10.0.0-alpha.39
  - @geekmidas/services@10.0.0-alpha.39
  - @geekmidas/storage@10.0.0-alpha.39
  - @geekmidas/telescope@10.0.0-alpha.39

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
  - @geekmidas/testkit@10.0.0-alpha.38
  - @geekmidas/audit@10.0.0-alpha.38
  - @geekmidas/auth@10.0.0-alpha.38
  - @geekmidas/cache@10.0.0-alpha.38
  - @geekmidas/db@10.0.0-alpha.38
  - @geekmidas/emailkit@10.0.0-alpha.38
  - @geekmidas/errors@10.0.0-alpha.38
  - @geekmidas/events@10.0.0-alpha.38
  - @geekmidas/logger@10.0.0-alpha.38
  - @geekmidas/rate-limit@10.0.0-alpha.38
  - @geekmidas/schema@10.0.0-alpha.38
  - @geekmidas/services@10.0.0-alpha.38
  - @geekmidas/storage@10.0.0-alpha.38
  - @geekmidas/telescope@10.0.0-alpha.38

## 10.0.0-alpha.37

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.37
  - @geekmidas/auth@10.0.0-alpha.37
  - @geekmidas/cache@10.0.0-alpha.37
  - @geekmidas/db@10.0.0-alpha.37
  - @geekmidas/emailkit@10.0.0-alpha.37
  - @geekmidas/envkit@10.0.0-alpha.37
  - @geekmidas/errors@10.0.0-alpha.37
  - @geekmidas/events@10.0.0-alpha.37
  - @geekmidas/logger@10.0.0-alpha.37
  - @geekmidas/manifest@10.0.0-alpha.37
  - @geekmidas/rate-limit@10.0.0-alpha.37
  - @geekmidas/schema@10.0.0-alpha.37
  - @geekmidas/services@10.0.0-alpha.37
  - @geekmidas/storage@10.0.0-alpha.37
  - @geekmidas/telescope@10.0.0-alpha.37
  - @geekmidas/testkit@10.0.0-alpha.37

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

- Updated dependencies [[`95cef66`](https://github.com/geekmidas/toolbox/commit/95cef66e07893be917b5d560a06618c60504b94e)]:
  - @geekmidas/manifest@10.0.0-alpha.36
  - @geekmidas/audit@10.0.0-alpha.36
  - @geekmidas/auth@10.0.0-alpha.36
  - @geekmidas/cache@10.0.0-alpha.36
  - @geekmidas/db@10.0.0-alpha.36
  - @geekmidas/emailkit@10.0.0-alpha.36
  - @geekmidas/envkit@10.0.0-alpha.36
  - @geekmidas/errors@10.0.0-alpha.36
  - @geekmidas/events@10.0.0-alpha.36
  - @geekmidas/logger@10.0.0-alpha.36
  - @geekmidas/rate-limit@10.0.0-alpha.36
  - @geekmidas/schema@10.0.0-alpha.36
  - @geekmidas/services@10.0.0-alpha.36
  - @geekmidas/storage@10.0.0-alpha.36
  - @geekmidas/telescope@10.0.0-alpha.36
  - @geekmidas/testkit@10.0.0-alpha.36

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
  - @geekmidas/audit@10.0.0-alpha.35
  - @geekmidas/auth@10.0.0-alpha.35
  - @geekmidas/cache@10.0.0-alpha.35
  - @geekmidas/db@10.0.0-alpha.35
  - @geekmidas/emailkit@10.0.0-alpha.35
  - @geekmidas/envkit@10.0.0-alpha.35
  - @geekmidas/errors@10.0.0-alpha.35
  - @geekmidas/events@10.0.0-alpha.35
  - @geekmidas/logger@10.0.0-alpha.35
  - @geekmidas/rate-limit@10.0.0-alpha.35
  - @geekmidas/schema@10.0.0-alpha.35
  - @geekmidas/services@10.0.0-alpha.35
  - @geekmidas/storage@10.0.0-alpha.35
  - @geekmidas/telescope@10.0.0-alpha.35
  - @geekmidas/testkit@10.0.0-alpha.35

## 10.0.0-alpha.34

### Patch Changes

- Updated dependencies [[`1e71b33`](https://github.com/geekmidas/toolbox/commit/1e71b33cf55a6eff0f458b3b8e80ab98d1058acc)]:
  - @geekmidas/db@10.0.0-alpha.34
  - @geekmidas/audit@10.0.0-alpha.34
  - @geekmidas/auth@10.0.0-alpha.34
  - @geekmidas/cache@10.0.0-alpha.34
  - @geekmidas/emailkit@10.0.0-alpha.34
  - @geekmidas/envkit@10.0.0-alpha.34
  - @geekmidas/errors@10.0.0-alpha.34
  - @geekmidas/events@10.0.0-alpha.34
  - @geekmidas/logger@10.0.0-alpha.34
  - @geekmidas/manifest@10.0.0-alpha.34
  - @geekmidas/rate-limit@10.0.0-alpha.34
  - @geekmidas/schema@10.0.0-alpha.34
  - @geekmidas/services@10.0.0-alpha.34
  - @geekmidas/storage@10.0.0-alpha.34
  - @geekmidas/telescope@10.0.0-alpha.34
  - @geekmidas/testkit@10.0.0-alpha.34

## 10.0.0-alpha.33

### Patch Changes

- [#97](https://github.com/geekmidas/toolbox/pull/97) [`e7178a8`](https://github.com/geekmidas/toolbox/commit/e7178a8d804b7f9ffbffd2df3f6974d8f65feeb5) Thanks [@geekmidas](https://github.com/geekmidas)! - Feature tests: `db.get`, `factories.get` and `browser.signIn`

  A feature test is handed the app's own databases by name, a factory for each,
  and a way to sign in, with nothing to import:

  ```ts
  it("lets a member join a tournament", async ({ browser, db, factories }) => {
    const factory = await factories.get("database");
    const tournament = await factory.insert("tournaments", {});

    const { user } = await browser.signIn("ada@example.com");
    await browser.api.post("/tournaments/{id}/join", {
      params: { id: tournament.id },
    });

    const app = await db.get("database");
    const members = await app
      .selectFrom("tournamentMembers")
      .selectAll()
      .execute();
    expect(members).toMatchObject([{ userId: user.id }]);
  });
  ```

  - **`db.get(name)`:** a database's transaction for this test, by service name
    and typed by its schema. It opens on first use by whatever reaches it first
    (the test, a factory or an endpoint), and they all share it.
  - **The app's own databases only:** a schema tenant an auth server owns is
    reached through that server, as the app reaches it, and a reader is the same
    database through a read-only role. Neither is handed to a test.
    `db.get('authDb')` throws `UnknownDatabase` and doesn't compile.
  - **`factories.get(name)`:** one per database, from
    `test/factories/<construct>.ts` at the project root (`database.ts` for
    `Database`), exporting `createFactory(db)`. It's built once on that
    database's transaction for the test, so endpoints see the rows and they're
    rolled back with everything else.
    - A file named after no database of the app's, the auth tenant included,
      throws `UnknownFactoryFile`.
    - A file without `createFactory` throws `FactoryHasNoCreate`.
    - ✅ `test: { factories: '…' }` in `gkm.config.ts` moves the folder.
  - **`browser.signIn(email)`:** generated when one auth server has the
    magic-link plugin and the app sends mail. It requests the link, reads it
    from the inbox (cleared first, so it's this request's), follows it, and
    returns the session the auth server reports. `SignInFailed` says which step
    failed.
  - **`gkm init`** scaffolds `test/factories/database.ts` at the project root, in
    both layouts.

  **Breaking:** `db` used to be one transaction, inferred from whichever database
  the endpoints named first, and opened before every test. Nothing is inferred
  now, and nothing opens before it's used. `featureTest({ database })` is gone.

  **Moving an existing project:**
  - move the factory to `test/factories/database.ts` at the root, keeping its
    `createFactory(db)` export;
  - replace `createFactory(db)` with `await factories.get('database')`;
  - replace `db.selectFrom(…)` with `(await db.get('database')).selectFrom(…)`;
  - replace a hand-written magic-link helper with `browser.signIn(email)`;
  - replace `FeatureContext<Browser, unknown>` with `FeatureContext<Browser>`.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.33
  - @geekmidas/auth@10.0.0-alpha.33
  - @geekmidas/cache@10.0.0-alpha.33
  - @geekmidas/db@10.0.0-alpha.33
  - @geekmidas/emailkit@10.0.0-alpha.33
  - @geekmidas/envkit@10.0.0-alpha.33
  - @geekmidas/errors@10.0.0-alpha.33
  - @geekmidas/events@10.0.0-alpha.33
  - @geekmidas/logger@10.0.0-alpha.33
  - @geekmidas/manifest@10.0.0-alpha.33
  - @geekmidas/rate-limit@10.0.0-alpha.33
  - @geekmidas/schema@10.0.0-alpha.33
  - @geekmidas/services@10.0.0-alpha.33
  - @geekmidas/storage@10.0.0-alpha.33
  - @geekmidas/telescope@10.0.0-alpha.33
  - @geekmidas/testkit@10.0.0-alpha.33

## 10.0.0-alpha.32

### Patch Changes

- Updated dependencies [[`9b647d0`](https://github.com/geekmidas/toolbox/commit/9b647d09e28ba095178d33613ee4a9e91b8eb47d)]:
  - @geekmidas/manifest@10.0.0-alpha.32
  - @geekmidas/audit@10.0.0-alpha.32
  - @geekmidas/auth@10.0.0-alpha.32
  - @geekmidas/cache@10.0.0-alpha.32
  - @geekmidas/db@10.0.0-alpha.32
  - @geekmidas/emailkit@10.0.0-alpha.32
  - @geekmidas/envkit@10.0.0-alpha.32
  - @geekmidas/errors@10.0.0-alpha.32
  - @geekmidas/events@10.0.0-alpha.32
  - @geekmidas/logger@10.0.0-alpha.32
  - @geekmidas/rate-limit@10.0.0-alpha.32
  - @geekmidas/schema@10.0.0-alpha.32
  - @geekmidas/services@10.0.0-alpha.32
  - @geekmidas/storage@10.0.0-alpha.32
  - @geekmidas/telescope@10.0.0-alpha.32
  - @geekmidas/testkit@10.0.0-alpha.32

## 10.0.0-alpha.31

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.31
  - @geekmidas/auth@10.0.0-alpha.31
  - @geekmidas/cache@10.0.0-alpha.31
  - @geekmidas/db@10.0.0-alpha.31
  - @geekmidas/emailkit@10.0.0-alpha.31
  - @geekmidas/envkit@10.0.0-alpha.31
  - @geekmidas/errors@10.0.0-alpha.31
  - @geekmidas/events@10.0.0-alpha.31
  - @geekmidas/logger@10.0.0-alpha.31
  - @geekmidas/manifest@10.0.0-alpha.31
  - @geekmidas/rate-limit@10.0.0-alpha.31
  - @geekmidas/schema@10.0.0-alpha.31
  - @geekmidas/services@10.0.0-alpha.31
  - @geekmidas/storage@10.0.0-alpha.31
  - @geekmidas/telescope@10.0.0-alpha.31
  - @geekmidas/testkit@10.0.0-alpha.31

## 10.0.0-alpha.30

### Patch Changes

- [#93](https://github.com/geekmidas/toolbox/pull/93) [`58eba5c`](https://github.com/geekmidas/toolbox/commit/58eba5cd5bc0e76565668bd9a48d836dd622ef98) Thanks [@geekmidas](https://github.com/geekmidas)! - `BetterAuth#pendingMigration()` replaces `migrations()`

  Better Auth's schema is now committed SQL in its tenant's migrations folder,
  written by `gkm migration auth`, instead of being diffed and applied at
  runtime. `pendingMigration(options)` returns what the tenant is missing — as
  `create table if not exists`/`create index if not exists`/`add column if not
exists`, so the first migration also applies to a database Better Auth set up
  at runtime — or `undefined` when it matches. `databaseId` names the tenant.

  A feature test's harness also trusts the local edge's CA in each worker, so a
  suite started by plain `vitest` reaches `https://` addresses as one started by
  `gkm test` does.

- Updated dependencies [[`58eba5c`](https://github.com/geekmidas/toolbox/commit/58eba5cd5bc0e76565668bd9a48d836dd622ef98)]:
  - @geekmidas/manifest@10.0.0-alpha.30
  - @geekmidas/audit@10.0.0-alpha.30
  - @geekmidas/auth@10.0.0-alpha.30
  - @geekmidas/cache@10.0.0-alpha.30
  - @geekmidas/db@10.0.0-alpha.30
  - @geekmidas/emailkit@10.0.0-alpha.30
  - @geekmidas/envkit@10.0.0-alpha.30
  - @geekmidas/errors@10.0.0-alpha.30
  - @geekmidas/events@10.0.0-alpha.30
  - @geekmidas/logger@10.0.0-alpha.30
  - @geekmidas/rate-limit@10.0.0-alpha.30
  - @geekmidas/schema@10.0.0-alpha.30
  - @geekmidas/services@10.0.0-alpha.30
  - @geekmidas/storage@10.0.0-alpha.30
  - @geekmidas/telescope@10.0.0-alpha.30
  - @geekmidas/testkit@10.0.0-alpha.30

## 10.0.0-alpha.29

### Patch Changes

- [#92](https://github.com/geekmidas/toolbox/pull/92) [`cf82cef`](https://github.com/geekmidas/toolbox/commit/cf82cefb1aa19cc551c61e58a5c4d8ed608c85b3) Thanks [@geekmidas](https://github.com/geekmidas)! - A publisher derived from a topic or queue is an edge to it

  `.publisher(users.publisher)` took a plain service, so the endpoint, cron or
  function it was given to recorded no edge to the `users` topic — unlike
  `.database()` or `.dependsOn()`. The app's environment is composed from its
  edges, so kitchen-sink's API container was generated without
  `USERS_PUBLISHER_CONNECTION_STRING` while its handlers publish to `users`.

  `Topic#publisher` and `Queue#publisher` are marked with the construct they
  stand for (`derivedFrom`), and every publishing builder's `.publisher()`
  records that id (`edgesWith`), the way `.database()` does. A subscriber's
  `.publisher()` is a binding, not a dependency, and records nothing.

- [#92](https://github.com/geekmidas/toolbox/pull/92) [`a8632d3`](https://github.com/geekmidas/toolbox/commit/a8632d33f5e3acd8e84a5714602da5e6b85c9094) Thanks [@geekmidas](https://github.com/geekmidas)! - A feature test's database client is built with the construct's own Kysely config

  `featureTest` handed endpoints, and the test's `db`, a Kysely it built itself —
  with a dialect and nothing else. A database declared with
  `plugins: [new CamelCasePlugin()]` ran without it under test, so a test wrote
  `createdAt` to a `created_at` column and failed on code production ran fine
  (or passed on code it would not).

  `KyselyDatabase` exposes `clientConfig` — the Kysely options it was declared
  with, less `schema`/`roles`/`version` — and `connect()` builds from it.
  `openBoundTransaction(url, config)` and `TransactionRegistry.get(key, url,
config)` take it, and `featureTest` passes it for every test transaction.

- Updated dependencies [[`a8632d3`](https://github.com/geekmidas/toolbox/commit/a8632d33f5e3acd8e84a5714602da5e6b85c9094)]:
  - @geekmidas/testkit@10.0.0-alpha.29
  - @geekmidas/audit@10.0.0-alpha.29
  - @geekmidas/auth@10.0.0-alpha.29
  - @geekmidas/cache@10.0.0-alpha.29
  - @geekmidas/db@10.0.0-alpha.29
  - @geekmidas/emailkit@10.0.0-alpha.29
  - @geekmidas/envkit@10.0.0-alpha.29
  - @geekmidas/errors@10.0.0-alpha.29
  - @geekmidas/events@10.0.0-alpha.29
  - @geekmidas/logger@10.0.0-alpha.29
  - @geekmidas/manifest@10.0.0-alpha.29
  - @geekmidas/rate-limit@10.0.0-alpha.29
  - @geekmidas/schema@10.0.0-alpha.29
  - @geekmidas/services@10.0.0-alpha.29
  - @geekmidas/storage@10.0.0-alpha.29
  - @geekmidas/telescope@10.0.0-alpha.29

## 10.0.0-alpha.28

### Patch Changes

- [#91](https://github.com/geekmidas/toolbox/pull/91) [`376b2ce`](https://github.com/geekmidas/toolbox/commit/376b2ce470ee919e2f30a0eebd9ba229d37112af) Thanks [@geekmidas](https://github.com/geekmidas)! - An app's compose environment is its edges, not the whole workspace

  `docker-compose.constructs.yml` gave every app every key the workspace
  resolved — a web app got the database's owner URL and the auth server's
  signing secret, the API got the auth server's database. Each app's service now
  holds what its own declaration provides and requires, and what each construct
  it has an edge to provides: a site also gets the public variants its bundle
  inlines, and the generated API server the edges of the workers whose crons it
  runs.

  Found with it, in `@geekmidas/constructs`:
  - `api.database(db)` (and a function's or cron's `.database(db)`) wired the
    database's service but never recorded the edge, so nothing composed from the
    edges — a container's environment, a deploy's grants — knew the endpoint
    reached a database. It is recorded like any `.dependsOn()`.
  - `BetterAuth` had no way to declare what its `options` use — the mailer a
    magic link goes through, usually — so that edge was invisible, and `options`
    imported and registered the construct by hand. Its config takes
    `dependsOn: [...]` now: each construct is an edge on the server's handler,
    and `options` receives a client for each in `services`, typed as an
    endpoint's are — `options: async ({ services }) => …services.mail…`.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.28
  - @geekmidas/auth@10.0.0-alpha.28
  - @geekmidas/cache@10.0.0-alpha.28
  - @geekmidas/db@10.0.0-alpha.28
  - @geekmidas/emailkit@10.0.0-alpha.28
  - @geekmidas/envkit@10.0.0-alpha.28
  - @geekmidas/errors@10.0.0-alpha.28
  - @geekmidas/events@10.0.0-alpha.28
  - @geekmidas/logger@10.0.0-alpha.28
  - @geekmidas/manifest@10.0.0-alpha.28
  - @geekmidas/rate-limit@10.0.0-alpha.28
  - @geekmidas/schema@10.0.0-alpha.28
  - @geekmidas/services@10.0.0-alpha.28
  - @geekmidas/storage@10.0.0-alpha.28
  - @geekmidas/telescope@10.0.0-alpha.28
  - @geekmidas/testkit@10.0.0-alpha.28

## 10.0.0-alpha.27

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.27
  - @geekmidas/auth@10.0.0-alpha.27
  - @geekmidas/cache@10.0.0-alpha.27
  - @geekmidas/db@10.0.0-alpha.27
  - @geekmidas/emailkit@10.0.0-alpha.27
  - @geekmidas/envkit@10.0.0-alpha.27
  - @geekmidas/errors@10.0.0-alpha.27
  - @geekmidas/events@10.0.0-alpha.27
  - @geekmidas/logger@10.0.0-alpha.27
  - @geekmidas/manifest@10.0.0-alpha.27
  - @geekmidas/rate-limit@10.0.0-alpha.27
  - @geekmidas/schema@10.0.0-alpha.27
  - @geekmidas/services@10.0.0-alpha.27
  - @geekmidas/storage@10.0.0-alpha.27
  - @geekmidas/telescope@10.0.0-alpha.27
  - @geekmidas/testkit@10.0.0-alpha.27

## 10.0.0-alpha.26

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.26
  - @geekmidas/auth@10.0.0-alpha.26
  - @geekmidas/cache@10.0.0-alpha.26
  - @geekmidas/db@10.0.0-alpha.26
  - @geekmidas/emailkit@10.0.0-alpha.26
  - @geekmidas/envkit@10.0.0-alpha.26
  - @geekmidas/errors@10.0.0-alpha.26
  - @geekmidas/events@10.0.0-alpha.26
  - @geekmidas/logger@10.0.0-alpha.26
  - @geekmidas/manifest@10.0.0-alpha.26
  - @geekmidas/rate-limit@10.0.0-alpha.26
  - @geekmidas/schema@10.0.0-alpha.26
  - @geekmidas/services@10.0.0-alpha.26
  - @geekmidas/storage@10.0.0-alpha.26
  - @geekmidas/telescope@10.0.0-alpha.26
  - @geekmidas/testkit@10.0.0-alpha.26

## 10.0.0-alpha.25

### Patch Changes

- [#86](https://github.com/geekmidas/toolbox/pull/86) [`6b4e1b9`](https://github.com/geekmidas/toolbox/commit/6b4e1b9190eef542099952d80e9b9001a8939621) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm dev` runs the build's own pipeline, and starts an auth server

  `gkm dev` had its own copy of the steps from constructs to a server entry, and
  each time `gkm build` learned something about constructs, dev did not. An auth
  app (`BetterAuth`, whose routes are a wildcard no glob finds) crashed on start
  with `Cannot find module '.gkm/server/app.js'`. Dev now calls the same
  `buildApp` the build does, so the two generate the same entry.

  Whether a surface serves itself is now asked of the construct (it has a
  `server()`), not inferred from a glob that found nothing.

  Also fixed on the way, each found by running `gkm dev` against a real app:
  - The generated `subscribers.ts` and `queues.ts` imported `@geekmidas/events`
    even when the app declared no Topic or Queue, so any app without that package
    installed crashed in dev.
  - Restarting or stopping the dev server ran `kill -9` on every process with a
    socket on its port — the browser, the web app's server — not only the one
    listening on it.
  - `gkm dev` at a workspace root ran turbo with no filter, so turbo also ran the
    root package's own `dev` — `gkm dev` again — and every app started twice,
    fighting over its port. Dev now names each app's package, as `gkm build` does.
  - Every app in a workspace asked for port 3000, because the CLI turned a
    missing `--port` into 3000 before the workspace's port was consulted.
  - A `Worker`'s crons never scheduled on a server. They are now scheduled
    through the events broker — the app's one pg-boss, as the broker's role, in
    its schema — rather than a second pg-boss on the worker's database as the
    runtime role, which could neither create a schema nor use the broker's.
    Reconcile resolves the broker's connection strings for a declared worker on
    pg-boss even when no queue or topic is declared.
  - From an app with its own tsconfig — a Vite or Next frontend — every `gkm`
    command failed to load another app's constructs through the root tsconfig's
    path aliases. The hook that resolves them was installed with
    `module.register()`, and tsx 4.23's in-thread resolver threw before it was
    asked; it is now installed with `module.registerHooks()` when Node has it.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.25
  - @geekmidas/auth@10.0.0-alpha.25
  - @geekmidas/cache@10.0.0-alpha.25
  - @geekmidas/db@10.0.0-alpha.25
  - @geekmidas/emailkit@10.0.0-alpha.25
  - @geekmidas/envkit@10.0.0-alpha.25
  - @geekmidas/errors@10.0.0-alpha.25
  - @geekmidas/events@10.0.0-alpha.25
  - @geekmidas/logger@10.0.0-alpha.25
  - @geekmidas/manifest@10.0.0-alpha.25
  - @geekmidas/rate-limit@10.0.0-alpha.25
  - @geekmidas/schema@10.0.0-alpha.25
  - @geekmidas/services@10.0.0-alpha.25
  - @geekmidas/storage@10.0.0-alpha.25
  - @geekmidas/telescope@10.0.0-alpha.25
  - @geekmidas/testkit@10.0.0-alpha.25

## 10.0.0-alpha.24

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.24
  - @geekmidas/auth@10.0.0-alpha.24
  - @geekmidas/cache@10.0.0-alpha.24
  - @geekmidas/db@10.0.0-alpha.24
  - @geekmidas/emailkit@10.0.0-alpha.24
  - @geekmidas/envkit@10.0.0-alpha.24
  - @geekmidas/errors@10.0.0-alpha.24
  - @geekmidas/events@10.0.0-alpha.24
  - @geekmidas/logger@10.0.0-alpha.24
  - @geekmidas/manifest@10.0.0-alpha.24
  - @geekmidas/rate-limit@10.0.0-alpha.24
  - @geekmidas/schema@10.0.0-alpha.24
  - @geekmidas/services@10.0.0-alpha.24
  - @geekmidas/storage@10.0.0-alpha.24
  - @geekmidas/telescope@10.0.0-alpha.24
  - @geekmidas/testkit@10.0.0-alpha.24

## 10.0.0-alpha.23

### Patch Changes

- [#83](https://github.com/geekmidas/toolbox/pull/83) [`31a4ed5`](https://github.com/geekmidas/toolbox/commit/31a4ed57b5c962bc5b961e734b20249b3c64f3d6) Thanks [@geekmidas](https://github.com/geekmidas)! - `BetterAuth.migrations()` no longer logs a schema mismatch before migrating

  It built a full better-auth server just to read its options back, and
  better-auth checks its schema when a server starts — so every migration against
  a fresh database began with `ERROR [Better Auth]: Database schema mismatch —
Missing tables user, session, account, verification`, about the very tables it
  was about to create. The options are now assembled once and handed to the server
  and to the migration builder alike, so migrating starts no server.

- [#84](https://github.com/geekmidas/toolbox/pull/84) [`7c7e0ef`](https://github.com/geekmidas/toolbox/commit/7c7e0efac3b655a20c9eb8f3a4ff4e3e9e4deea9) Thanks [@geekmidas](https://github.com/geekmidas)! - The generated test harness imports the app's modules itself

  `featureTest` imported each construct and endpoint by path. From a published
  `@geekmidas/constructs` — inside `node_modules` — Vitest leaves that dynamic
  import to Node, which knows nothing of the app's tsconfig paths, so the first
  endpoint importing `~/router.ts` failed with `Cannot find package '~'`. (In this
  repo the packages are linked sources, which Vite processes, so it never showed.)

  The generated `index.ts` now imports every module the manifest records,
  statically, from inside the app, and hands them to `featureTest` as `modules`
  keyed by the recorded path — resolving the way the app's own code does. A
  module not handed over is still imported by path.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.23
  - @geekmidas/auth@10.0.0-alpha.23
  - @geekmidas/cache@10.0.0-alpha.23
  - @geekmidas/db@10.0.0-alpha.23
  - @geekmidas/emailkit@10.0.0-alpha.23
  - @geekmidas/envkit@10.0.0-alpha.23
  - @geekmidas/errors@10.0.0-alpha.23
  - @geekmidas/events@10.0.0-alpha.23
  - @geekmidas/logger@10.0.0-alpha.23
  - @geekmidas/manifest@10.0.0-alpha.23
  - @geekmidas/rate-limit@10.0.0-alpha.23
  - @geekmidas/schema@10.0.0-alpha.23
  - @geekmidas/services@10.0.0-alpha.23
  - @geekmidas/storage@10.0.0-alpha.23
  - @geekmidas/telescope@10.0.0-alpha.23
  - @geekmidas/testkit@10.0.0-alpha.23

## 10.0.0-alpha.22

### Minor Changes

- [#82](https://github.com/geekmidas/toolbox/pull/82) [`ba670bf`](https://github.com/geekmidas/toolbox/commit/ba670bfde5db17f89a4f59d73ca63a09ef449a0c) Thanks [@geekmidas](https://github.com/geekmidas)! - `gkm test` writes a test manifest, and the feature-test kit is built from it

  `gkm test` already discovered an app's constructs and resolved its test stage —
  then threw both away and left a test to declare them again, environment keys
  included. It now writes `.gkm/test/` into each app:
  - `manifest.json` — every construct and endpoint's source (file and export) and
    the test stage's environment, keyed as the constructs derive their keys;
  - `clients/<surface>.ts` — each surface's typed client, from the generator
    `gkm build` uses;
  - `index.ts` — a `Browser` with a typed client per surface and a better-auth
    client per auth server (server plugins paired with their client plugins), the
    drivers the server entry registers, and the configured `it`, with `db` typed
    by the schema of the database the endpoints name.

  An app maps `"#test": "./.gkm/test/index.ts"`, and a test is `import { it }
from '#test'` — no construct, environment key or client written by hand.
  `gkm test --prepare` writes it and stops, for a typecheck that runs before the
  suite.

  `featureTest` reads the manifest (`GKM_TEST_MANIFEST`), imports the app's own
  construct and endpoint instances from their sources, serves each auth server's
  whole origin, and gains `published(topic | queue)` and `subscriber(s)` /
  `queue(q)` — handlers run on their own with the test's services and
  transactions. Its `modules`/`env` options are gone. `BetterAuth.pluginIds()`
  reports the plugins a server runs.

  The generated `createApi` for a surface with authorizers accepts a `fetch`, and
  `createAuthAwareFetcher`'s type now includes the method calls it already had.

  kitchen-sink's suite runs on this, in CI, through `gkm test`: it had run
  nothing since its tests moved (a stale `include`), and its constructs glob
  missed its endpoints and queues.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.22
  - @geekmidas/auth@10.0.0-alpha.22
  - @geekmidas/cache@10.0.0-alpha.22
  - @geekmidas/db@10.0.0-alpha.22
  - @geekmidas/emailkit@10.0.0-alpha.22
  - @geekmidas/envkit@10.0.0-alpha.22
  - @geekmidas/errors@10.0.0-alpha.22
  - @geekmidas/events@10.0.0-alpha.22
  - @geekmidas/logger@10.0.0-alpha.22
  - @geekmidas/manifest@10.0.0-alpha.22
  - @geekmidas/rate-limit@10.0.0-alpha.22
  - @geekmidas/schema@10.0.0-alpha.22
  - @geekmidas/services@10.0.0-alpha.22
  - @geekmidas/storage@10.0.0-alpha.22
  - @geekmidas/telescope@10.0.0-alpha.22
  - @geekmidas/testkit@10.0.0-alpha.22

## 10.0.0-alpha.21

### Minor Changes

- [#81](https://github.com/geekmidas/toolbox/pull/81) [`d505053`](https://github.com/geekmidas/toolbox/commit/d505053ef116d609a8fac6dec85dfcb091d6ac5e) Thanks [@geekmidas](https://github.com/geekmidas)! - `featureTest`: drive an app the way it runs deployed

  `@geekmidas/constructs/testing` gains `featureTest`: a browser signs in and calls
  the API, the API asks the auth server who is calling, each over its URL, and
  every database is in its own transaction, rolled back after the test.
  - Each surface's endpoints and each `BetterAuth` server are served in-process
    through MSW, from the real handler, for the test a request was made for —
    found from the `x-test-context-id` header, including on a request the code
    under test made while handling another.
  - 🐛 Each database construct — the app's and each schema tenant — resolves, inside
    a test, to that test's own transaction on its own connection.
  - Fixtures: `browser` (already the global `fetch`), `db`, `mailbox(address)`.
  - A request belonging to no running test is refused (`UnknownTestContext`).

  `gkm test` and `gkm dev` publish `<ID>_INBOX_URL` beside an `Email` construct's
  URL: Mailpit's inbox, where the mail it sent is read back. Local only.

  `@geekmidas/testkit` is an optional peer of `@geekmidas/constructs`, needed by
  `./testing` alone.

  Part 3b of #77.

### Patch Changes

- Updated dependencies [[`1e2bc9b`](https://github.com/geekmidas/toolbox/commit/1e2bc9b18a36f31fa5658c5695ee3e11264e2709)]:
  - @geekmidas/testkit@10.0.0-alpha.21
  - @geekmidas/audit@10.0.0-alpha.21
  - @geekmidas/auth@10.0.0-alpha.21
  - @geekmidas/cache@10.0.0-alpha.21
  - @geekmidas/db@10.0.0-alpha.21
  - @geekmidas/emailkit@10.0.0-alpha.21
  - @geekmidas/envkit@10.0.0-alpha.21
  - @geekmidas/errors@10.0.0-alpha.21
  - @geekmidas/events@10.0.0-alpha.21
  - @geekmidas/logger@10.0.0-alpha.21
  - @geekmidas/manifest@10.0.0-alpha.21
  - @geekmidas/rate-limit@10.0.0-alpha.21
  - @geekmidas/schema@10.0.0-alpha.21
  - @geekmidas/services@10.0.0-alpha.21
  - @geekmidas/storage@10.0.0-alpha.21
  - @geekmidas/telescope@10.0.0-alpha.21

## 10.0.0-alpha.20

### Minor Changes

- [#79](https://github.com/geekmidas/toolbox/pull/79) [`59e3fab`](https://github.com/geekmidas/toolbox/commit/59e3fabaec37ac7ffd9c26c2927daf0cc8f406c8) Thanks [@geekmidas](https://github.com/geekmidas)! - `session({ auth })`: the surface's authenticator is where a session is read

  `api.auth(auth)` declared an edge and nothing more — every project then
  re-implemented reading the session with a hand-written service. Now a session
  callback receives `auth`, the construct named in `.auth()`, bound to the request:

  ```ts
  export const sessionRouter = router.session(async ({ auth }) => {
    const session = await auth.getSession();
    if (!session) throw new UnauthorizedError("No active session");
    return session;
  });
  ```

  Handlers still get whatever `.session()` returned. Only a `.session()` branch
  asks the authenticator anything, so public routes pay nothing.
  - `RestApi.auth()` takes an `Authenticator` — a construct with
    `verify(headers, envParser) → session | null` — and keeps it.
  - `BetterAuth` implements it: `verify` asks the auth server for the session at
    the URL the `.auth()` edge injects, forwarding only `cookie` and
    `authorization`. A failing server throws `SessionCheckFailed` rather than
    reading as signed out. `AuthSession` is better-auth's session type.
  - `auth.getSession()` on a surface with no `.auth()` throws `NoAuthenticator`.

  Part 2 of #77.

### Patch Changes

- [#78](https://github.com/geekmidas/toolbox/pull/78) [`6ee966c`](https://github.com/geekmidas/toolbox/commit/6ee966c1ea27d25720ac6767c9f2e7ffe63b3f7f) Thanks [@geekmidas](https://github.com/geekmidas)! - Typed method calls: `api.post('/users', { body })`

  Every client — `createTypedFetcher`, `createAuthAwareFetcher`, and so the
  generated `createApi` — now answers by method as well as by
  `api('POST /users', …)`: `api.get`, `post`, `put`, `patch`, `delete`, `options`.
  The route autocompletes per method (only routes with a `POST` appear in
  `api.post`), the second argument has only the keys the endpoint declares, and it
  is required exactly when something in it is.

  Three typing fixes came out of testing it, and apply to `api('…')` too:
  - **Routes declared with `:param` were uncallable.** `InferOpenApi` keyed them by
    the declared form (`/users/:id`) instead of the served one (`/users/{id}`), so
    no path parameter was inferred and the documented `api('GET /users/{id}')` did
    not typecheck against an endpoint declared that way. Paths are now keyed with
    `ConvertRouteParams`, which `@geekmidas/constructs/endpoints` now exports.
  - **A GET accepted any body.** An absent body is `requestBody?: never`, which
    matched `{ content?: … }` with the body inferred as `unknown`.
  - **A required query was optional.** `query` was always optional and never made
    the argument required; now a query with a required key is required, and so is
    the argument.

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.20
  - @geekmidas/auth@10.0.0-alpha.20
  - @geekmidas/cache@10.0.0-alpha.20
  - @geekmidas/db@10.0.0-alpha.20
  - @geekmidas/emailkit@10.0.0-alpha.20
  - @geekmidas/envkit@10.0.0-alpha.20
  - @geekmidas/errors@10.0.0-alpha.20
  - @geekmidas/events@10.0.0-alpha.20
  - @geekmidas/logger@10.0.0-alpha.20
  - @geekmidas/manifest@10.0.0-alpha.20
  - @geekmidas/rate-limit@10.0.0-alpha.20
  - @geekmidas/schema@10.0.0-alpha.20
  - @geekmidas/services@10.0.0-alpha.20
  - @geekmidas/storage@10.0.0-alpha.20
  - @geekmidas/telescope@10.0.0-alpha.20

## 10.0.0-alpha.19

### Minor Changes

- [#76](https://github.com/geekmidas/toolbox/pull/76) [`8533bac`](https://github.com/geekmidas/toolbox/commit/8533baca5b4771281cdb017e44719d925bdcd883) Thanks [@geekmidas](https://github.com/geekmidas)! - Branch from the surface: `api.database(db)`; `api.endpoints` is gone

  `api.get()` was already sugar for `api.endpoints.get()`, but a group had to
  reach through the factory — `api.endpoints.database(database)`. The branching
  methods now live on the surface like the verbs do: `api.database()`,
  `api.session()`, `api.auditor()`, `api.actor()`, `api.publisher()`,
  `api.authorizer()`, `api.authorize()`, `api.rls()` and `api.route()`. Each
  returns a new factory and leaves the surface untouched, so a route built
  straight from `api` gets none of what a group opted into. The factory itself is
  private.

  Two methods deliberately stay off the surface. `dependsOn` is per endpoint —
  `api.post('/x').dependsOn([uploads])`. `services` is replaced by `dependsOn` on
  constructs. `logger` is the surface's config (`new RestApi(id, { logger })`),
  and `api.logger` is that logger.

  **Migrating:** `api.endpoints.database(db)` → `api.database(db)`;
  `api.endpoints.get(…)` → `api.get(…)`; `api.endpoints.dependsOn([x]).get(p)` →
  `api.get(p).dependsOn([x])`.

  The scaffold's `AGENTS.md` now shows what the scaffold generates: handlers
  read `db` (not `services.database`), the router is imported from
  `~/router.ts`, and a single endpoint can name its own database with
  `.database(other)`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.19
  - @geekmidas/auth@10.0.0-alpha.19
  - @geekmidas/cache@10.0.0-alpha.19
  - @geekmidas/db@10.0.0-alpha.19
  - @geekmidas/emailkit@10.0.0-alpha.19
  - @geekmidas/envkit@10.0.0-alpha.19
  - @geekmidas/errors@10.0.0-alpha.19
  - @geekmidas/events@10.0.0-alpha.19
  - @geekmidas/logger@10.0.0-alpha.19
  - @geekmidas/manifest@10.0.0-alpha.19
  - @geekmidas/rate-limit@10.0.0-alpha.19
  - @geekmidas/schema@10.0.0-alpha.19
  - @geekmidas/services@10.0.0-alpha.19
  - @geekmidas/storage@10.0.0-alpha.19
  - @geekmidas/telescope@10.0.0-alpha.19

## 10.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.18
  - @geekmidas/auth@10.0.0-alpha.18
  - @geekmidas/cache@10.0.0-alpha.18
  - @geekmidas/db@10.0.0-alpha.18
  - @geekmidas/emailkit@10.0.0-alpha.18
  - @geekmidas/envkit@10.0.0-alpha.18
  - @geekmidas/errors@10.0.0-alpha.18
  - @geekmidas/events@10.0.0-alpha.18
  - @geekmidas/logger@10.0.0-alpha.18
  - @geekmidas/manifest@10.0.0-alpha.18
  - @geekmidas/rate-limit@10.0.0-alpha.18
  - @geekmidas/schema@10.0.0-alpha.18
  - @geekmidas/services@10.0.0-alpha.18
  - @geekmidas/storage@10.0.0-alpha.18
  - @geekmidas/telescope@10.0.0-alpha.18

## 10.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.17
  - @geekmidas/auth@10.0.0-alpha.17
  - @geekmidas/cache@10.0.0-alpha.17
  - @geekmidas/db@10.0.0-alpha.17
  - @geekmidas/emailkit@10.0.0-alpha.17
  - @geekmidas/envkit@10.0.0-alpha.17
  - @geekmidas/errors@10.0.0-alpha.17
  - @geekmidas/events@10.0.0-alpha.17
  - @geekmidas/logger@10.0.0-alpha.17
  - @geekmidas/manifest@10.0.0-alpha.17
  - @geekmidas/rate-limit@10.0.0-alpha.17
  - @geekmidas/schema@10.0.0-alpha.17
  - @geekmidas/services@10.0.0-alpha.17
  - @geekmidas/storage@10.0.0-alpha.17
  - @geekmidas/telescope@10.0.0-alpha.17

## 10.0.0-alpha.16

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.16
  - @geekmidas/auth@10.0.0-alpha.16
  - @geekmidas/cache@10.0.0-alpha.16
  - @geekmidas/db@10.0.0-alpha.16
  - @geekmidas/emailkit@10.0.0-alpha.16
  - @geekmidas/envkit@10.0.0-alpha.16
  - @geekmidas/errors@10.0.0-alpha.16
  - @geekmidas/events@10.0.0-alpha.16
  - @geekmidas/logger@10.0.0-alpha.16
  - @geekmidas/manifest@10.0.0-alpha.16
  - @geekmidas/rate-limit@10.0.0-alpha.16
  - @geekmidas/schema@10.0.0-alpha.16
  - @geekmidas/services@10.0.0-alpha.16
  - @geekmidas/storage@10.0.0-alpha.16
  - @geekmidas/telescope@10.0.0-alpha.16

## 10.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.15
  - @geekmidas/auth@10.0.0-alpha.15
  - @geekmidas/cache@10.0.0-alpha.15
  - @geekmidas/db@10.0.0-alpha.15
  - @geekmidas/emailkit@10.0.0-alpha.15
  - @geekmidas/envkit@10.0.0-alpha.15
  - @geekmidas/errors@10.0.0-alpha.15
  - @geekmidas/events@10.0.0-alpha.15
  - @geekmidas/logger@10.0.0-alpha.15
  - @geekmidas/manifest@10.0.0-alpha.15
  - @geekmidas/rate-limit@10.0.0-alpha.15
  - @geekmidas/schema@10.0.0-alpha.15
  - @geekmidas/services@10.0.0-alpha.15
  - @geekmidas/storage@10.0.0-alpha.15
  - @geekmidas/telescope@10.0.0-alpha.15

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

- Updated dependencies [[`ce969d3`](https://github.com/geekmidas/toolbox/commit/ce969d39a79811f36622f07a2f797cc493a87d1b), [`9602a19`](https://github.com/geekmidas/toolbox/commit/9602a19a9b4fb9cecd2641d108976f73272df55e)]:
  - @geekmidas/events@10.0.0-alpha.14
  - @geekmidas/schema@10.0.0-alpha.14
  - @geekmidas/audit@10.0.0-alpha.14
  - @geekmidas/auth@10.0.0-alpha.14
  - @geekmidas/cache@10.0.0-alpha.14
  - @geekmidas/db@10.0.0-alpha.14
  - @geekmidas/emailkit@10.0.0-alpha.14
  - @geekmidas/envkit@10.0.0-alpha.14
  - @geekmidas/errors@10.0.0-alpha.14
  - @geekmidas/logger@10.0.0-alpha.14
  - @geekmidas/manifest@10.0.0-alpha.14
  - @geekmidas/rate-limit@10.0.0-alpha.14
  - @geekmidas/services@10.0.0-alpha.14
  - @geekmidas/storage@10.0.0-alpha.14
  - @geekmidas/telescope@10.0.0-alpha.14

## 10.0.0-alpha.13

### Patch Changes

- Updated dependencies [[`07d1827`](https://github.com/geekmidas/toolbox/commit/07d1827bb0a2a76d04a0fc25a7517df282004137)]:
  - @geekmidas/db@10.0.0-alpha.13
  - @geekmidas/telescope@10.0.0-alpha.13
  - @geekmidas/audit@10.0.0-alpha.13
  - @geekmidas/auth@10.0.0-alpha.13
  - @geekmidas/cache@10.0.0-alpha.13
  - @geekmidas/emailkit@10.0.0-alpha.13
  - @geekmidas/envkit@10.0.0-alpha.13
  - @geekmidas/errors@10.0.0-alpha.13
  - @geekmidas/events@10.0.0-alpha.13
  - @geekmidas/logger@10.0.0-alpha.13
  - @geekmidas/manifest@10.0.0-alpha.13
  - @geekmidas/rate-limit@10.0.0-alpha.13
  - @geekmidas/schema@10.0.0-alpha.13
  - @geekmidas/services@10.0.0-alpha.13
  - @geekmidas/storage@10.0.0-alpha.13

## 10.0.0-alpha.12

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.12
  - @geekmidas/auth@10.0.0-alpha.12
  - @geekmidas/cache@10.0.0-alpha.12
  - @geekmidas/db@10.0.0-alpha.12
  - @geekmidas/emailkit@10.0.0-alpha.12
  - @geekmidas/envkit@10.0.0-alpha.12
  - @geekmidas/errors@10.0.0-alpha.12
  - @geekmidas/events@10.0.0-alpha.12
  - @geekmidas/logger@10.0.0-alpha.12
  - @geekmidas/manifest@10.0.0-alpha.12
  - @geekmidas/rate-limit@10.0.0-alpha.12
  - @geekmidas/schema@10.0.0-alpha.12
  - @geekmidas/services@10.0.0-alpha.12
  - @geekmidas/storage@10.0.0-alpha.12
  - @geekmidas/telescope@10.0.0-alpha.12

## 10.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.11
  - @geekmidas/auth@10.0.0-alpha.11
  - @geekmidas/cache@10.0.0-alpha.11
  - @geekmidas/db@10.0.0-alpha.11
  - @geekmidas/emailkit@10.0.0-alpha.11
  - @geekmidas/envkit@10.0.0-alpha.11
  - @geekmidas/errors@10.0.0-alpha.11
  - @geekmidas/events@10.0.0-alpha.11
  - @geekmidas/logger@10.0.0-alpha.11
  - @geekmidas/manifest@10.0.0-alpha.11
  - @geekmidas/rate-limit@10.0.0-alpha.11
  - @geekmidas/schema@10.0.0-alpha.11
  - @geekmidas/services@10.0.0-alpha.11
  - @geekmidas/storage@10.0.0-alpha.11
  - @geekmidas/telescope@10.0.0-alpha.11

## 10.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.10
  - @geekmidas/auth@10.0.0-alpha.10
  - @geekmidas/cache@10.0.0-alpha.10
  - @geekmidas/db@10.0.0-alpha.10
  - @geekmidas/emailkit@10.0.0-alpha.10
  - @geekmidas/envkit@10.0.0-alpha.10
  - @geekmidas/errors@10.0.0-alpha.10
  - @geekmidas/events@10.0.0-alpha.10
  - @geekmidas/logger@10.0.0-alpha.10
  - @geekmidas/manifest@10.0.0-alpha.10
  - @geekmidas/rate-limit@10.0.0-alpha.10
  - @geekmidas/schema@10.0.0-alpha.10
  - @geekmidas/services@10.0.0-alpha.10
  - @geekmidas/storage@10.0.0-alpha.10
  - @geekmidas/telescope@10.0.0-alpha.10

## 10.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.9
  - @geekmidas/auth@10.0.0-alpha.9
  - @geekmidas/cache@10.0.0-alpha.9
  - @geekmidas/db@10.0.0-alpha.9
  - @geekmidas/emailkit@10.0.0-alpha.9
  - @geekmidas/envkit@10.0.0-alpha.9
  - @geekmidas/errors@10.0.0-alpha.9
  - @geekmidas/events@10.0.0-alpha.9
  - @geekmidas/logger@10.0.0-alpha.9
  - @geekmidas/manifest@10.0.0-alpha.9
  - @geekmidas/rate-limit@10.0.0-alpha.9
  - @geekmidas/schema@10.0.0-alpha.9
  - @geekmidas/services@10.0.0-alpha.9
  - @geekmidas/storage@10.0.0-alpha.9
  - @geekmidas/telescope@10.0.0-alpha.9

## 10.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.8
  - @geekmidas/auth@10.0.0-alpha.8
  - @geekmidas/cache@10.0.0-alpha.8
  - @geekmidas/db@10.0.0-alpha.8
  - @geekmidas/emailkit@10.0.0-alpha.8
  - @geekmidas/envkit@10.0.0-alpha.8
  - @geekmidas/errors@10.0.0-alpha.8
  - @geekmidas/events@10.0.0-alpha.8
  - @geekmidas/logger@10.0.0-alpha.8
  - @geekmidas/manifest@10.0.0-alpha.8
  - @geekmidas/rate-limit@10.0.0-alpha.8
  - @geekmidas/schema@10.0.0-alpha.8
  - @geekmidas/services@10.0.0-alpha.8
  - @geekmidas/storage@10.0.0-alpha.8
  - @geekmidas/telescope@10.0.0-alpha.8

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

- Updated dependencies [[`960425f`](https://github.com/geekmidas/toolbox/commit/960425f73bc99ab0304c8ef2d22c7e98ca8313a4)]:
  - @geekmidas/manifest@10.0.0-alpha.7
  - @geekmidas/audit@10.0.0-alpha.7
  - @geekmidas/auth@10.0.0-alpha.7
  - @geekmidas/cache@10.0.0-alpha.7
  - @geekmidas/db@10.0.0-alpha.7
  - @geekmidas/emailkit@10.0.0-alpha.7
  - @geekmidas/envkit@10.0.0-alpha.7
  - @geekmidas/errors@10.0.0-alpha.7
  - @geekmidas/events@10.0.0-alpha.7
  - @geekmidas/logger@10.0.0-alpha.7
  - @geekmidas/rate-limit@10.0.0-alpha.7
  - @geekmidas/schema@10.0.0-alpha.7
  - @geekmidas/services@10.0.0-alpha.7
  - @geekmidas/storage@10.0.0-alpha.7
  - @geekmidas/telescope@10.0.0-alpha.7

## 10.0.0-alpha.6

### Major Changes

- [#37](https://github.com/geekmidas/toolbox/pull/37) [`0e99180`](https://github.com/geekmidas/toolbox/commit/0e991805d82c0affae5f12d6d7d31eddd82533fc) Thanks [@geekmidas](https://github.com/geekmidas)! - `c`, `s` and `f` are gone

  The free-standing builders produced a construct with no owner, and an unowned
  construct no longer builds: it has nothing to take a logger or an environment
  parser from, and nothing says which process runs it. Keeping them exported
  meant shipping an API whose only outcome was a build error.

  Everything runnable now comes from the process that runs it, and comes from it
  _directly_ — there is no `crons`, `subscribers` or `functions` namespace to
  reach through:

  ```ts
  export const worker = new Worker('Jobs', { logger }).database(database);

  export const cleanup = worker.cron('rate(1 day)').handle(…);
  export const onUserCreated = worker.topic(users).subscribe(['user.created']).handle(…);
  export const reindex = worker.input(schema).handle(…);
  ```

  The namespaces named a collection in order to reach one member of it, and only
  crons had sugar past them — `worker.cron(schedule)` existed while
  `worker.functions.input(…)` did not. Which kind is being built is decided by
  what is called first: a schedule makes a cron, a topic makes a subscriber, and
  anything else makes a function.

  A worker is not a container — it names which process runs a runnable and what
  logger it runs with — so declaring one costs nothing, and declaring several is
  several groupings rather than several deployments.

  Migration is mechanical: declare a `Worker`, then replace `c` with
  `worker.crons`, `s` with `worker.subscribers` and `f` with `worker.functions`.
  The `.logger(…)` call each of them used to need goes away, because the worker
  carries it.

### Minor Changes

- [#35](https://github.com/geekmidas/toolbox/pull/35) [`26fc832`](https://github.com/geekmidas/toolbox/commit/26fc832910fef9ed6adabfeb76cfb3712219f6e2) Thanks [@geekmidas](https://github.com/geekmidas)! - Crons run on a server target

  A cron used to run on AWS Lambda and nowhere else. `CronGenerator` returned an
  empty array for every other provider, and `.gkm/server/` held `endpoints.ts`,
  `queues.ts` and `subscribers.ts` but no crons — so a scheduled job on a server
  deploy built, deployed, and never fired.

  It now generates `crons.ts` exporting `setupCrons`, which the generated entry
  calls beside `setupSubscribers` and `setupQueues`. Same shape, same place: the
  process that serves the endpoints schedules the crons.

  **The schedule lives in Postgres**, in the database the worker names:

  ```ts
  export const jobs = new Worker("Jobs", { logger }).database(database);
  ```

  pg-boss holds it there, so a deployment running four replicas fires each job
  once — which is what a timer in every process gets wrong and never reports.

  Declared rather than discovered, and no connection string appears anywhere. The
  construct that owns the database is the only thing that knows its key; it is
  resolved through service discovery like any other dependency. Inferring the
  store from whatever database an app happened to declare would work until it
  declared a second, and then move the schedules without saying so.

  **A known limitation of workers.** A worker with crons and no `.database(…)`
  schedules nothing on a server target and reports why at startup. On AWS the
  question does not arise — a cron is an EventBridge rule. The store could as
  well be a cache or something the deploy target provisions; Postgres is what
  exists today.

  `toCronExpression` converts a `ScheduleExpression` to standard cron.
  `cron(…)` unwraps; `rate(n unit)` converts when it divides its unit evenly.
  When it does not — `rate(7 hours)`, whose `*/7` fires at 0, 7, 14, 21 and then
  restarts three hours later — it throws rather than rounding. A job at the wrong
  hour is harder to notice than one that refused to build.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.6
  - @geekmidas/auth@10.0.0-alpha.6
  - @geekmidas/cache@10.0.0-alpha.6
  - @geekmidas/db@10.0.0-alpha.6
  - @geekmidas/emailkit@10.0.0-alpha.6
  - @geekmidas/envkit@10.0.0-alpha.6
  - @geekmidas/errors@10.0.0-alpha.6
  - @geekmidas/events@10.0.0-alpha.6
  - @geekmidas/logger@10.0.0-alpha.6
  - @geekmidas/manifest@10.0.0-alpha.6
  - @geekmidas/rate-limit@10.0.0-alpha.6
  - @geekmidas/schema@10.0.0-alpha.6
  - @geekmidas/services@10.0.0-alpha.6
  - @geekmidas/storage@10.0.0-alpha.6
  - @geekmidas/telescope@10.0.0-alpha.6

## 10.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.5
  - @geekmidas/auth@10.0.0-alpha.5
  - @geekmidas/cache@10.0.0-alpha.5
  - @geekmidas/db@10.0.0-alpha.5
  - @geekmidas/emailkit@10.0.0-alpha.5
  - @geekmidas/envkit@10.0.0-alpha.5
  - @geekmidas/errors@10.0.0-alpha.5
  - @geekmidas/events@10.0.0-alpha.5
  - @geekmidas/logger@10.0.0-alpha.5
  - @geekmidas/manifest@10.0.0-alpha.5
  - @geekmidas/rate-limit@10.0.0-alpha.5
  - @geekmidas/schema@10.0.0-alpha.5
  - @geekmidas/services@10.0.0-alpha.5
  - @geekmidas/storage@10.0.0-alpha.5
  - @geekmidas/telescope@10.0.0-alpha.5

## 10.0.0-alpha.4

### Patch Changes

- Updated dependencies [[`dce9588`](https://github.com/geekmidas/toolbox/commit/dce958803067a24ec3c9ecbba2c76fd00d971904)]:
  - @geekmidas/telescope@10.0.0-alpha.4
  - @geekmidas/schema@10.0.0-alpha.4
  - @geekmidas/audit@10.0.0-alpha.4
  - @geekmidas/auth@10.0.0-alpha.4
  - @geekmidas/cache@10.0.0-alpha.4
  - @geekmidas/db@10.0.0-alpha.4
  - @geekmidas/emailkit@10.0.0-alpha.4
  - @geekmidas/envkit@10.0.0-alpha.4
  - @geekmidas/errors@10.0.0-alpha.4
  - @geekmidas/events@10.0.0-alpha.4
  - @geekmidas/logger@10.0.0-alpha.4
  - @geekmidas/manifest@10.0.0-alpha.4
  - @geekmidas/rate-limit@10.0.0-alpha.4
  - @geekmidas/services@10.0.0-alpha.4
  - @geekmidas/storage@10.0.0-alpha.4

## 10.0.0-alpha.3

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.3
  - @geekmidas/auth@10.0.0-alpha.3
  - @geekmidas/cache@10.0.0-alpha.3
  - @geekmidas/db@10.0.0-alpha.3
  - @geekmidas/emailkit@10.0.0-alpha.3
  - @geekmidas/envkit@10.0.0-alpha.3
  - @geekmidas/errors@10.0.0-alpha.3
  - @geekmidas/events@10.0.0-alpha.3
  - @geekmidas/logger@10.0.0-alpha.3
  - @geekmidas/manifest@10.0.0-alpha.3
  - @geekmidas/rate-limit@10.0.0-alpha.3
  - @geekmidas/schema@10.0.0-alpha.3
  - @geekmidas/services@10.0.0-alpha.3
  - @geekmidas/storage@10.0.0-alpha.3
  - @geekmidas/telescope@10.0.0-alpha.3

## 10.0.0-alpha.2

### Patch Changes

- [#29](https://github.com/geekmidas/toolbox/pull/29) [`3426eae`](https://github.com/geekmidas/toolbox/commit/3426eaec72e0837a33dae873d7fe36282445158b) Thanks [@geekmidas](https://github.com/geekmidas)! - The published package could not be installed

  `10.0.0-alpha.1` crashed on `gkm init`. Three packaging faults, each of which
  made `@geekmidas/constructs` unloadable for anyone who was not inside this
  repository — where pnpm's workspace links hid all of them.

  **Statically imported packages were declared optional peers.** `queue/Queue.ts`
  imports `Publisher` from `@geekmidas/events` as a value, and `envkit`,
  `errors`, `logger`, `manifest`, `schema` and `services` are imported by entries
  that always load. All were `peerDependenciesMeta.optional`, so a consumer's
  install fetched none of them. Installing the tarball on its own produced a
  package where _no entry point loaded at all_ — `gkm init` only reached
  `@geekmidas/events` because the CLI happened to depend on the rest directly.
  They are dependencies now, which is what a static import means.

  **`@geekmidas/telescope` was a required peer of a type-only import.**
  `rest-api.ts` does `import type { Telescope }`, which has no runtime, yet the
  peer was non-optional and exactly pinned — so every install warned it was
  missing and pnpm reported `Conflicting peer dependencies` against the CLI's own
  range. Marked optional.

  **Declaring a cron required AWS Lambda middleware.** `crons/index.ts`
  re-exported `AWSScheduledFunction`, so importing the barrel to declare a cron
  pulled in `@middy/core`. The adaptor was already exported from
  `@geekmidas/constructs/aws`, the entry that admits it needs Lambda; the
  redundant re-export is gone and `CronGenerator` emits the `/aws` specifier.

  Verified by packing the tarballs, installing them into an empty project the way
  a consumer does, and running `gkm init --monorepo` to completion.

- Updated dependencies [[`96ec6a7`](https://github.com/geekmidas/toolbox/commit/96ec6a73efbfaaf5f17f378ac3647d3c970297a9), [`05ce914`](https://github.com/geekmidas/toolbox/commit/05ce91446ba29d5158a2a5c010f7bf9c00f761eb)]:
  - @geekmidas/telescope@10.0.0-alpha.2
  - @geekmidas/logger@10.0.0-alpha.2
  - @geekmidas/audit@10.0.0-alpha.2
  - @geekmidas/auth@10.0.0-alpha.2
  - @geekmidas/cache@10.0.0-alpha.2
  - @geekmidas/db@10.0.0-alpha.2
  - @geekmidas/emailkit@10.0.0-alpha.2
  - @geekmidas/envkit@10.0.0-alpha.2
  - @geekmidas/errors@10.0.0-alpha.2
  - @geekmidas/events@10.0.0-alpha.2
  - @geekmidas/manifest@10.0.0-alpha.2
  - @geekmidas/rate-limit@10.0.0-alpha.2
  - @geekmidas/schema@10.0.0-alpha.2
  - @geekmidas/services@10.0.0-alpha.2
  - @geekmidas/storage@10.0.0-alpha.2

## 10.0.0-alpha.1

### Patch Changes

- Updated dependencies []:
  - @geekmidas/audit@10.0.0-alpha.1
  - @geekmidas/auth@10.0.0-alpha.1
  - @geekmidas/cache@10.0.0-alpha.1
  - @geekmidas/db@10.0.0-alpha.1
  - @geekmidas/emailkit@10.0.0-alpha.1
  - @geekmidas/envkit@10.0.0-alpha.1
  - @geekmidas/errors@10.0.0-alpha.1
  - @geekmidas/events@10.0.0-alpha.1
  - @geekmidas/logger@10.0.0-alpha.1
  - @geekmidas/manifest@10.0.0-alpha.1
  - @geekmidas/rate-limit@10.0.0-alpha.1
  - @geekmidas/schema@10.0.0-alpha.1
  - @geekmidas/services@10.0.0-alpha.1
  - @geekmidas/storage@10.0.0-alpha.1
  - @geekmidas/telescope@10.0.0-alpha.1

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
  - @geekmidas/audit@10.0.0-alpha.0
  - @geekmidas/auth@10.0.0-alpha.0
  - @geekmidas/cache@10.0.0-alpha.0
  - @geekmidas/db@10.0.0-alpha.0
  - @geekmidas/emailkit@10.0.0-alpha.0
  - @geekmidas/envkit@10.0.0-alpha.0
  - @geekmidas/errors@10.0.0-alpha.0
  - @geekmidas/events@10.0.0-alpha.0
  - @geekmidas/logger@10.0.0-alpha.0
  - @geekmidas/manifest@10.0.0-alpha.0
  - @geekmidas/rate-limit@10.0.0-alpha.0
  - @geekmidas/schema@10.0.0-alpha.0
  - @geekmidas/services@10.0.0-alpha.0
  - @geekmidas/storage@10.0.0-alpha.0
  - @geekmidas/telescope@10.0.0-alpha.0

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
  - @geekmidas/audit@9.0.2
  - @geekmidas/cache@9.0.2
  - @geekmidas/db@9.0.2
  - @geekmidas/envkit@9.0.2
  - @geekmidas/errors@9.0.2
  - @geekmidas/events@9.0.2
  - @geekmidas/logger@9.0.2
  - @geekmidas/rate-limit@9.0.2
  - @geekmidas/schema@9.0.2
  - @geekmidas/services@9.0.2

## 7.0.1

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.
- Updated dependencies [[`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309)]:
  - @geekmidas/audit@2.2.1
  - @geekmidas/cache@1.1.2
  - @geekmidas/db@1.1.1
  - @geekmidas/envkit@1.1.1
  - @geekmidas/errors@1.0.2
  - @geekmidas/events@1.1.6
  - @geekmidas/logger@1.0.3
  - @geekmidas/rate-limit@4.0.1
  - @geekmidas/schema@1.0.4
  - @geekmidas/services@2.0.1

## 7.0.0

### Patch Changes

- Updated dependencies [[`ae678fe`](https://github.com/geekmidas/toolbox/commit/ae678fe6fbc89307d052335468f1b955b306a604)]:
  - @geekmidas/audit@2.2.0

## 6.0.0

### Patch Changes

- Updated dependencies [[`e31a60a`](https://github.com/geekmidas/toolbox/commit/e31a60a971366180a0e7bec6e7da56d8f36aa21f)]:
  - @geekmidas/db@1.1.0
  - @geekmidas/audit@2.1.0

## 5.0.0

### Minor Changes

- [#8](https://github.com/geekmidas/toolbox/pull/8) [`b004fd8`](https://github.com/geekmidas/toolbox/commit/b004fd8ee74b5f20a047260b16669d16d8fc03b4) Thanks [@geekmidas](https://github.com/geekmidas)! - feat: queue workers (`q`) — producer, runtime adaptors, and `gkm` discovery

  Adds end-to-end support for point-to-point queues, alongside subscribers (`s`):

  **`@geekmidas/constructs/queue`** — the `q` builder:

  ```ts
  import { q } from '@geekmidas/constructs/queue';

  export const orders = q
    .queue('orders')
    .services([db])              // array; sniffed for required env vars
    .message(z.object({ orderId: z.string() }))
    .handle(async ({ messages, services }) => { … }); // the single consumer
  ```

  Unlike `s` (topic fan-out, filtered by `subscribedEvents`), a queue drains
  _every_ message of its one typed `message`.
  - **Producer side** — `orders.publisher`, a ready-to-inject `Service` typed to
    the queue's message. Drop it into any `.services([...])` and call
    `services.ordersPublisher.publish([{ type: 'orders', payload }])`. It reads
    `<NAME>_PUBLISHER_CONNECTION_STRING` and picks its transport from the URL
    protocol — `pgboss://` locally, `sqs://` deployed — so the same code targets
    Postgres in dev and SQS in prod. The env requirement is sniffed into the
    manifest, so infra links exactly that queue with least privilege.
  - **Runtime adaptors** — `AWSLambdaQueue` (`@geekmidas/constructs/aws`, SQS
    event-source with partial-batch failures) and `TestQueueAdaptor`
    (`@geekmidas/constructs/testing`).

  **`@geekmidas/cli`** — `gkm build`/`gkm dev` discover `q` definitions:
  - ✨ New `queues: './src/queues/**/*.ts'` config glob.
  - Server / `gkm dev`: an in-process pg-boss poller (`setupQueues()`) runs
    alongside the Hono server — each queue subscribes by its name on the shared
    `EVENT_SUBSCRIBER_CONNECTION_STRING`. Queues are background workers, not HTTP
    routes.
  - AWS: one `AWSLambdaQueue` handler per queue.
  - Queues are recorded in the manifest's `queues` field (`QueueInfo`).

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

### Patch Changes

- Updated dependencies [[`7323f34`](https://github.com/geekmidas/toolbox/commit/7323f34176d63170dd53450889ac0b5959420c3c), [`79e2929`](https://github.com/geekmidas/toolbox/commit/79e292978d3dbc8927e25814bdb051d1c380600a), [`03b08fe`](https://github.com/geekmidas/toolbox/commit/03b08feba2e735539c43f95b77792c18a627b07d)]:
  - @geekmidas/envkit@1.1.0
  - @geekmidas/events@1.1.5
  - @geekmidas/services@2.0.0
  - @geekmidas/rate-limit@4.0.0

## 4.0.1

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

- Updated dependencies [[`e0d06b3`](https://github.com/geekmidas/toolbox/commit/e0d06b38dfd275758f7955f5754900ab78779302)]:
  - @geekmidas/schema@1.0.3

## 4.0.0

### Minor Changes

- [#5](https://github.com/geekmidas/toolbox/pull/5) [`811d740`](https://github.com/geekmidas/toolbox/commit/811d740ae3875d59ad1b0dc50261266963c8cb76) Thanks [@geekmidas](https://github.com/geekmidas)! - Move the tRPC and Middy service integrations from `@geekmidas/constructs` to `@geekmidas/services`, where they belong — they depend only on `@geekmidas/services`, not on any construct.
  - ✨ **`@geekmidas/constructs`:** the `@geekmidas/constructs/trpc` and `@geekmidas/constructs/middy` entry points are removed (they were only just added). Import from `@geekmidas/services/trpc` and `@geekmidas/services/middy` instead. (`@trpc/server` is no longer a peer dependency of `@geekmidas/constructs`.)
  - ✨ **`@geekmidas/services`:** adds `/trpc` (`createServicesMiddleware`, `createRequestContextMiddleware`) and `/middy` (`requestContext`, `addServices`, `withServices`, `EventServices`) exports.

  The Middy middlewares were also tightened:
  - `requestContext` / `withServices` now require an explicit `logger` (no `ConsoleLogger` default) and are generic over `TLogger extends Logger`, so a custom logger type is preserved.
  - `addServices` / `withServices` now require an `envParser` (no implicit `process.env` default).
  - 🐛 Resolved services are attached to `event.services` (matching the `Function`/`Cron` constructs).

### Patch Changes

- Updated dependencies [[`811d740`](https://github.com/geekmidas/toolbox/commit/811d740ae3875d59ad1b0dc50261266963c8cb76)]:
  - @geekmidas/services@1.1.0
  - @geekmidas/rate-limit@3.0.0

## 3.1.0

### Minor Changes

- ✨ [#4](https://github.com/geekmidas/toolbox/pull/4) [`07093f5`](https://github.com/geekmidas/toolbox/commit/07093f5f911bf1ee48e53275da3cce398cc78ff6) Thanks [@geekmidas](https://github.com/geekmidas)! - Add `@geekmidas/constructs/middy` — Middy middlewares that bring request context and service discovery to standalone Lambda handlers:
  - `requestContext(options?)` establishes a request context so `serviceContext.getLogger()` / `getRequestId()` / `getRequestStartTime()` work inside the handler and any service it calls.
  - 🐛 `addServices([...], options?)` resolves services via `ServiceDiscovery` and attaches the typed record to `event.services` (pair with `requestContext`, or use `withServices`, if your services read `serviceContext`).
  - `withServices([...], options?)` bundles both in a single `.use(...)`.

  Also exports an `EventServices<T>` helper type for typing the handler's event.

### Patch Changes

- ✨ [#4](https://github.com/geekmidas/toolbox/pull/4) [`a20be2f`](https://github.com/geekmidas/toolbox/commit/a20be2faa4795600358904b751fa947d3cbb4c45) Thanks [@geekmidas](https://github.com/geekmidas)! - Add and export `AWSScheduledFunction` from `@geekmidas/constructs/crons` (and `/aws`). The CLI's cron handler generator already imported this adaptor, but it was never implemented, so generated cron handlers failed to load. `AWSScheduledFunction` wraps a `Cron` (which extends `Function`) and reuses the Lambda function execution pipeline, including the `runWithRequestContext` wrapper that powers request-scoped logging.

## 3.0.14

### Patch Changes

- 🐛 [#3](https://github.com/geekmidas/toolbox/pull/3) [`42fda53`](https://github.com/geekmidas/toolbox/commit/42fda532bdf4489a3352f6a684f5f30beafccedd) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix stale logger from service initialization

- Updated dependencies [[`42fda53`](https://github.com/geekmidas/toolbox/commit/42fda532bdf4489a3352f6a684f5f30beafccedd)]:
  - @geekmidas/services@1.0.4

## 3.0.13

### Patch Changes

- ✨ [`351f73b`](https://github.com/geekmidas/toolbox/commit/351f73b032bc0742b7f611a9fbcdfc85bbfd69a8) Thanks [@geekmidas](https://github.com/geekmidas)! - Update request context and add support for trpc

- Updated dependencies [[`351f73b`](https://github.com/geekmidas/toolbox/commit/351f73b032bc0742b7f611a9fbcdfc85bbfd69a8)]:
  - @geekmidas/services@1.0.3

## 3.0.12

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

- Updated dependencies [[`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651)]:
  - @geekmidas/audit@2.0.1
  - @geekmidas/cache@1.1.1
  - @geekmidas/db@1.0.2
  - @geekmidas/envkit@1.0.7
  - @geekmidas/errors@1.0.1
  - @geekmidas/events@1.1.3
  - @geekmidas/logger@1.0.2
  - @geekmidas/rate-limit@2.0.1
  - @geekmidas/schema@1.0.2
  - @geekmidas/services@1.0.2

## 3.0.11

### Patch Changes

- [`fb1e721`](https://github.com/geekmidas/toolbox/commit/fb1e721ec38c1b328d41466564c6fa1c9305e80b) Thanks [@geekmidas](https://github.com/geekmidas)! - Return 403 Forbidden instead of 401 Unauthorized when an endpoint's `.authorize()` returns false. Authorization runs after `getSession()`, so by the time it rejects, the caller is already identified — 403 is the correct semantic. Callers that want 401 for missing authentication should throw `UnauthorizedError` from `getSession()` (or `.authorize()`) directly.

## 3.0.10

### Patch Changes

- 🐛 [`aeba918`](https://github.com/geekmidas/toolbox/commit/aeba918fc258f6ccdb96b8273b2bc01bd2190553) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix schema, openapi generation and events testkit

- Updated dependencies [[`aeba918`](https://github.com/geekmidas/toolbox/commit/aeba918fc258f6ccdb96b8273b2bc01bd2190553)]:
  - @geekmidas/events@1.1.2
  - @geekmidas/schema@1.0.1

## 3.0.9

### Patch Changes

- ✨ [`363c67f`](https://github.com/geekmidas/toolbox/commit/363c67fb3c3406bac6823326ab80ba55bff29e31) Thanks [@geekmidas](https://github.com/geekmidas)! - Add dynamic return types

## 3.0.8

### Patch Changes

- ✨ [`0830c6e`](https://github.com/geekmidas/toolbox/commit/0830c6e0d60842526788e0e1f0e78827514ea7b3) Thanks [@geekmidas](https://github.com/geekmidas)! - Add optional sniff support

- Updated dependencies [[`0830c6e`](https://github.com/geekmidas/toolbox/commit/0830c6e0d60842526788e0e1f0e78827514ea7b3)]:
  - @geekmidas/logger@1.0.1

## 3.0.7

### Patch Changes

- ✨ [`79e17a8`](https://github.com/geekmidas/toolbox/commit/79e17a84e630f102023005994d9d45b37f7d9d8f) Thanks [@geekmidas](https://github.com/geekmidas)! - Add msw support for construct testing for ui

## 3.0.6

### Patch Changes

- ✨ [`3941ae6`](https://github.com/geekmidas/toolbox/commit/3941ae6c9027fddb32999b9f98af813a12867877) Thanks [@geekmidas](https://github.com/geekmidas)! - Add db to authorizer

## 3.0.5

### Patch Changes

- [`fba83f3`](https://github.com/geekmidas/toolbox/commit/fba83f3ceee1d058874e62b31e38a9da205a6742) Thanks [@geekmidas](https://github.com/geekmidas)! - Release constructs

## 3.0.4

### Patch Changes

- ✨ [`f005956`](https://github.com/geekmidas/toolbox/commit/f005956573aac6bcdfcc95d2a31c17cf5b9688d4) Thanks [@geekmidas](https://github.com/geekmidas)! - Add params to authorize and decode content type on routes

## 3.0.3

### Patch Changes

- [`a39b41f`](https://github.com/geekmidas/toolbox/commit/a39b41fae9c6cfbde8e6d78bf5a11fbb9e59f67d) Thanks [@geekmidas](https://github.com/geekmidas)! - Use qs to process query params instead of custom solution

## 3.0.2

### Patch Changes

- 🐛 [`317e53e`](https://github.com/geekmidas/toolbox/commit/317e53e91c07bbc23dad3ae81faf573be91cb992) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix v2 cookie loading

## 3.0.1

### Patch Changes

- ✨ [`bfc5a4f`](https://github.com/geekmidas/toolbox/commit/bfc5a4f656445bb389b0532e9d3385d2e66a28fe) Thanks [@geekmidas](https://github.com/geekmidas)! - Add function context and suport for partitions

## 3.0.0

### Patch Changes

- Updated dependencies [[`be4f7a9`](https://github.com/geekmidas/toolbox/commit/be4f7a9bd5de7f08adbca582916d6902e0c24de2)]:
  - @geekmidas/cache@1.1.0
  - @geekmidas/audit@2.0.0
  - @geekmidas/rate-limit@2.0.0

## 2.0.0

### Patch Changes

- ✨ [`83a24de`](https://github.com/geekmidas/toolbox/commit/83a24de902b3fadd98444cab552ecd84f32b6661) Thanks [@geekmidas](https://github.com/geekmidas)! - Add pg-boss event publisher/subscriber, CLI setup and upgrade commands, and secrets sync via AWS SSM
  - ✨ **@geekmidas/events**: Add pg-boss backend for event publishing and subscribing with connection string support
  - ✨ **@geekmidas/cli**: Add `gkm setup` command for dev environment initialization, `gkm upgrade` command with workspace detection, and secrets push/pull via AWS SSM Parameter Store
  - 🐛 **@geekmidas/testkit**: Fix database creation race condition in PostgresMigrator
  - ✨ **@geekmidas/constructs**: Add integration tests for pg-boss with HonoEndpoint

- Updated dependencies [[`83a24de`](https://github.com/geekmidas/toolbox/commit/83a24de902b3fadd98444cab552ecd84f32b6661)]:
  - @geekmidas/events@1.1.0

## 1.1.1

### Patch Changes

- 🔥 [`9ac81f2`](https://github.com/geekmidas/toolbox/commit/9ac81f25fbf3676e39580c916dc0085358af99cb) Thanks [@geekmidas](https://github.com/geekmidas)! - Remove subscriber adaptor from root exports

## 1.1.0

### Minor Changes

- ⚡️ [`73511d9`](https://github.com/geekmidas/toolbox/commit/73511d912062eb0776935168c9f72d42c7c854a6) Thanks [@geekmidas](https://github.com/geekmidas)! - Improve dev script experience and export function tester

## 1.0.5

### Patch Changes

- ⬆️ [`53c39a0`](https://github.com/geekmidas/toolbox/commit/53c39a0ed9244be6ca2ff6ec8e39138a0fc88692) Thanks [@geekmidas](https://github.com/geekmidas)! - Update RLS types

## 1.0.4

### Patch Changes

- 🐛 [`05a6302`](https://github.com/geekmidas/toolbox/commit/05a6302a37ef2285aaf07ee46eeb9135ed658a68) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix lambda function generator to use correct adaptor import

## 1.0.3

### Patch Changes

- 🐛 [`8bdda11`](https://github.com/geekmidas/toolbox/commit/8bdda11f5c0f7c2eaea605befb0eca38ecc56e44) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix iam resolution for authorizers and fixed exported types for envkit

- Updated dependencies [[`8bdda11`](https://github.com/geekmidas/toolbox/commit/8bdda11f5c0f7c2eaea605befb0eca38ecc56e44)]:
  - @geekmidas/envkit@1.0.1

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

### Patch Changes

- Updated dependencies [[`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8)]:
  - @geekmidas/audit@1.0.0
  - @geekmidas/cache@1.0.0
  - @geekmidas/db@1.0.0
  - @geekmidas/envkit@1.0.0
  - @geekmidas/errors@1.0.0
  - @geekmidas/events@1.0.0
  - @geekmidas/logger@1.0.0
  - @geekmidas/rate-limit@1.0.0
  - @geekmidas/schema@1.0.0
  - @geekmidas/services@1.0.0

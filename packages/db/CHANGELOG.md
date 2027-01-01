# @geekmidas/db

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

### Minor Changes

- 🔥 [#169](https://github.com/geekmidas/toolbox/pull/169) [`efd9019`](https://github.com/geekmidas/toolbox/commit/efd9019cd2d8ec93dea462675da3ded175e732ee) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: Toolbox is headless: `@geekmidas/ui` and `@geekmidas/studio` are removed, Telescope serves JSON only, and `gkm dev` serves the declared database as a read-only JSON API
  - ✨ **`@geekmidas/ui` and `@geekmidas/studio` are deprecated and no longer published.** Their last versions are `@geekmidas/ui@9.0.2` and `@geekmidas/studio@9.0.2` (`latest`), and `@geekmidas/ui@10.0.0-alpha.55` and `@geekmidas/studio@10.0.0-alpha.55` on `alpha`. Pin those to keep using them; nothing in toolbox depends on them any more. Studio's data layer lives on in `@geekmidas/db/introspect`; for components, run `npx shadcn@latest add` in your app.
  - **Telescope has no dashboard.** The embedded React UI and its assets are gone, and `createUI` is renamed `createApi`: it serves the same JSON routes under `/api/*` (requests, exceptions, logs, stats, metrics) and nothing else, so the mount point's root and the old dashboard routes now 404. Recorders, storage adapters, the OTLP receiver and the WebSocket feed are unchanged. Replace `createUI(telescope)` with `createApi(telescope)`.
  - ✨ **`@geekmidas/db/introspect`** (new): `listSchemas`, `introspectSchema`, `introspectTable`, a `DataBrowser` for cursor-paged, filtered and sorted rows, and `createIntrospectionHandler`, a fetch-style `(Request) => Promise<Response>` JSON API over them (`/schemas`, `/tables`, `/tables/:name`, `/tables/:name/rows`), read-only and with no HTTP framework dependency. A table with no configured cursor pages by its single-column primary key. Mistakes are named errors: `TableNotFound`, `ColumnNotFound`, `UnsupportedFilterOperator`, `InvalidCursor`.
  - **`decodeCursor` throws `InvalidCursor`** (exported from `@geekmidas/db/pagination`, `/kysely/pagination` and `/objection/pagination`) instead of a plain `Error`; match on the class rather than the message.
  - **`gkm dev` serves the database API at `/__gkm/db`** for the app's declared database, through the client its handlers use, and prints `db /__gkm/db` on the ready line. It replaces the Studio mount at `/__studio`. `gkm build` never includes it. The app needs `@geekmidas/db` installed, which a scaffold with a database already has.
  - 🔥 **The `studio` config option is removed** from `gkm.config.ts` and workspace app config, along with `StudioConfig`. Delete it; there is nothing to configure.
  - **`gkm init` scaffolds no UI package.** Fullstack projects get shadcn/ui components written into the web app (`apps/web/src/components/ui/`, `components.json`, `src/lib/utils.ts`, the theme in its global stylesheet) instead of a `packages/ui` workspace package with Storybook. No template writes `src/config/studio.ts` or depends on `@geekmidas/studio`.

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

### Patch Changes

- [#58](https://github.com/geekmidas/toolbox/pull/58) [`07d1827`](https://github.com/geekmidas/toolbox/commit/07d1827bb0a2a76d04a0fc25a7517df282004137) Thanks [@geekmidas](https://github.com/geekmidas)! - The build and test toolchain moves to its latest versions (tranche 2)
  - **tsx 4.23, tsdown 0.23.** The CLI runs TypeScript through tsx, so its
    `tsx` dependency moves with it.
  - **Vite 8, `@vitejs/plugin-react` 6** for the Studio and Telescope UIs, which
    ship inside those packages.
  - **Vitest 5.** `@geekmidas/testkit` and `@geekmidas/db` require `vitest ~5.0.2`,
    so a project on an older Vitest needs to move with them. A fresh `gkm init`
    already ships Vitest 4+; the scaffold's pin follows with #43.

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

## 1.1.1

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.

## 1.1.0

### Minor Changes

- [#9](https://github.com/geekmidas/toolbox/pull/9) [`e31a60a`](https://github.com/geekmidas/toolbox/commit/e31a60a971366180a0e7bec6e7da56d8f36aa21f) Thanks [@geekmidas](https://github.com/geekmidas)! - Support kysely 0.29.

  kysely 0.29 moved `Migrator` and `FileMigrationProvider` from the root barrel
  (`'kysely'`) to the `'kysely/migration'` subpath. `@geekmidas/testkit`'s
  `PostgresKyselyMigrator` now imports `Migrator` from `'kysely/migration'` and
  its kysely peer becomes `~0.29.4` — consumers must be on kysely 0.29+.

  The library packages that only declare a kysely _peer_ (`db`, `audit`, `studio`,
  `telescope`) don't touch the moved symbols, so their peer range is _widened_ to
  `>=0.28.2 <0.30.0` — they now support both 0.28 and 0.29 (non-breaking).

  `@geekmidas/cli`'s scaffolded `test/globalSetup.ts` template now imports
  `FileMigrationProvider` from `'kysely/migration'` so generated projects work on
  kysely 0.29.

## 1.0.2

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

## 1.0.1

### Patch Changes

- ✨ [`ac041cc`](https://github.com/geekmidas/toolbox/commit/ac041cc459e87107ffb4e508e85c04c3079bf040) Thanks [@geekmidas](https://github.com/geekmidas)! - Add objection pagination and fix secret loading for server apps

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

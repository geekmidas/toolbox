# Custom Constructs and Providers

A package can add a kind of construct gkm does not ship, the provider that
creates it, and the cloud it is created in. An app imports the construct and
uses it like any other: `.dependsOn([news])` hands a handler its client, and a
deploy creates what backs it.

| Write | With | Loaded by |
|---|---|---|
| a construct | `defineConstruct` from `@geekmidas/constructs` | the app |
| a provider | `defineProvider` from `@geekmidas/cli/extend` | the build and the deploy |
| a cloud | `defineCloud` from `@geekmidas/cli/extend` | `gkm login`, provision, CI |

The examples build `@acme/newsletter`, an invented package.

## A construct

```ts
// @acme/newsletter/src/index.ts
import { defineConstruct, providerOption } from '@geekmidas/constructs';
import { z } from 'zod';

export const Newsletter = defineConstruct({
  kind: '@acme/newsletter',
  options: z.object({
    from: z.string(),
    provider: providerOption('@acme/newsletter'),
  }),
  // Build time: what it adds to the manifest.
  declare: ({ id, env }) => [
    { kind: '@acme/newsletter', id, provides: [`${env}_URL`, `${env}_KEY`] },
  ],
  // Run time: what depending on it hands a handler.
  client: ({ env, options }) =>
    new NewsletterClient(env.url, env.key, options.from),
});

// What an app passes as `provider`: a name and options, and no provider code.
export const acme = (options: { region: string }) => ({
  provider: '@acme/newsletter#acme',
  options,
});
```

- `kind` is `<package>/<name>`. The slash is what tells it from a kind gkm
  ships.
- Each key it provides starts with the construct's `env` — `NEWS` for `News` —
  and reaches `client` by role: `NEWS_API_KEY` is `env.apiKey`.
- A provider is named `<package>#<name>`.

`isConstruct(value)` tells a construct from anything else a file exports, by a
registered symbol and the shape. A construct built by another copy of
`@geekmidas/constructs` is still one. A construct written by hand, without
`defineConstruct`, is marked with `markConstruct` from
`@geekmidas/constructs/construct`.

## A cloud

```ts
// @acme/newsletter/src/cloud.ts
import { defineCloud } from '@geekmidas/cli/extend';

export const acmeCloud = defineCloud({
  name: 'acme',
  login: {
    device: {
      start: 'https://auth.acme.dev/device',
      token: 'https://auth.acme.dev/token',
    },
  },
  credentials: ({ env, stored }) => env.ACME_TOKEN ?? stored('acme')?.token,
  ci: { secret: 'ACME_TOKEN' },
});
```

`login` is one of:

| | |
|---|---|
| `{ device: { start, token, clientId?, scope? } }` | A code the person confirms in a browser (RFC 8628). |
| `{ token: { url?, hint? } }` | A token they paste, and where to make one. |
| `async ({ ask, log, token, endpoint }) => ({ token })` | Anything else. |

`gkm login --provider acme` runs it and keeps the result in the CLI's home;
`gkm whoami` lists it and `gkm logout --provider acme` removes it. One sign-in
serves every provider that names the cloud.

`ci` is how a CI job gets a credential: `{ secret }`, the name of a secret in
the stage's GitHub environment, or `{ oidc: { audience? } }`, where
`credentials` exchanges `await idToken()` for one. The deploy workflow exports
the secrets of the clouds a stage is on, and no others.

`aws` and `google` are clouds written the same way.

## A provider

```ts
// @acme/newsletter/src/provider.ts
import { defineProvider } from '@geekmidas/cli/extend';
import { z } from 'zod';
import { acmeCloud } from './cloud';

export const acmeNewsletter = defineProvider({
  kind: '@acme/newsletter',
  name: 'acme',
  cloud: acmeCloud,
  options: z.object({ region: z.string() }),
  async ensure({ construct, stage, options, credential, state, secrets }) {
    let list = state.get('list');
    if (!list) {
      list = await createList(credential, options.region, `${construct.id}-${stage}`);
      state.set('list', { id: list.id, url: list.url });
      secrets.set(`${construct.env}_KEY`, list.key);
    }
    secrets.set(`${construct.env}_URL`, list.url);
  },
  async teardown({ credential, state }) {
    await deleteList(credential, state.get('list').id);
  },
});
```

| Part | |
|---|---|
| `ensure` | Find or create. Every deploy runs it, so it must be safe to run again. |
| `state` | What the provider remembers of this construct, kept with the stage's deploy state. Each value is written as it is set, so a run that fails half way does not forget what it made. Not for secrets. |
| `secrets` | The construct's own keys, in the stage's secrets. Setting any other key fails the deploy, and so does leaving one unset. |
| `teardown` | Delete what `ensure` made. Without it, the record is dropped and the resource is left. |
| `verify` | Optional. A cheap check every deploy runs after `ensure`. |
| `check` | Optional. Refuses options a schema cannot judge, before anything is created. |
| `runtimeKeys` | The keys it writes. All the construct provides, when absent. |
| `credentials` | Only where the cloud's own credential is not what it needs. |

A provider may create a kind gkm ships too: `kind: 'email'`.

The package says where both are, apart from the entry an app bundles:

```json
{
  "name": "@acme/newsletter",
  "exports": { ".": "./dist/index.js" },
  "gkm": { "clouds": "./dist/cloud.js", "providers": "./dist/provider.js" }
}
```

gkm finds the package from the workspace root. A provider whose package is not
installed fails with `ProviderPackageNotFound` and the `pnpm add -D` line.

## Choosing a provider

A construct names its own provider: a value, or a function of the stage.

```ts
import { acme, Newsletter } from '@acme/newsletter';

export const news = new Newsletter('News', {
  from: 'news',
  provider: ({ stage, env }) =>
    stage === 'local' ? 'fake' : acme({ region: env.ACME_REGION }),
});
```

| Value | |
|---|---|
| `{ provider, options? }` | That provider creates it. |
| `'external'` | Nothing is created. You set its keys: `gkm secrets:set`. |
| `'fake'` | The local stage only: the project's own fake. |

`ObjectStorage`, `FileServer`, `Email`, `Inbox`, `MobileApp` and `Maps` take
`provider` as well, so two `Email` constructs on one stage can be on different
providers:

```ts
export const mail = new Email('Mail', {
  templates,
  provider: { provider: 'ses', options: { region: 'eu-west-1' } },
});
```

`env` holds the stage's shared values, the ones `gkm secrets:set` stores.
Reading a key declares it: a stage that does not set it fails with
`News: provider reads ACME_REGION, which stage staging doesn't set`. Nothing of
the machine's own environment is in it.

A construct of a package's kind with no provider for a stage fails
`gkm build --stage` and the deploy with `NoProviderForStage`. A build with no
`--stage` has nothing to ask for and does not check.

`deploy.<kind>.<stage>` is the default for a construct that names none. It is
deprecated, and a provision run says so.

### The stage is typed

`stage` is the union of the workspace's stages, from the `.gkm/stages.d.ts` gkm
writes. Comparing it to a name that is not one is a type error. A tool that
owns the list of stages can write the same augmentation from its own source:

```ts
declare module '@geekmidas/constructs' {
  interface Stages {
    local: 'local';
    deployed: 'staging' | 'production';
  }
}
```

## On the local stage

`'fake'` reads `test/fakes/<id>.ts`, as an external API's fake does:

```ts
// test/fakes/news.ts
import { fake } from '@geekmidas/constructs/external-api';

export default fake.app(app, { credentials: { key: 'fake' } });
```

`NEWS_URL` is where the fake answers, and every other key comes from
`credentials`, by role. `fake.credential({ url, key })` gives values alone,
where nothing has to answer. `gkm dev` serves it without `--fake`, because the
construct asked for it by name.

A kind gkm ships runs on its local container whatever it names, and its
function is not called there.

## Moving and removing

- **Another provider**: the new one creates its own, then the old one's
  `teardown` runs.
- **No longer declared**: `teardown` runs, and its keys and record are removed.
- **`'external'`**: the resource stays, because its keys may still be in use.
- `gkm compose --destroy` tears down every one the stage has. It stops before
  deleting anything if a package or a credential is missing.

A teardown that cannot run in a deploy, because the package was uninstalled or
there is no credential, is reported and its record kept. Remove the construct
and deploy before you uninstall its package.

## From a program

```ts
import { deploy } from '@geekmidas/cli/deploy';

await deploy({
  cwd,
  stage: 'production',
  providers: {
    email: otherEmail({ tenant: 'shop' }),
    '@acme/newsletter': acme({ region: 'eu' }),
  },
  credentials: { acme: token },
});
```

`providers` wins over what each construct names, by kind. `credentials` hands a
cloud's credential in, by the cloud's name or a provider's full one, and the
cloud's own `credentials` is not called.

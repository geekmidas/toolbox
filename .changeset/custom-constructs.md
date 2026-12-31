---
'@geekmidas/cli': minor
'@geekmidas/cloud': minor
'@geekmidas/constructs': minor
'@geekmidas/envkit': minor
'@geekmidas/manifest': minor
---

:sparkles: Custom constructs and providers from a package.

- `defineConstruct` adds a kind of construct (`@acme/newsletter`). `defineProvider` and `defineCloud`, from `@geekmidas/cli/extend`, add what creates it and how gkm signs in. `gkm login --provider <cloud>` works for a package's cloud.
- A construct chooses its own provider with `provider`: a value, or a function of `{ stage, env }`. Two constructs of one kind can be on different providers on the same stage.
- `deploy()` takes `providers`, which win over the constructs' own, and clouds' credentials by name.
- `isConstruct` is the one check for a construct, by a registered symbol and its shape. A construct written by hand needs `markConstruct`; without it, discovery fails with `ConstructIncomplete`.
- `deploy.<kind>.<stage>` is deprecated. It is the default for a construct that names no provider.

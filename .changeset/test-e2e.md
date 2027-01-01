---
'@geekmidas/cli': minor
'@geekmidas/constructs': minor
---

`gkm test --e2e` runs `.e2e.ts` files against every app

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

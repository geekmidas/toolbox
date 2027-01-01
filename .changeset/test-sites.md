---
'@geekmidas/cli': minor
'@geekmidas/constructs': minor
'@geekmidas/testkit': minor
---

`#test` draws a site's screens and opens it in Chrome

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

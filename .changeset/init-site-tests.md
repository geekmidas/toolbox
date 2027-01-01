---
'@geekmidas/cli': minor
---

`gkm init` sets up screen tests, journeys and e2e tests

A new fullstack project comes with one of each, passing: a screen test in the
web app, a journey in the admin app, and `e2e/sign-in.e2e.ts`. Its CI installs
Chrome and runs the e2e tests after the suite.

- Vite sites listen on every interface, so the local edge reaches them on
  Linux. An existing site needs `server: { host: true }` for the same.
- Joining with an email that belongs to another sign-in answers
  `email_claimed` rather than failing in the database.

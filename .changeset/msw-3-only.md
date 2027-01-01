---
'@geekmidas/constructs': minor
'@geekmidas/cli': minor
---

Require MSW 3, and keep feature tests off the real network

- **`@geekmidas/constructs/testing` needs `msw@^3.0.9`.** MSW 2 is no longer
  supported. `gkm init` gives new projects MSW 3.
- **A `featureTest` request nothing answers now fails.** It fails with
  `UnhandledTestRequest`, which names the method and URL. Before, it reached
  the real network. Services on this machine are still let through, now by any
  of its addresses, so requests to a test bucket at the LAN address are too.

In your own tests, rename MSW's `onUnhandledRequest` to `onUnhandledFrame`:
MSW 3 ignores the old name without an error, so a server listening with
`onUnhandledRequest: 'error'` lets unmocked requests through.

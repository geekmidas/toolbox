---
'@geekmidas/testkit': patch
'@geekmidas/constructs': patch
---

A test reads its own email, and a second browser is its own person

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

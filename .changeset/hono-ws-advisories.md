---
'@geekmidas/auth': patch
'@geekmidas/cli': patch
'@geekmidas/constructs': patch
'@geekmidas/telescope': patch
---

Raise `hono` to 4.13.28 and `ws` to 8.23.4, past published advisories against
the versions before them. The peer ranges start there too, so
`gkm upgrade --all` moves a project's own copies.

---
"@geekmidas/cli": patch
---

Pass the resolved local CA to Node backend dev servers at process startup so server-side requests to local HTTPS surfaces can verify their certificates.

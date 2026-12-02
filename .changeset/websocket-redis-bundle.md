---
'@geekmidas/constructs': patch
---

Fix startup for Redis-backed WebSocket servers in split production bundles by loading the ioredis constructor from its default export.

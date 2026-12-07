---
'@geekmidas/cli': patch
---

Patch the Postgres image a Compose stage builds for point-in-time recovery, so it passes the deploy's image scan. The build upgrades the base image's Alpine packages, replaces its `gosu` with Alpine's `su-exec` (the entrypoint still drops to `postgres` the same way), and builds WAL-G v3.0.10, stamped with its release rather than a `v0.0.0` pseudo-version that scanners matched against an advisory fixed in WAL-G 1.1. The backups image gets the same WAL-G.

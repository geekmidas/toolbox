---
"@geekmidas/cli": patch
---

Build WAL-G v3.0.11 with golang.org/x/net v0.64.0 to fix CVE-2026-97044 and CVE-2026-97047 in both PITR images. Allow a stage to select its own WAL-G release through `deploy.backups.<stage>.pitr.walGVersion`.

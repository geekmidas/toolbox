---
'@geekmidas/cli': patch
---

Refresh Alpine packages when building the Compose backup image. Remove the base image's unused `gosu` binary because the backup runner starts directly as the `postgres` user.

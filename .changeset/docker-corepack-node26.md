---
'@geekmidas/cli': patch
---

Generated Dockerfiles install corepack from npm before enabling it. Node 25
stopped bundling corepack, so on the default Node 26 base image
`corepack enable` exited 127 and every pnpm or yarn image failed to build.

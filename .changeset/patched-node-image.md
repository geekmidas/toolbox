---
'@geekmidas/cli': minor
---

Generated Dockerfiles default to `node:26.13.1-alpine`, the latest Node 26 LTS security release, instead of a floating tag. A cached or older image can no longer put a build below the patched version, and the Dockerfile shows which version it runs. Server bundles are built with `--target=node26`.

The image is a `NODE_IMAGE` build argument, so you can pick another image without regenerating anything: set `build.args.NODE_IMAGE` on the app in your own `docker-compose.yml`, or pass `docker build --build-arg NODE_IMAGE=…`.

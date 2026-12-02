---
'@geekmidas/cli': minor
---

Scan final Docker images by default with Trivy 0.76.2 before push or deployment. High or critical vulnerabilities and scanner errors stop the command. Install Trivy 0.76.2 on PATH or pass `--skip-image-scan` to skip scanning with a warning.

Generated Dockerfiles also bootstrap Corepack when the base image omits it, as Node 26 Alpine does.

Use Node 26.14.0 and apply Alpine package updates in final Node images. Generated Vite images serve static files through Alpine’s NGINX package, with gzip, zstd and the SPA fallback. Generated Next.js projects use Next.js 16.4.6.

Update Vite and the CLI workspace dependencies to clear the high and critical findings reported by the new audit.

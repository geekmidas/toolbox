---
"@geekmidas/cli": patch
---

Use one Buildx path for generated images, including Compose apps, WAL-G Postgres and backups. Every build refreshes base images and reruns Alpine package upgrades while keeping earlier layers eligible for caching. Compose starts the generated image tags with builds disabled.

---
'@geekmidas/cli': minor
---

Set the minimum Docker image vulnerability severity with `--image-scan-severity`. Use `--notify-image-scan` to continue after findings and optionally send a Slack alert through `GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL`. Use `--skip-scan-error` to warn and continue if a scan fails. The reusable deploy workflow accepts the same settings.

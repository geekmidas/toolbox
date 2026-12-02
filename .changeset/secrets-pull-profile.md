---
"@geekmidas/cli": patch
---

Accept `--stage`, `--profile` and `--project` globally. Commands that require a stage still require it. This also lets `gkm secrets:pull --profile <name>` select the AWS profile for the source stage's secrets store.

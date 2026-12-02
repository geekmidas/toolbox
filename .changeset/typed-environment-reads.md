---
"@geekmidas/cli": patch
"@geekmidas/constructs": patch
"@geekmidas/envkit": patch
"@geekmidas/manifest": patch
---

Return environment read metadata as an `Environment` record from handler
`getEnvironment()` and CLI app sniffing. Generated handler metadata uses the same
record. Check each entry's `required` field to identify optional reads. The
`markOptional` and `--mark-optional` options were removed.

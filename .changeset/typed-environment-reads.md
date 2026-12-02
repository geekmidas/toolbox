---
"@geekmidas/cli": patch
"@geekmidas/cloud": patch
"@geekmidas/constructs": patch
"@geekmidas/envkit": patch
"@geekmidas/manifest": patch
---

Return environment read metadata as an `Environment` record from handler
`getEnvironment()` and CLI app sniffing. Generated handler metadata uses the same
record. Check each entry's `required` field to identify optional reads. The
`markOptional` and `--mark-optional` options were removed.

For handwritten SST configuration, use an `Environment` record when a read is optional. An array of names represents required reads.

Custom implementations of the structural `Construct` interface now implement `environment(reader)`. Return the environment values the requesting side receives, or an empty record when it receives none.

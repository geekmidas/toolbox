---
"@geekmidas/cli": patch
---

`run()` no longer lets an option passed as `undefined` replace its default. `buildImage()` passed `stdio: undefined` when its caller gave none, so Node piped all three streams and nothing read stderr: `gkm docker --build` hung on BuildKit's progress until its timeout. Builds stream their output to the terminal again.

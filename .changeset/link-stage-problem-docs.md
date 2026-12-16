---
"@geekmidas/cli": patch
"@geekmidas/cloud": patch
"@geekmidas/constructs": patch
"@geekmidas/manifest": patch
---

Declare API error documentation on a site with `.documentsErrorsOf(api, { path })`. Error responses and OpenAPI use the site’s planned URL for the current stage without adding an app dependency. Migrate the alpha object form of `typeBase` to the site's declaration; string prefixes for external documentation still work.

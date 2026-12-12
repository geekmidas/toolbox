---
"@geekmidas/constructs": patch
"@geekmidas/errors": patch
---

Export `InputValidationFailure` so handlers can report invalid request fields using the surface's schema validation response. Handlers can supply issues and an optional message, and the surface supplies the status, code, and response format.

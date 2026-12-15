---
"@geekmidas/errors": patch
"@geekmidas/constructs": patch
"@geekmidas/cli": patch
---

Declare a refusal's message with its code and throw named HTTP errors with the code and details. The response and OpenAPI use the declared message, and generated clients narrow details by code. Development and tests diagnose undeclared codes, and production uses the configured fallback for the status.

---
'@geekmidas/constructs': minor
---

`BetterAuth` takes `cors: { maxAge, allowHeaders, exposeHeaders }`, as a `RestApi` does. The origins are still the trusted origins the graph derives, and credentials are still always allowed; `exposeHeaders` lets a browser read a header such as `Retry-After` off the auth server's responses, so a sign-in form can count down a rate limit.

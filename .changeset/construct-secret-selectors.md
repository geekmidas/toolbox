---
'@geekmidas/cli': minor
---

Add `secrets:add --construct Shipping` to enter credentials for one external API. The CLI confirms replacement, prompts from the construct's schema, and offers typed choices for enums and discriminated unions. Use `secrets:show --construct Shipping` for a construct's stored values or `secrets:show --id SHIPPING_CREDENTIALS` for a single key. Both selectors require `--reveal` to display values in full.

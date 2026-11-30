---
'@geekmidas/cli': minor
'@geekmidas/constructs': minor
'@geekmidas/manifest': minor
---

:sparkles: `FileServerClient.purge(...paths)` clears a file server's CDN cache (#588)

A file server's client can now tell the CDN in front of it to forget paths, typed to the open patterns as `url()` is (a trailing `/*` is a prefix):

```ts
await services.uploads.delete('brand/logo.png');
await services.uploads.purge('brand/logo.png', 'brand/dark/*');
```

- On a stage the `s3` provider serves through CloudFront, it is one `CreateInvalidation` of exactly those paths on the file server's own distribution, with a caller reference unique to the call.
- Without a CDN (`cdn: false`, `gkm dev`, `gkm test`, MinIO) it resolves and does nothing: there is no cache to clear, and a test needs no fake for it.
- A path no open pattern admits is refused with `NotOpen`.

The deploy provides everything it needs, and nothing is set by hand. The `s3` provider writes each distribution's id into the stage's secrets as `<FILESERVER>_CDN_DISTRIBUTION_ID` (`providedKeyFor(id, 'file-server', 'cdnDistributionId')`), which every process with an edge to the bucket is handed beside the bucket's connection, and grants the bucket's IAM user `cloudfront:CreateInvalidation` on exactly its file servers' distributions. A stage that switches to `cdn: false` has the key removed.

`purge()` loads `@aws-sdk/client-cloudfront`, a new optional peer of `@geekmidas/constructs`, only when there is a CDN to clear: an app that purges on an `s3` stage installs it.

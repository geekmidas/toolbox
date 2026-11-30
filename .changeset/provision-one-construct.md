---
'@geekmidas/cli': minor
---

`gkm provision --id`, and builds that provision what they read

- `gkm provision --stage <stage> --id <construct>` provisions that construct
  alone. Only its kind's provider runs, so only its credentials are asked
  for: a Maps key needs no DNS token and makes no bucket. `--id` is
  repeatable. Naming a file server provisions its bucket. Nothing outside the
  selection is created, changed or retired. An unknown id fails with
  `NotProvisionable`, which lists the ids that can be provisioned.
- `gkm compose --build` provisions the constructs a site's image reads (a Maps
  browser key, a file server's address, a bucket's signed origin) when the
  stage has not made them yet. A site that starts using Maps now builds on the
  release that adds it, instead of failing before the deploy that would make
  its key. A build that finds every key takes no lock. The generated compose
  workflow's build job now signs in to Google Cloud and has the DNS tokens.
- `StageSecretMissing` for a key a provider makes names the command that makes
  it (`gkm provision --stage staging --id Maps`), instead of saying nothing can
  derive it. Provider hints name `gkm provision` rather than `gkm deploy`.

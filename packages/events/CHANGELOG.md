# @geekmidas/events

## 10.0.0-alpha.228

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.228

## 10.0.0-alpha.227

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.227

## 10.0.0-alpha.226

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.226

## 10.0.0-alpha.225

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.225

## 10.0.0-alpha.224

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.224

## 10.0.0-alpha.223

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.223

## 10.0.0-alpha.222

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.222

## 10.0.0-alpha.221

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.221

## 10.0.0-alpha.220

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.220

## 10.0.0-alpha.219

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.219

## 10.0.0-alpha.218

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.218

## 10.0.0-alpha.217

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.217

## 10.0.0-alpha.216

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.216

## 10.0.0-alpha.215

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.215

## 10.0.0-alpha.214

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.214

## 10.0.0-alpha.213

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.213

## 10.0.0-alpha.212

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.212

## 10.0.0-alpha.211

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.211

## 10.0.0-alpha.210

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.210

## 10.0.0-alpha.209

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.209

## 10.0.0-alpha.208

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.208

## 10.0.0-alpha.207

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.207

## 10.0.0-alpha.206

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.206

## 10.0.0-alpha.205

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.205

## 10.0.0-alpha.204

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.204

## 10.0.0-alpha.203

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.203

## 10.0.0-alpha.202

### Minor Changes

- [#587](https://github.com/geekmidas/toolbox/pull/587) [`f613b81`](https://github.com/geekmidas/toolbox/commit/f613b81014fa0f8e0f85c93ac01ca407dd779f5d) Thanks [@geekmidas](https://github.com/geekmidas)! - Webhooks are delivered, signed, retried and recorded

  `worker.webhooks(billingHooks)` returns `{ deliver, sweep }`, exported as
  `export const { deliver: deliverBilling, sweep: retryBilling } = …`. `deliver`
  subscribes to the construct's topic and, in one transaction, writes a pending
  delivery for each active subscription that wants the event, then attempts it.
  `sweep` is a cron (`rate(1 minute)` unless given) that claims due deliveries
  `FOR UPDATE SKIP LOCKED` and tries them again: at once, then 1m, 5m, 30m, 2h,
  5h, 10h and 10h, after which a delivery is abandoned.

  Requests are signed per Standard Webhooks (`webhook-id`, `webhook-timestamp`,
  `webhook-signature`, both secrets during a rotation) with a
  `{ id, type, occurredAt, payload }` body. The default transport refuses
  private and reserved addresses as it connects, follows no redirect, times out
  after 10 s and reads 64 KiB at most. A 2xx delivers, a 410 disables the
  subscription, and five abandoned deliveries in a row (`disableAfter`) disable
  it too. Every attempt is recorded. `services.<hooks>.deliveries()` lists them
  and `redeliver(id)` sends one again under the same id.

  The construct publishes its lifecycle on a topic it owns, `hooks.events`:
  `delivery.succeeded`, `delivery.failed`, `delivery.abandoned`,
  `subscription.disabled` and `secret.rotated`. The delivered event types moved
  from `hooks.events` to `hooks.eventTypes`. Time comes from `hooks.clock` and
  requests go through `hooks.transport`, both swappable in tests. `deliverEvent`
  and `sweepDue` are exported from `@geekmidas/constructs/webhooks`.

  `verifyWebhook(secret, request)` from `@geekmidas/client/webhooks` checks a
  delivery with WebCrypto and returns its typed event.

  Each message a topic publishes now carries an `id`, stamped once by the
  topic's publisher: a broker's redelivery keeps it, and a second occurrence with
  the same payload gets its own. A webhook delivery is keyed on it, so each
  occurrence is sent once to each subscription — never dropped as a duplicate of
  an earlier one, never sent twice because the broker redelivered it.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.202

## 10.0.0-alpha.201

### Patch Changes

- Updated dependencies [[`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19), [`3006562`](https://github.com/geekmidas/toolbox/commit/3006562840b0ec6239d0e8c4dbee31f2544e1b19)]:
  - @geekmidas/schema@10.0.0-alpha.201

## 10.0.0-alpha.200

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.200

## 10.0.0-alpha.199

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.199

## 10.0.0-alpha.198

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.198

## 10.0.0-alpha.197

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.197

## 10.0.0-alpha.196

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.196

## 10.0.0-alpha.195

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.195

## 10.0.0-alpha.194

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.194

## 10.0.0-alpha.193

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.193

## 10.0.0-alpha.192

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.192

## 10.0.0-alpha.191

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.191

## 10.0.0-alpha.190

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.190

## 10.0.0-alpha.189

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.189

## 10.0.0-alpha.188

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.188

## 10.0.0-alpha.187

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.187

## 10.0.0-alpha.186

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.186

## 10.0.0-alpha.185

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.185

## 10.0.0-alpha.184

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.184

## 10.0.0-alpha.183

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.183

## 10.0.0-alpha.182

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.182

## 10.0.0-alpha.181

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.181

## 10.0.0-alpha.180

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.180

## 10.0.0-alpha.179

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.179

## 10.0.0-alpha.178

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.178

## 10.0.0-alpha.177

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.177

## 10.0.0-alpha.176

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.176

## 10.0.0-alpha.175

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.175

## 10.0.0-alpha.174

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.174

## 10.0.0-alpha.173

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.173

## 10.0.0-alpha.172

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.172

## 10.0.0-alpha.171

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.171

## 10.0.0-alpha.170

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.170

## 10.0.0-alpha.169

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.169

## 10.0.0-alpha.168

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.168

## 10.0.0-alpha.167

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.167

## 10.0.0-alpha.166

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.166

## 10.0.0-alpha.165

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.165

## 10.0.0-alpha.164

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.164

## 10.0.0-alpha.163

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.163

## 10.0.0-alpha.162

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.162

## 10.0.0-alpha.161

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.161

## 10.0.0-alpha.160

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.160

## 10.0.0-alpha.159

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.159

## 10.0.0-alpha.158

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.158

## 10.0.0-alpha.157

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.157

## 10.0.0-alpha.156

### Minor Changes

- 🐛 [#384](https://github.com/geekmidas/toolbox/pull/384) [`66e2a01`](https://github.com/geekmidas/toolbox/commit/66e2a010081a266441770f0a6fb70eb885f7f647) Thanks [@geekmidas](https://github.com/geekmidas)! - Optional peers are imported only by the entry that needs them, and alpha ranges no longer resolve to the stray `10.0.0` (#371)
  - 🐛 **The alpha line stays on the alpha line.** `@geekmidas/*@10.0.0`, published by mistake from the v9 branch, outranks every `10.0.0-alpha.N`, so `~10.0.0-alpha.N` and `^10.0.0-alpha.N` resolved to it, deprecated or not. A prerelease now names its `@geekmidas` siblings as `>=10.0.0-alpha.N <10.0.0` in the published manifest, `gkm init` writes the same range, and `gkm upgrade` moves a project's `~`/`^` alpha ranges to it.
  - **A release can't leave the wrong branch.** The publish step refuses a version that is not a prerelease while the packages are in prerelease mode, and a version outside the major a `vN` branch is named for.
  - **`@geekmidas/constructs`**: `./aws`, `./crons`, `./endpoints`, `./subscribers`, `./worker`, `./websocket-api`, `./database/kysely`, `./cache`, `./email` and `./testing` no longer import `@geekmidas/audit`, `@geekmidas/db`, `@geekmidas/cache`, `@geekmidas/emailkit`, `@geekmidas/storage`, `hono`, `ws`, `ioredis`, `better-auth` or the AWS SNS/SQS SDKs when they load. Each is loaded when the construct that uses it runs, and a missing one throws `OptionalPeerMissing` naming the package to install. SNS push subscribers verify messages through `@geekmidas/events/sns/message`, which needs no AWS SDK.
  - ✨ **`@geekmidas/events`**: new `./sns/message` entry, receiving what SNS pushes to an HTTP endpoint (verify, confirm, `toSnsEvent`) without the AWS SDK. `./sns` still exports all of it.
  - **`@geekmidas/audit`**: `./memory` no longer needs `@geekmidas/cache`.
  - **`@geekmidas/telescope`**: `./hono` and `./server/hono` flush telemetry only when OpenTelemetry is installed.
  - **`@geekmidas/testkit`**: `./mailbox` loads `@geekmidas/emailkit` only when it reads mail, and throws `MailboxNeedsEmailkit` without it.
  - Each package README lists which entries need which optional peers.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.156

## 10.0.0-alpha.155

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.155

## 10.0.0-alpha.154

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.154

## 10.0.0-alpha.153

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.153

## 10.0.0-alpha.152

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.152

## 10.0.0-alpha.151

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.151

## 10.0.0-alpha.150

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.150

## 10.0.0-alpha.149

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.149

## 10.0.0-alpha.148

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.148

## 10.0.0-alpha.147

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.147

## 10.0.0-alpha.146

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.146

## 10.0.0-alpha.145

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.145

## 10.0.0-alpha.144

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.144

## 10.0.0-alpha.143

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.143

## 10.0.0-alpha.142

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.142

## 10.0.0-alpha.141

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.141

## 10.0.0-alpha.140

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.140

## 10.0.0-alpha.139

### Patch Changes

- Updated dependencies [[`044f04e`](https://github.com/geekmidas/toolbox/commit/044f04e44508c32976a795172c036b21631d1f43)]:
  - @geekmidas/schema@10.0.0-alpha.139

## 10.0.0-alpha.138

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.138

## 10.0.0-alpha.137

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.137

## 10.0.0-alpha.136

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.136

## 10.0.0-alpha.135

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.135

## 10.0.0-alpha.134

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.134

## 10.0.0-alpha.133

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.133

## 10.0.0-alpha.132

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.132

## 10.0.0-alpha.131

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.131

## 10.0.0-alpha.130

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.130

## 10.0.0-alpha.129

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.129

## 10.0.0-alpha.128

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.128

## 10.0.0-alpha.127

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.127

## 10.0.0-alpha.126

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.126

## 10.0.0-alpha.125

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.125

## 10.0.0-alpha.124

### Minor Changes

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`3e51741`](https://github.com/geekmidas/toolbox/commit/3e51741d5fd226622cd4be16749a482fd20d4e34) Thanks [@geekmidas](https://github.com/geekmidas)! - Against SNS itself, the deploy owns a server's push subscriptions

  A server subscribed its own routes to SNS at startup and confirmed each by
  visiting its `SubscribeURL`. That needed `sns:Subscribe`, `Unsubscribe` and
  `SetSubscriptionAttributes` at runtime, and a subscription confirmed that way
  can be removed by anyone holding the `UnsubscribeURL` every notification
  carries.

  **Behaviour change:** against SNS itself (an `sns://` string with no
  `endpoint`), a server no longer subscribes anything. It mounts a subscriber's
  route only when `GKM_SNS_SUBSCRIPTIONS` — a JSON object of subscriber export →
  subscription ARN, handed over by the deploy — has one for it; a subscriber
  without one is logged and reported as failed. Confirmations go through the
  `ConfirmSubscription` API with `AuthenticateOnUnsubscribe`, so only the
  topic's owner can unsubscribe a route, and the runtime needs only
  `sns:ConfirmSubscription` on its topic. A notification whose
  `x-amz-sns-subscription-arn` header names another subscription is refused
  (defence in depth: SNS does not sign its headers). Against an emulator nothing
  changes: the server still subscribes itself.
  - `@geekmidas/events/sns`: `reconcileHttpSubscriptions(connection, { endpoints,
ownedHost })` converges a topic's HTTP subscriptions for a deploy and answers
    `{ subscriptions, pending, removed }`. ARNs are answered while still pending
    and stay stable across runs, and a re-run resends pending confirmations. It
    also removes this host's subscriptions that are no longer wanted.
    `confirmSubscription(connection, message)` confirms as the topic owner.
    `subscribeHttpEndpoint` and the reconciler take an explicit `filterPolicy`
    and `filterPolicyScope` (`MessageBody` for messages with no `type`
    attribute).
  - `@geekmidas/constructs/subscribers`: `SnsPushSubscriberAdaptor` takes
    `subscriptionArn` and a `confirm` hook, and `handle(body, { subscriptionArn })`.
  - `gkm compose`: a worker SNS pushes to is handed `GKM_SNS_SUBSCRIPTIONS` from
    the stack's new `pushSubscriptions` input in place of
    `GKM_SUBSCRIBER_PUSH_URL`, and a pushed subscriber without a recorded ARN
    fails with `PushSubscriptionMissing`.

### Patch Changes

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`935f5e2`](https://github.com/geekmidas/toolbox/commit/935f5e2449d9527da9a63465e0da30888e8114ff) Thanks [@geekmidas](https://github.com/geekmidas)! - Object events: subscribers that run when a bucket's objects change

  `worker.objects(bucket).on(['object.created'], { prefix, suffix }).handle(…)`
  binds a handler to an `ObjectStorage`. It is handed `objects` (each
  `{ bucket, key, size?, etag?, versionId? }`, with the key decoded) and
  `events` (the same objects with their `object.created` / `object.deleted`
  type). It compiles down to a topic subscriber, so it runs through the same
  Lambda, SNS push, polled and test adaptors.
  - `@geekmidas/storage/events` reads an S3 or MinIO notification body into
    object messages (`toObjectEvents`): it decodes form-encoded keys, reads
    `s3:TestEvent` as no event, and throws `ObjectNotificationMalformed` on
    anything else. `matchesObjectFilter` is the prefix/suffix test.
  - The adaptors read what the storage sends and filter by event, prefix and
    suffix themselves. Their filter is final, whatever the source filtered.
  - The manifest nests a bucket's subscribers in its `objects` node
    (`subscribers`, with `events`, `prefix`, `suffix`). The handler's process
    reads `<BUCKET>_EVENTS_CONNECTION_STRING`, and is not given the bucket's URL
    unless it also depends on the bucket.
  - A server build includes the SNS push route whenever a bucket has
    subscribers, even when the app's own events go through pg-boss. A bucket's
    push subscription sets no `type` filter policy (`subscribeHttpEndpoint`'s
    `events` is now optional).
  - The build refuses `ObjectSubscriberFeedsItself`: a subscriber that depends
    on the bucket it watches and watches every key in it.
  - Discovery's per-worker subscribers are now `{ name, connectionKey }`, so a
    compose worker gets its push host for a bucket's events as for a topic's.
  - 🔥 In a `featureTest`, an upload or delete through the bucket's client is
    delivered to its subscribers, and `objects(bucket).emit(...)` reports
    changes the app never sees, such as a presigned upload.

- [#283](https://github.com/geekmidas/toolbox/pull/283) [`e53270f`](https://github.com/geekmidas/toolbox/commit/e53270fd8ee151fa2c04412fb6a48e8355e4ec07) Thanks [@geekmidas](https://github.com/geekmidas)! - An S3 bucket's changes reach a compose worker, wired by the deploy

  For each bucket a subscriber watches on a stage whose objects are on `s3`,
  the deploy now creates, in the stage's account:
  - an SNS topic `<bucket>-events` that only that bucket may publish to;
  - a dead-letter queue `<bucket>-events-dlq` for what SNS gives up delivering;
  - the bucket's notification entry `gkm-<Bucket>`, merged so that entries
    added by hand are kept;
  - `<BUCKET>_EVENTS_CONNECTION_STRING`, signed by the bucket's own access key,
    whose policy gains `sns:ConfirmSubscription` on that topic alone;
  - one HTTP subscription per subscriber, at
    `https://<worker>.<domain>/__gkm/subscribers/<export>`, failing over to the
    queue.

  The subscription ARNs are recorded in the stage's state and handed to each
  worker as `GKM_SNS_SUBSCRIPTIONS`. Once the workers are healthy, the deploy
  has SNS resend any pending confirmation and waits for it. A subscription no
  subscriber wants any more is unsubscribed. The GitHub deploy role gains the
  SNS, SQS and bucket-notification actions this takes.

  `SNSConnection` accepts a credential provider as well as static keys.

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.124

## 10.0.0-alpha.123

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.123

## 10.0.0-alpha.122

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.122

## 10.0.0-alpha.121

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.121

## 10.0.0-alpha.120

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.120

## 10.0.0-alpha.119

### Patch Changes

- Updated dependencies [[`7880ca2`](https://github.com/geekmidas/toolbox/commit/7880ca23699651af20f36d1ae947b60e5fd37282)]:
  - @geekmidas/schema@10.0.0-alpha.119

## 10.0.0-alpha.118

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.118

## 10.0.0-alpha.117

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.117

## 10.0.0-alpha.116

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.116

## 10.0.0-alpha.115

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.115

## 10.0.0-alpha.114

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.114

## 10.0.0-alpha.113

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.113

## 10.0.0-alpha.112

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.112

## 10.0.0-alpha.111

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.111

## 10.0.0-alpha.110

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.110

## 10.0.0-alpha.109

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.109

## 10.0.0-alpha.108

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.108

## 10.0.0-alpha.107

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.107

## 10.0.0-alpha.106

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.106

## 10.0.0-alpha.105

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.105

## 10.0.0-alpha.104

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.104

## 10.0.0-alpha.103

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.103

## 10.0.0-alpha.102

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.102

## 10.0.0-alpha.101

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.101

## 10.0.0-alpha.100

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.100

## 10.0.0-alpha.99

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.99

## 10.0.0-alpha.98

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.98

## 10.0.0-alpha.97

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.97

## 10.0.0-alpha.96

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.96

## 10.0.0-alpha.95

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.95

## 10.0.0-alpha.94

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.94

## 10.0.0-alpha.93

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.93

## 10.0.0-alpha.92

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.92

## 10.0.0-alpha.91

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.91

## 10.0.0-alpha.90

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.90

## 10.0.0-alpha.89

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.89

## 10.0.0-alpha.88

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.88

## 10.0.0-alpha.87

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.87

## 10.0.0-alpha.86

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.86

## 10.0.0-alpha.85

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.85

## 10.0.0-alpha.84

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.84

## 10.0.0-alpha.83

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.83

## 10.0.0-alpha.82

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.82

## 10.0.0-alpha.81

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.81

## 10.0.0-alpha.80

### Minor Changes

- [#208](https://github.com/geekmidas/toolbox/pull/208) [`f3638fb`](https://github.com/geekmidas/toolbox/commit/f3638fb116f7aeebbbb29c8f06deaa7813cc760e) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: One trace from a request through a queue to the worker: every events driver
  (pg-boss, SNS, SQS, RabbitMQ, basic) wraps each publish in a PRODUCER span and
  carries its W3C trace context in the message — SQS/SNS message attributes,
  RabbitMQ headers, or pg-boss job data under the reserved key `__gkmTrace`,
  which is removed before a handler sees the payload. Consumers run each job in a
  CONSUMER span that continues it (a message without context starts a new
  trace), Lambda queue and subscriber adaptors do the same from their records,
  and each cron run is a root trace of its own. The constructs record their own
  spans: a span per database query (`select orders`, with `db.system`, `db.name`,
  `db.operation`, never parameter values), `cache.get`/`set`/`delete` with
  hit/miss on the Redis and Postgres drivers, `storage.presign`/`put`/`delete`,
  `email.send`, and a span per `ExternalApi` client call. Everything goes through
  the global `@opentelemetry/api` and is a no-op without a registered provider.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.80

## 10.0.0-alpha.79

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.79

## 10.0.0-alpha.78

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.78

## 10.0.0-alpha.77

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.77

## 10.0.0-alpha.76

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.76

## 10.0.0-alpha.75

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.75

## 10.0.0-alpha.74

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.74

## 10.0.0-alpha.73

### Patch Changes

- [#196](https://github.com/geekmidas/toolbox/pull/196) [`5db7b84`](https://github.com/geekmidas/toolbox/commit/5db7b84aba6455989163abcd2c203b6dc28b7cb3) Thanks [@geekmidas](https://github.com/geekmidas)! - A Worker is its own deploy unit on a server target

  `gkm build --provider server --production` now writes an entry for each `Worker` that has crons, queue consumers or topic subscribers, in the app whose directory holds that work, and bundles it to `.gkm/server/dist/worker-<worker>.mjs`. It registers the drivers its target needs, starts every cron (through pg-boss), consumer and subscriber the worker owns, and serves only `GET /health` on `PORT`: `200` when every consumer started and every broker connection answers, `503` otherwise. On `SIGTERM` it stops pulling messages and scheduling crons, lets the handlers in flight finish, closes its broker connections and database pools, and exits `0` within `GKM_SHUTDOWN_TIMEOUT_MS` (default 8000), or `1` at the deadline.

  `gkm docker` writes a Dockerfile per worker (`.gkm/docker/Dockerfile.<worker>`), built inside Docker like a backend's, with credentials from the `gkm_credentials` BuildKit secret; the runner is the bundle on `node` with `tini` and a `HEALTHCHECK` on `/health`.

  `gkm compose` runs each worker as a service with no Caddy route and no published port, `restart: unless-stopped`, log rotation, its own `0600` env file holding exactly the keys its constructs read, and `depends_on` the stack's infrastructure; it starts after migrations, the plan lists it, and `verify` waits for its Docker health check. Dokploy deploys each worker as an application with no domain after the backends, checked by Dokploy's status and rolled back like any app. A worker with topic subscribers in a build whose broker is SNS fails with `WorkerSubscribersNeedPush`.

  The generated `queues.ts`, `subscribers.ts` and `crons.ts` no longer install their own `SIGTERM` handlers; they export `stopQueues`, `stopSubscribers` and `stopCrons`, and a status function each, for the entry that runs them. pg-boss connections name themselves to Postgres with `GKM_APP_NAME` when it is set.

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.73

## 10.0.0-alpha.72

### Minor Changes

- [#195](https://github.com/geekmidas/toolbox/pull/195) [`b55a94c`](https://github.com/geekmidas/toolbox/commit/b55a94ceb3d07f1e0b336fb34503a1566177e624) Thanks [@geekmidas](https://github.com/geekmidas)! - :boom: Event brokers are drivers, registered by the entry point, so a bundle carries only its own broker
  - 🐛 **`registerEventsDriver(driver)`.** `Publisher`, `Subscriber` and `EventConnectionFactory` pick a broker by the connection string's scheme from a registry instead of a literal `import()` per broker. esbuild followed every one of those, so `gkm build --provider server --production` failed with `Could not resolve "pg-boss"` / `"amqplib"` for a project that had not installed every broker (#192). Each broker's subpath exports its driver and is the only module that imports its peer dependency: `basicEventsDriver` (`/basic`), `pgbossEventsDriver` (`/pgboss`), `rabbitmqEventsDriver` (`/rabbitmq`), `snsEventsDriver` (`/sns`), `sqsEventsDriver` (`/sqs`). `eventsDriverFor(scheme)` and `registeredEventsSchemes()` look them up.
  - ✨ **An unregistered broker throws `UnregisteredEventsScheme`**, carrying the `scheme`, the `subpath` and `driver` to register, and what is `registered`. A script that builds its own publisher adds `registerEventsDriver(pgbossEventsDriver)` (or its broker's) once before the first call. A scheme no broker implements still throws `UnsupportedEventTransport`.
  - 🐛 **Generated entries register their target's broker** — `EVENTS_DRIVERS` beside the cache and storage drivers: pg-boss on a server, SNS and SQS on AWS, the local stage's broker in `gkm dev` and `gkm test`. Only when the app declares a `Topic` or a `Queue` (or, on pg-boss, a worker whose crons it schedules), so a project without events resolves nothing. The production and dev servers, and every Lambda handler — endpoint, function, cron, queue consumer and subscriber — register them; the function, cron, queue and subscriber handlers now register the storage and cache drivers too.
  - A server's SNS push subscriptions are generated only when its broker is SNS, and its crons reach pg-boss through the registered driver, so neither drags the other broker's client into the bundle. An app that declares no crons gets a crons file that imports nothing.
  - `Publisher.fromConnection(connection, options)` takes the publisher options, as `fromConnectionString` does.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.72

## 10.0.0-alpha.71

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.71

## 10.0.0-alpha.70

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.70

## 10.0.0-alpha.69

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.69

## 10.0.0-alpha.68

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.68

## 10.0.0-alpha.67

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.67

## 10.0.0-alpha.66

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.66

## 10.0.0-alpha.65

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.65

## 10.0.0-alpha.64

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.64

## 10.0.0-alpha.63

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.63

## 10.0.0-alpha.62

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.62

## 10.0.0-alpha.61

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.61

## 10.0.0-alpha.60

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.60

## 10.0.0-alpha.59

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.59

## 10.0.0-alpha.58

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.58

## 10.0.0-alpha.57

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.57

## 10.0.0-alpha.56

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.56

## 10.0.0-alpha.55

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.55

## 10.0.0-alpha.54

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.54

## 10.0.0-alpha.53

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.53

## 10.0.0-alpha.52

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.52

## 10.0.0-alpha.51

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.51

## 10.0.0-alpha.50

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.50

## 10.0.0-alpha.49

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.49

## 10.0.0-alpha.48

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.48

## 10.0.0-alpha.47

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.47

## 10.0.0-alpha.46

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.46

## 10.0.0-alpha.45

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.45

## 10.0.0-alpha.44

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.44

## 10.0.0-alpha.43

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.43

## 10.0.0-alpha.42

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.42

## 10.0.0-alpha.41

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.41

## 10.0.0-alpha.40

### Minor Changes

- [#113](https://github.com/geekmidas/toolbox/pull/113) [`e8d29dd`](https://github.com/geekmidas/toolbox/commit/e8d29dd29084e59b40a3b5bd1a2806c3b9c93f6d) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: Topic subscribers on SNS are pushed to over HTTP; each consumer reaches its own topic or queue; topics fan out on pg-boss (#112)
  - ⬆️ **SNS push.** On SNS a topic subscriber is no longer polled. The server mounts `POST /__gkm/subscribers/<name>` and, once listening, subscribes it to the topic with a filter policy of the events the subscriber names, so SNS fans out to each subscriber. Confirmations are handled, signatures verified (skipped only against an emulator), and startup converges: a stuck-pending subscription is replaced and a changed event list updates the filter. The route runs the subscriber through the same adaptor as Lambda. `GKM_SUBSCRIBER_PUSH_URL` is where SNS pushes; locally it defaults to `host.docker.internal`.
  - **`@geekmidas/events/sns`**: `verifySnsMessage`, `confirmSnsSubscription`, `subscribeHttpEndpoint`, `toSnsEvent`. **`@geekmidas/constructs/aws`**: `SnsPushSubscriberAdaptor`.
  - 🔥 **Each consumer reaches what it consumes**, through that topic's or queue's own `<ID>_PUBLISHER_CONNECTION_STRING`. `EVENT_SUBSCRIBER_CONNECTION_STRING` is deleted: it was built from the first queue or topic in the plan, so every other consumer polled the wrong place. Crons schedule through `EVENT_PUBLISHER_CONNECTION_STRING`.
  - **pg-boss fans out.** A topic's message is published as `<topic>/<type>` and each subscriber drains a queue of its own, so every subscriber sees every message; replicas of one subscriber share it. Subscribers used to compete for one queue per event type, and two topics with an event of the same name shared it. `Publisher.fromConnectionString(url, { topic })`, `Subscriber.fromConnection(connection, { topic, subscription })`.
  - **Local SNS works.** On an AWS target `gkm dev` creates each topic and queue on the floci emulator and composes their addresses, instead of throwing `UnprovisionedEventsBackend`. The emulator's healthcheck no longer calls `curl`, which the image does not ship.
  - **`gkm dev --no-subscribers`** runs no topic subscribers. Fan-out is the default.
  - A queue consumer that fails now leaves its message for a retry instead of acknowledging it.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.40

## 10.0.0-alpha.39

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.39

## 10.0.0-alpha.38

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.38

## 10.0.0-alpha.37

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.37

## 10.0.0-alpha.36

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.36

## 10.0.0-alpha.35

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.35

## 10.0.0-alpha.34

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.34

## 10.0.0-alpha.33

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.33

## 10.0.0-alpha.32

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.32

## 10.0.0-alpha.31

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.31

## 10.0.0-alpha.30

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.30

## 10.0.0-alpha.29

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.29

## 10.0.0-alpha.28

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.28

## 10.0.0-alpha.27

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.27

## 10.0.0-alpha.26

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.26

## 10.0.0-alpha.25

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.25

## 10.0.0-alpha.24

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.24

## 10.0.0-alpha.23

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.23

## 10.0.0-alpha.22

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.22

## 10.0.0-alpha.21

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.21

## 10.0.0-alpha.20

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.20

## 10.0.0-alpha.19

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.19

## 10.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.18

## 10.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.17

## 10.0.0-alpha.16

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.16

## 10.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.15

## 10.0.0-alpha.14

### Patch Changes

- [#64](https://github.com/geekmidas/toolbox/pull/64) [`ce969d3`](https://github.com/geekmidas/toolbox/commit/ce969d39a79811f36622f07a2f797cc493a87d1b) Thanks [@geekmidas](https://github.com/geekmidas)! - Cloud and events failures are named errors, and a Dokploy failure during a deploy says what failed

  Every bare `throw new Error` in `@geekmidas/cloud` and `@geekmidas/events` is a
  named class now, matched by class rather than message text:
  - `@geekmidas/cloud`: `DokployCallFailed` (a Dokploy API call answered with an
    error status: `path`, `status`, `statusText`, `detail`) and
    `RoutesMissingEnvironment` (routes reading variables nothing links).
  - `@geekmidas/events`: `UnsupportedEventTransport` (every factory, for a
    scheme or connection nothing implements), `SnsQueueMissing`,
    `SqsBatchPartlyFailed` (with the refused entries), `RabbitMQChannelUnavailable`
    and `PgBossNotStarted`.

  The Dokploy provider is serialised into Pulumi state, and serialisation turned
  its error into an object with no message, no stack and no `Error` prototype —
  so a failed Dokploy call during a deploy reported nothing at all. The class now
  sets its message and stack itself and says how to print itself, and a test runs
  the serialised provider to keep that true. Whether a delete found the
  application already gone is decided by the status, not by matching "404" in a
  message.

- Updated dependencies [[`9602a19`](https://github.com/geekmidas/toolbox/commit/9602a19a9b4fb9cecd2641d108976f73272df55e)]:
  - @geekmidas/schema@10.0.0-alpha.14

## 10.0.0-alpha.13

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.13

## 10.0.0-alpha.12

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.12

## 10.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.11

## 10.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.10

## 10.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.9

## 10.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.8

## 10.0.0-alpha.7

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.7

## 10.0.0-alpha.6

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.6

## 10.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.5

## 10.0.0-alpha.4

### Patch Changes

- Updated dependencies [[`dce9588`](https://github.com/geekmidas/toolbox/commit/dce958803067a24ec3c9ecbba2c76fd00d971904)]:
  - @geekmidas/schema@10.0.0-alpha.4

## 10.0.0-alpha.3

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.3

## 10.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.2

## 10.0.0-alpha.1

### Patch Changes

- Updated dependencies []:
  - @geekmidas/schema@10.0.0-alpha.1

## 10.0.0-alpha.0

### Major Changes

- [#23](https://github.com/geekmidas/toolbox/pull/23) [`25f346f`](https://github.com/geekmidas/toolbox/commit/25f346fb240b2a51996f6f67bbbe39baff32569d) Thanks [@geekmidas](https://github.com/geekmidas)! - v10: the manifest is the single source of truth

  `gkm.config.ts` used to restate what the constructs already declared — the
  apps, their paths, their routes, the containers they wanted, the origins they
  trusted. Every one of those was a second place to be wrong. In v10 the config
  carries a name, where to find the constructs, the services and the deploy
  target; everything else is read from the manifest.

  **The surface is the factory.** `e` is gone. An endpoint is built from the
  surface that will serve it — `api.post('/users').handle(...)` — so the logger,
  the env parser and the authorizers come from the `RestApi` rather than being
  threaded in per endpoint. `Endpoint` carries the surface it belongs to, and
  that is how the build knows which process an endpoint runs in.

  **Apps come from the manifest.** `apps` is no longer a config block. A
  declaration carries an `AppSpec` (`path`, and a `code` glob when the surface is
  built from files), and the CLI derives the workspace from that. A `RestApi`
  that declares its own routes — an auth server mounting a wildcard, where no
  glob has anything to find — now has its entry generated from the declaration
  itself.

  **Every surface gets its own deployment.** An api, an auth server and a studio
  are three containers, not one with three route prefixes. Sharing is something a
  declaration asks for, never a default. Which site holds the base domain is
  declared, and a construct is named by the same rule on every provider.

  **Derived rather than configured:** CORS origins from the auth construct's
  trusted origins, Studio from the declared database, containers from what the
  manifest says exists. Telescope's tables moved into a schema and dropped their
  prefix.

  **Fixed in the same release:** all four auth middlewares found a cookie by
  searching the `Cookie` header for `name=`, so `evil_auth_token=…;
auth_token=…` yielded the attacker's value; `@geekmidas/client` and
  `@geekmidas/ui` published exports that resolved to nothing; the MinIO image
  moved off Docker Hub and an unpinned `latest` took the dev stack with it.

  Upgrading is not mechanical. The config shrinks, `e` disappears, and anything
  that assumed one container per workspace now gets one per surface.

### Patch Changes

- Updated dependencies [[`25f346f`](https://github.com/geekmidas/toolbox/commit/25f346fb240b2a51996f6f67bbbe39baff32569d)]:
  - @geekmidas/schema@10.0.0-alpha.0

## 9.0.2

### Patch Changes

- [#12](https://github.com/geekmidas/toolbox/pull/12) [`d53863a`](https://github.com/geekmidas/toolbox/commit/d53863a84db2e4ab5420e08f79128b637043fc42) Thanks [@geekmidas](https://github.com/geekmidas)! - Align every published package on a single version and keep them in step.

  All packages now share one version, enforced by a changesets `fixed` group. The
  baseline is 9.0.1 — @geekmidas/client's published version — so nothing moves
  backwards; this release takes the whole set to 9.0.2 together.

  Independent versions made "which version of the docs applies to me"
  unanswerable: a reader on constructs@7 and cli@2 was on no version at all. One
  number per release makes versioned documentation possible, and lets 9 freeze as
  the current paradigm while the constructs rework is developed against it.

  Every release now publishes every package, and a major anywhere is a major
  everywhere. Peer ranges get simpler in return.

- Updated dependencies [[`d53863a`](https://github.com/geekmidas/toolbox/commit/d53863a84db2e4ab5420e08f79128b637043fc42)]:
  - @geekmidas/schema@9.0.2

## 1.1.6

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.
- Updated dependencies [[`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309)]:
  - @geekmidas/schema@1.0.4

## 1.1.5

### Patch Changes

- ✨ [#8](https://github.com/geekmidas/toolbox/pull/8) [`03b08fe`](https://github.com/geekmidas/toolbox/commit/03b08feba2e735539c43f95b77792c18a627b07d) Thanks [@geekmidas](https://github.com/geekmidas)! - refactor(manifest): model the unified `gkm build` manifest and add `QueueInfo`

  `gkm build` emits a single TypeScript module per provider
  (`export const manifest = { routes, functions, crons, subscribers } as const`),
  not separate JSON files. `@geekmidas/manifest` now models that:
  - a unified `Manifest` type plus `ManifestField<T>` (a field is a flat
    `readonly T[]` or a partitioned `Record<string, readonly T[]>`) and a
    `flattenManifestField` helper;
  - the item types (`RouteInfo`/`FunctionInfo`/`CronInfo`/`SubscriberInfo`) gain a
    new `QueueInfo`, `SubscriberInfo.transport`, and readonly array fields so the
    `as const` manifest assigns cleanly;
  - 🔥 the per-unit `*Manifest` wrapper types are removed.

  `@geekmidas/cloud/sst`'s `Api`/`Function`/`Cron` `fromManifest` now take the
  manifest **field** (`Api.fromManifest(stack, id, manifest.routes, …)`) and
  flatten the flat-or-partitioned shape. `@geekmidas/cli` re-exports the updated
  types.

  Also fixes `@geekmidas/events` to externalise `pg-boss` (it was the one
  transport dep being bundled).

## 1.1.4

### Patch Changes

- 🐛 [`75954ab`](https://github.com/geekmidas/toolbox/commit/75954ab60413ecba60b24aad7f9e0a08f29863dd) Thanks [@geekmidas](https://github.com/geekmidas)! - Republish with the `package.json` exports fix that nests `types` inside each `import`/`require` condition and points at the `.d.mts`/`.d.cts` files that `tsdown` actually emits. The previous version (1.1.3) was tagged but failed to publish to npm; this bump retries publication so consumers can resolve types correctly under NodeNext/Bundler module resolution.

## 1.1.3

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

- Updated dependencies [[`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651)]:
  - @geekmidas/schema@1.0.2

## 1.1.2

### Patch Changes

- 🐛 [`aeba918`](https://github.com/geekmidas/toolbox/commit/aeba918fc258f6ccdb96b8273b2bc01bd2190553) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix schema, openapi generation and events testkit

- Updated dependencies [[`aeba918`](https://github.com/geekmidas/toolbox/commit/aeba918fc258f6ccdb96b8273b2bc01bd2190553)]:
  - @geekmidas/schema@1.0.1

## 1.1.1

### Patch Changes

- ⬆️ [`bf6c028`](https://github.com/geekmidas/toolbox/commit/bf6c0286c046794c322ebf7765378fc6ae1f9155) Thanks [@geekmidas](https://github.com/geekmidas)! - Upgrade pg-boss to 12

## 1.1.0

### Minor Changes

- ✨ [`83a24de`](https://github.com/geekmidas/toolbox/commit/83a24de902b3fadd98444cab552ecd84f32b6661) Thanks [@geekmidas](https://github.com/geekmidas)! - Add pg-boss event publisher/subscriber, CLI setup and upgrade commands, and secrets sync via AWS SSM
  - ✨ **@geekmidas/events**: Add pg-boss backend for event publishing and subscribing with connection string support
  - ✨ **@geekmidas/cli**: Add `gkm setup` command for dev environment initialization, `gkm upgrade` command with workspace detection, and secrets push/pull via AWS SSM Parameter Store
  - 🐛 **@geekmidas/testkit**: Fix database creation race condition in PostgresMigrator
  - ✨ **@geekmidas/constructs**: Add integration tests for pg-boss with HonoEndpoint

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

### Patch Changes

- Updated dependencies [[`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8)]:
  - @geekmidas/schema@1.0.0

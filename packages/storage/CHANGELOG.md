# @geekmidas/storage

## 10.0.0-alpha.228

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.228

## 10.0.0-alpha.227

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.227

## 10.0.0-alpha.226

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.226

## 10.0.0-alpha.225

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.225

## 10.0.0-alpha.224

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.224

## 10.0.0-alpha.223

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.223

## 10.0.0-alpha.222

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.222

## 10.0.0-alpha.221

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.221

## 10.0.0-alpha.220

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.220

## 10.0.0-alpha.219

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.219

## 10.0.0-alpha.218

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.218

## 10.0.0-alpha.217

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.217

## 10.0.0-alpha.216

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.216

## 10.0.0-alpha.215

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.215

## 10.0.0-alpha.214

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.214

## 10.0.0-alpha.213

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.213

## 10.0.0-alpha.212

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.212

## 10.0.0-alpha.211

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.211

## 10.0.0-alpha.210

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.210

## 10.0.0-alpha.209

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.209

## 10.0.0-alpha.208

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.208

## 10.0.0-alpha.207

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.207

## 10.0.0-alpha.206

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.206

## 10.0.0-alpha.205

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.205

## 10.0.0-alpha.204

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.204

## 10.0.0-alpha.203

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.203

## 10.0.0-alpha.202

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.202

## 10.0.0-alpha.201

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.201

## 10.0.0-alpha.200

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.200

## 10.0.0-alpha.199

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.199

## 10.0.0-alpha.198

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.198

## 10.0.0-alpha.197

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.197

## 10.0.0-alpha.196

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.196

## 10.0.0-alpha.195

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.195

## 10.0.0-alpha.194

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.194

## 10.0.0-alpha.193

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.193

## 10.0.0-alpha.192

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.192

## 10.0.0-alpha.191

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.191

## 10.0.0-alpha.190

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.190

## 10.0.0-alpha.189

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.189

## 10.0.0-alpha.188

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.188

## 10.0.0-alpha.187

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.187

## 10.0.0-alpha.186

### Minor Changes

- [#528](https://github.com/geekmidas/toolbox/pull/528) [`4011635`](https://github.com/geekmidas/toolbox/commit/4011635bbd9094fcdf5fee46512c4c9c2f0dbd1b) Thanks [@geekmidas](https://github.com/geekmidas)! - :sparkles: A processor's `object.size()` and `object.metadata()`, and `StorageClient.head(key)`, read an object's metadata with a HEAD rather than downloading it (#467)

  `StorageClient` gains `head(key)`: `{ size, contentType?, etag?, lastModified?, custom }` from one `HeadObject`, or `undefined` when nothing is at the key. It records a `storage.head` span.

  A file server processor's `SourceObject` gains `size()` and `metadata()`, backed by one memoised HEAD, so a size guard no longer downloads what it guards against. `contentType()` answers from the body's response when it was already read and from the HEAD otherwise, so asking for the type no longer downloads the body. A missing object throws `ProcessorSourceMissing` from any of them and is answered `404`.

  A custom `StorageClient` implementation must now implement `head`.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.186

## 10.0.0-alpha.185

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.185

## 10.0.0-alpha.184

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.184

## 10.0.0-alpha.183

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.183

## 10.0.0-alpha.182

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.182

## 10.0.0-alpha.181

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.181

## 10.0.0-alpha.180

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.180

## 10.0.0-alpha.179

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.179

## 10.0.0-alpha.178

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.178

## 10.0.0-alpha.177

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.177

## 10.0.0-alpha.176

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.176

## 10.0.0-alpha.175

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.175

## 10.0.0-alpha.174

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.174

## 10.0.0-alpha.173

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.173

## 10.0.0-alpha.172

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.172

## 10.0.0-alpha.171

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.171

## 10.0.0-alpha.170

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.170

## 10.0.0-alpha.169

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.169

## 10.0.0-alpha.168

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.168

## 10.0.0-alpha.167

### Patch Changes

- [#413](https://github.com/geekmidas/toolbox/pull/413) [`dd801e1`](https://github.com/geekmidas/toolbox/commit/dd801e1a48d38f865751397a9842ff2a0e7400f8) Thanks [@geekmidas](https://github.com/geekmidas)! - A Next site can build `images.remotePatterns` from the workspace:

  ```ts
  // apps/web/next.config.ts
  import { imageRemotePatterns } from "@geekmidas/cli/next";

  export default {
    images: {
      remotePatterns: [...imageRemotePatterns() /* , third parties */],
    },
  };
  ```

  It returns one pattern for each file server the site has an edge to, and one for the host each bucket it reaches signs its links on. The values are the stage's own, so new stages, renamed file servers and newly created buckets need no edits. Under `gkm dev` the patterns are the local file server host and MinIO's address. Without gkm's env (a plain `next build`) it returns `[]`.

  What it reads is not Next-specific:
  - **`<ID>_SIGNED_ORIGIN`**: where a bucket's presigned links point (`https://<bucket>.s3.<region>.amazonaws.com`, an S3-compatible endpoint's host, MinIO locally). It is derived from the bucket's connection, carries no credentials, and is inlined into a site or app with an edge to the bucket or to a file server over it. `s3Url.signedOrigin()` in `@geekmidas/storage` computes it.
  - **`<PREFIX>GKM_IMAGE_ORIGINS`**: the site's file-server and signed-link origins as one comma-separated list. It is passed by `gkm dev`, compose site builds (an `ARG` in the site's Dockerfile) and the AWS target. A Vite or Expo site can feed it to a CSP.

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.167

## 10.0.0-alpha.166

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.166

## 10.0.0-alpha.165

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.165

## 10.0.0-alpha.164

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.164

## 10.0.0-alpha.163

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.163

## 10.0.0-alpha.162

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.162

## 10.0.0-alpha.161

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.161

## 10.0.0-alpha.160

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.160

## 10.0.0-alpha.159

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.159

## 10.0.0-alpha.158

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.158

## 10.0.0-alpha.157

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.157

## 10.0.0-alpha.156

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.156

## 10.0.0-alpha.155

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.155

## 10.0.0-alpha.154

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.154

## 10.0.0-alpha.153

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.153

## 10.0.0-alpha.152

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.152

## 10.0.0-alpha.151

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.151

## 10.0.0-alpha.150

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.150

## 10.0.0-alpha.149

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.149

## 10.0.0-alpha.148

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.148

## 10.0.0-alpha.147

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.147

## 10.0.0-alpha.146

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.146

## 10.0.0-alpha.145

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.145

## 10.0.0-alpha.144

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.144

## 10.0.0-alpha.143

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.143

## 10.0.0-alpha.142

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.142

## 10.0.0-alpha.141

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.141

## 10.0.0-alpha.140

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.140

## 10.0.0-alpha.139

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.139

## 10.0.0-alpha.138

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.138

## 10.0.0-alpha.137

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.137

## 10.0.0-alpha.136

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.136

## 10.0.0-alpha.135

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.135

## 10.0.0-alpha.134

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.134

## 10.0.0-alpha.133

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.133

## 10.0.0-alpha.132

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.132

## 10.0.0-alpha.131

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.131

## 10.0.0-alpha.130

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.130

## 10.0.0-alpha.129

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.129

## 10.0.0-alpha.128

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.128

## 10.0.0-alpha.127

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.127

## 10.0.0-alpha.126

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.126

## 10.0.0-alpha.125

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.125

## 10.0.0-alpha.124

### Minor Changes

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

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.124

## 10.0.0-alpha.123

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.123

## 10.0.0-alpha.122

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.122

## 10.0.0-alpha.121

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.121

## 10.0.0-alpha.120

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.120

## 10.0.0-alpha.119

### Minor Changes

- [#275](https://github.com/geekmidas/toolbox/pull/275) [`7880ca2`](https://github.com/geekmidas/toolbox/commit/7880ca23699651af20f36d1ae947b60e5fd37282) Thanks [@geekmidas](https://github.com/geekmidas)! - Direct uploads: `.upload(bucket, …)` on an endpoint

  An endpoint can now hand the browser a signed form that uploads one file
  straight to a bucket, so the file never passes through the server:

  ```ts
  export const avatarUpload = router
    .post("/me/avatar")
    .upload(uploads, {
      key: ({ session }) => `avatars/${session.userId}.png`,
      maxSize: 5 * 1024 * 1024,
      accept: ["image/png"],
    })
    .handle(async ({ upload }) => upload); // { url, fields, key, expiresAt }
  ```

  The endpoint chooses the key, resolved from the session, body and params. The
  form's policy, enforced by the storage itself, refuses a file over `maxSize`
  (`content-length-range`) or of a type `accept` does not allow. The bucket
  becomes a dependency, as with `.dependsOn([bucket])`. The form is the
  endpoint's typed and documented output unless an `.output()` came first. A
  policy fixes one type or one prefix (`image/*`), so an endpoint that accepts
  several types says which one this upload is with `contentType`. A type outside
  `accept` is refused with a 415. Options that could never be honoured fail when
  the module loads.
  - `@geekmidas/storage`: `StorageClient.getUploadPost({ key, maxSize, contentType?, expiresIn? })`,
    a presigned POST whose policy limits size and type.
  - `@geekmidas/schema`: a Standard Schema that implements Standard JSON Schema
    (`~standard.jsonSchema`) converts to JSON Schema whatever its vendor. A
    hand-written schema can now be documented in OpenAPI.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.119

## 10.0.0-alpha.118

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.118

## 10.0.0-alpha.117

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.117

## 10.0.0-alpha.116

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.116

## 10.0.0-alpha.115

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.115

## 10.0.0-alpha.114

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.114

## 10.0.0-alpha.113

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.113

## 10.0.0-alpha.112

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.112

## 10.0.0-alpha.111

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.111

## 10.0.0-alpha.110

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.110

## 10.0.0-alpha.109

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.109

## 10.0.0-alpha.108

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.108

## 10.0.0-alpha.107

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.107

## 10.0.0-alpha.106

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.106

## 10.0.0-alpha.105

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.105

## 10.0.0-alpha.104

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.104

## 10.0.0-alpha.103

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.103

## 10.0.0-alpha.102

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.102

## 10.0.0-alpha.101

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.101

## 10.0.0-alpha.100

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.100

## 10.0.0-alpha.99

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.99

## 10.0.0-alpha.98

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.98

## 10.0.0-alpha.97

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.97

## 10.0.0-alpha.96

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.96

## 10.0.0-alpha.95

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.95

## 10.0.0-alpha.94

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.94

## 10.0.0-alpha.93

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.93

## 10.0.0-alpha.92

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.92

## 10.0.0-alpha.91

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.91

## 10.0.0-alpha.90

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.90

## 10.0.0-alpha.89

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.89

## 10.0.0-alpha.88

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.88

## 10.0.0-alpha.87

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.87

## 10.0.0-alpha.86

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.86

## 10.0.0-alpha.85

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.85

## 10.0.0-alpha.84

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.84

## 10.0.0-alpha.83

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.83

## 10.0.0-alpha.82

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.82

## 10.0.0-alpha.81

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.81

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

- Updated dependencies [[`f3638fb`](https://github.com/geekmidas/toolbox/commit/f3638fb116f7aeebbbb29c8f06deaa7813cc760e)]:
  - @geekmidas/cache@10.0.0-alpha.80

## 10.0.0-alpha.79

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.79

## 10.0.0-alpha.78

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.78

## 10.0.0-alpha.77

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.77

## 10.0.0-alpha.76

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.76

## 10.0.0-alpha.75

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.75

## 10.0.0-alpha.74

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.74

## 10.0.0-alpha.73

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.73

## 10.0.0-alpha.72

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.72

## 10.0.0-alpha.71

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.71

## 10.0.0-alpha.70

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.70

## 10.0.0-alpha.69

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.69

## 10.0.0-alpha.68

### Minor Changes

- [#187](https://github.com/geekmidas/toolbox/pull/187) [`871ba05`](https://github.com/geekmidas/toolbox/commit/871ba057aa0a0f69cf8233366b5f4c311359a7cc) Thanks [@geekmidas](https://github.com/geekmidas)! - A bucket URL may carry its own credentials: `s3://KEY:SECRET@bucket?region=…`
  - `s3Url.parse` reads the userinfo into `accessKeyId`/`secretAccessKey`, percent-decoded, and `s3Url.build` writes them percent-encoded, so a secret with `/` or `+` round-trips. The `s3://` driver signs with them, over anything in the environment; a URL without them uses the SDK's default chain, as before (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, a profile, a role).
  - A URL with only one half of a key pair fails with `IncompleteStorageCredentials`, naming the missing half in `missing`. It is never completed from the environment.
  - Every storage error's `url` has its userinfo replaced by `REDACTED`, including a malformed URL whose secret was not encoded. `redactStorageUrl` is exported for callers' own log lines.

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.68

## 10.0.0-alpha.67

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.67

## 10.0.0-alpha.66

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.66

## 10.0.0-alpha.65

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.65

## 10.0.0-alpha.64

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.64

## 10.0.0-alpha.63

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.63

## 10.0.0-alpha.62

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.62

## 10.0.0-alpha.61

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.61

## 10.0.0-alpha.60

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.60

## 10.0.0-alpha.59

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.59

## 10.0.0-alpha.58

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.58

## 10.0.0-alpha.57

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.57

## 10.0.0-alpha.56

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.56

## 10.0.0-alpha.55

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.55

## 10.0.0-alpha.54

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.54

## 10.0.0-alpha.53

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.53

## 10.0.0-alpha.52

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.52

## 10.0.0-alpha.51

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.51

## 10.0.0-alpha.50

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.50

## 10.0.0-alpha.49

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.49

## 10.0.0-alpha.48

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.48

## 10.0.0-alpha.47

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.47

## 10.0.0-alpha.46

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.46

## 10.0.0-alpha.45

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.45

## 10.0.0-alpha.44

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.44

## 10.0.0-alpha.43

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.43

## 10.0.0-alpha.42

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.42

## 10.0.0-alpha.41

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.41

## 10.0.0-alpha.40

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.40

## 10.0.0-alpha.39

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.39

## 10.0.0-alpha.38

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.38

## 10.0.0-alpha.37

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.37

## 10.0.0-alpha.36

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.36

## 10.0.0-alpha.35

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.35

## 10.0.0-alpha.34

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.34

## 10.0.0-alpha.33

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.33

## 10.0.0-alpha.32

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.32

## 10.0.0-alpha.31

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.31

## 10.0.0-alpha.30

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.30

## 10.0.0-alpha.29

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.29

## 10.0.0-alpha.28

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.28

## 10.0.0-alpha.27

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.27

## 10.0.0-alpha.26

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.26

## 10.0.0-alpha.25

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.25

## 10.0.0-alpha.24

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.24

## 10.0.0-alpha.23

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.23

## 10.0.0-alpha.22

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.22

## 10.0.0-alpha.21

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.21

## 10.0.0-alpha.20

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.20

## 10.0.0-alpha.19

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.19

## 10.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.18

## 10.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.17

## 10.0.0-alpha.16

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.16

## 10.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.15

## 10.0.0-alpha.14

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.14

## 10.0.0-alpha.13

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.13

## 10.0.0-alpha.12

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.12

## 10.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.11

## 10.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.10

## 10.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.9

## 10.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.8

## 10.0.0-alpha.7

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.7

## 10.0.0-alpha.6

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.6

## 10.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.5

## 10.0.0-alpha.4

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.4

## 10.0.0-alpha.3

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.3

## 10.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.2

## 10.0.0-alpha.1

### Patch Changes

- Updated dependencies []:
  - @geekmidas/cache@10.0.0-alpha.1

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
  - @geekmidas/cache@10.0.0-alpha.0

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
  - @geekmidas/cache@9.0.2

## 2.0.4

### Patch Changes

- 🐛 [#11](https://github.com/geekmidas/toolbox/pull/11) [`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309) Thanks [@geekmidas](https://github.com/geekmidas)! - Patch release across all packages to realign published versions with the
  registry. The previous release only published the four packages that had
  version bumps; the remaining packages failed with "cannot publish over the
  previously published versions" because their versions were unchanged.
- Updated dependencies [[`40f4dc0`](https://github.com/geekmidas/toolbox/commit/40f4dc095911b2223a255029d8f776caf7781309)]:
  - @geekmidas/cache@1.1.2

## 2.0.3

### Patch Changes

- 🐛 [`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651) Thanks [@geekmidas](https://github.com/geekmidas)! - Fix `package.json` exports so TypeScript declarations resolve correctly under NodeNext/Bundler module resolution. Each subpath export now nests `types` inside its `import`/`require` condition, pointing at the `.d.mts` and `.d.cts` files that `tsdown` actually emits (previously the exports referenced non-existent `.d.ts` files, causing type-resolution failures for consumers). Both ESM (`.mjs`) and CJS (`.cjs`) runtime entry points are preserved. Additionally, `@geekmidas/ui` had `import` paths pointing at `.js` files that were never emitted — those are corrected to `.mjs`.

- Updated dependencies [[`d70c6c0`](https://github.com/geekmidas/toolbox/commit/d70c6c0aeb8a79da2473ac77dbd8255a4a2f5651)]:
  - @geekmidas/cache@1.1.1

## 2.0.2

### Patch Changes

- ✨ [`f843d08`](https://github.com/geekmidas/toolbox/commit/f843d08e512d5d5410fb93376a8b9b127434ff39) Thanks [@geekmidas](https://github.com/geekmidas)! - Add response type and content dispotion

## 2.0.1

### Patch Changes

- ✨ [`d19d376`](https://github.com/geekmidas/toolbox/commit/d19d376738017d21f5df1e814fd9898b610554df) Thanks [@geekmidas](https://github.com/geekmidas)! - Add delete for storage client

## 2.0.0

### Patch Changes

- Updated dependencies [[`be4f7a9`](https://github.com/geekmidas/toolbox/commit/be4f7a9bd5de7f08adbca582916d6902e0c24de2)]:
  - @geekmidas/cache@1.1.0

## 1.0.0

### Major Changes

- [`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8) Thanks [@geekmidas](https://github.com/geekmidas)! - Version 1 Stable release

### Patch Changes

- Updated dependencies [[`ff7b115`](https://github.com/geekmidas/toolbox/commit/ff7b11599f60f84ac6cdc73714c853ecf786b2e8)]:
  - @geekmidas/cache@1.0.0

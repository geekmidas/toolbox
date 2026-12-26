---
'@geekmidas/manifest': minor
'@geekmidas/constructs': minor
'@geekmidas/cli': minor
---

A phone is handed its Maps keys and its Android certificate, and wires its own map library

**No native config.** `@geekmidas/constructs/maps/expo` no longer exports
a config plugin: writing `ios.config.googleMapsApiKey` set off Expo's own
iOS Maps step, which adds a `react-native-google-maps` pod that
`react-native-maps` no longer ships, so `pod install` failed. gkm now hands
over keys and what Google checks them against, and the app hands them to
its own library's plugin:

```ts
// apps/app/app.config.ts
import { mobileMapsKeys } from '@geekmidas/constructs/maps/expo';

const keys = mobileMapsKeys();
plugins: [
  ['react-native-maps', {
    iosGoogleMapsApiKey: process.env[keys.ios],
    androidGoogleMapsApiKey: process.env[keys.android],
  }],
],
```

`gkm eas:sync` no longer refuses an app whose config does not name the
plugin (`MapsKeysNotInNativeConfig` is gone).

**The Android certificate.** A web service an app calls over HTTP with an
Android-restricted key needs `X-Android-Package` and `X-Android-Cert`, and
an app cannot read its own signature. A mobile app built for Android is now
also handed `MAPS_ANDROID_CERT` (`EXPO_PUBLIC_MAPS_ANDROID_CERT`): the
first certificate the stage's `deploy.maps.<stage>.android.sha1` names, as
uppercase hex without colons. It is never stored — the config already
declares it — and is read by `mapsAndroidCert` wherever a mobile app is
handed its environment (`gkm dev`, `gkm exec`, `gkm compose`,
`gkm eas:sync`). It is required: on a stage whose `deploy.maps.<stage>`
names a provider, an Android app holding a key where `android.sha1` names
none stops with `MapsAndroidCertMissing`. A stage whose keys are set by
hand declares no certificate, and hands none. Only an Android app is handed
one; a site, a server and an iOS app never are.

Only one certificate is handed over. A build signed with another the key
allows still sends the first one, which Google accepts: it checks the
header against the key's allowed list, not the app's signature.

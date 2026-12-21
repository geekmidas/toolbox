/**
 * What a mobile app is handed of a `Maps` construct, by name — and nothing
 * more. gkm hands over the keys and what Google checks them against; which
 * map library draws the map, and how it takes its keys, is the app's.
 *
 * A mobile app that depends on a `Maps` is handed, locally by `gkm exec` and
 * on EAS from the stage's environment `gkm eas:sync` writes:
 *
 * - `EXPO_PUBLIC_MAPS_ANDROID_KEY`, restricted to its Android package and
 *   signing certificates;
 * - `EXPO_PUBLIC_MAPS_IOS_KEY`, restricted to its iOS bundle id;
 * - `EXPO_PUBLIC_MAPS_ANDROID_CERT`, on Android, the SHA-1 of the signing
 *   certificate its Android key allows, hex with no colons — optional, as
 *   an unrestricted key set by hand needs none.
 *
 * A map SDK reads its key from native config, so the app hands the keys to
 * its own library's config plugin — `react-native-maps`', for one:
 *
 * ```ts
 * // apps/app/app.config.ts
 * import { mobileMapsKeys } from '@geekmidas/constructs/maps/expo';
 *
 * const keys = mobileMapsKeys(); // mobileMapsKeys('Places') for another construct
 *
 * plugins: [
 *   [
 *     'react-native-maps',
 *     {
 *       iosGoogleMapsApiKey: process.env[keys.ios],
 *       androidGoogleMapsApiKey: process.env[keys.android],
 *     },
 *   ],
 * ],
 * ```
 *
 * A web service the app calls itself over HTTP — Places, Geocoding — checks
 * the key's restrictions by headers, not by the app's signature: Android
 * sends `X-Android-Package` (its package) and `X-Android-Cert`
 * (`EXPO_PUBLIC_MAPS_ANDROID_CERT`), iOS `X-Ios-Bundle-Identifier` (its
 * bundle id). An app cannot read its own signing certificate from
 * JavaScript, so the stage hands it over.
 *
 * **One certificate.** The stage hands over only the first certificate the
 * Android key allows: the stage's configured ones
 * (`deploy.maps.<stage>.android.sha1`, Play's app-signing certificate)
 * before the keystores EAS signs with. A stage shipped through Play sends
 * Play's, one built by EAS alone EAS's. A build signed with another
 * certificate the key allows — an EAS-signed internal build on a stage that
 * lists Play's — still sends that first one, and Google accepts it: it
 * checks the header against the key's allowed list, not against the
 * signature of the app that sent it.
 */

export { mobileMapsKeys } from '@geekmidas/manifest';

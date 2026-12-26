/**
 * Which of a `Maps` construct's keys a caller is handed, and where its own
 * is kept.
 *
 * One rule, read by every place that hands out a key — the env a process is
 * given, the values a bundle inlines, the keys a provider creates — so a site
 * can never be built with the key a phone holds, nor a server's land in a
 * bundle.
 *
 * **A key per caller, under one name.** Every caller reads its key by the
 * construct's name for its role — `MAPS_API_KEY`, `MAPS_BROWSER_KEY`,
 * `MAPS_ANDROID_KEY`, `MAPS_IOS_KEY` — and on a deployed stage each holds a
 * key of its own, kept in the stage's secrets as `<name>_<CALLER>`
 * (`MAPS_BROWSER_KEY_WEB`, `MAPS_BROWSER_KEY_ADMIN`): restricted to that
 * caller alone, rotated alone, and counted alone in Cloud Console.
 *
 * **An Android app's certificate beside its key.** A mobile app built for
 * Android is also handed `MAPS_ANDROID_CERT`: the SHA-1 of the signing
 * certificate its Android key is restricted to, which it sends as
 * `X-Android-Cert` (with its package as `X-Android-Package`) when it calls
 * a web service — Places, Geocoding — over HTTP itself. An app cannot read
 * its own signature from JavaScript, so the stage hands it over. It is no
 * key and is never stored: it is the stage's own declaration,
 * `deploy.maps.<stage>.android.sha1`, read by `mapsAndroidCert`. Only an
 * Android app is handed one: a site's key is restricted to its host, a
 * server's to its address or its APIs, an iOS app's to its bundle id, and
 * none of those is checked against a certificate.
 *
 * Only one certificate is handed over: the first `android.sha1` names. A
 * build signed with another the key also allows — an EAS-signed internal
 * build on a stage that lists Play's first — still sends that one, and
 * Google accepts it: it checks the header against the key's allowed list,
 * not against the signature of the app that sent it.
 */

import type { ConstructManifest, Provides } from './declaration';
import { PUBLIC_PREFIX } from './derive';
import type { Environment, EnvironmentVariable, Reader } from './environment';
import { environmentCase, providedKeyFor } from './naming';

/** Every value a `Maps` construct hands a caller: its keys, and the certificate. */
export type MapsValue = keyof Provides<'maps'>;

/** A `Maps` key's role: whose it is. */
export type MapsRole = Exclude<MapsValue, 'androidCert'>;

/** Every role, in the order a provider creates them. */
export const MAPS_ROLES: readonly MapsRole[] = [
	'apiKey',
	'browserKey',
	'androidKey',
	'iosKey',
];

/** Every value a caller can be handed: each key's role, then the certificate. */
export const MAPS_VALUES: readonly MapsValue[] = [...MAPS_ROLES, 'androidCert'];

/** Whether `value` is a key — one a provider makes — rather than the certificate. */
export function isMapsRole(value: MapsValue): value is MapsRole {
	return value !== 'androidCert';
}

/**
 * The names a mobile app reads `maps`'s values under, inlined
 * (`EXPO_PUBLIC_MAPS_ANDROID_KEY`, `EXPO_PUBLIC_MAPS_IOS_KEY`,
 * `EXPO_PUBLIC_MAPS_ANDROID_CERT`) — for an app's own config to hand to its
 * map library, and for its own web-service calls.
 */
export function mobileMapsKeys(maps = 'Maps'): {
	android: string;
	ios: string;
	androidCert: string;
} {
	const name = (value: MapsValue) =>
		`${PUBLIC_PREFIX.expo}${providedKeyFor(maps, 'maps', value)}`;
	return {
		android: name('androidKey'),
		ios: name('iosKey'),
		androidCert: name('androidCert'),
	};
}

/** Credentials a Maps dependency gives one caller. */
export function mapsEnvironment(maps: string, reader: Reader): Environment {
	if (reader.relation !== 'caller') return {};

	const roles: readonly MapsValue[] =
		reader.side === 'server'
			? ['apiKey']
			: reader.mobile
				? reader.mobile.flatMap((platform): MapsValue[] =>
						platform === 'android' ? ['androidKey', 'androidCert'] : ['iosKey'],
					)
				: ['browserKey'];
	return Object.fromEntries(
		roles.map((role) => {
			const name = providedKeyFor(maps, 'maps', role);
			const variable: EnvironmentVariable = {
				name,
				// A key is read from the stage's secrets, and a stage without it
				// is refused here. The certificate is read from the stage's
				// config instead, and its rule is the config's: required on a
				// stage whose provider restricts the key (`MapsAndroidCertMissing`
				// where `android.sha1` names none), and left out where the keys
				// are set by hand, as nothing declares one there.
				required: isMapsRole(role),
				public: reader.side === 'client',
				source: 'provisioned',
				holder: { construct: reader.construct, side: reader.side },
				from: { construct: maps, role },
			};
			return [name, variable];
		}),
	);
}

/** The stored credential identified by a recorded Maps read. */
export function mapsHolderFor(
	manifest: Readonly<Record<string, { kind: string }>>,
	read: EnvironmentVariable,
) {
	if (read.source !== 'provisioned' || !read.from) return undefined;
	const maps = read.from.construct;
	if (manifest[maps]?.kind !== 'maps') return undefined;
	const role = mapsRoleOf(maps, read.name);
	return role
		? { maps, role, caller: read.holder.construct, key: read.name }
		: undefined;
}

/** Between a role's name and the caller a stored key is its: `_`. */
const CALLER_SEPARATOR = '_';

/**
 * Where the stage's secrets keep the key `caller` holds of the `Maps`
 * construct `maps` in `role` — `MAPS_BROWSER_KEY_WEB` for the site `Web`.
 */
export function mapsKeyOf(
	maps: string,
	role: MapsRole,
	caller: string,
): string {
	return `${providedKeyFor(maps, 'maps', role)}${CALLER_SEPARATOR}${environmentCase(caller)}`;
}

/**
 * Look up a caller's credential, then the shared value for the same role.
 * The certificate is never stored, so it is never found here: it is
 * `mapsAndroidCert`'s, from the stage's config.
 */
export function mapsCredentialValue(
	maps: string,
	role: MapsValue,
	caller: string,
	stored: Readonly<Record<string, string | undefined>>,
): string | undefined {
	if (!isMapsRole(role)) return undefined;
	return (
		stored[mapsKeyOf(maps, role, caller)] ??
		stored[providedKeyFor(maps, 'maps', role)]
	);
}

/**
 * The certificate an Android app sends as `X-Android-Cert`, from its stage's
 * `deploy.maps.<stage>.android.sha1`: the first one named — Play's
 * app-signing certificate on a stage shipped through Play — as Google takes
 * the header, uppercase hex with no colons. `undefined` when none is named.
 */
export function mapsAndroidCert(
	sha1: readonly string[] | undefined,
): string | undefined {
	return sha1?.[0]?.replace(/:/g, '').toUpperCase();
}

/** The value `key` names of the `Maps` construct `maps`, as its callers read it. */
export function mapsRoleOf(maps: string, key: string): MapsValue | undefined {
	return MAPS_VALUES.find((role) => providedKeyFor(maps, 'maps', role) === key);
}

/**
 * The caller `key` keeps a key of the `Maps` construct `maps` for — `Web` of
 * `MAPS_BROWSER_KEY_WEB` — read against each role's name exactly: the rest
 * after it and one `_`, never a split on underscores. `undefined` for a key
 * that is no caller's, in its environment case (`WEB`, `ADMIN_APP`).
 */
export function mapsCallerOf(
	maps: string,
	key: string,
): { role: MapsRole; caller: string } | undefined {
	for (const role of MAPS_ROLES) {
		const prefix = `${providedKeyFor(maps, 'maps', role)}${CALLER_SEPARATOR}`;
		if (key.startsWith(prefix) && key.length > prefix.length) {
			return { role, caller: key.slice(prefix.length) };
		}
	}
	return undefined;
}

/**
 * Whether `key` is where a caller's own key of one of the manifest's `Maps`
 * constructs is kept — a value only that caller is handed, under the role's
 * name, and never a stage key every process reads.
 */
export function isMapsCallerKey(
	manifest: ConstructManifest,
	key: string,
): boolean {
	return Object.values(manifest).some(
		(declaration) =>
			declaration.kind === 'maps' &&
			mapsCallerOf(declaration.id, key) !== undefined,
	);
}

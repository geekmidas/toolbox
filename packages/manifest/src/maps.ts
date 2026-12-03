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
 */

import type { ConstructManifest, Provides } from './declaration';
import type { Environment, EnvironmentVariable, Reader } from './environment';
import { environmentCase, providedKeyFor } from './naming';

/** A `Maps` key's role: whose it is. */
export type MapsRole = keyof Provides<'maps'>;

/** Every role, in the order a provider creates them. */
export const MAPS_ROLES: readonly MapsRole[] = [
	'apiKey',
	'browserKey',
	'androidKey',
	'iosKey',
];

/** Credentials a Maps dependency gives one caller. */
export function mapsEnvironment(maps: string, reader: Reader): Environment {
	if (reader.relation !== 'caller') return {};

	const roles: readonly MapsRole[] =
		reader.side === 'server'
			? ['apiKey']
			: reader.mobile
				? reader.mobile.map((platform) =>
						platform === 'android' ? 'androidKey' : 'iosKey',
					)
				: ['browserKey'];
	return Object.fromEntries(
		roles.map((role) => {
			const name = providedKeyFor(maps, 'maps', role);
			const variable: EnvironmentVariable = {
				name,
				required: true,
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

/** Look up a caller's credential, then the shared value for the same role. */
export function mapsCredentialValue(
	maps: string,
	role: MapsRole,
	caller: string,
	stored: Readonly<Record<string, string | undefined>>,
): string | undefined {
	return (
		stored[mapsKeyOf(maps, role, caller)] ??
		stored[providedKeyFor(maps, 'maps', role)]
	);
}

/** The role `key` names of the `Maps` construct `maps`, as its callers read it. */
export function mapsRoleOf(maps: string, key: string): MapsRole | undefined {
	return MAPS_ROLES.find((role) => providedKeyFor(maps, 'maps', role) === key);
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

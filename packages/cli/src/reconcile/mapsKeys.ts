/**
 * Who holds each `Maps` key, and what one holder reads — the one walk every
 * place that makes, stores or hands out a Maps key takes.
 *
 * A holder is a process: a surface, a site, a mobile app, a worker, a file
 * server's processors, a function or cron no worker runs. It holds a key
 * because something it runs depends on the construct — recorded in its environment answers, so a key
 * is made for exactly the processes that read one.
 *
 * Every holder reads its key under the role's name (`MAPS_API_KEY`). The
 * value is, on every stage alike — local included, which `gkm provision`
 * makes keys for like any other:
 *
 * - the caller's own key (`mapsKeyOf`, `MAPS_BROWSER_KEY_WEB`), which the
 *   google provider makes and restricts to that caller;
 * - and, where the stage holds none, the role's name — one key set by hand
 *   for every caller, on a stage with no provider.
 *
 * An Android app's certificate (`MAPS_ANDROID_CERT`) is no key: no holder
 * is listed for it, nothing is made or stored for it, and it is read from
 * the stage's config (`mapsValueFor`).
 */

import {
	type ConstructManifest,
	isMapsRole,
	MAPS_ROLES,
	type MapsRole,
	mapsHolderFor,
} from '@geekmidas/manifest';

export { appCaller } from './apps.js';

/** One process holding one key of one `Maps` construct. */
export interface MapsHolder {
	/** The `Maps` construct. */
	maps: string;
	role: MapsRole;
	/** The process's construct: a surface, site, mobile app, worker… */
	caller: string;
	/** The name it reads the key by: `MAPS_BROWSER_KEY`. */
	key: string;
}

/**
 * Every process holding a key of a `Maps` construct, by construct, role and
 * process — sorted. `maps` narrows it to one construct.
 */
export function mapsHolders(
	manifest: ConstructManifest,
	maps?: string,
): MapsHolder[] {
	const holders: MapsHolder[] = [];
	for (const declaration of Object.values(manifest)) {
		const environment = declaration.environment;
		if (!environment) continue;
		for (const value of [
			...Object.values(environment.server ?? {}),
			...Object.values(environment.client ?? {}),
		]) {
			const holder = mapsHolderFor(manifest, value);
			// The certificate an Android app is handed is no key: nothing is
			// made for it (`mapsValueFor`).
			if (!holder || !isMapsRole(holder.role)) continue;
			if (maps === undefined || holder.maps === maps)
				holders.push({ ...holder, role: holder.role });
		}
	}

	return holders.sort(
		(a, b) =>
			a.maps.localeCompare(b.maps) ||
			MAPS_ROLES.indexOf(a.role) - MAPS_ROLES.indexOf(b.role) ||
			a.caller.localeCompare(b.caller),
	);
}

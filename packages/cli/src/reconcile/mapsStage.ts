/**
 * What a stage hands a `Maps` caller: its key from the stage's secrets, and,
 * for an Android app, the certificate its key is restricted to, from the
 * stage's config — the one lookup every place that hands a caller its
 * environment makes (`processEnv` for `gkm dev`, `gkm exec` and `gkm test`,
 * the compose stack for `gkm compose` and `gkm eas:sync`).
 *
 * The certificate is never stored. its provider's `android.sha1`
 * already declares it — the certificates the provider restricts the
 * stage's Android keys to — and `mapsAndroidCert` reads the first of them.
 * A copy in the stage's secrets would only be a second statement of it,
 * free to disagree.
 */

import {
	type ConstructManifest,
	isMapsRole,
	mapsAndroidCert,
	mapsCredentialValue,
	type mapsHolderFor,
} from '@geekmidas/manifest';
import { GkmError } from '../errors';
import { constructsOn } from '../providers/choice.js';
import type { StageProviderSource } from '../providers/config.js';

/** What a stage says of its Maps keys. */
export interface MapsStage {
	stage: string;
	/**
	 * Each `Maps` a provider restricts the keys of, by id, with its
	 * `android.sha1` as written. One it does not list has its keys set by hand.
	 */
	restricted: Readonly<Record<string, { androidSha1: readonly string[] }>>;
}

/** `stage`'s Maps config, as handing a caller its values reads it. */
export function mapsStageOf(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
): MapsStage {
	return {
		stage,
		restricted: Object.fromEntries(
			constructsOn(workspace, manifest, stage, 'maps', 'google').map(
				({ id, config }) => [
					id,
					{
						androidSha1:
							(config as { android?: { sha1?: readonly string[] } }).android
								?.sha1 ?? [],
					},
				],
			),
		),
	};
}

/**
 * The value `holder` reads: a key, from the stage's secrets (the caller's
 * own, then the role's); the certificate, from the stage's config.
 *
 * On a stage whose provider makes the keys, every Android key is restricted
 * to its app's certificates, so an Android app is never handed its key
 * without one. On a stage whose keys are set by hand — and without a stage
 * at all — nothing declares a certificate, and the app is handed none.
 *
 * @throws {MapsAndroidCertMissing} for an Android app on a provider's stage
 *   whose `android.sha1` names none.
 */
export function mapsValueFor(
	holder: NonNullable<ReturnType<typeof mapsHolderFor>>,
	stored: Readonly<Record<string, string | undefined>>,
	stage: MapsStage | undefined,
): string | undefined {
	if (isMapsRole(holder.role)) {
		return mapsCredentialValue(holder.maps, holder.role, holder.caller, stored);
	}
	const restricted = stage?.restricted[holder.maps];
	if (!stage || !restricted) return undefined;
	const certificate = mapsAndroidCert(restricted.androidSha1);
	if (certificate === undefined) {
		throw new MapsAndroidCertMissing(stage.stage, holder.caller, holder.maps);
	}
	return certificate;
}

/**
 * An Android app holds a key of a `Maps` the stage's provider restricts to
 * its signing certificates, and its `android.sha1` for the stage names
 * none — so the app has no certificate to send as `X-Android-Cert`, and
 * Google refuses every web service it calls.
 */
export class MapsAndroidCertMissing extends GkmError {
	constructor(
		readonly stage: string,
		readonly app: string,
		readonly maps: string,
	) {
		super(
			`${app} holds an Android key of ${maps} on '${stage}', restricted to ` +
				`its signing certificate, and its provider's android.sha1 ` +
				`names none — so the app has no certificate to send as ` +
				`X-Android-Cert. Add the SHA-1 of the certificate its builds are ` +
				`signed with to android.sha1 in the provider ${maps} has on '${stage}': ` +
				`Play's app signing key certificate (Play Console → Test and ` +
				`release → App integrity) for a build installed from Play, or the ` +
				`keystore's from \`eas credentials\` for one EAS signs.`,
		);
		this.name = 'MapsAndroidCertMissing';
	}
}

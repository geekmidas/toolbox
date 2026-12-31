/**
 * Whether a stage is ready to be deployed: the one check, run once by every
 * deploy through a server target — after the stage's providers have created
 * what they create and written its keys, and before the target touches
 * anything.
 *
 * A build is not a deploy. Images carry no stage's keys, so a build-only run
 * (`gkm compose --build --push`) never calls this: a key the deploy itself
 * writes — a provider's bucket URL — is not there yet when CI builds, and
 * must not stop the build.
 */

import type { ConstructManifest } from '@geekmidas/manifest';
import { GkmError } from '../errors';
import {
	assertStageProvidersEnabled,
	stageProviderNotes,
	verifyStageProviders,
} from '../providers/index.js';
import { constructGlobs } from '../reconcile/workspace.js';
import { assertStageCredentials } from '../secrets/credentialSchemas.js';
import { workspaceStageKeys } from '../secrets/stageKeys.js';
import { assertNoStaleSecrets } from '../secrets/stale.js';
import type { DeployPhaseContext } from '../target/types';
import type { NormalizedWorkspace } from '../workspace/types.js';
import {
	devServicesUsed,
	ExternalServicesNotConfigured,
	externalServices,
	reportDevServices,
	type StageKey,
	stageServiceDeclarations,
} from './devServices';

/**
 * The stage has every key it needs, read from its secrets as the providers
 * left them:
 *
 * 1. no kind it declares is one the stage set to `false`;
 * 2. its mail and storage are its own — or a dev service, where allowed,
 *    reported once, loudly;
 * 3. what its providers created is still there, and its key reaches it;
 * 4. every key a package's construct provides is there for who reads it;
 * 5. no key holds an address an older gkm stored for what a construct now
 *    provides;
 * 6. each third party's credentials match their construct's schema.
 *
 * The local stage derives its mail and storage, so only 5 and 6 apply to it.
 *
 * @throws {StageProviderDisabled}
 * @throws {ExternalServicesNotConfigured} naming every missing key at once
 * @throws {CustomKeysMissing} naming every missing key at once
 * @throws {StaleStageSecrets}
 * @throws {CredentialsInvalid}
 */
export async function assertStageReady(
	ctx: DeployPhaseContext<unknown>,
): Promise<void> {
	const { workspace, manifest, stage } = ctx;
	// Read now, not before the providers ran: they just wrote keys.
	const supplied = (await ctx.secrets.read())?.custom ?? {};

	if (stage !== workspace.stages.local) {
		assertStageProvidersEnabled(workspace, manifest, stage);

		const domain = workspace.domains?.[stage];
		const services = externalServices({
			stage,
			declarations: stageServiceDeclarations({
				manifest,
			}),
			supplied,
			allow: ctx.allowDevServices,
			...(domain ? { domain } : {}),
			providers: stageProviderNotes(workspace, manifest, stage),
		});
		if (services.missing.length > 0) {
			throw new ExternalServicesNotConfigured(stage, services.missing);
		}
		// Loud, every deploy — a dry run included: a deployed stage on Mailpit
		// delivers no mail, and one on MinIO keeps its files on one disk.
		reportDevServices(ctx, devServicesUsed(services));

		const verified = await verifyStageProviders({
			workspace,
			manifest,
			stage,
			secrets: supplied,
			// What the providers just recorded: a key issued by this deploy.
			resources: (await ctx.state.read(stage))?.resources ?? {},
			log: (line) => ctx.logger.info(line),
		});
		for (const line of verified) ctx.logger.info(`✓ ${line} verified`);
	}

	if (stage !== workspace.stages.local) {
		assertCustomKeys(workspace, manifest, stage, supplied);
	}

	// Set by hand wins, so every app would be handed `localhost`.
	assertNoStaleSecrets({ manifest, stage, supplied });
	// Before anything is built with one every app reading it would refuse.
	await assertStageCredentials({
		root: workspace.root,
		patterns: constructGlobs(workspace),
		manifest,
		stage,
		supplied,
	});
}

/** Keys of a package's constructs that the stage reads and does not hold. */
export class CustomKeysMissing extends GkmError {
	constructor(
		readonly stage: string,
		readonly missing: readonly StageKey[],
	) {
		super(
			`The stage '${stage}' does not hold what its constructs provide:\n\n` +
				missing
					.map(
						(m) =>
							`  gkm secrets:set ${m.key} '${m.example}' --stage ${stage}\n` +
							`      ${m.what}` +
							(m.apps?.length ? `, read by ${m.apps.join(', ')}` : '') +
							(m.hint ? `\n      ${m.hint}` : ''),
					)
					.join('\n'),
		);
		this.name = 'CustomKeysMissing';
	}
}

/** @throws {CustomKeysMissing} naming every key at once */
function assertCustomKeys(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	supplied: Readonly<Record<string, string>>,
): void {
	const missing = workspaceStageKeys({
		manifest,
		local: false,
		supplied,
		providers: stageProviderNotes(workspace, manifest, stage),
	}).filter((key) => key.kind === 'custom' && !key.set);
	if (missing.length > 0) throw new CustomKeysMissing(stage, missing);
}

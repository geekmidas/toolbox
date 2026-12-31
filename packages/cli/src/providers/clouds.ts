/**
 * Which clouds a stage needs credentials for — the one answer `gkm deploy`,
 * `gkm deploy:github` and the deploy workflow all read, so none of them can
 * think a stage needs AWS or Google when another does not.
 *
 * A provider names its own cloud, gkm's or one its package registers
 * (`defineCloud`), and every construct names its provider — so there is no list
 * of clouds here. AWS alone has a second way in: the workspace keeps its
 * secrets or its deploy state there.
 */

import type { ConstructManifest } from '@geekmidas/manifest';
import { awsCloud } from '../clouds/builtins';
import type { Cloud } from '../clouds/define';
import { loadProvider } from '../extend/packages';
import { awsSecretsRegion } from '../stages/index.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import {
	type AnyProviderKind,
	isPackageProvider,
	kindDefault,
	providerKindOf,
} from './choice.js';
import { kindsOf, providerGroups } from './groups.js';
import { builtinProvider } from './registry.js';
import type { GoogleCiGrant, ProviderKind } from './types.js';

/** The clouds whose credentials a deploy of `stage` needs, by name. */
export async function stageClouds(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
): Promise<Cloud[]> {
	if (stage === workspace.stages.local) return [];
	const clouds = new Map<string, Cloud>();
	for (const [kind, name] of namedProviders(workspace, manifest, stage)) {
		const { cloud } = isPackageProvider(name)
			? await loadProvider(name, workspace.root)
			: (builtinProvider(kind as ProviderKind, name) ?? {});
		if (cloud) clouds.set(cloud.name, cloud);
	}
	const state = workspace.state?.provider;
	if (awsSecretsRegion(workspace) !== '' || state === 'ssm' || state === 's3') {
		clouds.set(awsCloud.name, awsCloud);
	}
	return [...clouds.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Each provider the stage's constructs name, with its kind — by name alone:
 * which cloud one is in does not depend on its options, so they are not
 * checked here. A kind with a default and no constructs counts, as it does
 * when the stage is provisioned.
 */
function namedProviders(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
): [AnyProviderKind, string][] {
	const named: [AnyProviderKind, string][] = [];
	for (const kind of kindsOf(manifest)) {
		const declared = Object.values(manifest).filter(
			(d) => providerKindOf(d) === kind,
		);
		if (declared.length === 0 || declared.some((d) => !d.provider)) {
			const fallback = kindDefault(workspace, kind, stage);
			if (fallback?.mode === 'provider') named.push([kind, fallback.name]);
		}
		for (const { provider } of declared) {
			if (typeof provider === 'object') named.push([kind, provider.provider]);
		}
	}
	return named;
}

/** Whether `clouds` has the one named. */
export function needsCloud(clouds: readonly Cloud[], name: string): boolean {
	return clouds.some((cloud) => cloud.name === name);
}

/** The CI secrets `clouds` read their credential from. */
export function cloudSecrets(clouds: readonly Cloud[]): string[] {
	return clouds.flatMap(({ ci }) => (ci && 'secret' in ci ? [ci.secret] : []));
}

/**
 * Every role the stage's CI identity holds in Google Cloud: what each of the
 * stage's Google providers says its deploy from CI needs. `gkm deploy:github`
 * grants exactly these, so a provider that is removed takes its roles with it.
 */
export async function stageGoogleGrants(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	project?: string,
): Promise<GoogleCiGrant[]> {
	if (stage === workspace.stages.local) return [];
	return (await providerGroups(workspace, manifest, stage)).flatMap(
		({ provider, config }) =>
			provider.ciGrants?.({
				workspace,
				stage,
				config,
				...(project ? { project } : {}),
			}) ?? [],
	);
}

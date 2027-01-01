/**
 * A stage's providers, as they are run: one group per provider and options,
 * with the constructs it creates.
 *
 * Usually one group a kind — the whole kind on `s3` — and then the provider
 * sees the manifest as it is. Where constructs of a kind are on different
 * providers, each group sees only its own, and leaves the rest of the
 * account's resources of that kind alone: what looks stale to it may be
 * another group's.
 */

import { type ConstructManifest, isCustomKind } from '@geekmidas/manifest';
import { loadProvider } from '../extend/packages';
import type { NormalizedWorkspace } from '../workspace/types.js';
import {
	type AnyProviderKind,
	type ConstructChoice,
	constructProvider,
	isPackageProvider,
	kindDefault,
	providerKindOf,
} from './choice.js';
import {
	ProviderKindMismatch,
	packageProvider,
	parseProviderOptions,
	providerConstruct,
} from './package.js';
import { builtinProvider } from './registry.js';
import {
	PROVIDER_KINDS,
	type ProviderConfig,
	type ResourceProvider,
} from './types.js';

export interface ProviderGroup {
	kind: AnyProviderKind;
	/** `s3`, `'@acme/newsletter#acme'`. */
	name: string;
	// biome-ignore lint/suspicious/noExplicitAny: each provider's own config and credential
	provider: ResourceProvider<any, any>;
	config: ProviderConfig;
	/** The constructs it creates, by id, sorted. */
	ids: string[];
	/** Whether that is every construct of the kind the manifest has. */
	covers: boolean;
	/** The manifest as this provider sees it. */
	manifest: ConstructManifest;
}

/** The kinds a manifest has constructs of that a provider can create. */
export function kindsOf(manifest: ConstructManifest): AnyProviderKind[] {
	const custom = new Set(
		Object.values(manifest).flatMap((d) =>
			isCustomKind(d.kind) ? [d.kind] : [],
		),
	);
	return [...PROVIDER_KINDS, ...[...custom].sort()];
}

/** Each construct of `kind`, with what backs it, by id. */
export function choicesOf(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	kind: AnyProviderKind,
): { id: string; choice: ConstructChoice }[] {
	return Object.values(manifest)
		.filter((d) => providerKindOf(d) === kind)
		.map((d) => ({
			id: d.id,
			choice: constructProvider(workspace, d, stage),
		}))
		.sort((a, b) => a.id.localeCompare(b.id));
}

/** `manifest` without the constructs of `kind` that are not among `ids`. */
function seenBy(
	manifest: ConstructManifest,
	kind: AnyProviderKind,
	ids: readonly string[],
): ConstructManifest {
	const dropped = new Set(
		Object.values(manifest)
			.filter((d) => providerKindOf(d) === kind && !ids.includes(d.id))
			.map((d) => d.id),
	);
	return Object.fromEntries(
		Object.entries(manifest).filter(
			([id, d]) =>
				!dropped.has(id) && !(d.kind === 'file-server' && dropped.has(d.of)),
		),
	) as ConstructManifest;
}

/** The groups as config alone says them: no package is loaded. */
export function providerChoices(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
): Omit<ProviderGroup, 'provider'>[] {
	return kindsOf(manifest).flatMap((kind) => {
		const choices = choicesOf(workspace, manifest, stage, kind);
		const groups = new Map<
			string,
			{ name: string; config: ProviderConfig; ids: string[] }
		>();
		for (const { id, choice } of choices) {
			if (choice.mode !== 'provider') continue;
			const key = JSON.stringify(choice.config);
			const group = groups.get(key) ?? {
				name: choice.name,
				config: choice.config,
				ids: [],
			};
			group.ids.push(id);
			groups.set(key, group);
		}
		// A stage that names a provider for a kind it has none of still runs
		// it: what it made for a construct since removed is its to retire.
		if (choices.length === 0) {
			const fallback = kindDefault(workspace, kind, stage);
			if (fallback?.mode === 'provider') {
				groups.set('', {
					name: fallback.name,
					config: fallback.config,
					ids: [],
				});
			}
		}
		return [...groups.values()].map((group) => {
			const covers = group.ids.length === choices.length;
			return {
				kind,
				...group,
				covers,
				manifest: covers ? manifest : seenBy(manifest, kind, group.ids),
			};
		});
	});
}

/**
 * The stage's groups, each with its provider loaded and its options checked.
 *
 * @throws {ProviderPackageNotFound}, {ProviderNotInPackage},
 *   {ProviderKindMismatch}, {ConstructProviderInvalid}
 */
export async function providerGroups(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
): Promise<ProviderGroup[]> {
	const groups: ProviderGroup[] = [];
	for (const choice of providerChoices(workspace, manifest, stage)) {
		if (!isPackageProvider(choice.name)) {
			const provider = builtinProvider(choice.kind as never, choice.name)!;
			groups.push({ ...choice, provider });
			continue;
		}
		const defined = await loadProvider(choice.name, workspace.root);
		if (defined.kind !== choice.kind) {
			throw new ProviderKindMismatch(
				choice.name,
				defined.kind,
				choice.kind,
				choice.ids,
			);
		}
		const given = (choice.config as { options?: unknown }).options;
		let options = given;
		for (const id of choice.ids) {
			options = await parseProviderOptions(
				defined,
				choice.name,
				stage,
				providerConstruct(id, choice.kind, manifest[id]),
				given,
			);
		}
		groups.push({
			...choice,
			provider: packageProvider(defined, choice.name),
			config: { ...choice.config, options } as ProviderConfig,
		});
	}
	return groups;
}

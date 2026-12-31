/**
 * What a stage's providers made for constructs that are gone.
 *
 * A package's provider keeps one record a construct (`package.ts`), so what is
 * left over is what the state records and the manifest no longer accounts for:
 * a construct removed, or one another provider creates now. A provider gkm
 * ships finds its own leftovers in `ensure`, and only has to be run — which,
 * once the last construct that named it is gone, only the state can say.
 */

import type { ConstructManifest } from '@geekmidas/manifest';
import type { ResourceRecord } from '../deploy/StateStore.js';
import { loadProvider, ProviderPackageNotFound } from '../extend/packages';
import type { NormalizedWorkspace } from '../workspace/types.js';
import type { ProviderGroup } from './groups.js';
import {
	type ProviderRecordData,
	packageProvider,
	providerRecord,
	teardownConstruct,
} from './package.js';
import { builtinProvider } from './registry.js';
import {
	type CredentialLookup,
	DECLARATION_KINDS,
	PROVIDER_KINDS,
	type ProviderConfig,
	type ProviderKind,
	type ProvisionAction,
	type ProvisionState,
} from './types.js';

/** A record that a construct chose a provider gkm ships, for its last run. */
export const CHOICE_RECORD = 'provider-choice';

const choiceKey = (kind: string, name: string) =>
	`${CHOICE_RECORD}:${kind}:${name}`;

/**
 * Remember that constructs — not the stage's config — put `kind` on a provider
 * gkm ships. Nothing else would say to run it once the last of them is removed.
 */
export async function rememberChoice(
	group: ProviderGroup,
	state: ProvisionState,
): Promise<void> {
	if (!group.covers || group.ids.length === 0) return;
	if (!(PROVIDER_KINDS as readonly string[]).includes(group.kind)) return;
	if (!builtinProvider(group.kind as ProviderKind, group.name)) return;
	const chosen = group.ids.some((id) => group.manifest[id]?.provider);
	if (!chosen) return;
	await state.ready(
		{
			key: choiceKey(group.kind, group.name),
			type: CHOICE_RECORD,
			data: { kind: group.kind, config: group.config },
		},
		group.name,
	);
}

/** Groups with no construct left, from what the state remembers was chosen. */
export function leftoverGroups(
	manifest: ConstructManifest,
	groups: readonly ProviderGroup[],
	records: Readonly<Record<string, ResourceRecord>>,
): (ProviderGroup & { record: string })[] {
	return Object.values(records).flatMap((record) => {
		if (record.type !== CHOICE_RECORD) return [];
		const { kind, config } = (record.data ?? {}) as {
			kind: ProviderKind;
			config: ProviderConfig;
		};
		const provider = builtinProvider(kind, config.provider);
		if (!provider || groups.some((group) => group.kind === kind)) return [];
		if (
			Object.values(manifest).some((d) => d.kind === DECLARATION_KINDS[kind])
		) {
			return [];
		}
		return [
			{
				kind,
				name: provider.name,
				provider,
				config,
				ids: [],
				covers: true,
				manifest,
				record: record.key,
			},
		];
	});
}

/** A record with nothing left to be of. */
export interface StaleRecord {
	data: ProviderRecordData;
	/** Its construct is declared, and another provider creates it now. */
	replaced: boolean;
}

/** Each record whose construct is gone, or is another provider's now. */
export function staleRecords(
	manifest: ConstructManifest,
	groups: readonly ProviderGroup[],
	records: Readonly<Record<string, ResourceRecord>>,
): StaleRecord[] {
	const creators = new Map(
		groups.flatMap((group) => group.ids.map((id) => [id, group.name])),
	);
	return Object.values(records)
		.flatMap((record) => {
			const made = providerRecord(record);
			if (!made) return [];
			const creator = creators.get(made.id);
			if (creator === made.provider) return [];
			// Declared, and its keys are set by hand now: nothing says what the
			// provider made is unwanted — the keys may be that very resource's.
			if (creator === undefined && manifest[made.id]) return [];
			return [{ data: made, replaced: creator !== undefined }];
		})
		.sort((a, b) => a.data.id.localeCompare(b.data.id));
}

export interface RetireContext {
	workspace: NormalizedWorkspace;
	stage: string;
	state: ProvisionState;
	lookup: CredentialLookup;
	/** The credential handed to the run for a provider, if one was. */
	handed(name: string, cloud: string | undefined): unknown;
	writeSecrets(values: Record<string, string | null>): Promise<void>;
	/** Keys the stage's providers write now. */
	keep: ReadonlySet<string>;
	change(action: ProvisionAction, apply: () => Promise<void>): Promise<void>;
	dryRun: boolean;
	log(line: string): void;
}

/**
 * Tear down one stale record. Where it cannot be — its package is no longer
 * installed, or there is no credential — it is said, and the record is kept,
 * so nothing is forgotten that is still there.
 */
export async function retireRecord(
	stale: StaleRecord,
	ctx: RetireContext,
): Promise<void> {
	const { data } = stale;
	const { id } = data;
	const why = stale.replaced
		? 'another provider creates it now'
		: 'its construct is no longer declared';
	let defined: Awaited<ReturnType<typeof loadProvider>>;
	try {
		defined = await loadProvider(data.provider, ctx.workspace.root);
	} catch (error) {
		if (!(error instanceof ProviderPackageNotFound)) throw error;
		ctx.log(
			`   ⚠ '${id}' is left where it is: ${why}, and "${error.packageName}", ` +
				`which made it, is not installed to delete it. Install it, deploy ` +
				`once, then remove it.`,
		);
		return;
	}
	const provider = packageProvider(defined, data.provider);
	const credential =
		ctx.handed(data.provider, defined.cloud?.name) ??
		(await provider.credentials(ctx.lookup));
	if (credential === undefined) {
		ctx.log(
			`   ⚠ '${id}' is left where it is: ${why}, and there is no ` +
				`${defined.cloud?.name ?? data.provider} credential to delete it with.`,
		);
		return;
	}
	await ctx.change(
		{
			construct: id,
			resource: `${id} (${data.provider})`,
			change: defined.teardown
				? `delete — ${why}`
				: `forget — ${why}, and its provider deletes nothing`,
		},
		() =>
			teardownConstruct(defined, data, {
				stage: ctx.stage,
				workspace: { name: ctx.workspace.name, root: ctx.workspace.root },
				state: ctx.state,
				credential: credential ?? undefined,
				writeSecrets: ctx.writeSecrets,
				keep: ctx.keep,
				log: ctx.log,
			}),
	);
}

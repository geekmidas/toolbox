/**
 * What a deploy's checks read off what backs each construct, without loading a
 * provider: which the stage accounts for, what creates a missing key, and a
 * kind the stage has none of.
 */

import { type ConstructManifest, isCustomKind } from '@geekmidas/manifest';
import type { StageProviderNotes } from '../deploy/devServices.js';
import { GkmError } from '../errors';
import {
	type AnyProviderKind,
	backingOf,
	constructProvider,
	providerKindOf,
} from './choice.js';
import {
	deployKey,
	provisioningOf,
	type StageProviderSource,
} from './config.js';
import { DECLARATION_KINDS, type ProviderKind } from './types.js';

/**
 * The constructs of a kind: `objects` is every bucket, `mobile` every
 * mobile app.
 */
export function constructsOf(manifest: ConstructManifest, kind: ProviderKind) {
	return Object.entries(manifest)
		.filter(([, d]) => d.kind === DECLARATION_KINDS[kind])
		.map(([id]) => id)
		.sort();
}

/** A stage that names `false` for a kind, and declares constructs of it. */
export class StageProviderDisabled extends GkmError {
	constructor(
		readonly kind: AnyProviderKind,
		readonly stage: string,
		readonly ids: readonly string[],
	) {
		super(
			`${deployKey(kind)}.${stage} is false — the stage has no ${kind} — and ` +
				`${ids.join(', ')} ${ids.length === 1 ? 'is' : 'are'} declared. ` +
				`Name what backs ${ids.length === 1 ? 'it' : 'them'} on '${stage}' ` +
				`(provider: on ${ids.length === 1 ? 'it' : 'each'}, or 'external'), or remove ` +
				`the ${ids.length === 1 ? 'construct' : 'constructs'}.`,
		);
		this.name = 'StageProviderDisabled';
	}
}

/**
 * The command that runs a stage's providers, on their own — every deploy
 * runs them first too. With `id`, the one that provisions that construct
 * alone.
 */
export function provisionCommand(stage: string, id?: string): string {
	return `gkm provision --stage ${stage}${id ? ` --id ${id}` : ''}`;
}

/**
 * The line a stage missing a key a provider would write is given: what
 * creates it, and with which credentials. Undefined when no provider backs
 * the construct on the stage. A file server's is its bucket's.
 */
export function provisionHint(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
	id: string,
): string | undefined {
	const backing = backingOf(manifest, id);
	const kind = backing && providerKindOf(backing);
	if (!kind) return undefined;
	const choice = constructProvider(workspace, backing, stage);
	if (choice.mode !== 'provider') return undefined;
	const said =
		backing.provider === undefined
			? `${deployKey(kind)}.${stage} is ${choice.name}`
			: `'${backing.id}' is on ${choice.name}`;
	const creates = `${said}: ${provisionCommand(stage, backing.id)} creates it and writes this key`;
	// A package's provider is not loaded for a hint, so whose credentials it
	// takes is the provision's to say.
	const provisioning = isCustomKind(kind)
		? undefined
		: provisioningOf(kind, choice.name);
	if (!provisioning) return creates;
	return (
		`${creates}, with ${provisioning.describe}` +
		(provisioning.login
			? `, or gkm login --provider ${provisioning.login}`
			: '')
	);
}

/**
 * What a deploy's checks read off the stage's providers, by construct:
 * whether each is accounted for — a provider, or `false` — so no dev service
 * stands in for it, and what creates a missing key of it.
 */
export function stageProviderNotes(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
): StageProviderNotes {
	const notes: StageProviderNotes = {};
	for (const id of Object.keys(manifest)) {
		const backing = backingOf(manifest, id);
		if (!backing || !providerKindOf(backing)) continue;
		if (constructProvider(workspace, backing, stage).mode === 'external') {
			continue;
		}
		const hint = provisionHint(workspace, manifest, stage, id);
		notes[id] = { accounted: true, ...(hint ? { hint } : {}) };
	}
	return notes;
}

/**
 * A kind the stage set to `false`, declared anyway — refused before anything
 * else is checked. Pure: what a stack is composed from.
 *
 * @throws {StageProviderDisabled}
 */
export function assertStageProvidersEnabled(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
): void {
	const disabled = new Map<AnyProviderKind, string[]>();
	for (const [id, declaration] of Object.entries(manifest)) {
		const kind = providerKindOf(declaration);
		if (!kind) continue;
		if (constructProvider(workspace, declaration, stage).mode !== 'none') {
			continue;
		}
		disabled.set(kind, [...(disabled.get(kind) ?? []), id].sort());
	}
	const [first] = disabled;
	if (first) throw new StageProviderDisabled(first[0], stage, first[1]);
}

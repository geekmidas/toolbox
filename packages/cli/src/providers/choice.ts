/**
 * What backs one construct on a stage: the provider it names itself, else the
 * stage's `deploy.<kind>.<stage>`.
 *
 * The one place the two are put together. Everything that asks — the deploy,
 * its checks, the stack, CI's grants — asks per construct, so two `Email`s on
 * one stage can send through different providers.
 *
 * Reads the manifest, where discovery has already put the answer a construct's
 * `provider` function gave for the stage (`resolution.ts`).
 */

import {
	type ConstructManifest,
	type CustomKind,
	type Declaration,
	isCustomKind,
	type ProviderDescriptor,
} from '@geekmidas/manifest';
import { GkmError } from '../errors';
import {
	checkStageProvider,
	providerNamesOf,
	type StageProviderChoice,
	type StageProviderSource,
	stageProvider,
} from './config.js';
import {
	DECLARATION_KINDS,
	LOCAL_PROVIDER_RULES,
	PROVIDER_KINDS,
	type ProviderKind,
} from './types.js';

/** A kind a provider can create: one gkm ships, or a package's own. */
export type AnyProviderKind = ProviderKind | CustomKind;

/** What backs a construct, and where that was said. */
export type ConstructChoice =
	| StageProviderChoice
	/** The local stage's stand-in, from the project's `test/fakes`. */
	| { mode: 'fake' };

/** The provider kind that creates a declaration, if one can. */
export function providerKindOf(
	declaration: Pick<Declaration, 'kind'>,
): AnyProviderKind | undefined {
	if (isCustomKind(declaration.kind)) return declaration.kind;
	return PROVIDER_KINDS.find(
		(kind) => DECLARATION_KINDS[kind] === declaration.kind,
	);
}

/** A custom construct, and nothing that says what creates it on the stage. */
export class NoProviderForStage extends GkmError {
	constructor(
		readonly id: string,
		readonly kind: string,
		readonly stage: string,
	) {
		super(
			`'${id}' is a ${kind}, and nothing says what creates it on '${stage}'. ` +
				`Give it a provider — new …('${id}', { provider: … }), a value or a ` +
				`function of { stage, env } — or 'external' where you set its keys ` +
				`by hand.`,
		);
		this.name = 'NoProviderForStage';
	}
}

/** `'fake'` is what a construct chose for a stage that is not the local one. */
export class FakeProviderOnDeployedStage extends GkmError {
	constructor(
		readonly id: string,
		readonly stage: string,
	) {
		super(
			`'${id}' chooses 'fake' on '${stage}'. A fake runs with gkm dev and gkm ` +
				`test only; name a provider for '${stage}', or 'external' where you ` +
				`set its keys by hand.`,
		);
		this.name = 'FakeProviderOnDeployedStage';
	}
}

/** A construct names a provider that is neither gkm's nor a package's. */
export class ConstructProviderUnknown extends GkmError {
	constructor(
		readonly id: string,
		readonly kind: string,
		readonly provider: string,
		readonly known: readonly string[],
	) {
		super(
			`'${id}' names the provider '${provider}', which gkm does not have for ` +
				`${kind}. It takes ` +
				[
					...known.map((name) => `'${name}'`),
					"a package's, '<package>#<name>'",
				].join(' or ') +
				'.',
		);
		this.name = 'ConstructProviderUnknown';
	}
}

/** A construct's provider was given options it does not take. */
export class ConstructProviderInvalid extends GkmError {
	constructor(
		readonly id: string,
		readonly provider: string,
		readonly stage: string,
		readonly reason: string,
	) {
		super(`'${id}' on '${stage}', provider '${provider}': ${reason}`);
		this.name = 'ConstructProviderInvalid';
	}
}

/**
 * A construct chooses its provider by stage, and its manifest was read for
 * none — so what it would have chosen is unknown, and a default would be a
 * guess.
 */
export class ProviderChoiceUnresolved extends GkmError {
	constructor(
		readonly id: string,
		readonly stage: string,
	) {
		super(
			`'${id}' chooses its provider from the stage, and the constructs were ` +
				`read without one, so what backs it on '${stage}' is not known. ` +
				`Discover them for the stage: discover({ …, providers }).`,
		);
		this.name = 'ProviderChoiceUnresolved';
	}
}

/** Whether a provider name is a package's: `<package>#<name>`. */
export function isPackageProvider(name: string): boolean {
	return name.includes('#');
}

/** `deploy.<kind>.<stage>`, for a kind gkm ships or a package's own. */
export function kindDefault(
	workspace: StageProviderSource,
	kind: AnyProviderKind,
	stage: string,
): StageProviderChoice | undefined {
	if (!isCustomKind(kind)) return stageProvider(workspace, kind, stage);
	const value = (
		workspace.deploy as Record<string, Record<string, unknown>> | undefined
	)?.[kind]?.[stage];
	if (value === undefined) return undefined;
	const entry = checkStageProvider(kind, stage, value);
	if (entry === 'external') return { mode: 'external' };
	if (entry === false) return { mode: 'none' };
	return { mode: 'provider', name: entry.provider, config: entry };
}

function described(
	id: string,
	kind: AnyProviderKind,
	stage: string,
	descriptor: ProviderDescriptor,
): StageProviderChoice {
	const { provider: name, options } = descriptor;
	if (isPackageProvider(name)) {
		return {
			mode: 'provider',
			name,
			config: { provider: name, options } as { provider: string },
		};
	}
	const known = isCustomKind(kind) ? [] : providerNamesOf(kind);
	if (!known.includes(name)) {
		throw new ConstructProviderUnknown(id, kind, name, known);
	}
	let config: { provider: string };
	try {
		config = checkStageProvider(kind, stage, {
			...options,
			provider: name,
		}) as { provider: string };
	} catch (error) {
		// Its check speaks of the config key the same options could be under.
		if (!(error instanceof GkmError)) throw error;
		throw new ConstructProviderInvalid(
			id,
			name,
			stage,
			error.message.replaceAll(`deploy.${kind}.${stage}`, 'options'),
		);
	}
	return { mode: 'provider', name, config };
}

/**
 * What backs a declared construct on `stage`. A kind no provider creates is
 * `external`: there is nothing to choose.
 *
 * @throws {NoProviderForStage} for a custom kind with nothing chosen
 * @throws {FakeProviderOnDeployedStage}, {ConstructProviderUnknown},
 *   {ConstructProviderInvalid}, {ProviderChoiceUnresolved}
 */
export function constructProvider(
	workspace: StageProviderSource,
	declaration: Declaration,
	stage: string,
): ConstructChoice {
	const kind = providerKindOf(declaration);
	if (!kind) return { mode: 'external' };
	const local = stage === workspace.stages?.local;
	// Locally the construct plan's own container is what these are on, and
	// what a construct names is for its deployed stages.
	if (
		local &&
		!isCustomKind(kind) &&
		LOCAL_PROVIDER_RULES[kind].mode !== 'provisioned'
	) {
		return { mode: 'external' };
	}

	const { id, provider } = declaration;
	if (provider === undefined) {
		const fallback = kindDefault(workspace, kind, stage);
		if (!fallback) throw new NoProviderForStage(id, kind, stage);
		return fallback;
	}
	if (provider === 'unresolved') throw new ProviderChoiceUnresolved(id, stage);
	if (provider === 'external') return { mode: 'external' };
	if (provider === 'fake') {
		if (!local) throw new FakeProviderOnDeployedStage(id, stage);
		return { mode: 'fake' };
	}
	return described(id, kind, stage, provider);
}

/** The construct's bucket, for a file server; otherwise the construct. */
export function backingOf(
	manifest: ConstructManifest,
	id: string,
): Declaration | undefined {
	const declaration = manifest[id];
	return declaration?.kind === 'file-server'
		? manifest[declaration.of]
		: declaration;
}

/**
 * What backs the construct `id` on `stage`: a file server's is its bucket's.
 * Undefined for an id the manifest does not have.
 */
export function providerOf(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	id: string,
	stage: string,
): ConstructChoice | undefined {
	const declaration = backingOf(manifest, id);
	return declaration && constructProvider(workspace, declaration, stage);
}

/** Of a kind's constructs, those `name` creates on the stage. */
export function constructsOn(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
	kind: ProviderKind,
	name: string,
): { id: string; config: { provider: string } }[] {
	return Object.entries(manifest)
		.filter(([, d]) => d.kind === DECLARATION_KINDS[kind])
		.flatMap(([id, d]) => {
			const choice = constructProvider(workspace, d, stage);
			return choice.mode === 'provider' && choice.name === name
				? [{ id, config: choice.config }]
				: [];
		})
		.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Every custom construct has something that creates it on the stage — or says
 * its keys are set by hand. What a build checks before it builds.
 *
 * @throws {NoProviderForStage}, {FakeProviderOnDeployedStage}
 */
export function assertConstructProviders(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
): void {
	for (const declaration of Object.values(manifest)) {
		if (declaration.provider !== undefined || isCustomKind(declaration.kind)) {
			constructProvider(workspace, declaration, stage);
		}
	}
}

/**
 * The kinds of `manifest` a construct of which still takes its provider from
 * `deploy.<kind>.<stage>`: what the deprecation warning names.
 */
export function kindDefaultsUsed(
	workspace: StageProviderSource,
	manifest: ConstructManifest,
	stage: string,
): { kind: AnyProviderKind; ids: string[] }[] {
	const used = new Map<AnyProviderKind, string[]>();
	for (const declaration of Object.values(manifest)) {
		const kind = providerKindOf(declaration);
		if (!kind || declaration.provider !== undefined) continue;
		const entry = (
			workspace.deploy as Record<string, Record<string, unknown>> | undefined
		)?.[kind]?.[stage];
		if (entry === undefined) continue;
		used.set(kind, [...(used.get(kind) ?? []), declaration.id].sort());
	}
	return [...used].map(([kind, ids]) => ({ kind, ids }));
}

/** What a stage that still names providers in its config is told. */
export function kindDefaultDeprecated(
	kind: AnyProviderKind,
	stage: string,
	ids: readonly string[],
): string {
	const key = isCustomKind(kind) ? `deploy['${kind}']` : `deploy.${kind}`;
	return (
		`${key}.${stage} is deprecated: it is what backs ${ids.join(', ')} because ` +
		`${ids.length === 1 ? 'it names' : 'they name'} no provider. Name it where ` +
		`the construct is written: provider: ({ stage }) => …`
	);
}

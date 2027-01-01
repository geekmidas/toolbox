/**
 * A package's provider, run as gkm's own are.
 *
 * `defineProvider` says what one construct needs; a `ResourceProvider` is what
 * every deploy runs for a kind. This is the one between them, so
 * `provisionStage` has a single loop and no kind it treats apart.
 *
 * Each construct has a record in the stage's state for the provider that made
 * it, `provider:<id>:<provider>`: what that provider remembers, and the keys it
 * wrote. One a provider, so a construct moved to another has both until the
 * first is torn down. The
 * record is written before `ensure` is called and as it sets things, so what
 * was made is known even when a run dies half way — and it is what says there
 * is something to tear down once the construct is gone.
 */

import {
	type ConstructManifest,
	type Declaration,
	environmentCase,
} from '@geekmidas/manifest';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { machineCredentials } from '../clouds/define';
import { cloudCredential } from '../clouds/lookup';
import type { ResourceRecord } from '../deploy/StateStore.js';
import { GkmError } from '../errors';
import type {
	AnyDefinedProvider,
	ProviderConstruct,
	ProviderSecrets,
	ProviderState,
} from '../extend/defineProvider';
import { ConstructProviderInvalid, providerKindOf } from './choice.js';
import {
	type EnsureContext,
	type ProviderConfig,
	type ProvisionState,
	type ResourceProvider,
	selects,
} from './types.js';

/** A record of what a package's provider made: `type`, in the stage's state. */
export const PROVIDER_RECORD = 'provider';

/** What a construct's record holds. */
export interface ProviderRecordData {
	/** The construct. */
	id: string;
	/** `'@acme/newsletter#acme'`. */
	provider: string;
	kind: string;
	/** What the provider set, by the key it set it under. */
	values: Record<string, unknown>;
	/** The runtime keys it wrote into the stage's secrets. */
	keys: string[];
}

export function providerRecordKey(id: string, provider: string): string {
	return `${PROVIDER_RECORD}:${id}:${provider}`;
}

/** What a record of this kind holds — or `undefined` for any other. */
export function providerRecord(
	record: ResourceRecord | undefined,
): ProviderRecordData | undefined {
	if (record?.type !== PROVIDER_RECORD) return undefined;
	const data = (record.data ?? {}) as Partial<ProviderRecordData>;
	if (typeof data.provider !== 'string' || typeof data.id !== 'string') {
		return undefined;
	}
	return {
		id: data.id,
		provider: data.provider,
		kind: data.kind ?? '',
		values: data.values ?? {},
		keys: data.keys ?? [],
	};
}

/** The construct a provider creates is of another kind than the one naming it. */
export class ProviderKindMismatch extends GkmError {
	constructor(
		readonly provider: string,
		readonly creates: string,
		readonly kind: string,
		readonly ids: readonly string[],
	) {
		super(
			`${ids.map((id) => `'${id}'`).join(', ')} ${ids.length === 1 ? 'names' : 'name'} ` +
				`the provider '${provider}', which creates ${creates}, not ${kind}.`,
		);
		this.name = 'ProviderKindMismatch';
	}
}

/** A provider set a key that is not one it says it writes. */
export class ProviderKeyUndeclared extends GkmError {
	constructor(
		readonly provider: string,
		readonly id: string,
		readonly key: string,
		readonly keys: readonly string[],
	) {
		super(
			`'${provider}' set ${key} for '${id}', which is not one of its runtime ` +
				`keys (${keys.join(', ') || 'none'}). Add it to runtimeKeys, and to ` +
				`what the construct provides, or no app would be handed it.`,
		);
		this.name = 'ProviderKeyUndeclared';
	}
}

/** `ensure` finished, and a key the app reads is still not there. */
export class ProviderKeyUnwritten extends GkmError {
	constructor(
		readonly provider: string,
		readonly id: string,
		readonly stage: string,
		readonly keys: readonly string[],
	) {
		super(
			`'${provider}' created '${id}' on '${stage}' and wrote no ` +
				`${keys.join(', ')}, which it says it writes. Its ensure() has to ` +
				`secrets.set each of its runtimeKeys.`,
		);
		this.name = 'ProviderKeyUnwritten';
	}
}

/** A stage read before its provider wrote a construct's keys. */
export class ConstructNotProvisioned extends GkmError {
	constructor(
		readonly id: string,
		readonly stage: string,
		readonly keys: readonly string[],
	) {
		super(
			`'${id}' is not provisioned on '${stage}': its secrets have no ` +
				`${keys.join(', ')}. gkm provision --stage ${stage} --id ${id} creates it.`,
		);
		this.name = 'ConstructNotProvisioned';
	}
}

/** What a provider is told of a construct. */
export function providerConstruct(
	id: string,
	kind: string,
	declaration: Declaration | undefined,
	provides: readonly string[] = declaration?.provides ?? [],
): ProviderConstruct {
	return {
		id,
		env: environmentCase(id),
		kind,
		provides,
		...(declaration ? { declaration } : {}),
	};
}

function runtimeKeysOf(
	provider: AnyDefinedProvider,
	construct: ProviderConstruct,
): string[] {
	return [...(provider.runtimeKeys?.(construct) ?? construct.provides)];
}

/** A descriptor's options, as the provider's schema reads them. */
export async function parseProviderOptions(
	provider: AnyDefinedProvider,
	reference: string,
	stage: string,
	construct: ProviderConstruct,
	options: unknown,
): Promise<unknown> {
	const invalid = (reason: string) =>
		new ConstructProviderInvalid(construct.id, reference, stage, reason);

	let parsed: unknown = options;
	if (provider.options) {
		const schema = provider.options as StandardSchemaV1;
		const result = await schema['~standard'].validate(options);
		if (result.issues) {
			throw invalid(
				result.issues
					.map(({ message, path }) => {
						const at = (path ?? [])
							.map((part) => String(typeof part === 'object' ? part.key : part))
							.join('.');
						return `options${at ? `.${at}` : ''}: ${message}`;
					})
					.join('; '),
			);
		}
		parsed = result.value;
	}
	provider.check?.(parsed, { stage, construct });
	return parsed;
}

/**
 * Writes made one after another, in the order they were asked for: what lets
 * `state.set(…)` return nothing and still be written before the run goes on.
 */
class Writes {
	private tail: Promise<void> = Promise.resolve();

	add(write: () => Promise<void>): void {
		this.tail = this.tail.then(write);
		// Rethrown by `done`; unheard until then, not unhandled.
		this.tail.catch(() => {});
	}

	done(): Promise<void> {
		return this.tail;
	}
}

/** The record a provider reads and writes through `state`, kept as it changes. */
export function recordedState(
	state: ProvisionState,
	data: ProviderRecordData,
	writes: Writes,
): ProviderState {
	const { id } = data;
	const key = providerRecordKey(id, data.provider);
	const save = () => {
		const snapshot = structuredClone(data) as unknown as Record<
			string,
			unknown
		>;
		writes.add(() =>
			state.ready({ key, type: PROVIDER_RECORD, data: snapshot }, id),
		);
	};
	return {
		// A copy each way: what is kept is what was set, not what it became.
		get: (name) => structuredClone(data.values[name]),
		set: (name, value) => {
			data.values[name] = structuredClone(value);
			save();
		},
		delete: (name) => {
			delete data.values[name];
			save();
		},
	};
}

async function ensureConstruct(
	provider: AnyDefinedProvider,
	reference: string,
	ctx: EnsureContext<PackageConfig, unknown>,
	id: string,
): Promise<void> {
	const declaration = ctx.manifest[id]!;
	const construct = providerConstruct(id, provider.kind, declaration);
	const keys = runtimeKeysOf(provider, construct);
	const recordKey = providerRecordKey(id, reference);
	const before = providerRecord(ctx.state.record(recordKey));
	const missing = keys.filter((key) => ctx.secrets[key] === undefined);

	if (ctx.dryRun) {
		if (!before || missing.length > 0) {
			await ctx.change(
				{
					construct: id,
					resource: `${id} (${reference})`,
					change: before ? `write ${missing.join(', ')}` : 'create',
				},
				async () => {},
			);
		}
		return;
	}

	const data: ProviderRecordData = {
		id,
		provider: reference,
		kind: provider.kind,
		values: structuredClone(before?.values ?? {}),
		keys,
	};
	const writes = new Writes();
	if (!before) {
		await ctx.state.pending({
			key: recordKey,
			type: PROVIDER_RECORD,
			data: structuredClone(data) as unknown as Record<string, unknown>,
		});
	}

	const written = new Map<string, string>();
	const given = new Set<string>();
	const secrets: ProviderSecrets = {
		get: (key) => written.get(key) ?? ctx.secrets[key],
		set: (key, value) => {
			if (!keys.includes(key)) {
				throw new ProviderKeyUndeclared(reference, id, key, keys);
			}
			given.add(key);
			if (secrets.get(key) === value) return;
			written.set(key, value);
			writes.add(() => ctx.writeSecrets({ [key]: value }));
		},
	};

	try {
		await provider.ensure({
			construct,
			stage: ctx.stage,
			options: ctx.config.options,
			credential: ctx.credential ?? undefined,
			state: recordedState(ctx.state, data, writes),
			secrets,
			manifest: ctx.manifest,
			workspace: { name: ctx.workspace.name, root: ctx.workspace.root },
			rotateKeys: ctx.rotateKeys,
			log: ctx.log,
		});
	} finally {
		await writes.done();
	}

	// A key already there the first time is not this provider's: it was set by
	// hand, or by the provider before it.
	const unwritten = keys.filter(
		(key) => !given.has(key) && (!before || ctx.secrets[key] === undefined),
	);
	if (unwritten.length > 0) {
		throw new ProviderKeyUnwritten(reference, id, ctx.stage, unwritten);
	}
	await ctx.state.ready(
		{
			key: recordKey,
			type: PROVIDER_RECORD,
			data: data as unknown as Record<string, unknown>,
		},
		id,
	);

	const changed =
		JSON.stringify(before?.values ?? {}) !== JSON.stringify(data.values);
	if (!before || changed || written.size > 0) {
		await ctx.change(
			{
				construct: id,
				resource: `${id} (${reference})`,
				change: !before
					? 'create'
					: written.size > 0
						? `write ${[...written.keys()].join(', ')}`
						: 'update',
			},
			async () => {},
		);
	}
}

/** A package provider's config: the descriptor, its options already parsed. */
export interface PackageConfig extends ProviderConfig {
	options: unknown;
}

/** The constructs of its kind, those a run selects. */
function own(
	provider: AnyDefinedProvider,
	manifest: ConstructManifest,
	only?: ReadonlySet<string>,
): Declaration[] {
	return Object.values(manifest)
		.filter((d) => providerKindOf(d) === provider.kind && selects(only, d.id))
		.sort((a, b) => a.id.localeCompare(b.id));
}

/** `provider`, as `provisionStage` runs one. `reference` is its full name. */
export function packageProvider(
	provider: AnyDefinedProvider,
	reference: string,
): ResourceProvider<PackageConfig, unknown> {
	const { cloud } = provider;
	return {
		kind: provider.kind as ResourceProvider['kind'],
		name: reference,
		...(cloud ? { cloud } : {}),
		// Checked with its schema when the stage's providers are resolved:
		// a schema may be asynchronous, and `check` is not.
		check: (_stage, config) => config as PackageConfig,
		provisioning: {
			env: cloud?.ci && 'secret' in cloud.ci ? [cloud.ci.secret] : [],
			...(cloud?.login ? { login: cloud.name } : {}),
			describe: cloud ? machineCredentials(cloud) : '',
		},
		async credentials(lookup) {
			if (provider.credentials) return provider.credentials(lookup);
			if (cloud) return cloudCredential(cloud, lookup);
			// It needs none; `null` is a credential, `undefined` a missing one.
			return null;
		},
		runtimeKeys: (manifest, only) =>
			own(provider, manifest, only).flatMap((d) =>
				runtimeKeysOf(provider, providerConstruct(d.id, provider.kind, d)),
			),
		async ensure(ctx) {
			for (const { id } of own(provider, ctx.manifest, ctx.only)) {
				await ensureConstruct(provider, reference, ctx, id);
			}
		},
		async verify(ctx) {
			for (const declaration of own(provider, ctx.manifest)) {
				const construct = providerConstruct(
					declaration.id,
					provider.kind,
					declaration,
				);
				const missing = runtimeKeysOf(provider, construct).filter(
					(key) => ctx.secrets[key] === undefined,
				);
				if (missing.length > 0) {
					throw new ConstructNotProvisioned(construct.id, ctx.stage, missing);
				}
				await provider.verify?.({
					construct,
					stage: ctx.stage,
					options: ctx.config.options,
					secrets: { get: (key) => ctx.secrets[key] },
					log: ctx.log ?? (() => {}),
				});
			}
		},
	};
}

/** What tearing a construct down needs of the run. */
export interface TeardownContext {
	stage: string;
	workspace: { name: string; root: string };
	state: ProvisionState;
	credential: unknown;
	/** Removes the construct's keys from the stage's secrets. */
	writeSecrets(values: Record<string, null>): Promise<void>;
	/** Keys something still declared writes: left where they are. */
	keep?: ReadonlySet<string>;
	log(line: string): void;
}

/**
 * Delete what `provider` made for a construct, its keys and its record. The
 * record goes last, so a teardown that fails is tried again by the next run.
 */
export async function teardownConstruct(
	provider: AnyDefinedProvider,
	data: ProviderRecordData,
	ctx: TeardownContext,
): Promise<void> {
	const writes = new Writes();
	const kept = structuredClone(data);
	try {
		await provider.teardown?.({
			construct: providerConstruct(data.id, data.kind, undefined, data.keys),
			stage: ctx.stage,
			credential: ctx.credential,
			state: recordedState(ctx.state, kept, writes),
			workspace: ctx.workspace,
			log: ctx.log,
		});
	} finally {
		await writes.done();
	}
	const gone = data.keys.filter((key) => !ctx.keep?.has(key));
	if (gone.length > 0) {
		await ctx.writeSecrets(Object.fromEntries(gone.map((key) => [key, null])));
	}
	await ctx.state.forget(providerRecordKey(data.id, data.provider));
}

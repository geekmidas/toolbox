/**
 * Asking each construct what backs it on a stage.
 *
 * A construct's `provider` may be a function of `{ stage, env }`. It is called
 * while the constructs are discovered, for the stage the run is for, and its
 * answer goes into the manifest — so everything after discovery reads one
 * decided choice, and none of it calls project code.
 *
 * `env` declares by being read. The function is called with nothing; the key it
 * reaches for is looked up in the stage's secrets and it is called again, so
 * only the keys it reads are ever fetched — or handed to a sandbox — and one
 * the stage does not set fails naming the construct, the key and the stage.
 *
 * Which stage is a property of the run, like its sandbox: `withStageProviders`
 * says it once, around a deploy, and every discovery inside answers for it.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { ProviderOption } from '@geekmidas/constructs';
import type {
	ConstructManifest,
	Declaration,
	ProviderDescriptor,
} from '@geekmidas/manifest';
import { GkmError } from '../errors';
import { secretsStoreFor } from '../secrets/store.js';
import { isSuiteStage } from '../workspace/stages.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import { assertConstructProviders, providerKindOf } from './choice.js';
import { LOCAL_PROVIDER_RULES, PROVIDER_KINDS } from './types.js';

/** Providers chosen by whoever runs the deploy, by kind. */
export type ProviderOverrides = Readonly<
	Record<string, 'external' | ProviderDescriptor>
>;

/** What a run's constructs are asked for. */
export interface StageProviders {
	readonly workspace: NormalizedWorkspace;
	readonly stage: string;
	readonly overrides: ProviderOverrides;
	/** The stage's value for a key, from its secrets — never the process's own. */
	value(key: string): Promise<string | undefined>;
	/**
	 * Which provider each construct names is all that is wanted, and `value`
	 * answers with placeholders: nobody checks what is made of them.
	 */
	readonly namesOnly?: boolean;
	/** Values already looked up, so one discovery is not two for the next. */
	readonly known: Record<string, string>;
}

export interface StageProvidersOptions {
	overrides?: ProviderOverrides;
	/** The CLI's home. */
	home?: string;
	/** `--profile`: the AWS profile a remote secrets store is read with. */
	profile?: string;
	/** Where the values come from, in place of the stage's secrets. */
	value?: (key: string) => Promise<string | undefined>;
	/** See {@link StageProviders.namesOnly}. */
	namesOnly?: boolean;
}

const active = new AsyncLocalStorage<StageProviders>();

/** The run's stage, if it was started with one. */
export function activeStageProviders(): StageProviders | undefined {
	return active.getStore();
}

/** Run `fn` with every discovery in it answering for `run`'s stage. */
export function withStageProviders<T>(run: StageProviders, fn: () => T): T {
	return active.run(run, fn);
}

/**
 * What a run for `stage` asks its constructs with. Inside a run for the same
 * stage, that run's own: its overrides are what the caller chose.
 *
 * The stage's secrets are read when a construct first asks for a value, and
 * not before.
 */
export function stageProviders(
	workspace: NormalizedWorkspace,
	named: string,
	options: StageProvidersOptions = {},
): StageProviders {
	// `test` and `e2e` run on what the local stage runs on, and are asked as it.
	const stage =
		isSuiteStage(named) && !workspace.stages.deployed.includes(named)
			? workspace.stages.local
			: named;
	const current = active.getStore();
	if (
		current?.stage === stage &&
		current.workspace.root === workspace.root &&
		!options.overrides &&
		!options.value
	) {
		return current;
	}
	let secrets: Promise<Readonly<Record<string, string>>> | undefined;
	const read = async () => {
		const store = await secretsStoreFor(workspace, stage, {
			...(options.home ? { home: options.home } : {}),
			...(options.profile ? { profile: options.profile } : {}),
		});
		return (await store.read(stage))?.custom ?? {};
	};
	return {
		workspace,
		stage,
		overrides: options.overrides ?? {},
		known: {},
		...(options.namesOnly ? { namesOnly: true } : {}),
		value:
			options.value ??
			(async (key) => {
				secrets ??= read();
				return (await secrets)[key];
			}),
	};
}

/** A construct's `provider` reads a value the stage does not set. */
export class ProviderValueMissing extends GkmError {
	constructor(
		readonly id: string,
		readonly key: string,
		readonly stage: string,
	) {
		super(
			`${id}: provider reads ${key}, which stage ${stage} doesn't set. Set it: ` +
				`gkm secrets:set ${key} <value> --stage ${stage}`,
		);
		this.name = 'ProviderValueMissing';
	}
}

/** What a construct gave as its `provider` — or its function returned — is none. */
export class ProviderChoiceInvalid extends GkmError {
	constructor(
		readonly id: string,
		readonly stage: string | undefined,
		readonly value: string,
	) {
		super(
			`'${id}' chose ${value} as its provider${stage ? ` on '${stage}'` : ''}. ` +
				`A provider is { provider: '<name>', options }, 'fake' or 'external' — ` +
				`or a function of { stage, env } returning one, not a promise of one.`,
		);
		this.name = 'ProviderChoiceInvalid';
	}
}

/** Keys the constructs' functions read and were not given: a worker's answer. */
export class ProviderValuesNeeded extends Error {
	constructor(readonly needs: readonly { id: string; key: string }[]) {
		super(
			`Constructs choose their provider by ${needs.map((n) => n.key).join(', ')}.`,
		);
		this.name = 'ProviderValuesNeeded';
	}
}

/** Thrown at the key a function reads and has no value for, to stop it there. */
class Unanswered extends Error {}

/** One call of a construct's function: its answer, or the key it stopped at. */
function ask(
	option: Extract<ProviderOption, (...args: never[]) => unknown>,
	stage: string,
	known: Readonly<Record<string, string>>,
): { value: unknown } | { needs: string } {
	let needs: string | undefined;
	const read = (key: string): string => {
		if (Object.hasOwn(known, key)) return known[key]!;
		needs ??= key;
		throw new Unanswered(key);
	};
	const env = new Proxy(
		{},
		{
			get: (_, key) => (typeof key === 'string' ? read(key) : undefined),
			has: (_, key) => typeof key === 'string' && read(key) !== undefined,
		},
	);
	try {
		const value = option({ stage: stage as never, env });
		// A function that caught what stopped it has still read the key.
		return needs === undefined ? { value } : { needs };
	} catch (error) {
		if (needs !== undefined) return { needs };
		throw error;
	}
}

const DESCRIPTION_LIMIT = 80;

function describe(value: unknown): string {
	if (value instanceof Promise) return 'a promise';
	const text = typeof value === 'string' ? `'${value}'` : JSON.stringify(value);
	return (text ?? String(value)).slice(0, DESCRIPTION_LIMIT);
}

function checked(
	id: string,
	stage: string | undefined,
	value: unknown,
): NonNullable<Declaration['provider']> {
	if (value === 'fake' || value === 'external') return value;
	const { provider, options } = (value ?? {}) as Partial<ProviderDescriptor>;
	if (
		typeof provider !== 'string' ||
		provider === '' ||
		(options !== undefined && (typeof options !== 'object' || options === null))
	) {
		throw new ProviderChoiceInvalid(id, stage, describe(value));
	}
	return { provider, ...(options ? { options } : {}) };
}

/** How {@link chooseProviders} answers a construct's function. */
export interface ProviderQuestions {
	stage: string;
	known: Record<string, string>;
	/** Kinds decided without them ({@link settledKinds}): their functions are not called. */
	overridden: readonly string[];
	/** Absent in a sandbox, which holds no secrets: the host is asked instead. */
	value?: (key: string) => Promise<string | undefined>;
}

/**
 * Put each construct's choice on its declaration. With no stage to ask for, a
 * function's is `'unresolved'` — reading it later is an error, not a default.
 *
 * @throws {ProviderValueMissing}, {ProviderChoiceInvalid}
 * @throws {ProviderValuesNeeded} when it was given no way to look a value up
 */
export async function chooseProviders(
	manifest: Record<string, Declaration>,
	options: ReadonlyMap<string, unknown>,
	questions: ProviderQuestions | undefined,
): Promise<void> {
	const needs: { id: string; key: string }[] = [];
	for (const [id, option] of options) {
		const declaration = manifest[id];
		if (!declaration) continue;
		const choose = (provider: NonNullable<Declaration['provider']>) => {
			manifest[id] = { ...declaration, provider };
		};
		if (typeof option !== 'function') {
			choose(checked(id, questions?.stage, option));
			continue;
		}
		const kind = providerKindOf(declaration);
		if (!questions || (kind && questions.overridden.includes(kind))) {
			choose('unresolved');
			continue;
		}
		while (true) {
			const answer = ask(option as never, questions.stage, questions.known);
			if ('value' in answer) {
				choose(checked(id, questions.stage, answer.value));
				break;
			}
			if (!questions.value) {
				needs.push({ id, key: answer.needs });
				break;
			}
			await learn(questions, id, answer.needs);
		}
	}
	if (needs.length > 0) throw new ProviderValuesNeeded(needs);
}

/**
 * The kinds whose constructs are not asked: those the run chose for, and, on
 * the local stage, those a container of the construct plan stands in for — a
 * function reading a deployed stage's key must not stop `gkm dev`.
 */
export function settledKinds(run: StageProviders): string[] {
	const local = run.stage === run.workspace.stages.local;
	return [
		...Object.keys(run.overrides),
		...(local
			? PROVIDER_KINDS.filter(
					(kind) => LOCAL_PROVIDER_RULES[kind].mode !== 'provisioned',
				)
			: []),
	];
}

/** Look a key up in the stage's secrets, once per run. */
export async function learn(
	run: {
		stage: string;
		known: Record<string, string>;
		value?: (key: string) => Promise<string | undefined>;
	},
	id: string,
	key: string,
): Promise<void> {
	const value = await run.value?.(key);
	if (value === undefined) throw new ProviderValueMissing(id, key, run.stage);
	run.known[key] = value;
}

/**
 * The manifest as the run has it: what whoever runs the deploy passed in place
 * of what each construct chose, and every custom construct accounted for.
 */
export function withRunProviders(
	manifest: ConstructManifest,
	run: StageProviders,
): ConstructManifest {
	const decided = Object.fromEntries(
		Object.entries(manifest).map(([id, declaration]) => {
			const kind = providerKindOf(declaration);
			const override =
				kind && Object.hasOwn(run.overrides, kind)
					? run.overrides[kind]
					: undefined;
			return [
				id,
				override
					? { ...declaration, provider: checked(id, run.stage, override) }
					: declaration,
			];
		}),
	) as ConstructManifest;
	if (!run.namesOnly) {
		assertConstructProviders(run.workspace, decided, run.stage);
	}
	return decided;
}

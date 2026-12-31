/**
 * Running providers on a stage: `ensure()` at the start of every deploy —
 * before its checks, so a key the deploy creates is never reported missing —
 * `verify()` from every deploy's checks, and the hint a stage missing a key
 * is given.
 *
 * See `types.ts` for what a provider is.
 */

import type { DnsProvider } from '@geekmidas/edge/dns';
import type { ConstructManifest } from '@geekmidas/manifest';
import { stageBackups } from '../backups/config.js';
import {
	ensureStageBackups,
	verifyStageBackups,
} from '../backups/provision.js';
import { BACKUPS_URL_KEY, PITR_KEY } from '../backups/service.js';
import { awsCloud } from '../clouds/builtins';
import { type Cloud, ciCredentials } from '../clouds/define';
import {
	type CredentialProvider,
	storedCredentials,
} from '../deploy/credentials.js';
import { dnsResourceKey, recordDnsResource } from '../deploy/dnsResources.js';
import { deployIdentity } from '../deploy/identity.js';
import { DeployJournal } from '../deploy/journal.js';
import type { ResourceRecord, StateStore } from '../deploy/StateStore.js';
import { createComposeState, createEmptyState } from '../deploy/state.js';
import { GkmError } from '../errors';
import type { BoundSubscriber } from '../reconcile/discover.js';
import { initStageSecrets } from '../secrets/storage.js';
import type { StageSecrets } from '../secrets/types.js';
import type {
	DnsProvider as DnsProviderConfig,
	NormalizedWorkspace,
} from '../workspace/types.js';
import {
	type AnyProviderKind,
	kindDefault,
	kindDefaultDeprecated,
	kindDefaultsUsed,
} from './choice.js';
import { deployKey } from './config.js';
import { deploysWithCompose } from './dns.js';
import { type ProviderDnsWritten, writeProviderDns } from './dnsWriter.js';
import {
	choicesOf,
	kindsOf,
	type ProviderGroup,
	providerChoices,
	providerGroups,
} from './groups.js';
import {
	leftoverGroups,
	rememberChoice,
	retireRecord,
	staleRecords,
} from './retire.js';
import type { ProvisionAction, ProvisionState } from './types.js';

export {
	assertConstructProviders,
	constructProvider,
	FakeProviderOnDeployedStage,
	NoProviderForStage,
	providerOf,
} from './choice.js';
export {
	checkStageProvider,
	stageProvider,
	UnknownStageProvider,
} from './config.js';
export {
	assertStageProvidersEnabled,
	provisionCommand,
	provisionHint,
	StageProviderDisabled,
	stageProviderNotes,
} from './notes.js';
export { BUILTIN_PROVIDERS, builtinProvider } from './registry.js';
export type * from './types.js';

export interface VerifyStageInput {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	stage: string;
	/** The stage's secrets, by key. */
	secrets: Readonly<Record<string, string>>;
	/** What the stage's state records, by key. */
	resources?: Readonly<Record<string, ResourceRecord>>;
	/** Progress worth printing. */
	log?: (line: string) => void;
}

/**
 * What every deploy runs: each provider's `verify()` — the cheap check that
 * what it created is still there and the stage's key reaches it. Nothing on
 * the local stage, and nothing for a kind on `external` or `false` — a kind
 * the stage has none of is the deploy's readiness check's to refuse.
 */
export async function verifyStageProviders(
	input: VerifyStageInput,
): Promise<string[]> {
	const verified: string[] = [];
	for (const group of await providerGroups(
		input.workspace,
		input.manifest,
		input.stage,
	)) {
		if (group.ids.length === 0) continue;
		await group.provider.verify({
			workspace: input.workspace,
			manifest: group.manifest,
			stage: input.stage,
			config: group.config,
			secrets: input.secrets,
			...(input.resources ? { resources: input.resources } : {}),
			...(input.log ? { log: input.log } : {}),
		});
		verified.push(
			`${group.kind}: ${group.name}` +
				(group.covers ? '' : ` (${group.ids.join(', ')})`),
		);
	}
	if (await verifyStageBackups(input)) verified.push('backups: s3');
	return verified;
}

/** The stage's secrets, as the deploy reads and writes them. */
export interface ProvisionSecrets {
	read(): Promise<StageSecrets | null>;
	write(secrets: StageSecrets): Promise<void>;
}

export interface ProvisionOptions {
	workspace: NormalizedWorkspace;
	stage: string;
	manifest: ConstructManifest;
	/** Each Worker's subscribers, from discovery. */
	subscribers?: Readonly<Record<string, readonly BoundSubscriber[]>>;
	/** The stage's secrets — where each runtime key is written. */
	secrets: ProvisionSecrets;
	/** The stage's deploy state. The caller holds the stage's lock. */
	state: StateStore;
	/** Print the plan; write nothing to the account, the state or the secrets. */
	dryRun?: boolean;
	/** Issue each runtime key a successor. */
	rotateKeys?: boolean;
	/** Delete a rotated-out key now rather than after the next deploy. */
	retireOldKeys?: boolean;
	/** The AWS profile for the stage's account. */
	profile?: string;
	/** `--project`: the Google Cloud project for the stage's Google providers. */
	project?: string;
	/** The CLI's home. */
	home?: string;
	env?: NodeJS.ProcessEnv;
	/**
	 * Where the DNS providers' tokens come from, for the records a provider
	 * writes. Defaults to the environment and the stored logins.
	 */
	credentials?: CredentialProvider;
	/**
	 * Credentials for the providers themselves, by cloud — or by a provider's
	 * own full name. One given here is used as it is, and the cloud's
	 * `credentials` is not called for it.
	 */
	providerCredentials?: Readonly<Record<string, unknown>>;
	/**
	 * `--id`: provision these constructs alone (see
	 * {@link ProvisionableConstruct}). Kinds with none of them are not run, so
	 * their credentials are never asked for, and the stage's backups are left
	 * as they are. An id no provider creates on the stage is refused with
	 * {@link NotProvisionable} before anything is asked for.
	 */
	only?: readonly string[];
	/** The DNS provider for a domain — `createDnsProvider` by default. */
	dnsProviderFor?: (config: DnsProviderConfig) => Promise<DnsProvider | null>;
	log?: (line: string) => void;
}

/** What one kind came to on a provisioning run. */
export interface KindReport {
	/** A provider kind, or the stage's backups. */
	kind: AnyProviderKind | 'backups';
	mode: 'external' | 'none' | 'provider';
	provider?: string;
	/** The constructs it created, where the kind has more than one provider. */
	ids?: string[];
	actions: ProvisionAction[];
	/**
	 * The runtime keys the stage's secrets do not hold yet, which the run
	 * writes — or, on a dry run, would.
	 */
	planned: string[];
	/**
	 * The DNS records its provider asked for this run, as `dns-record` keys —
	 * every one it needs, written or already right. A record a provider asked
	 * for before and not now is the deploy's to prune.
	 */
	dns: string[];
}

/**
 * A stage whose provider creates its resources, and no credentials to create
 * them with. Raised before anything is created, built or started.
 */
export class ProviderCredentialsMissing extends GkmError {
	constructor(
		readonly stage: string,
		readonly kind: AnyProviderKind,
		readonly provider: string,
		/** The constructs it would have created resources for. */
		readonly ids: readonly string[],
		/** The environment variables it reads. */
		readonly env: readonly string[],
		/** How to supply them, in one line. */
		readonly describe: string,
		/** A `gkm login --provider` name, where it has one. */
		readonly login?: string,
		/** The cloud it provisions in: what CI has to sign in to. */
		readonly cloud: Cloud = awsCloud,
		/** Whether the constructs named the provider, rather than the config. */
		readonly chosen = false,
	) {
		const one = ids.length === 1;
		const supply = [
			...(describe ? [`supply ${describe}`] : []),
			// A cloud's own description already says how to sign in.
			...(login && !describe.includes('gkm login')
				? [`run gkm login --provider ${login}`]
				: []),
		];
		super(
			(chosen
				? `${ids.join(', ')} ${one ? 'names' : 'name'} the provider ${provider} on '${stage}', `
				: `${deployKey(kind)}.${stage} is ${provider}, `) +
				`so the deploy creates what ` +
				`${ids.join(', ')} ${one ? 'is' : 'are'} backed by on ` +
				`'${stage}' and writes ${one ? 'its key' : 'their keys'} ` +
				`into the stage's secrets — and it found no ${provider} credentials ` +
				'to do it with. ' +
				(supply.length > 0
					? `On this machine, ${supply.join(', or ')}. `
					: '') +
				'In CI, the step that runs the deploy needs them: ' +
				`${ciCredentials(cloud, stage)}. ` +
				'With the keys set by hand instead, set ' +
				(chosen ? 'its provider' : `${deployKey(kind)}.${stage}`) +
				" to 'external'.",
		);
		this.name = 'ProviderCredentialsMissing';
	}
}

/**
 * A construct a provider creates on a stage: one that names a provider for it,
 * or whose kind's `deploy.<kind>.<stage>` does — `--id` takes its id.
 */
export interface ProvisionableConstruct {
	id: string;
	kind: AnyProviderKind;
	/** The provider that creates it. */
	provider: string;
}

/**
 * The constructs a provider creates on the stage, by id, sorted. A file
 * server is one: it is made with its bucket, on the `objects` provider.
 */
export function provisionableConstructs(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
): ProvisionableConstruct[] {
	const found: ProvisionableConstruct[] = [];
	for (const group of providerChoices(workspace, manifest, stage)) {
		for (const id of group.ids) {
			found.push({ id, kind: group.kind, provider: group.name });
		}
		if (group.kind !== 'objects') continue;
		for (const [id, d] of Object.entries(manifest)) {
			if (d.kind === 'file-server' && group.ids.includes(d.of)) {
				found.push({ id, kind: group.kind, provider: group.name });
			}
		}
	}
	return found.sort((a, b) => a.id.localeCompare(b.id));
}

/** `--id` named a construct no provider creates on the stage. */
export class NotProvisionable extends GkmError {
	constructor(
		readonly stage: string,
		readonly id: string,
		/** The ids that can be provisioned on the stage. */
		readonly known: readonly string[],
	) {
		super(
			`'${id}' is not a construct a provider creates on '${stage}'. ` +
				(known.length > 0
					? `The ones that are: ${known.join(', ')}.`
					: `No construct names a provider on '${stage}', and no ` +
						`deploy.<kind>.${stage} does, so nothing on it is provisioned.`),
		);
		this.name = 'NotProvisionable';
	}
}

/**
 * Of `ids`, the constructs whose provider has not written every key it
 * writes for them into the stage's secrets — what a run must provision
 * before anything reads them. An id no provider creates is left out.
 */
export async function unprovisioned(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	ids: Iterable<string>,
	secrets: Readonly<Record<string, string>>,
): Promise<string[]> {
	const groups = await providerGroups(workspace, manifest, stage);
	const missing: string[] = [];
	for (const id of new Set(ids)) {
		const group = groups.find((g) => groupHas(g, manifest, id));
		if (!group) continue;
		const keys = group.provider.runtimeKeys(group.manifest, new Set([id]));
		if (keys.some((key) => secrets[key] === undefined)) missing.push(id);
	}
	return missing.sort();
}

/** Whether a group creates `id`: a file server is made with its bucket. */
function groupHas(
	group: Pick<ProviderGroup, 'ids'>,
	manifest: ConstructManifest,
	id: string,
): boolean {
	const declaration = manifest[id];
	return group.ids.includes(
		declaration?.kind === 'file-server' ? declaration.of : id,
	);
}

/**
 * What a group's run is limited to: what `--id` selected of it, or — where the
 * kind is on more than one provider — its own constructs.
 */
function selection(
	group: ProviderGroup,
	manifest: ConstructManifest,
	only: ReadonlySet<string> | undefined,
): ReadonlySet<string> | undefined {
	if (only) {
		return new Set([...only].filter((id) => groupHas(group, manifest, id)));
	}
	return group.covers ? undefined : new Set(group.ids);
}

/**
 * `ensure()` for every provider the stage configures — find or create, fix
 * drift, record in the stage's state, write the runtime keys into its
 * secrets. Run by the deploy, which holds the stage's lock. A provider with
 * no provisioning credentials stops the run with
 * {@link ProviderCredentialsMissing} before anything is created.
 */
export async function provisionStage(
	options: ProvisionOptions,
): Promise<KindReport[]> {
	const { workspace, stage, manifest } = options;
	const dryRun = options.dryRun === true;
	const env = options.env ?? process.env;
	const log = options.log ?? ((line: string) => console.log(line));

	// `--id`: checked before anything is asked for or created.
	const only = options.only ? new Set(options.only) : undefined;
	if (only) {
		const known = provisionableConstructs(workspace, manifest, stage).map(
			(c) => c.id,
		);
		for (const id of only) {
			if (!known.includes(id)) throw new NotProvisionable(stage, id, known);
		}
	}

	for (const { kind, ids } of kindDefaultsUsed(workspace, manifest, stage)) {
		log(`⚠ ${kindDefaultDeprecated(kind, stage, ids)}`);
	}

	const lookup = {
		stage,
		env,
		...(options.profile ? { profile: options.profile } : {}),
		...(options.project ? { project: options.project } : {}),
		...(options.home ? { home: options.home } : {}),
	};
	const handed = (name: string, cloud: string | undefined): unknown => {
		const given = options.providerCredentials ?? {};
		if (Object.hasOwn(given, name)) return given[name];
		return cloud !== undefined && Object.hasOwn(given, cloud)
			? given[cloud]
			: undefined;
	};

	const groups = await providerGroups(workspace, manifest, stage);
	const recorded = only
		? {}
		: ((await options.state.read(stage))?.resources ?? {});
	const stale = staleRecords(manifest, groups, recorded);
	const reports: KindReport[] = [];
	const configured: {
		group: ProviderGroup & { record?: string };
		credential: unknown;
		report: KindReport;
		only: ReadonlySet<string> | undefined;
	}[] = [];

	const running = [...groups, ...leftoverGroups(manifest, groups, recorded)];
	for (const kind of new Set([
		...kindsOf(manifest),
		...running.map((group) => group.kind),
	])) {
		const ofKind = running.filter((group) => group.kind === kind);
		if (ofKind.length === 0) {
			if (only) continue;
			const [first] = choicesOf(workspace, manifest, stage, kind);
			const mode = (first?.choice ?? kindDefault(workspace, kind, stage))?.mode;
			reports.push({
				kind,
				mode: mode === 'none' ? 'none' : 'external',
				actions: [],
				planned: [],
				dns: [],
			});
			continue;
		}
		for (const group of ofKind) {
			const { provider, ids } = group;
			const selected = selection(group, manifest, only);
			// A provider with nothing selected is not run: its credentials are
			// not asked for, and nothing of it is reported.
			if (only && selected?.size === 0) continue;
			const report: KindReport = {
				kind,
				mode: 'provider',
				provider: provider.name,
				...(group.covers ? {} : { ids }),
				actions: [],
				planned: [],
				dns: [],
			};
			reports.push(report);

			const credential =
				handed(provider.name, provider.cloud?.name) ??
				(await provider.credentials(lookup));
			// With nothing of the kind declared, a provider still runs where it
			// can: what it made for a construct since removed is its to retire —
			// a receipt rule left behind would keep receiving. Without
			// credentials there is nothing to retire with, and nothing is asked
			// for.
			if (ids.length === 0 && credential === undefined) continue;
			if (credential === undefined) {
				throw new ProviderCredentialsMissing(
					stage,
					kind,
					provider.name,
					ids,
					provider.provisioning.env,
					provider.provisioning.describe,
					provider.provisioning.login,
					provider.cloud,
					ids.some((id) => manifest[id]?.provider !== undefined),
				);
			}
			configured.push({ group, credential, report, only: selected });
		}
	}

	// The stage's backups: whether there are any is the stack's to say, and
	// a stage with none needs nothing of this run.
	// A run that selects constructs leaves the stage's backups alone: they
	// are no construct's.
	const backups = only ? undefined : stageBackups(workspace, manifest, stage);
	if (configured.length === 0 && stale.length === 0 && backups?.mode !== 'on') {
		if (backups?.mode === 'disabled') {
			log(
				`💾 backups: off — deploy.backups.${stage} is false. Nothing is backed up, and nothing already backed up is deleted.`,
			);
		}
		return reports;
	}

	const identity = deployIdentity(workspace, stage);
	let secrets = (await options.secrets.read())?.custom ?? {};
	for (const entry of configured) {
		entry.report.planned = entry.group.provider
			.runtimeKeys(entry.group.manifest, entry.only)
			.filter((key) => secrets[key] === undefined);
	}

	const journal = dryRun
		? undefined
		: await DeployJournal.open(options.state, stage, () =>
				deploysWithCompose(workspace)
					? createComposeState(stage)
					: createEmptyState(stage, '', ''),
			);
	const state: ProvisionState = journal
		? journalState(journal)
		: await readOnlyState(options.state, stage);

	const writeSecrets = async (values: Record<string, string | null>) => {
		if (dryRun) return;
		const stored = (await options.secrets.read()) ?? initStageSecrets(stage);
		const custom: Record<string, string> = { ...stored.custom };
		for (const [key, value] of Object.entries(values)) {
			if (value === null) delete custom[key];
			else custom[key] = value;
		}
		const next = {
			...stored,
			custom,
			updatedAt: new Date().toISOString(),
		};
		await options.secrets.write(next);
		secrets = next.custom;
	};

	for (const entry of configured) {
		log(
			`☁️  ${entry.group.kind}: ${entry.group.name}` +
				(entry.group.covers ? '' : ` — ${entry.group.ids.join(', ')}`) +
				(dryRun ? ' (dry run)' : ''),
		);
		await entry.group.provider.ensure({
			workspace,
			manifest: entry.group.manifest,
			...(options.subscribers ? { subscribers: options.subscribers } : {}),
			stage,
			identity,
			config: entry.group.config,
			credential: entry.credential,
			get secrets() {
				return secrets;
			},
			state,
			dryRun,
			rotateKeys: options.rotateKeys === true,
			retireOldKeys: options.retireOldKeys === true,
			...(entry.only ? { only: entry.only } : {}),
			async change(action, apply) {
				if (!dryRun) await apply();
				entry.report.actions.push(action);
				log(
					`   ${dryRun ? 'would ' : ''}${action.change} — ${action.resource}`,
				);
			},
			writeSecrets,
			writeDns: async (records) => {
				for (const record of records) {
					entry.report.dns.push(
						dnsResourceKey(record.host.replace(/\.$/, ''), record.type),
					);
				}
				const written = await writeProviderDns(records, {
					workspace,
					stage,
					dryRun,
					credentials:
						options.credentials ??
						storedCredentials({
							env,
							...(options.home ? { home: options.home } : {}),
						}),
					...(options.dnsProviderFor
						? { providerFor: options.dnsProviderFor }
						: {}),
					...(options.profile ? { profile: options.profile } : {}),
					log,
				});
				if (journal) await recordProviderDns(journal, written);
				return { manual: written.manual };
			},
			log,
		});
		if (entry.report.actions.length === 0) {
			log('   up to date');
		}
		if (dryRun || only) continue;
		if (entry.group.record) await state.forget(entry.group.record);
		else await rememberChoice(entry.group, state);
	}

	if (stale.length > 0) {
		log(`🧹 no longer declared${dryRun ? ' (dry run)' : ''}`);
		const keep = new Set(
			groups.flatMap((group) => group.provider.runtimeKeys(group.manifest)),
		);
		for (const record of stale) {
			const { kind, provider } = record.data;
			const report: KindReport = {
				kind: kind as AnyProviderKind,
				mode: 'provider',
				provider,
				ids: [record.data.id],
				actions: [],
				planned: [],
				dns: [],
			};
			reports.push(report);
			await retireRecord(record, {
				workspace,
				stage,
				state,
				lookup,
				handed,
				writeSecrets,
				keep,
				dryRun,
				async change(action, apply) {
					if (!dryRun) await apply();
					report.actions.push(action);
					log(
						`   ${dryRun ? 'would ' : ''}${action.change} — ${action.resource}`,
					);
				},
				log,
			});
		}
	}

	if (backups?.mode === 'on' || backups?.mode === 'disabled') {
		const report: KindReport = {
			kind: 'backups',
			mode: backups.mode === 'on' ? 'provider' : 'none',
			actions: [],
			dns: [],
			planned:
				backups.mode === 'on'
					? [
							BACKUPS_URL_KEY,
							...(backups.backups.pitr ? [PITR_KEY] : []),
						].filter((key) => secrets[key] === undefined)
					: [],
		};
		reports.push(report);
		await ensureStageBackups({
			workspace,
			manifest,
			stage,
			...(options.profile ? { profile: options.profile } : {}),
			...(options.home ? { home: options.home } : {}),
			env,
			ctx: {
				identity,
				stage,
				state,
				dryRun,
				get secrets() {
					return secrets;
				},
				rotateKeys: options.rotateKeys === true,
				retireOldKeys: options.retireOldKeys === true,
				async change(action, apply) {
					if (!dryRun) await apply();
					report.actions.push(action);
					log(
						`   ${dryRun ? 'would ' : ''}${action.change} — ${action.resource}`,
					);
				},
				writeSecrets,
				log,
			},
		});
		if (backups.mode === 'on' && report.actions.length === 0) {
			log('   up to date');
		}
	}

	return reports;
}

/**
 * What a provider's records came to, kept in the stage's state as `dns-record`
 * resources a provider asked for — so a deploy on which no provider asks for
 * one any more, after a change of domain, prunes it like a stack's record.
 * One found already right is kept too: its value is an AWS resource's own —
 * a DKIM token, a validation record, a distribution — and gkm made that.
 */
async function recordProviderDns(
	journal: DeployJournal,
	written: ProviderDnsWritten,
): Promise<void> {
	for (const change of written.changes) {
		if (change.value === undefined) continue;
		if (change.action === 'delete' || change.action === 'manual') continue;
		await recordDnsResource(journal, {
			domain: change.domain,
			name: change.name,
			type: change.type,
			value: change.value,
			ttl: change.ttl ?? 0,
			source: 'provider',
			...(written.providers[change.domain]
				? { provider: written.providers[change.domain] }
				: {}),
		});
	}
}

/** The journal as `ensure()` sees it. */
export function journalState(journal: DeployJournal): ProvisionState {
	return {
		record: (key) => journal.record(key),
		pending: (entry) => journal.pending(entry),
		ready: (entry, id) => journal.ready(entry, id),
		records: () => journal.records(),
		forget: (key) => journal.forget(key),
		lastDeployedAt: journal.existed ? journal.state.lastDeployedAt : undefined,
	};
}

/** What a dry run reads, and the writes it does not make. */
async function readOnlyState(
	store: StateStore,
	stage: string,
): Promise<ProvisionState> {
	const stored = await store.read(stage);
	return {
		record: (key) => stored?.resources[key],
		pending: async () => {},
		ready: async () => {},
		records: () => stored?.resources ?? {},
		forget: async () => {},
		...(stored ? { lastDeployedAt: stored.state.lastDeployedAt } : {}),
	};
}

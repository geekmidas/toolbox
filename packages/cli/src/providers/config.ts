/**
 * `deploy.<kind>.<stage>`, read: what backs one kind of construct on a stage.
 *
 * Kept free of the providers themselves — of the AWS SDK and the graph — so
 * the workspace schema can check an entry with the words a deploy would use,
 * the way `checkStageTelemetry` does for `deploy.telemetry`.
 */

import { type CustomKind, isCustomKind } from '@geekmidas/manifest';
import { GkmError } from '../errors';
import { assertDeployedStageKeys } from '../workspace/stages.js';
import {
	checkGoogleMapsConfig,
	GOOGLE_MAPS_PROVISIONING,
} from './google/maps/config.js';
import {
	checkGooglePlayConfig,
	GOOGLE_PLAY_PROVISIONING,
} from './googlePlay/config.js';
import { checkS3Config, S3_PROVISIONING } from './s3/config.js';
import {
	checkSesConfig,
	checkSesEmailConfig,
	SES_PROVISIONING,
} from './ses/config.js';
import {
	LOCAL_PROVIDER_RULES,
	type LocalProviderRule,
	type ProviderConfig,
	type ProviderKind,
	type ResourceProvider,
	type StageProviderEntry,
} from './types.js';

/** Each provider's config check, by kind and name. */
const CHECKS: {
	readonly [K in ProviderKind]: Readonly<
		Record<string, (stage: string, config: ProviderConfig) => ProviderConfig>
	>;
} = {
	objects: { s3: checkS3Config },
	inbox: { ses: checkSesConfig },
	email: { ses: checkSesEmailConfig },
	mobile: { 'google-play': checkGooglePlayConfig },
	maps: { google: checkGoogleMapsConfig },
};

/** How each provider's provisioning credentials are supplied, by kind and name. */
const PROVISIONING: {
	readonly [K in ProviderKind]: Readonly<
		Record<string, ResourceProvider['provisioning']>
	>;
} = {
	objects: { s3: S3_PROVISIONING },
	inbox: { ses: SES_PROVISIONING },
	email: { ses: SES_PROVISIONING },
	mobile: { 'google-play': GOOGLE_PLAY_PROVISIONING },
	maps: { google: GOOGLE_MAPS_PROVISIONING },
};

/** How `name`'s provisioning credentials are supplied, for messages. */
export function provisioningOf(
	kind: ProviderKind,
	name: string,
): ResourceProvider['provisioning'] | undefined {
	return Object.hasOwn(PROVISIONING[kind], name)
		? PROVISIONING[kind][name]
		: undefined;
}

/** The `provider:` names a kind accepts. */
export function providerNamesOf(kind: ProviderKind): string[] {
	return Object.keys(CHECKS[kind]).sort();
}

/** What `deploy.<kind>.<stage>` may be, for messages. */
function accepted(kind: string): string {
	return [
		"'external'",
		...(isCustomKind(kind)
			? []
			: providerNamesOf(kind as ProviderKind).map(
					(name) => `{ provider: '${name}' }`,
				)),
		"a package's { provider: '<package>#<name>', options }",
		'false',
	].join(', ');
}

/** `deploy.objects`, `deploy['@acme/newsletter']`. */
export function deployKey(kind: string): string {
	return isCustomKind(kind) ? `deploy['${kind}']` : `deploy.${kind}`;
}

/**
 * The `deploy` keys that are a package's own kind — `'@acme/newsletter'` —
 * rather than one of gkm's settings.
 */
export function customKindsOf(
	deploy: Readonly<Record<string, unknown>> | undefined,
): CustomKind[] {
	return Object.keys(deploy ?? {})
		.filter(isCustomKind)
		.sort();
}

/** An entry that names no provider gkm has, or is not an entry at all. */
export class UnknownStageProvider extends GkmError {
	constructor(
		readonly kind: string,
		readonly stage: string,
		readonly value: unknown,
	) {
		super(
			`${deployKey(kind)}.${stage} is ${JSON.stringify(value)}, which is not a ` +
				`provider gkm has for ${kind}. It takes ${accepted(kind)}.`,
		);
		this.name = 'UnknownStageProvider';
	}
}

/**
 * One stage's entry checked: `'external'`, `false`, or a provider's object
 * that its own check accepts.
 *
 * @throws {UnknownStageProvider} for anything else — `'minio'` included
 */
export function checkStageProvider(
	kind: ProviderKind | CustomKind,
	stage: string,
	value: unknown,
): StageProviderEntry {
	if (value === 'external' || value === false) return value;
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		const { provider: name, options } = value as {
			provider?: unknown;
			options?: unknown;
		};
		// A package's: its own schema checks the options once it is loaded.
		if (typeof name === 'string' && name.includes('#')) {
			return { provider: name, options } as ProviderConfig;
		}
		const checks: Readonly<
			Record<string, (stage: string, config: ProviderConfig) => ProviderConfig>
		> = isCustomKind(kind) ? {} : CHECKS[kind];
		const check =
			typeof name === 'string' && Object.hasOwn(checks, name)
				? checks[name]
				: undefined;
		if (check) return check(stage, value as ProviderConfig);
	}
	throw new UnknownStageProvider(kind, stage, value);
}

/** What one stage resolves `deploy.<kind>` to. */
export type StageProviderChoice =
	| { mode: 'external' }
	| { mode: 'none' }
	| { mode: 'provider'; name: string; config: ProviderConfig };

/** What a stage's `deploy.<kind>` is read from. */
export interface StageProviderSource {
	deploy?: Partial<Record<ProviderKind, Record<string, unknown>>> | undefined;
	stages?: { local?: string };
}

/**
 * `deploy.<kind>.<local stage>` for a kind the local stage cannot name a
 * provider for: one the local stack stands in for, or one with no local
 * meaning ({@link LOCAL_PROVIDER_RULES}).
 */
export class ProviderNotForLocalStage extends GkmError {
	constructor(
		readonly kind: ProviderKind,
		readonly stage: string,
		readonly rule: Exclude<LocalProviderRule, { mode: 'provisioned' }>,
	) {
		super(
			`deploy.${kind}.${stage} names a provider for the local stage, ` +
				(rule.mode === 'stand-in'
					? `and locally ${rule.by} serves ${kind} — gkm dev and gkm test run it from the construct plan, so there is nothing to provision. `
					: `and ${kind} has no local meaning: ${rule.why}. `) +
				`Remove deploy.${kind}.${stage}; name a provider for a deployed stage instead.`,
		);
		this.name = 'ProviderNotForLocalStage';
	}
}

/**
 * The keys of `deploy.<kind>`: each a deployed stage, or the local stage
 * where the kind may be provisioned locally ({@link LOCAL_PROVIDER_RULES}).
 *
 * @throws {ProviderNotForLocalStage} for the local stage of a kind that cannot
 * @throws {UnknownStageKey} for a key that is no stage of the workspace's
 */
export function assertProviderStageKeys(
	kind: ProviderKind | CustomKind,
	map: Readonly<Record<string, unknown>> | undefined,
	stages: { local?: string; deployed?: readonly string[] } | undefined,
): void {
	if (!map || !stages) return;
	// A package's kind has no stand-in here: the local stage may name what
	// creates it, as any other may.
	const rule = isCustomKind(kind) ? undefined : LOCAL_PROVIDER_RULES[kind];
	const local = stages.local;
	const rest = Object.fromEntries(
		Object.entries(map).filter(([stage]) => stage !== local),
	);
	if (local !== undefined && Object.hasOwn(map, local)) {
		if (rule && rule.mode !== 'provisioned') {
			throw new ProviderNotForLocalStage(kind as ProviderKind, local, rule);
		}
	}
	assertDeployedStageKeys(deployKey(kind), rest, stages);
}

/**
 * What backs `kind` on `stage`. A deployed stage that names nothing is
 * `external`; so is the local stage, unless the kind is provisioned locally
 * ({@link LOCAL_PROVIDER_RULES}) and the local stage names a provider — the
 * others have a local stand-in, or no local meaning.
 */
export function stageProvider(
	workspace: StageProviderSource,
	kind: ProviderKind,
	stage: string,
): StageProviderChoice {
	if (
		stage === workspace.stages?.local &&
		LOCAL_PROVIDER_RULES[kind].mode !== 'provisioned'
	) {
		return { mode: 'external' };
	}
	const value = workspace.deploy?.[kind]?.[stage];
	if (value === undefined) return { mode: 'external' };
	const entry = checkStageProvider(kind, stage, value);
	if (entry === 'external') return { mode: 'external' };
	if (entry === false) return { mode: 'none' };
	return { mode: 'provider', name: entry.provider, config: entry };
}

import { loadWorkspaceSettings } from '../config';
import { GkmError } from '../errors';
import { discover } from '../reconcile/discover';
import { constructGlobs } from '../reconcile/workspace';
import { assertDeployedStage } from '../workspace/stages';
import { workspaceStageKeys } from './stageKeys';
import { initStageSecrets, withCustomSecrets } from './storage';
import { secretsStoreFor } from './store';

export interface SecretsPullOptions {
	stage: string;
	cwd?: string;
	overwrite?: boolean;
	profile?: string;
}

export async function secretsPullCommand(
	options: SecretsPullOptions,
	log: (message: string) => void = console.log,
): Promise<void> {
	const { stage } = options;
	const workspace = await loadWorkspaceSettings(options.cwd ?? process.cwd());
	assertDeployedStage(workspace.stages, stage);
	const local = workspace.stages.local;

	const sourceStore = await secretsStoreFor(workspace, stage, {
		...(options.profile ? { profile: options.profile } : {}),
	});
	const source = await sourceStore.read(stage);
	if (!source)
		throw new GkmError(`The stage '${stage}' has no stored secrets.`);

	const manifest = await discover({
		patterns: constructGlobs(workspace),
		cwd: workspace.root,
	});
	const supplied = source.custom ?? {};
	const keys = workspaceStageKeys({ manifest, local: true, supplied })
		.filter(
			({ kind, set }) =>
				set && (kind === 'credential' || kind === 'external-api'),
		)
		.map(({ key }) => key);

	if (keys.length === 0) {
		log(
			`The stage '${stage}' has no stored credentials used by the local workspace.`,
		);
		return;
	}

	const store = await secretsStoreFor(workspace, local);
	const current = (await store.read(local)) ?? initStageSecrets(local);
	const copied: string[] = [];
	const skipped: string[] = [];
	for (const key of keys) {
		if (Object.hasOwn(current.custom ?? {}, key) && !options.overwrite) {
			skipped.push(key);
		} else {
			copied.push(key);
		}
	}

	if (copied.length > 0) {
		const values = Object.fromEntries(
			copied.map((key) => [key, supplied[key]!]),
		);
		await store.write(local, withCustomSecrets(current, values));
		log(`Copied from '${stage}' to '${local}': ${copied.join(', ')}`);
	}
	if (skipped.length > 0) {
		log(`Kept existing credentials in '${local}': ${skipped.join(', ')}`);
	}
}

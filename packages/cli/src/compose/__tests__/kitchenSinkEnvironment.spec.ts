import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadWorkspaceConfig } from '../../config';
import { deployIdentity } from '../../deploy/identity';
import { createEmptyState } from '../../deploy/state';
import { StageValueMissing } from '../../environment';
import { TEST_CREDENTIALS } from '../../reconcile/__tests__/__helpers__/credentials';
import { processEnv } from '../../reconcile/apps';
import { callerSecrets } from '../../reconcile/mapsKeys';
import { LocalSandbox } from '../../sandbox/local';
import { initStageSecrets } from '../../secrets/storage';
import { resolveFrontendBuildEnvironment } from '../../target/dokploy/env-resolver';
import { composeStack } from '../stack';

async function loadKitchenSink() {
	const cwd = resolve(import.meta.dirname, '../../../../../apps/kitchen-sink');
	const { workspace, manifest, background } = await loadWorkspaceConfig(cwd, {
		sandbox: new LocalSandbox({ root: cwd }),
	});
	expect(manifest).toBeDefined();
	return { workspace, manifest: manifest!, background };
}

describe('Kitchen Sink environment', () => {
	let project: Awaited<ReturnType<typeof loadKitchenSink>>;

	beforeAll(async () => {
		project = await loadKitchenSink();
	});

	it('records the Admin bundle as the holder of its browser credential', () => {
		expect(
			project.manifest.Admin?.environment?.client?.MAPS_BROWSER_KEY,
		).toMatchObject({
			required: true,
			public: true,
			from: { construct: 'Maps', role: 'browserKey' },
			source: 'provisioned',
			holder: { construct: 'Admin', side: 'client' },
		});
	});

	it('fails local resolution when Admin has no browser credential', () => {
		expect(() =>
			processEnv(project.manifest, { app: 'admin' }, {}, {}),
		).toThrow(StageValueMissing);
	});

	it.for([
		['site-specific', { MAPS_BROWSER_KEY_ADMIN: 'admin-key' }, 'admin-key'],
		['role-wide', { MAPS_BROWSER_KEY: 'shared-key' }, 'shared-key'],
	] as const)('inlines the same %s Maps key in local dev, Compose and Dokploy (#608)', ([
		,
		browserSecrets,
		expected,
	]) => {
		const { workspace, manifest } = project;
		const stage = workspace.stages.local;
		const custom = { ...browserSecrets, MAPS_API_KEY: 'server-key' };
		const local = processEnv(manifest, { app: 'admin' }, custom, {});
		const stack = composeStack({
			...project,
			stage,
			identity: deployIdentity(workspace, stage),
			images: { mode: 'build', tag: 'test' },
			buildOnly: true,
			localCredentials: TEST_CREDENTIALS,
			secrets: { ...initStageSecrets(stage), custom },
		});
		const compose = stack.apps.find(({ name }) => name === 'admin')?.build
			?.args;

		const admin = manifest.Admin;
		if (admin?.kind !== 'site')
			throw new TypeError('Kitchen Sink Admin must be a site.');
		const dokploy = resolveFrontendBuildEnvironment(admin, manifest, {
			app: workspace.apps.admin!,
			appName: 'admin',
			appHostname: 'admin.kitchen-sink.example',
			stage,
			state: createEmptyState(stage, 'kitchen-sink', 'test'),
			frontendUrls: [],
			userSecrets: {
				...initStageSecrets(stage),
				custom: callerSecrets(manifest, admin.id, custom),
			},
		});

		expect(local.NEXT_PUBLIC_MAPS_BROWSER_KEY).toBe(expected);
		expect(compose?.NEXT_PUBLIC_MAPS_BROWSER_KEY).toBe(expected);
		expect(dokploy.NEXT_PUBLIC_MAPS_BROWSER_KEY).toBe(expected);
		expect(local).not.toHaveProperty('MAPS_API_KEY');
		expect(compose).not.toHaveProperty('NEXT_PUBLIC_MAPS_API_KEY');
	});
});

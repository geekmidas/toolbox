import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadWorkspaceSettings } from '../../config';
import { deployIdentity } from '../../deploy/identity';
import { createEmptyState } from '../../deploy/state';
import { StageValueMissing } from '../../environment';
import { TEST_CREDENTIALS } from '../../reconcile/__tests__/__helpers__/credentials';
import { processEnv } from '../../reconcile/apps';
import { type BoundSubscriber, discover } from '../../reconcile/discover';
import { callerSecrets } from '../../reconcile/mapsKeys';
import { constructGlobs } from '../../reconcile/workspace';
import { LocalSandbox } from '../../sandbox/local';
import { initStageSecrets } from '../../secrets/storage';
import { resolveFrontendBuildEnvironment } from '../../target/dokploy/env-resolver';
import { derivedApps } from '../../workspace/derive';
import { composeStack, StageSecretMissing } from '../stack';

async function loadKitchenSink() {
	const cwd = resolve(import.meta.dirname, '../../../../../apps/kitchen-sink');
	const settings = await loadWorkspaceSettings(cwd);
	const background: Record<string, string[]> = {};
	const subscribers: Record<string, BoundSubscriber[]> = {};
	const manifest = await discover({
		cwd,
		patterns: [...constructGlobs(settings), 'test/environment/constructs.ts'],
		sandbox: new LocalSandbox({ root: cwd }),
		background,
		subscribers,
	});
	const workspace = { ...settings, apps: derivedApps(manifest, settings) };
	return { workspace, manifest, background, subscribers };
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

	it('refuses a Compose build with no Admin browser credential', () => {
		const { workspace } = project;
		const stage = workspace.stages.local;
		expect(() =>
			composeStack({
				...project,
				stage,
				identity: deployIdentity(workspace, stage),
				images: { mode: 'build', tag: 'test' },
				buildOnly: true,
				localCredentials: TEST_CREDENTIALS,
				secrets: initStageSecrets(stage),
			}),
		).toThrow(
			expect.objectContaining({
				constructor: StageSecretMissing,
				key: 'MAPS_BROWSER_KEY_ADMIN',
			}),
		);
	});

	it('gives a Next site its server credential only at runtime (#349)', () => {
		const { workspace, manifest } = project;
		const stage = workspace.stages.local;
		const custom = {
			MAPS_API_KEY: 'shared-server-key',
			MAPS_API_KEY_MAPS_RUNTIME: 'maps-runtime-server-key',
			MAPS_BROWSER_KEY: 'shared-browser-key',
			MAPS_BROWSER_KEY_MAPS_RUNTIME: 'maps-runtime-browser-key',
			SHIPPING_CREDENTIALS: JSON.stringify({ apiKey: 'shipping-test-key' }),
			PAYMENTS_CREDENTIALS: JSON.stringify({ apiKey: 'payments-test-key' }),
		};
		const local = processEnv(manifest, { app: 'maps-runtime' }, custom, {});
		const stack = composeStack({
			...project,
			stage,
			identity: deployIdentity(workspace, stage),
			images: { mode: 'build', tag: 'test' },
			localCredentials: TEST_CREDENTIALS,
			secrets: { ...initStageSecrets(stage), custom },
		});
		const compose = stack.apps.find(({ name }) => name === 'maps-runtime');

		expect(local.MAPS_API_KEY).toBe('maps-runtime-server-key');
		expect(compose?.env?.MAPS_API_KEY).toBe('maps-runtime-server-key');
		expect(compose?.build?.args).toHaveProperty(
			'NEXT_PUBLIC_MAPS_BROWSER_KEY',
			'maps-runtime-browser-key',
		);
		expect(compose?.build?.args).not.toHaveProperty('MAPS_API_KEY');
		expect(compose?.env).not.toHaveProperty('MAPS_BROWSER_KEY');
	});

	it('derives Next image origins from the resolved file addresses (#458)', () => {
		const { manifest } = project;
		const env = processEnv(
			manifest,
			{ app: 'admin' },
			{ MAPS_BROWSER_KEY_ADMIN: 'admin-key' },
			{
				UPLOADS_URL: 'https://files.kitchen-sink.example/uploads',
				UPLOADS_SIGNED_ORIGIN: 'https://signed.kitchen-sink.example',
			},
		);

		expect(env.NEXT_PUBLIC_GKM_IMAGE_ORIGINS).toBe(
			'https://files.kitchen-sink.example,https://signed.kitchen-sink.example',
		);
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
		const custom = {
			MAPS_BROWSER_KEY_MAPS_RUNTIME: 'fixture-browser-key',
			...browserSecrets,
			MAPS_API_KEY: 'server-key',
		};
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

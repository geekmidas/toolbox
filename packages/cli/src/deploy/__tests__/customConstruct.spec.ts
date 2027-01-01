/**
 * A package's construct through a whole deploy, as a program runs one: chosen
 * by stage, created before the target is asked for anything, its keys in the
 * stage's secrets — with whatever providers and credentials the caller passed.
 */

import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupServer } from 'msw/node';
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import {
	loadComposeApp,
	WARM_TIMEOUT,
	warmComposeApp,
	writeComposeApp,
} from '../../compose/__tests__/__helpers__/composeApp';
import {
	ACME_KIND,
	type AcmeAccount,
	acmeAccount,
	installAcme,
	OTHER,
} from '../../extend/__tests__/__helpers__/acme';
import { ProviderCredentialsMissing } from '../../providers/index';
import { ProviderValueMissing } from '../../providers/resolution';
import { initStageSecrets } from '../../secrets/storage';
import { secretsStoreFor } from '../../secrets/store';
import { defineTarget } from '../../target/define';
import type { DeployPhaseContext } from '../../target/types';
import { type DeployInput, deploy } from '../deploy';
import { CustomKeysMissing } from '../readiness';

const STAGE = 'production';
const network = setupServer();

let dir: string;
let home: string;
let account: AcmeAccount;

beforeAll(async () => {
	network.listen({ onUnhandledRequest: 'bypass' });
	await warmComposeApp();
}, WARM_TIMEOUT);
afterAll(() => network.close());

beforeEach(async () => {
	dir = realpathSync(await createTempDir('gkm-custom-deploy-'));
	home = realpathSync(await createTempDir('gkm-custom-deploy-home-'));
	vi.stubEnv('GKM_HOME', home);
	vi.stubEnv('ACME_TOKEN', undefined);
	writeComposeApp(dir, { registry: 'registry.example.com/acme' });
	installAcme(dir);
	writeFileSync(
		join(dir, 'constructs', 'news.ts'),
		`import { acme, Newsletter } from '@acme/newsletter';

export const news = new Newsletter('News', {
	provider: ({ stage, env }) =>
		stage === 'development' ? 'fake' : acme({ region: env.ACME_REGION }),
});
`,
	);
	writeFileSync(
		join(dir, 'apps', 'api', 'endpoints', 'news.ts'),
		`import { api } from '../../../constructs/api.js';
import { news } from '../../../constructs/news.js';

export const send = api
	.post('/news')
	.dependsOn([news])
	.handle(async ({ services }) => ({ list: services.news.list }));
`,
	);
	account = acmeAccount();
	network.use(...account.handlers);
});

afterEach(async () => {
	network.resetHandlers();
	vi.unstubAllEnvs();
	await cleanupDir(dir);
	await cleanupDir(home);
});

const store = async () => {
	const { workspace } = await loadComposeApp(dir);
	return secretsStoreFor(workspace, STAGE, { home });
};

const secrets = async (custom: Record<string, string>) =>
	(await store()).write(STAGE, { ...initStageSecrets(STAGE), custom });

/** Deploy to a target that only records what it ran. */
async function run(input: Partial<DeployInput> = {}) {
	const ran: string[] = [];
	const phase = (name: string) => async () => {
		ran.push(name);
	};
	const target = defineTarget<undefined, undefined>({
		name: 'stand-in',
		runtime: 'server',
		capabilities: { rollback: false, migrations: 'target', images: true },
		validate: phase('validate'),
		ready: phase('ready'),
		plan: phase('plan'),
		build: phase('build'),
		release: phase('release'),
		result: (ctx: DeployPhaseContext<unknown>) => ({
			apps: [],
			projectId: '',
			successCount: 0,
			failedCount: 0,
			stage: ctx.stage,
			identity: ctx.identity.key,
			tag: ctx.tag,
			dryRun: ctx.dryRun,
			environmentId: '',
			skipped: [],
			urls: {},
			changes: [],
		}),
	});
	const deploying = deploy({
		cwd: dir,
		home,
		stage: STAGE,
		target: 'stand-in',
		targets: { 'stand-in': target },
		...input,
	});
	for await (const _ of deploying);
	const error = await deploying.result.then(
		() => undefined,
		(reason: unknown) => reason,
	);
	return { ran, error };
}

describe("a deploy with a package's construct", { timeout: 60_000 }, () => {
	it('creates it with the credential handed to it, and writes its keys', async () => {
		await secrets({ ACME_REGION: 'eu' });
		const { error, ran } = await run({ credentials: { acme: 'handed' } });
		const written = (await (await store()).read(STAGE))?.custom;

		expect({
			error,
			released: ran.includes('release'),
			lists: [...account.lists.values()],
			tokens: [...new Set(account.tokens)],
			key: written?.NEWS_KEY,
		}).toEqual({
			error: undefined,
			released: true,
			lists: [{ name: 'production-News', region: 'eu', by: 'acme' }],
			tokens: ['handed'],
			key: 'key-1',
		});
	});

	it("puts the caller's provider in place of the construct's, asking it nothing", async () => {
		const { error } = await run({
			providers: {
				[ACME_KIND]: { provider: OTHER, options: { region: 'us' } },
			},
			credentials: { acme: 'handed' },
		});

		expect([error, [...account.lists.values()].map((l) => l.by)]).toEqual([
			undefined,
			['other'],
		]);
	});

	it.for([
		['the value its provider reads', {}, ProviderValueMissing],
		['a credential', { ACME_REGION: 'eu' }, ProviderCredentialsMissing],
	] as const)('releases nothing without %s', async ([, custom, type]) => {
		await secrets(custom);
		const { error, ran } = await run();

		expect([error, ran.includes('release'), account.lists.size]).toEqual([
			expect.any(type),
			false,
			0,
		]);
	});

	it('names every key to set where they are set by hand', async () => {
		const { error } = await run({ providers: { [ACME_KIND]: 'external' } });

		expect(error).toEqual(
			expect.objectContaining({
				constructor: CustomKeysMissing,
				message: expect.stringMatching(
					/secrets:set NEWS_KEY .*secrets:set NEWS_URL /s,
				),
			}),
		);
	});
});

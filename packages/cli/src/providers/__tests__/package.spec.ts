/**
 * A construct of a package's own kind, created by a provider the package
 * brings: provisioned, updated, moved between providers and torn down, against
 * the state store and secrets a deploy uses.
 */

import type { ConstructManifest } from '@geekmidas/manifest';
import { setupServer } from 'msw/node';
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import { createStateStore, type StateStore } from '../../deploy/StateStore';
import {
	ACME,
	ACME_KIND,
	type AcmeAccount,
	acmeAccount,
	installAcme,
	OTHER,
} from '../../extend/__tests__/__helpers__/acme';
import {
	ProviderNotInPackage,
	ProviderPackageNotFound,
} from '../../extend/packages';
import type { StageSecrets } from '../../secrets/types';
import { ConstructProviderInvalid, NoProviderForStage } from '../choice';
import {
	NotProvisionable,
	ProviderCredentialsMissing,
	type ProvisionOptions,
	provisionStage,
	unprovisioned,
	verifyStageProviders,
} from '../index';
import {
	ConstructNotProvisioned,
	ProviderKeyUndeclared,
	ProviderKeyUnwritten,
	ProviderKindMismatch,
	providerRecordKey,
} from '../package';

const STAGE = 'production';
const network = setupServer();

let root: string;
let home: string;
let state: StateStore;
let secrets: StageSecrets | null;
let account: AcmeAccount;
let said: string[];

beforeAll(() => network.listen({ onUnhandledRequest: 'error' }));
afterAll(() => network.close());

beforeEach(async () => {
	root = await createTempDir('gkm-package-provider-');
	home = await createTempDir('gkm-package-provider-home-');
	installAcme(root);
	state = await createStateStore({
		workspaceRoot: root,
		workspaceName: 'shop',
	});
	secrets = null;
	said = [];
	account = acmeAccount();
	network.use(...account.handlers);
});

afterEach(async () => {
	network.resetHandlers();
	await cleanupDir(root);
	await cleanupDir(home);
});

const workspace = (deploy: Record<string, unknown> = {}) =>
	({
		name: 'shop',
		root,
		apps: {},
		stages: { local: 'local', deployed: ['staging', STAGE] },
		deploy: { default: 'compose', ...deploy },
	}) as never;

const news = (provider: unknown, id = 'News'): ConstructManifest =>
	({
		[id]: {
			id,
			kind: ACME_KIND,
			provides: [`${id.toUpperCase()}_URL`, `${id.toUpperCase()}_KEY`],
			...(provider === undefined ? {} : { provider }),
		},
	}) as never;

const eu = (provider = ACME) => ({ provider, options: { region: 'eu' } });

/** Provision the stage; its report for the package's kind. */
const run = async (
	manifest: ConstructManifest,
	extra: Partial<ProvisionOptions> = {},
) =>
	(
		await provisionStage({
			workspace: workspace(),
			stage: STAGE,
			manifest,
			secrets: {
				read: async () => secrets,
				write: async (next) => {
					secrets = next;
				},
			},
			state,
			home,
			env: { ACME_TOKEN: 'from-ci' },
			log: (line) => said.push(line),
			...extra,
		})
	).find((report) => report.kind === ACME_KIND);

const records = async () =>
	Object.keys((await state.read(STAGE))?.resources ?? {});

describe("a package's construct, provisioned", () => {
	it('is created once, its keys written and what it is remembered', async () => {
		const first = await run(news(eu()));
		const again = await run(news(eu()));

		expect({
			lists: [...account.lists.values()],
			keys: secrets?.custom,
			records: await records(),
			first: first?.actions,
			again: again?.actions,
		}).toEqual({
			lists: [{ name: 'production-News', region: 'eu', by: 'acme' }],
			keys: { NEWS_URL: 'https://acme.test/list-1', NEWS_KEY: 'key-1' },
			records: [providerRecordKey('News', ACME)],
			first: [
				{ construct: 'News', resource: `News (${ACME})`, change: 'create' },
			],
			again: [],
		});
	});

	it('issues new keys when asked to rotate them', async () => {
		await run(news(eu()));
		const report = await run(news(eu()), { rotateKeys: true });

		expect([secrets?.custom.NEWS_KEY, report?.actions[0]?.change]).toEqual([
			'key-2',
			'write NEWS_KEY',
		]);
	});

	it('says what a dry run would create, and creates nothing', async () => {
		const report = await run(news(eu()), { dryRun: true });

		expect({
			planned: report?.planned,
			changes: report?.actions.map((a) => a.change),
			lists: account.lists.size,
			state: await state.read(STAGE),
			secrets,
		}).toEqual({
			planned: ['NEWS_URL', 'NEWS_KEY'],
			changes: ['create'],
			lists: 0,
			state: null,
			secrets: null,
		});
	});

	it('remembers what it made when it fails half way, and goes on from it', async () => {
		await expect(
			run(news({ provider: ACME, options: { region: 'crash' } })),
		).rejects.toThrow('the lights went out');
		await run(news(eu()));

		expect([account.lists.size, secrets?.custom.NEWS_URL]).toEqual([
			1,
			'https://acme.test/list-1',
		]);
	});

	it('is one of several when --id names it', async () => {
		const manifest = { ...news(eu()), ...news(eu(), 'Digest') };
		await run(manifest, { only: ['Digest'] });

		expect({
			made: [...account.lists.values()].map((l) => l.name),
			left: await unprovisioned(
				workspace(),
				manifest,
				STAGE,
				['News', 'Digest'],
				secrets?.custom ?? {},
			),
		}).toEqual({ made: ['production-Digest'], left: ['News'] });
	});

	it('refuses --id for one whose keys are set by hand', async () => {
		await expect(run(news('external'), { only: ['News'] })).rejects.toThrow(
			NotProvisionable,
		);
	});

	it('has two providers for one kind, each creating its own', async () => {
		await run({ ...news(eu()), ...news(eu(OTHER), 'Digest') });

		expect([...account.lists.values()].map((l) => [l.name, l.by])).toEqual([
			['production-Digest', 'other'],
			['production-News', 'acme'],
		]);
	});

	it('takes the provider deploy.<kind>.<stage> gives, saying it is deprecated', async () => {
		await run(news(undefined), {
			workspace: workspace({ [ACME_KIND]: { [STAGE]: eu() } }),
		});

		expect([
			account.lists.size,
			said.filter((line) => line.includes('deprecated')).length,
		]).toEqual([1, 1]);
	});
});

describe("the provider's credential", () => {
	it('is the one handed to the run, and the cloud is not asked', async () => {
		await run(news(eu()), { providerCredentials: { acme: 'handed' } });
		await run(news(eu(), 'Digest'), {
			providerCredentials: { [ACME]: 'by name', acme: 'by cloud' },
			only: ['Digest'],
		});

		expect([...new Set(account.tokens)]).toEqual(['handed', 'by name']);
	});

	it('is asked for by the names a person and CI supply it by', async () => {
		await expect(run(news(eu()), { env: {} })).rejects.toThrow(
			expect.objectContaining({
				constructor: ProviderCredentialsMissing,
				message: expect.stringMatching(
					/ACME_TOKEN, or gkm login --provider acme.*gh secret set ACME_TOKEN --env production/s,
				),
			}),
		);
	});
});

describe('a construct moved, or removed', () => {
	it('is made by its new provider, then deleted from the old one', async () => {
		await run(news(eu()));
		await run(news(eu(OTHER)));

		expect({
			lists: [...account.lists.values()].map((l) => l.by),
			url: secrets?.custom.NEWS_URL,
			records: await records(),
		}).toEqual({
			lists: ['other'],
			url: 'https://acme.test/list-2',
			records: [providerRecordKey('News', OTHER)],
		});
	});

	it('is deleted with its keys and its record once it is not declared', async () => {
		await run(news(eu()));
		await run({});

		expect({
			lists: account.lists.size,
			keys: secrets?.custom,
			records: await records(),
		}).toEqual({ lists: 0, keys: {}, records: [] });
	});

	it('is left alone when its keys are set by hand from now on', async () => {
		await run(news(eu()));
		await run(news('external'));

		expect([account.lists.size, secrets?.custom.NEWS_KEY]).toEqual([
			1,
			'key-1',
		]);
	});

	it('is kept, and said, without a credential to delete it with', async () => {
		await run(news(eu()));
		await run({}, { env: {} });

		expect({
			lists: account.lists.size,
			records: await records(),
			said: said.some((line) => line.includes('no acme credential')),
		}).toEqual({
			lists: 1,
			records: [providerRecordKey('News', ACME)],
			said: true,
		});
	});

	it('is kept, and said, when its package was removed first', async () => {
		await run(news(eu()));
		const bare = await createTempDir('gkm-package-provider-bare-');
		await run(
			{},
			{ workspace: { ...(workspace() as object), root: bare } as never },
		);
		await cleanupDir(bare);

		expect([
			account.lists.size,
			said.some((line) => line.includes('"@acme/newsletter"')),
		]).toEqual([1, true]);
	});
});

describe('a provider that cannot be used', () => {
	it.for([
		[
			'is of a package nobody installed',
			{ provider: '@acme/nothing#acme' },
			ProviderPackageNotFound,
			'pnpm add -D @acme/nothing',
		],
		[
			'is not one the package has',
			{ provider: '@acme/newsletter#nope' },
			ProviderNotInPackage,
			`'${ACME}', '${OTHER}'`,
		],
		[
			'is given options its schema refuses',
			{ provider: ACME, options: {} },
			ConstructProviderInvalid,
			'options.region: expected a string',
		],
		[
			'refuses the options for the stage',
			{ provider: ACME, options: { region: 'moon' } },
			RangeError,
			'no lists on the moon for production',
		],
		[
			'sets a key the construct does not provide',
			{ provider: ACME, options: { region: 'stray' } },
			ProviderKeyUndeclared,
			'OTHER_KEY',
		],
		[
			'leaves a key unwritten',
			{ provider: ACME, options: { region: 'silent' } },
			ProviderKeyUnwritten,
			'NEWS_URL, NEWS_KEY',
		],
		['is chosen by nobody', undefined, NoProviderForStage, "'production'"],
	] as const)('%s', async ([, provider, type, text]) => {
		await expect(run(news(provider))).rejects.toThrow(
			expect.objectContaining({
				constructor: type,
				message: expect.stringContaining(text),
			}),
		);
	});

	it('creates another kind than the construct naming it', async () => {
		await expect(
			run({
				Mail: {
					id: 'Mail',
					kind: 'email',
					provides: ['MAIL_URL'],
					provider: eu(),
				},
			} as never),
		).rejects.toThrow(ProviderKindMismatch);
	});
});

describe('what every deploy verifies', () => {
	const verify = (manifest: ConstructManifest) =>
		verifyStageProviders({
			workspace: workspace(),
			stage: STAGE,
			manifest,
			secrets: secrets?.custom ?? {},
			log: (line) => said.push(line),
		});

	it("is the provider's own check, once its keys are there", async () => {
		await run(news(eu()));

		expect([
			await verify(news(eu())),
			said.includes('verified News at https://acme.test/list-1'),
		]).toEqual([[`${ACME_KIND}: ${ACME}`], true]);
	});

	it('refuses a construct with a key missing, naming the command', async () => {
		await expect(verify(news(eu()))).rejects.toThrow(
			expect.objectContaining({
				constructor: ConstructNotProvisioned,
				message: expect.stringContaining(
					'gkm provision --stage production --id News',
				),
			}),
		);
	});
});

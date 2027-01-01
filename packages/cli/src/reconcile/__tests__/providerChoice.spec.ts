/**
 * What a construct names as its `provider`, asked while the project is
 * discovered for one stage: the same answers in this process and in a sandbox,
 * and nothing of a stage read but the keys the functions read.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import { ACME, ACME_KIND } from '../../extend/__tests__/__helpers__/acme';
import {
	FakeProviderOnDeployedStage,
	NoProviderForStage,
} from '../../providers/choice';
import {
	ProviderChoiceInvalid,
	ProviderValueMissing,
	type StageProvidersOptions,
	stageProviders,
	withStageProviders,
} from '../../providers/resolution';
import { LocalSandbox } from '../../sandbox/local';
import { discover } from '../discover';

let dir: string;

const NEWS = `
import { defineConstruct } from '@geekmidas/constructs';
const Newsletter = defineConstruct({
	kind: '${ACME_KIND}',
	options: { '~standard': { version: 1, vendor: 'acme', validate: (value) => ({ value }) } },
	declare: ({ id, env }) => [
		{ kind: '${ACME_KIND}', id, provides: [env + '_URL', env + '_KEY'] },
	],
	client: ({ env }) => env,
});
export const news = new Newsletter('News', {
	provider: ({ stage, env }) =>
		stage === 'local'
			? 'fake'
			: { provider: '${ACME}', options: { region: env.ACME_REGION } },
});
`;

const MAIL = `
import { Email } from '@geekmidas/constructs/email';
export const mail = new Email('Mail', {
	templates: {},
	provider: ({ env }) => ({ provider: 'ses', options: { region: env.MAIL_REGION } }),
});
`;

const ODD = `
import { defineConstruct } from '@geekmidas/constructs';
const any = { '~standard': { version: 1, vendor: 'acme', validate: (value) => ({ value }) } };
const Odd = defineConstruct({
	kind: '@acme/odd',
	options: any,
	declare: ({ id }) => [{ kind: '@acme/odd', id }],
	client: () => undefined,
});
`;

beforeAll(async () => {
	dir = await createTempDir('gkm-provider-choice-');
	await mkdir(join(dir, 'odd'));
	const files = {
		'news.ts': NEWS,
		'mail.ts': MAIL,
		'odd/fake.ts': `${ODD}export const odd = new Odd('Odd', { provider: 'fake' });`,
		'odd/none.ts': `${ODD}export const odd = new Odd('Odd', {});`,
		'odd/promise.ts': `${ODD}export const odd = new Odd('Odd', { provider: async () => 'external' });`,
		'odd/caught.ts': `${ODD}export const odd = new Odd('Odd', { provider: ({ env }) => {
			try { return { provider: env.WHICH }; } catch { return 'external'; }
		} });`,
		'odd/has.ts': `${ODD}export const odd = new Odd('Odd', { provider: ({ env }) => 'WHICH' in env ? 'external' : 'fake' });`,
		'odd/throws.ts': `${ODD}export const odd = new Odd('Odd', { provider: () => { throw new TypeError('its own'); } });`,
	};
	await Promise.all(
		Object.entries(files).map(([name, text]) =>
			writeFile(join(dir, name), text),
		),
	);
});
afterAll(() => cleanupDir(dir));

const workspace = () =>
	({
		name: 'shop',
		root: dir,
		apps: {},
		stages: { local: 'local', deployed: ['staging', 'production'] },
		deploy: {},
	}) as never;

const ask = (
	stage: string,
	values: Record<string, string>,
	options: StageProvidersOptions & {
		patterns?: string[];
		sandboxed?: boolean;
	} = {},
) => {
	const { patterns = ['news.ts', 'mail.ts'], sandboxed, ...rest } = options;
	return discover({
		patterns,
		cwd: dir,
		providers: stageProviders(workspace(), stage, {
			value: async (key) => values[key],
			...rest,
		}),
		...(sandboxed ? { sandbox: new LocalSandbox({ root: dir }) } : {}),
	});
};

const providersOf = (manifest: Awaited<ReturnType<typeof ask>>) =>
	Object.fromEntries(
		Object.entries(manifest).map(([id, d]) => [id, d.provider]),
	);

describe(
	'a construct whose provider is a function',
	{ timeout: 30_000 },
	() => {
		it.for([
			['in this process', false],
			['in a sandbox', true],
		] as const)('is asked for the stage, with its values: %s', async ([
			,
			sandboxed,
		]) => {
			const manifest = await ask(
				'production',
				{ ACME_REGION: 'eu', MAIL_REGION: 'eu-west-1' },
				{ sandboxed },
			);

			expect(providersOf(manifest)).toEqual({
				News: { provider: ACME, options: { region: 'eu' } },
				Mail: { provider: 'ses', options: { region: 'eu-west-1' } },
			});
		});

		it.for([
			['in this process', false],
			['in a sandbox', true],
		] as const)('fails on a key the stage does not set, by name: %s', async ([
			,
			sandboxed,
		]) => {
			await expect(
				ask('staging', { MAIL_REGION: 'eu-west-1' }, { sandboxed }),
			).rejects.toThrow(
				expect.objectContaining({
					constructor: ProviderValueMissing,
					message: expect.stringContaining(
						"News: provider reads ACME_REGION, which stage staging doesn't set",
					),
				}),
			);
		});

		it('reads only the keys the functions read, each once', async () => {
			const value = vi.fn(async () => 'eu-west-1');
			const run = stageProviders(workspace(), 'production', { value });
			const again = () =>
				discover({
					patterns: ['news.ts', 'mail.ts'],
					cwd: dir,
					providers: run,
				});
			await again();
			await again();

			expect(value.mock.calls.flat().sort()).toEqual([
				'ACME_REGION',
				'MAIL_REGION',
			]);
		});

		it('is not asked where a local container stands in, and test is the local stage', async () => {
			expect([
				providersOf(await ask('local', {})),
				providersOf(await ask('test', {})),
			]).toEqual([
				{ News: 'fake', Mail: 'unresolved' },
				{ News: 'fake', Mail: 'unresolved' },
			]);
		});

		it('is unresolved with no stage to ask for', async () => {
			expect(
				providersOf(await discover({ patterns: ['news.ts'], cwd: dir })),
			).toEqual({ News: 'unresolved' });
		});

		it('is not asked where the run chose for its kind', async () => {
			expect(
				providersOf(
					await ask(
						'production',
						{},
						{
							overrides: {
								[ACME_KIND]: { provider: '@acme/newsletter#other' },
								email: 'external',
							},
						},
					),
				),
			).toEqual({
				News: { provider: '@acme/newsletter#other' },
				Mail: 'external',
			});
		});

		it('answers for the stage of the deploy it is discovered in', async () => {
			const run = stageProviders(workspace(), 'production', {
				value: async () => 'eu',
			});

			expect(
				withStageProviders(run, () => [
					stageProviders(workspace(), 'production') === run,
					stageProviders(workspace(), 'staging') === run,
				]),
			).toEqual([true, false]);
		});
	},
);

describe('a choice that is none', () => {
	it.for([
		['a fake, deployed', 'fake', FakeProviderOnDeployedStage],
		['nothing, for a kind with no default', 'none', NoProviderForStage],
		['a promise', 'promise', ProviderChoiceInvalid],
		['a missing key it caught the error of', 'caught', ProviderValueMissing],
		['a missing key it only looked for', 'has', ProviderValueMissing],
		['its own error', 'throws', TypeError],
	] as const)('is refused: %s', async ([, file, type]) => {
		await expect(
			ask('production', {}, { patterns: [`odd/${file}.ts`] }),
		).rejects.toThrow(type);
	});

	it('names the construct, its kind and the stage when nothing was chosen', async () => {
		await expect(
			ask('staging', {}, { patterns: ['odd/none.ts'] }),
		).rejects.toThrow(/Odd.*@acme\/odd.*staging/s);
	});
});

import type { ConstructManifest } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import type { DeployPhaseContext } from '../../types';
import { customEnv } from '../index';

/**
 * What `sst deploy` is handed for a package's constructs: the keys they
 * provide, as their provider left them in the stage's secrets, masked.
 */

const context = (manifest: unknown, custom?: Record<string, string>) => {
	const masked: string[] = [];
	const ctx = {
		manifest: manifest as ConstructManifest,
		secrets: {
			read: async () => (custom ? { custom } : null),
			mask: (value: string) => masked.push(value),
		},
	} as unknown as DeployPhaseContext<unknown>;
	return { ctx, masked };
};

const news = {
	News: {
		kind: '@acme/newsletter',
		id: 'News',
		provides: ['NEWS_URL', 'NEWS_KEY'],
	},
	Mail: { kind: 'email', id: 'Mail', provides: ['MAIL_URL'] },
};

describe('customEnv', () => {
	it('is the keys of package constructs alone, each masked', async () => {
		const { ctx, masked } = context(news, {
			NEWS_URL: 'https://acme.test',
			NEWS_KEY: 'k',
			MAIL_URL: 'smtp://x',
		});

		expect([await customEnv(ctx), masked]).toEqual([
			{ NEWS_URL: 'https://acme.test', NEWS_KEY: 'k' },
			['https://acme.test', 'k'],
		]);
	});

	it.for([
		['the stage has no secrets', news, undefined],
		['no construct is a package’s', { Mail: news.Mail }, { MAIL_URL: 'x' }],
	] as const)('is nothing where %s', async ([, manifest, custom]) => {
		expect(await customEnv(context(manifest, custom).ctx)).toEqual({});
	});
});

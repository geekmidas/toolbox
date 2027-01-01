import type { ConstructManifest } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import { Custom, CustomNotProvisioned } from '../aws/Custom';
import { fromManifest, resolveEdges } from '../fromManifest';
import { LinkedEnvironment } from '../LinkedEnvironment';

/**
 * A construct of a package's own kind on SST: its provider made it before SST
 * ran, so nothing is created — its values are linked to what depends on it.
 */

const manifest = {
	News: {
		kind: '@acme/newsletter',
		id: 'News',
		provides: ['NEWS_URL', 'NEWS_API_KEY'],
	},
} as unknown as ConstructManifest;
const values = { NEWS_URL: 'https://acme.test', NEWS_API_KEY: 'k' };

const provision = (overrides: Record<string, unknown> = { News: values }) =>
	fromManifest({} as never, manifest, overrides as never);

describe("a package's construct on SST", () => {
	it('links the values its provider made, by the keys it provides', () => {
		const { News } = provision();
		const edges = resolveEdges(
			[{ target: 'News', kind: '@acme/newsletter' }],
			provision(),
		);

		expect({
			custom: News instanceof Custom,
			link: (News as Custom).getSSTLink(),
			envKeys: edges.envKeys,
		}).toEqual({
			custom: true,
			link: { properties: values },
			envKeys: ['NEWS_API_KEY', 'NEWS_URL'],
		});
	});

	it('counts its keys among what a linked function is handed', () => {
		const environment = new LinkedEnvironment(
			[
				new Custom('News', {
					kind: '@acme/newsletter',
					provides: ['NEWS_URL'],
					env: values,
				}),
			],
			{ whitelist: [] },
		);

		expect(environment.validator.validate(['NEWS_URL', 'NOPE'])).toMatchObject({
			valid: false,
			invalidVars: ['NOPE'],
		});
	});

	it('reads the deploy’s env where nothing is passed, naming a key it lacks', () => {
		expect(() => provision({})).toThrow(
			expect.objectContaining({
				constructor: CustomNotProvisioned,
				key: 'NEWS_URL',
				kind: '@acme/newsletter',
			}),
		);
	});
});

import { describe, expect } from 'vitest';
import { defineConstruct } from '../../define-construct';
import { fake } from '../../external-api';
import { type ClientOf, featureTest } from '../featureTest';

/**
 * A package's construct that chose `'fake'`: its client is the one a handler
 * is given, calling the address the stage resolved, and the project's fake
 * answers there.
 */

const Newsletter = defineConstruct({
	kind: '@acme/newsletter',
	declare: ({ id, env }) => [
		{ kind: '@acme/newsletter', id, provides: [`${env}_URL`, `${env}_KEY`] },
	],
	client: ({ env }) => ({
		send: async () =>
			(await fetch(`${env.url}/send?key=${env.key}`)).json() as Promise<{
				sentWith: string;
			}>,
	}),
});
const news = new Newsletter('News');

const it = featureTest<
	import('@geekmidas/testkit/browser').Browser,
	{},
	{},
	{ news: ClientOf<typeof news> }
>({
	manifest: {
		processEnvironments: {},
		stage: 'test',
		constructs: {
			News: {
				kind: '@acme/newsletter',
				source: { file: 'constructs', export: 'news' },
			},
		},
		endpoints: [],
		env: { NEWS_URL: 'http://news.fake.test', NEWS_KEY: 'fake-key' },
	},
	modules: { constructs: { news } },
	fakes: {
		News: fake.app(
			{
				fetch: (request) =>
					Response.json({
						sentWith: new URL(request.url).searchParams.get('key'),
					}),
			},
			{ credentials: { key: 'fake-key' } },
		),
	},
});

describe('a package’s construct in a feature test', () => {
	it('hands its client, answered by its fake', async ({ services }) => {
		const client = await services.get('news');

		expect(await client.send()).toEqual({ sentWith: 'fake-key' });
	});
});

/**
 * What a custom construct's types promise: its keys reach its client by role,
 * its options are checked where it is constructed, and the stage its provider
 * is chosen for is one of the workspace's.
 */

import { z } from 'zod';
import { defineConstruct, type ProvidedRole } from '../define-construct';
import { Email } from '../email';
import { ObjectStorage } from '../object-storage';
import type { ProviderContext } from '../provider';
import { providerOption } from '../provider-option';

type Expect<T extends true> = T;
type Equals<A, B> =
	(<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
		? true
		: false;

type _Role = Expect<Equals<ProvidedRole<'NEWS_API_KEY'>, 'apiKey'>>;

class Client {
	constructor(
		readonly url: string,
		readonly key: string,
	) {}
}

const Newsletter = defineConstruct({
	kind: '@acme/newsletter',
	options: z.object({
		from: z.string(),
		provider: providerOption('@acme/newsletter'),
	}),
	declare: ({ id, env }) => [
		{
			kind: '@acme/newsletter',
			id,
			provides: [`${env}_URL`, `${env}_API_KEY`],
		},
	],
	client: ({ env, options }) => {
		type _Env = Expect<
			Equals<typeof env, { readonly url: string; readonly apiKey: string }>
		>;
		type _From = Expect<Equals<typeof options.from, string>>;
		// @ts-expect-error - it provides no such key
		env.token;
		return new Client(env.url, env.apiKey);
	},
});

const acme = (options: { region: string }) => ({
	provider: '@acme/newsletter#acme',
	options,
});

const news = new Newsletter('News', {
	from: 'news',
	provider: ({ stage, env }) =>
		stage === 'local' ? 'fake' : acme({ region: env.ACME_REGION! }),
});

type _Id = Expect<Equals<typeof news.id, 'News'>>;
type _Service = Expect<Equals<typeof news.service.serviceName, 'news'>>;
type _Client = Expect<
	Equals<Awaited<ReturnType<typeof news.service.register>>, Client>
>;

// @ts-expect-error - `from` is required
new Newsletter('News', {});
// @ts-expect-error - a construct with required options takes them
new Newsletter('News');

// A stage is one of the workspace's — registered here as this package's own
// type tests declare them — and comparing it to another is an error.
declare const context: ProviderContext;
if (context.stage === 'local') {
	// one of them
}

new ObjectStorage('Uploads', {
	provider: ({ env }) => ({
		provider: 's3',
		options: { region: env.REGION!, cdn: false },
	}),
});
new ObjectStorage('Uploads', { provider: { provider: '@acme/files#disk' } });
// @ts-expect-error - no provider of that name creates buckets
new ObjectStorage('Uploads', { provider: { provider: 'ses' } });
new ObjectStorage('Uploads', {
	// @ts-expect-error - s3 takes no such option
	provider: { provider: 's3', options: { zone: 'a' } },
});
new Email('Mail', {
	templates: {},
	provider: { provider: 'ses', options: { from: 'a@b.c' } },
});

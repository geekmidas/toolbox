import { EnvironmentParser } from '@geekmidas/envkit';
import type { ServiceContext } from '@geekmidas/services';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
	isConstruct,
	isConsumable,
	markConstruct,
	NotAConstruct,
	servicesOf,
} from '../construct-interface';
import {
	ConstructOptionsInvalid,
	CustomDeclarationInvalid,
	CustomKindInvalid,
	defineConstruct,
} from '../define-construct';
import { Endpoint } from '../endpoints/Endpoint';
import { isRunnableConstruct } from '../index';
import { MobileApp } from '../mobile-app';
import { ObjectStorage } from '../object-storage';
import { providerOption } from '../provider-option';
import { Topic } from '../topic/Topic';

class NewsletterClient {
	constructor(
		readonly url: string,
		readonly apiKey: string,
		readonly from: string,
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
	client: ({ env, options }) =>
		new NewsletterClient(env.url, env.apiKey, options.from),
});

const context = {} as ServiceContext;

describe('defineConstruct', () => {
	it('makes a construct that meets the contract every other one does', () => {
		const news = new Newsletter('news', { from: 'hello' });

		expect(isConstruct(news)).toBe(true);
		expect(isConsumable(news)).toBe(true);
		expect(news.id).toBe('News');
		expect(news.service.serviceName).toBe('news');
		expect(Newsletter.kind).toBe('@acme/newsletter');
		expect(news.declare()).toEqual([
			{
				kind: '@acme/newsletter',
				id: 'News',
				provides: ['NEWS_URL', 'NEWS_API_KEY'],
			},
		]);
	});

	it('hands a server that depends on it exactly the keys it provides', () => {
		const news = new Newsletter('News', { from: 'hello' });

		expect(
			news.environment({
				construct: 'Api',
				side: 'server',
				relation: 'caller',
			}),
		).toEqual({
			NEWS_URL: {
				name: 'NEWS_URL',
				required: true,
				public: false,
				source: 'derived',
				from: { construct: 'News', role: 'url' },
			},
			NEWS_API_KEY: {
				name: 'NEWS_API_KEY',
				required: true,
				public: false,
				source: 'derived',
				from: { construct: 'News', role: 'apiKey' },
			},
		});
		expect(
			news.environment({
				construct: 'Web',
				side: 'client',
				relation: 'caller',
			}),
		).toEqual({});
	});

	it('builds its client from those keys, by role', async () => {
		const news = new Newsletter('News', { from: 'hello' });

		const client = await news.service.register({
			envParser: new EnvironmentParser({
				NEWS_URL: 'https://news.acme.dev',
				NEWS_API_KEY: 'k1',
			}),
			context,
		});

		expect(client).toEqual(
			new NewsletterClient('https://news.acme.dev', 'k1', 'hello'),
		);
	});

	it('carries the provider it was given, and depends as any other does', () => {
		const provider = { provider: '@acme/newsletter#acme', options: {} };
		const news = new Newsletter('News', { from: 'hello', provider });

		expect(news.provider).toBe(provider);
		expect(servicesOf([news])).toEqual([news.service]);
		expect(news.server.id).toBe('News');
	});

	it('needs no options where it declares none', () => {
		const Counter = defineConstruct({
			kind: '@acme/counter',
			declare: ({ id }) => [{ kind: '@acme/counter', id }],
			client: () => 1,
		});

		expect(new Counter('Visits').keys).toEqual([]);
	});

	it('brings built-in nodes with it', () => {
		const Feed = defineConstruct({
			kind: '@acme/feed',
			declare: ({ id }) => [
				...new Topic(`${id}Events`, { events: {} }).declare(),
				{ kind: '@acme/feed', id },
			],
			client: () => undefined,
		});

		expect(new Feed('Feed').declare().map((d) => d.id)).toEqual([
			'FeedEvents',
			'Feed',
		]);
	});

	it('refuses options its schema does not take, naming the construct', () => {
		expect(() => new Newsletter('News', { from: 1 as never })).toThrow(
			ConstructOptionsInvalid,
		);
		expect(
			() => new Newsletter('News', { from: 'a', provider: 'acme' as never }),
		).toThrow(/'News' \(@acme\/newsletter\).*provider: a @acme\/newsletter/);
	});

	it('refuses an asynchronous options schema', () => {
		const Slow = defineConstruct({
			kind: '@acme/slow',
			options: z.object({ a: z.string() }).refine(async () => true),
			declare: ({ id }) => [{ kind: '@acme/slow', id }],
			client: () => undefined,
		});

		expect(() => new Slow('Slow', { a: 'b' })).toThrow();
	});

	it.for([
		'newsletter',
		'@acme/',
		'@acme/news letter',
		'@acme/news#x',
	])('refuses the kind %s', (kind) => {
		expect(() =>
			defineConstruct({
				kind: kind as '@acme/x',
				declare: () => [],
				client: () => undefined,
			}),
		).toThrow(CustomKindInvalid);
	});

	it.for([
		['no node of its own', []],
		['a node under another id', [{ kind: '@acme/x', id: 'Other' }]],
		[
			'another custom kind',
			[
				{ kind: '@acme/x', id: 'Mine' },
				{ kind: '@acme/y', id: 'Theirs' },
			],
		],
		[
			'a key that is not its own',
			[{ kind: '@acme/x', id: 'Mine', provides: ['DATABASE_URL'] }],
		],
	] as const)('refuses declaring %s', ([, declared]) => {
		const Mine = defineConstruct({
			kind: '@acme/x',
			declare: () => declared as never,
			client: () => undefined,
		});

		expect(() => new Mine('Mine')).toThrow(CustomDeclarationInvalid);
	});
});

describe('isConstruct', () => {
	const shape = {
		id: 'Mine',
		declare: () => [],
		environment: () => ({}),
	};

	it('needs the mark and the shape, not either', () => {
		expect(isConstruct(shape)).toBe(false);
		expect(isConstruct(markConstruct({ id: 'Mine' }))).toBe(false);
		expect(isConstruct(markConstruct({ ...shape, id: '' }))).toBe(false);
		expect(isConstruct(markConstruct({ ...shape }))).toBe(true);
		expect(isConstruct(null)).toBe(false);
	});

	it('takes one with no client; isConsumable does not', () => {
		const app = new MobileApp('Phone', { path: 'apps/phone' });

		expect(isConstruct(app)).toBe(true);
		expect(isConsumable(app)).toBe(false);
	});

	it('does not take a copy of a construct for one', () => {
		expect(isConstruct({ ...new ObjectStorage('Uploads') })).toBe(false);
	});

	it('finds one built by another copy of this package', async () => {
		vi.resetModules();
		const other = await import('../object-storage');
		const otherDefine = await import('../define-construct');

		expect(other.ObjectStorage).not.toBe(ObjectStorage);
		const uploads = new other.ObjectStorage('Uploads');
		expect(uploads).not.toBeInstanceOf(ObjectStorage);
		expect(isConstruct(uploads)).toBe(true);
		expect(
			isConstruct(
				new (otherDefine.defineConstruct({
					kind: '@acme/counter',
					declare: ({ id }) => [{ kind: '@acme/counter', id }],
					client: () => 1,
				}))('Visits'),
			),
		).toBe(true);
	});

	it('says how to mark one written by hand', () => {
		const written = {
			...shape,
			service: { serviceName: 'mine', register: () => 1 },
		};

		expect(() => servicesOf([written as never])).toThrow(NotAConstruct);
		expect(() => servicesOf([written as never])).toThrow(/markConstruct/);
	});
});

describe('isRunnableConstruct', () => {
	it('is a handler, by its mark and shape', () => {
		const topic = new Topic('Users', { events: {} });

		expect(isRunnableConstruct(topic)).toBe(true);
		expect(isRunnableConstruct(new ObjectStorage('Uploads'))).toBe(false);
		expect(isRunnableConstruct(Endpoint)).toBe(false);
	});
});

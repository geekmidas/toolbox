import { describe, expect, it } from 'vitest';
import type { ConstructManifest } from '../declaration';
import {
	type Environment,
	environmentReads,
	mergeEnvironmentReads,
	type Reader,
	requiredEnvironmentNames,
} from '../environment';
import {
	bindEnvironment,
	environmentOf,
	NonPublicEnvironmentVariable,
	StageValueMissing,
	UngivenEnvironmentVariable,
} from '../resolveEnvironment';

const server: Reader = { construct: 'Web', side: 'server', relation: 'self' };
const client: Reader = { ...server, side: 'client' };
const serverReads = environmentReads(['STRIPE_KEY']);
const clientReads = environmentReads(
	['API_URL', 'INBOX_URL'],
	['INBOX_URL'],
	true,
);
const manifest: ConstructManifest = {
	Web: {
		id: 'Web',
		kind: 'site',
		variant: 'next',
		app: { path: 'apps/web' },
		dependencies: [],
		environment: { server: serverReads, client: clientReads },
	},
	Stripe: { id: 'Stripe', kind: 'secret' },
};

describe('recorded process environment', () => {
	it('deduplicates reads and keeps the strongest requirement with the original reference', () => {
		const offered: Environment = {
			API_URL: {
				...clientReads.API_URL!,
				required: false,
				from: { construct: 'Api', role: 'url' },
			},
			...environmentReads(['INBOX_URL'], ['INBOX_URL']),
		};
		const reads = mergeEnvironmentReads(
			offered,
			environmentReads(
				['INBOX_URL', 'API_URL', 'API_URL'],
				['INBOX_URL'],
				true,
			),
		);
		expect(Object.keys(reads)).toEqual(['API_URL', 'INBOX_URL']);
		expect(requiredEnvironmentNames(reads)).toEqual(['API_URL']);
		expect(reads.API_URL).toMatchObject({
			public: true,
			from: { construct: 'Api', role: 'url' },
		});
		expect(reads.INBOX_URL?.public).toBe(true);
	});

	it('binds a read to its offer and refuses undeclared names including prototype keys', () => {
		expect(
			bindEnvironment(client, clientReads, environmentReads(['INBOX_URL']), []),
		).toMatchObject({
			INBOX_URL: { required: true, public: true },
			API_URL: { required: true },
		});
		expect(
			bindEnvironment(
				client,
				clientReads,
				environmentReads(['API_URL'], ['API_URL']),
				[],
			).API_URL?.required,
		).toBe(true);
		expect(() =>
			bindEnvironment(server, {}, environmentReads(['constructor']), [
				'Stripe',
			]),
		).toThrow(UngivenEnvironmentVariable);
	});

	it('passes the unprefixed record to lookup and prefixes only returned client values', () => {
		expect(
			environmentOf(manifest, client, (read) =>
				read.name === 'API_URL' ? 'https://api.example.com' : undefined,
			),
		).toEqual({
			NEXT_PUBLIC_API_URL: 'https://api.example.com',
		});
		expect(environmentOf(manifest, server, () => '')).toEqual({
			STRIPE_KEY: '',
		});
		expect(
			environmentOf(
				manifest,
				{ ...client, construct: 'Stripe' },
				() => 'stage-value',
				clientReads,
			),
		).toHaveProperty('API_URL');
		expect(environmentOf({}, client, () => 'unexpected')).toEqual({});
	});

	it('reports how to supply missing stored, drawn, and provisioned values', () => {
		expect(() => environmentOf(manifest, server, () => undefined)).toThrow(
			StageValueMissing,
		);
		const read = serverReads.STRIPE_KEY!;
		expect(() =>
			environmentOf(manifest, server, () => undefined, {
				STRIPE_KEY: { ...read, source: 'stored' },
			}),
		).toThrow(/Provide it with gkm secrets:set/);
		expect(() =>
			environmentOf(manifest, server, () => undefined, {
				STRIPE_KEY: { ...read, source: 'provisioned', holder: server },
			}),
		).toThrow(/gkm provision or gkm secrets:set/);
	});

	it('refuses a private client value before lookup', () => {
		expect(() =>
			environmentOf(manifest, client, () => 'private-secret', serverReads),
		).toThrow(NonPublicEnvironmentVariable);
	});
});

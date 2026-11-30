import { EnvironmentParser } from '@geekmidas/envkit';
import { registerStorageDriver } from '@geekmidas/storage';
import { s3Driver } from '@geekmidas/storage/aws';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FileServer, NotOpen } from '../file-server';

/** What CloudFront was asked: one entry per `CreateInvalidation`. */
interface Invalidation {
	distributionId: string;
	paths: string[];
	callerReference: string;
	authorization: string;
}

const invalidations: Invalidation[] = [];

const tagged = (xml: string, tag: string) =>
	[...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map(
		(match) => match[1]!,
	);

// CloudFront is a third party's API: its requests are answered here.
const server = setupServer(
	http.post(
		'https://cloudfront.amazonaws.com/2020-05-31/distribution/:id/invalidation',
		async ({ request, params }) => {
			const body = await request.text();
			invalidations.push({
				distributionId: params.id as string,
				paths: tagged(body, 'Path'),
				callerReference: tagged(body, 'CallerReference')[0]!,
				authorization: request.headers.get('authorization') ?? '',
			});
			return new HttpResponse(
				`<?xml version="1.0" encoding="UTF-8"?>
<Invalidation xmlns="http://cloudfront.amazonaws.com/doc/2020-05-31/">
	<Id>I2J0I21PCUYOIK</Id>
	<Status>InProgress</Status>
	<CreateTime>2026-11-30T00:00:00Z</CreateTime>
	<InvalidationBatch>
		<Paths><Quantity>0</Quantity></Paths>
		<CallerReference>${tagged(body, 'CallerReference')[0]}</CallerReference>
	</InvalidationBatch>
</Invalidation>`,
				{
					status: 201,
					headers: {
						'content-type': 'text/xml',
						location: `https://cloudfront.amazonaws.com/2020-05-31/distribution/${params.id}/invalidation/I2J0I21PCUYOIK`,
					},
				},
			);
		},
	),
);

const uploads = new FileServer('Uploads', {
	open: ['brand/**', 'avatars/*.png'],
});

const CONNECTION =
	's3://AKIAPURGETEST:purge-secret@uploads-bucket?region=eu-west-1';

const clientWith = (env: Record<string, string>) =>
	uploads.service.register({
		envParser: new EnvironmentParser({
			UPLOADS_CONNECTION_STRING: CONNECTION,
			UPLOADS_URL: 'https://uploads.example.com',
			...env,
		}),
	} as never);

beforeAll(() => {
	registerStorageDriver(s3Driver);
	server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
	invalidations.length = 0;
	server.resetHandlers();
});
afterAll(() => server.close());

describe('FileServerClient.purge', () => {
	it('invalidates exactly the given paths on its own distribution', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		await client.purge('brand/logo.png', 'avatars/7.png', 'brand/dark/*');

		expect(invalidations).toEqual([
			{
				distributionId: 'E2UPLOADS',
				paths: ['/brand/logo.png', '/avatars/7.png', '/brand/dark/*'],
				callerReference: expect.any(String),
				authorization: expect.stringContaining('Credential=AKIAPURGETEST/'),
			},
		]);
	});

	it('signs with the bucket key, for CloudFront in us-east-1', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		await client.purge('brand/logo.png');

		expect(invalidations[0]?.authorization).toMatch(
			/Credential=AKIAPURGETEST\/\d{8}\/us-east-1\/cloudfront\/aws4_request/,
		);
	});

	it('gives every call a caller reference of its own', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		await client.purge('brand/logo.png');
		await client.purge('brand/logo.png');

		const references = invalidations.map((i) => i.callerReference);
		expect(new Set(references).size).toBe(2);
	});

	it('encodes a path the way CloudFront takes it', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		await client.purge('brand/our logo.png', 'brand/our logo.png');

		expect(invalidations.map((i) => i.paths)).toEqual([
			['/brand/our%20logo.png'],
		]);
	});

	it('does nothing without a CDN in front of it', async () => {
		const client = await clientWith({});

		await expect(client.purge('brand/logo.png')).resolves.toBeUndefined();
		expect(invalidations).toEqual([]);
	});

	it('asks nothing of CloudFront for no paths', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		await client.purge();

		expect(invalidations).toEqual([]);
	});

	it.for([
		['a CDN', { UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS' }],
		['no CDN', {}],
	] as const)('refuses a path no open pattern admits, with %s', async ([
		,
		env,
	]) => {
		const client = await clientWith(env);

		await expect(
			client.purge('brand/logo.png', 'invoices/7.pdf' as never),
		).rejects.toThrow(NotOpen);
		expect(invalidations).toEqual([]);
	});

	it('refuses a prefix wider than its open pattern', async () => {
		const client = await clientWith({
			UPLOADS_CDN_DISTRIBUTION_ID: 'E2UPLOADS',
		});

		// `avatars/*.png` opens the PNGs under it, and not everything.
		await expect(client.purge('avatars/*' as never)).rejects.toThrow(NotOpen);
	});
});

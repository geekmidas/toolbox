import nodeHttp, { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, describe, expect } from 'vitest';
import { featureTest, UnhandledTestRequest } from '../featureTest';
import type { TestManifest } from '../manifest';

/**
 * What a feature test's requests can reach: a handler the test added, a
 * service on this machine, and nothing else.
 */

const manifest: TestManifest = {
	processEnvironments: {},
	stage: 'test',
	constructs: {},
	endpoints: [],
	env: {},
};

const it = featureTest({ manifest, modules: {} });

const local = createServer((_request, response) => response.end('local'));
let port: number;

beforeAll(async () => {
	await new Promise<void>((resolve) => local.listen(0, '0.0.0.0', resolve));
	port = (local.address() as AddressInfo).port;
});
afterAll(() => {
	local.close();
});

describe('featureTest network', () => {
	it('fails a request no handler answers, naming its method and URL', async () => {
		// A real host: had it left the process, it would have answered.
		await expect(
			fetch('https://example.com/rates', { method: 'POST' }),
		).rejects.toMatchObject({
			cause: expect.any(UnhandledTestRequest),
		});
		await expect(
			fetch('https://example.com/rates', { method: 'POST' }),
		).rejects.toMatchObject({
			cause: { method: 'POST', url: 'https://example.com/rates' },
		});
	});

	it('fails one made without fetch the same way', async () => {
		const error = await new Promise((resolve) => {
			nodeHttp.get('http://example.com/rates', resolve).on('error', resolve);
		});

		expect(error).toBeInstanceOf(UnhandledTestRequest);
	});

	it('answers it from a handler the test added', async ({ msw }) => {
		msw.use(
			http.post('https://example.com/rates', () => HttpResponse.text('faked')),
		);

		const response = await fetch('https://example.com/rates', {
			method: 'POST',
		});

		expect(await response.text()).toBe('faked');
	});

	it('lets a request to a service on this machine through, by any of its addresses', async () => {
		// The test stage's bucket is named by the machine's LAN address.
		const addresses = Object.values(networkInterfaces())
			.flatMap((addresses) => addresses ?? [])
			.filter(({ family }) => family === 'IPv4')
			.map(({ address }) => address);

		for (const host of ['localhost', ...addresses]) {
			const response = await fetch(`http://${host}:${port}/`);
			expect(await response.text()).toBe('local');
		}
	});
});

/**
 * A package's construct that chose `'fake'`: the project's
 * `test/fakes/<id>.ts` answers for it, on every local run, and each key it
 * provides holds what the fake says.
 */

import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type ConstructManifest, provisionOrder } from '@geekmidas/manifest';
import { afterEach, describe, expect, it } from 'vitest';
import { closeFakes, type ServedFake, serveFakes } from '../../dev/fakes';
import { portKeys } from '../containers';
import { envFor } from '../env';
import {
	NoProviderFake,
	ProviderFakeIncomplete,
	readProviderFakes,
} from '../fakes';
import { planFor } from '../plan';
import { TEST_CREDENTIALS } from './__helpers__/credentials';

const root = join(import.meta.dirname, '__fixtures__/provider-fakes');
const KIND = '@acme/newsletter';
const construct = (id: string, provides: string[], provider = 'fake') => ({
	[id]: { kind: KIND, id, provides, provider },
});
const manifest = {
	...construct('News', ['NEWS_URL', 'NEWS_API_KEY', 'NEWS_LIMITS']),
	...construct('Digest', ['DIGEST_URL', 'DIGEST_API_KEY']),
	...construct('Image', ['IMAGE_URL']),
	...construct('Made', ['MADE_URL'], 'external'),
} as unknown as ConstructManifest;

const fakes = await readProviderFakes(root, manifest);
const plan = planFor(manifest, 'dev', provisionOrder(manifest), {
	localStage: 'dev',
	fakes,
});

let served: ServedFake[] = [];
afterEach(() => {
	closeFakes(served);
	served = [];
});

describe("a package's construct, faked", () => {
	it('is handed each key by role, and its address where the fake answers', () => {
		const env = envFor(plan, {
			ports: { 'news-fake': 4001, 'image-fake': 4002 },
			credentials: TEST_CREDENTIALS,
		});

		expect(env).toEqual({
			NEWS_URL: 'http://localhost:4001',
			NEWS_API_KEY: 'fake-key',
			NEWS_LIMITS: '{"daily":5}',
			DIGEST_URL: 'https://digest.test',
			DIGEST_API_KEY: 'k',
			IMAGE_URL: 'http://localhost:4002',
		});
	});

	it('takes a port only where something answers, and runs only an image', () => {
		expect({
			ports: portKeys(plan.containers, plan.fakes),
			containers: plan.containers,
			planned: plan.resources.map((resource) => resource.id).sort(),
		}).toEqual({
			ports: ['image-fake', 'news-fake'],
			containers: ['image-fake'],
			planned: ['Digest', 'Image', 'News'],
		});
	});

	it('answers under gkm dev, on the port it was given', async () => {
		served = await serveFakes(fakes, {
			'news-fake': 0,
			'image-fake': 0,
		});
		const { server } = served[0]!;
		if (!server.listening) await once(server, 'listening');
		const { port } = server.address() as AddressInfo;
		const response = await fetch(`http://localhost:${port}/send`);

		expect([served.map(({ id }) => id), await response.json()]).toEqual([
			['News'],
			{ sent: true },
		]);
	});

	it('names the file to create when there is none', async () => {
		await expect(
			readProviderFakes(
				root,
				construct('Missing', ['MISSING_URL']) as unknown as ConstructManifest,
			),
		).rejects.toThrow(
			expect.objectContaining({
				constructor: NoProviderFake,
				file: join(root, 'test/fakes/missing.ts'),
			}),
		);
	});

	it('names each key the fake gives no value for', async () => {
		await expect(
			readProviderFakes(
				root,
				construct('Digest', [
					'DIGEST_URL',
					'DIGEST_SECRET',
				]) as unknown as ConstructManifest,
			),
		).rejects.toThrow(
			expect.objectContaining({
				constructor: ProviderFakeIncomplete,
				keys: ['DIGEST_SECRET'],
			}),
		);
	});
});

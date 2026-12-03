import { resolve } from 'node:path';
import { type ConstructManifest, StageValueMissing } from '@geekmidas/manifest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { discover } from '../../../../cli/src/reconcile/discover';
import { fromManifest } from '../fromManifest';

describe('Kitchen Sink Next environment on SST', () => {
	let manifest: ConstructManifest;

	beforeAll(async () => {
		const cwd = resolve(
			import.meta.dirname,
			'../../../../../apps/kitchen-sink',
		);
		manifest = await discover({
			cwd,
			patterns: ['constructs/maps.ts', 'test/environment/constructs.ts'],
		});
	});

	const stageEnvironment = {
		MAPS_API_KEY_MAPS_RUNTIME: 'kitchen-sink-server-key',
		MAPS_BROWSER_KEY_MAPS_RUNTIME: 'kitchen-sink-browser-key',
	};

	it('passes the recorded browser key to the Next build and the server key to its Lambda', async () => {
		const logger = vi.spyOn(console, 'log').mockImplementation(() => {});
		try {
			const provisioned = fromManifest(
				{} as never,
				manifest,
				{},
				{
					stageEnvironment,
				},
			);
			const { args } = provisioned.MapsRuntime as unknown as {
				args: sst.aws.NextjsArgs;
			};
			expect(args.environment).toEqual({
				NEXT_PUBLIC_MAPS_BROWSER_KEY: 'kitchen-sink-browser-key',
			});

			const fn: sst.aws.FunctionArgs = {
				handler: 'server.handler',
				environment: {
					NEXT_PUBLIC_MAPS_BROWSER_KEY: 'kitchen-sink-browser-key',
				},
			};
			const transform = args.transform?.server;
			expect(typeof transform).toBe('function');
			if (typeof transform === 'function')
				transform(fn, {}, 'MapsRuntimeServer');

			expect(fn.environment).toEqual({
				NEXT_PUBLIC_MAPS_BROWSER_KEY: 'kitchen-sink-browser-key',
				MAPS_API_KEY: 'kitchen-sink-server-key',
			});
		} finally {
			logger.mockRestore();
		}
	});

	it('reports a required server credential missing before constructing the Next site', () => {
		expect(() =>
			fromManifest(
				{} as never,
				manifest,
				{},
				{
					stageEnvironment: {
						MAPS_BROWSER_KEY_MAPS_RUNTIME: 'kitchen-sink-browser-key',
						MAPS_API_KEY_OTHER: 'another-server-key',
					},
				},
			),
		).toThrow(
			expect.objectContaining({
				constructor: StageValueMissing,
				reader: expect.objectContaining({
					construct: 'MapsRuntime',
					side: 'server',
				}),
				variable: expect.objectContaining({ name: 'MAPS_API_KEY' }),
			}),
		);
	});
});

import { resolve } from 'node:path';
import { type ConstructManifest, StageValueMissing } from '@geekmidas/manifest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { discover } from '../../../../cli/src/reconcile/discover';
import { NextSite } from '../aws/NextSite';
import { fromManifest } from '../fromManifest';
import { ResourceType } from '../Linkable';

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

	it.for([
		'callback',
		'object',
	] as const)('preserves %s server transforms and appends only runtime links', (type) => {
		const runtimeResource = { id: 'RuntimeResource' };
		const configuredLink = { id: 'ConfiguredLink' };
		const existing = { TRACE: 'enabled' };
		const override: NonNullable<sst.aws.NextjsArgs['transform']>['server'] =
			type === 'callback'
				? (fn, opts) => {
						fn.environment = existing;
						fn.link = [configuredLink];
						opts.protect = true;
						return undefined;
					}
				: { environment: existing };
		const site = new NextSite({} as never, 'Admin', {
			environment: { NEXT_PUBLIC_MODE: 'preview' },
			runtimeEnvironment: { TOKEN: 'server-token' },
			runtimeLink: [runtimeResource],
			transform: { server: override },
		});
		const { args } = site as unknown as { args: sst.aws.NextjsArgs };
		expect(args.environment).toEqual({ NEXT_PUBLIC_MODE: 'preview' });
		const fn: sst.aws.FunctionArgs = { handler: 'server.handler' };
		const opts: Record<string, unknown> = {};
		const transform = args.transform?.server;
		if (typeof transform === 'function') transform(fn, opts, 'AdminServer');
		expect(fn.environment).toEqual({ ...existing, TOKEN: 'server-token' });
		expect(fn.link).toEqual(
			type === 'callback'
				? [configuredLink, runtimeResource]
				: [runtimeResource],
		);
		expect(opts.protect).toBe(type === 'callback' ? true : undefined);
		expect(site._type).toBe(ResourceType.StaticSite);
		expect(site.getSSTLink().properties).toMatchObject(site.provides());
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

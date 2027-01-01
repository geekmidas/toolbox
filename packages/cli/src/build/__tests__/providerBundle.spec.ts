/**
 * What a construct names is a descriptor. The provider it names — its code,
 * and the cloud's — is loaded by the build and the deploy, and is in no app's
 * bundle. Real esbuild, and a bundle that is started.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import {
	ACME,
	ACME_API,
	installAcme,
} from '../../extend/__tests__/__helpers__/acme';
import { bundleServer } from '../bundler';

let dir: string;
beforeEach(async () => {
	dir = await createTempDir('gkm-provider-bundle-');
	installAcme(dir);
	await mkdir(join(dir, '.gkm', 'server'), { recursive: true });
});
afterEach(() => cleanupDir(dir));

describe('the bundle of an app that uses a package’s construct', () => {
	it(
		'holds the construct and none of its provider',
		{ timeout: 30_000 },
		async () => {
			const entryPoint = join(dir, '.gkm', 'server', 'server.ts');
			const outputDir = join(dir, '.gkm', 'server', 'dist');
			await writeFile(
				entryPoint,
				`import { acme, Newsletter } from '@acme/newsletter';
const news = new Newsletter('News', { provider: () => acme({ region: 'eu' }) });
console.log(news.id);
`,
			);
			await bundleServer({
				entryPoint,
				outputDir,
				minify: false,
				sourcemap: false,
				external: [],
			});
			const files = (await readdir(outputDir, { recursive: true })).filter(
				(file) => file.endsWith('.mjs'),
			);
			const text = (
				await Promise.all(
					files.map((file) => readFile(join(outputDir, file), 'utf8')),
				)
			).join('\n');

			expect({
				started: execFileSync(
					process.execPath,
					[join(outputDir, 'server.mjs')],
					{ encoding: 'utf8' },
				),
				names: text.includes(ACME),
				provider: text.includes(ACME_API),
				cloud: text.includes('ACME_TOKEN'),
				cli: text.includes('gkm.provider'),
			}).toEqual({
				started: 'News\n',
				names: true,
				provider: false,
				cloud: false,
				cli: false,
			});
		},
	);
});

import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import { bundleServer } from '../bundler';

/**
 * Constructs load their optional peers with `import()` — `@geekmidas/emailkit`
 * for an `Email`. Bundled into one file, esbuild wraps what a dynamic import
 * reaches in lazy initialisers and keeps what it would otherwise drop: a
 * module behind `export *` that sets up CommonJS at its top. emailkit's one
 * `render` from React Email's barrel carried every component that way, Prism
 * and Tailwind among them. Real esbuild, and a bundle that is started from
 * where an image puts it.
 */
describe('bundleServer and what a construct loads when it runs', () => {
	let dir: string;

	async function write(path: string, content: string) {
		await mkdir(join(dir, path, '..'), { recursive: true });
		await writeFile(join(dir, path), content);
	}

	beforeEach(async () => {
		dir = await createTempDir('gkm-bundle-splitting-');
		await write(
			'package.json',
			JSON.stringify({
				name: 'app',
				type: 'module',
				dependencies: { peer: '1.0.0', barrel: '1.0.0', prism: '1.0.0' },
			}),
		);
		// The optional peer: one export from a barrel, and a branch that only
		// a development build takes.
		await write(
			'node_modules/peer/package.json',
			JSON.stringify({ name: 'peer', type: 'module', exports: './index.js' }),
		);
		await write(
			'node_modules/peer/index.js',
			`import { used } from 'barrel';
export function run() {
  if (process.env.NODE_ENV !== 'production') return 'DEVELOPMENT_ONLY';
  return used();
}`,
		);
		// The barrel, shaped like React Email's components: side-effect free,
		// and `export *` of each.
		await write(
			'node_modules/barrel/package.json',
			JSON.stringify({
				name: 'barrel',
				type: 'module',
				sideEffects: false,
				exports: './index.js',
			}),
		);
		await write(
			'node_modules/barrel/index.js',
			`export * from './used.js';\nexport * from './unused.js';`,
		);
		await write(
			'node_modules/barrel/used.js',
			`export const used = () => 'rendered';`,
		);
		// Shaped like `@react-email/code-block`: CommonJS Prism, set up at the
		// top of the module. Behind an `import()` in one file, this is what
		// esbuild kept.
		await write(
			'node_modules/barrel/unused.js',
			`import * as PrismImport from 'prism';
const Prism = PrismImport.default ?? PrismImport;
Prism.languages.markup = 'NEVER_IMPORTED';
export const unused = () => Prism;`,
		);
		await write(
			'node_modules/prism/package.json',
			JSON.stringify({ name: 'prism', main: './index.js' }),
		);
		await write(
			'node_modules/prism/index.js',
			'module.exports = { languages: {} };',
		);
		await write(
			'.gkm/server/worker.ts',
			`const { run } = await import('peer');\nconsole.log(run());\n`,
		);
	});
	afterEach(async () => {
		await cleanupDir(dir);
	});

	async function bundle() {
		const outputDir = join(dir, '.gkm', 'server', 'dist');
		await bundleServer({
			entryPoint: join(dir, '.gkm', 'server', 'worker.ts'),
			outputDir,
			outfile: 'worker-jobs.mjs',
			minify: true,
			sourcemap: false,
			external: [],
		});
		return outputDir;
	}

	async function output(outputDir: string): Promise<string> {
		const files = await readdir(outputDir, { recursive: true });
		const sources = await Promise.all(
			files
				.filter((file) => file.endsWith('.mjs'))
				.map((file) => readFile(join(outputDir, file), 'utf-8')),
		);
		return sources.join('\n');
	}

	it('leaves out what the dynamically loaded peer never imports', async () => {
		const code = await output(await bundle());

		expect(code).toContain('rendered');
		expect(code).not.toContain('NEVER_IMPORTED');
	});

	it('leaves out the branches only a development build takes', async () => {
		expect(await output(await bundle())).not.toContain('DEVELOPMENT_ONLY');
	});

	it('runs from where an image copies the entry and its chunks', async () => {
		const outputDir = await bundle();
		// An image renames the entry to `worker.mjs`, and keeps its chunks
		// under the bundle's own name, which the entry imports.
		const image = join(dir, 'image');
		await mkdir(image);
		await cp(join(outputDir, 'worker-jobs.mjs'), join(image, 'worker.mjs'));
		await cp(
			join(outputDir, 'worker-jobs.chunks'),
			join(image, 'worker-jobs.chunks'),
			{ recursive: true },
		);

		expect(
			execFileSync(process.execPath, [join(image, 'worker.mjs')], {
				encoding: 'utf-8',
			}),
		).toBe('rendered\n');
	});

	it('clears the chunks of a previous build', async () => {
		const outputDir = await bundle();
		await write('.gkm/server/dist/worker-jobs.chunks/stale-OLD.mjs', '');

		await bundle();

		expect(await readdir(join(outputDir, 'worker-jobs.chunks'))).not.toContain(
			'stale-OLD.mjs',
		);
	});
});

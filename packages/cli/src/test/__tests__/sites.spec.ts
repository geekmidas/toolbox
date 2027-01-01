import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { FAKE_MAPS_KEY as KIT_SERVES } from '@geekmidas/constructs/maps/fake';
import type { ConstructManifest } from '@geekmidas/manifest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	assertSitePackages,
	FAKE_MAPS_KEY,
	packageFrom,
	type ServedSite,
	SiteDefinedTwice,
	SiteFileDefinesNone,
	SiteTestsNeedPackages,
	siteDefinitionsIn,
	UnknownSiteFile,
	withFakeMapsKeys,
} from '../sites';

let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'gkm-sites-'));
});

afterEach(() => rm(root, { recursive: true, force: true }));

describe('siteDefinitionsIn', () => {
	const signIn = (site: string) =>
		`export const ${site.toLowerCase()} = { site: '${site}', async signIn() {} };\n`;

	/** `test/sites`, holding these files. */
	const folderWith = async (files: Record<string, string>) => {
		const folder = join(root, 'test', 'sites');
		await mkdir(folder, { recursive: true });
		for (const [name, content] of Object.entries(files)) {
			await writeFile(join(folder, name), content);
		}
		return folder;
	};

	it('matches each to the site it was defined with, whatever its file is called', async () => {
		const folder = await folderWith({
			'people.ts': signIn('Web'),
			'admin.ts': `export const admin = { site: 'Admin', providers: async () => null };\n`,
			'notes.md': 'not a module',
		});

		expect(await siteDefinitionsIn(folder, ['Admin', 'Web'])).toEqual([
			{
				file: join(folder, 'admin.ts'),
				export: 'admin',
				site: 'Admin',
				signIn: false,
				providers: true,
			},
			{
				file: join(folder, 'people.ts'),
				export: 'web',
				site: 'Web',
				signIn: true,
				providers: false,
			},
		]);
	});

	it('finds none where the folder is missing', async () => {
		expect(await siteDefinitionsIn(join(root, 'none'), ['Web'])).toEqual([]);
	});

	it('refuses a file that defines no site', async () => {
		const folder = await folderWith({ 'web.ts': 'export const web = {};\n' });

		await expect(siteDefinitionsIn(folder, ['Web'])).rejects.toBeInstanceOf(
			SiteFileDefinesNone,
		);
	});

	it('refuses one for a site nobody declared, naming those that are', async () => {
		const folder = await folderWith({ 'shop.ts': signIn('Shop') });

		const failure = await siteDefinitionsIn(folder, ['Web']).catch(
			(error: unknown) => error,
		);

		expect(failure).toBeInstanceOf(UnknownSiteFile);
		expect(failure).toMatchObject({ site: 'Shop', known: ['Web'] });
	});

	it('refuses a second definition of one site', async () => {
		const folder = await folderWith({
			'a.ts': signIn('Web'),
			'b.ts': signIn('Web'),
		});

		await expect(siteDefinitionsIn(folder, ['Web'])).rejects.toBeInstanceOf(
			SiteDefinedTwice,
		);
	});
});

describe('the packages a site’s tests need', () => {
	// Beside this suite's temp directory rather than in it: this package's own
	// `node_modules` is linked there, and what these ask is what is missing.
	beforeEach(async () => {
		await rm(root, { recursive: true, force: true });
		root = await mkdtemp(join(dirname(tmpdir()), 'gkm-sites-'));
	});

	const install = async (folder: string, name: string) => {
		const dir = join(folder, 'node_modules', name);
		await mkdir(dir, { recursive: true });
		await writeFile(
			join(dir, 'package.json'),
			JSON.stringify({ name, main: 'index.js' }),
		);
		await writeFile(join(dir, 'index.js'), '');
	};
	const site = (): ServedSite => ({
		id: 'Web',
		dir: join(root, 'apps', 'web'),
		framework: 'vite',
		env: {},
	});

	it('may be installed in the site or at the root', async () => {
		await install(root, '@playwright/test');
		await install(site().dir, 'happy-dom');

		expect(() => assertSitePackages(root, [site()])).not.toThrow();
	});

	it('are named when missing, with the command that installs them', async () => {
		await install(root, '@playwright/test');
		await mkdir(site().dir, { recursive: true });

		expect(() => assertSitePackages(root, [site()])).toThrow(
			SiteTestsNeedPackages,
		);
		expect(() => assertSitePackages(root, [site()])).toThrow(
			/Run in apps\/web: .+ happy-dom$/,
		);
	});

	it('include Testing Library for a React site', async () => {
		await install(root, '@playwright/test');
		await install(root, 'happy-dom');
		await install(site().dir, 'react');

		expect(() => assertSitePackages(root, [site()])).toThrow(
			/@testing-library\/react/,
		);
	});

	it('are not found through NODE_PATH, which a package manager fills', () => {
		// This suite's own install has Vitest; the project under test does not.
		expect(packageFrom([root], 'vitest')).toBeUndefined();
	});
});

describe('a site that draws a map', () => {
	const manifest = {
		Places: { kind: 'maps', id: 'Places' },
	} as unknown as ConstructManifest;

	it('is given the key the fake answers, where the stage holds none', () => {
		expect(withFakeMapsKeys(manifest, { PORT: '1' })).toMatchObject({
			PLACES_BROWSER_KEY: FAKE_MAPS_KEY,
			PORT: '1',
		});
		expect(FAKE_MAPS_KEY).toBe(KIT_SERVES);
	});

	it('keeps the one it was given', () => {
		expect(
			withFakeMapsKeys(manifest, { PLACES_BROWSER_KEY: 'own' }),
		).toMatchObject({ PLACES_BROWSER_KEY: 'own' });
	});
});

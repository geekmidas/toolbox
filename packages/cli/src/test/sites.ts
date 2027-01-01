/**
 * What `gkm test` finds out about a project's sites before the suite starts.
 *
 * A declared `StaticSite` is the whole of the opt-in: its screens are drawn in
 * happy-dom and its journeys opened in Chrome, so what either needs is checked
 * here — once, before a test runs — rather than found missing by the first
 * test that wants it.
 */

import { existsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SiteDefinition, SiteSteps } from '@geekmidas/constructs/testing';
import {
	type ConstructManifest,
	MAPS_ROLES,
	providedKeyFor,
} from '@geekmidas/manifest';
import { detectPackageManager } from '../docker/templates';
import { GkmError } from '../errors';
import { appProcess, processEnv } from '../reconcile/apps.js';
import { mapsStageOf } from '../reconcile/mapsStage.js';
import { appKey } from '../workspace/derive.js';
import type { NormalizedWorkspace } from '../workspace/types.js';
import { isModuleFile } from './files';

/** Where a project says how people sign in on each site. */
export const DEFAULT_SITES_DIR = 'test/sites';

/** What every project with a site needs to test it. */
const SITE_TEST_PACKAGES = ['@playwright/test', 'happy-dom'];

/** And to draw its screens, when they are React's. */
const REACT_TEST_PACKAGES = [
	'@testing-library/react',
	'@testing-library/user-event',
	'@testing-library/jest-dom',
];

/** Whether a site's screens are React's, which is what `render` draws. */
export function drawsReact(dir: string): boolean {
	return packageFrom([dir], 'react') !== undefined;
}

/** One site, as the run's site server starts it. */
export interface ServedSite {
	/** The construct's id. */
	id: string;
	/** The app's folder, absolute. */
	dir: string;
	/** `nextjs`, or whatever Vite serves. */
	framework: string;
	/** What its own process is handed, as `gkm dev` hands it. */
	env: Record<string, string>;
}

/**
 * The key `#test`'s Maps fake is called with — what
 * `@geekmidas/constructs/maps/fake` exports; written out for the same reason as
 * `TEST_MANIFEST_ENV`.
 */
export const FAKE_MAPS_KEY = 'fake-maps-key';

/**
 * A key for each `Maps` construct, for a suite Google never answers: nobody
 * issued the test stage one, and a site refuses to start without it. One the
 * stage does hold is kept.
 */
export function withFakeMapsKeys(
	manifest: ConstructManifest,
	stored: Readonly<Record<string, string>>,
): Record<string, string> {
	const keys = Object.values(manifest)
		.filter(({ kind }) => kind === 'maps')
		.flatMap(({ id }) =>
			MAPS_ROLES.map((role) => providedKeyFor(id, 'maps', role)),
		);
	return {
		...Object.fromEntries(keys.map((key) => [key, FAKE_MAPS_KEY])),
		...stored,
	};
}

/** Each declared site, with the environment its dev server runs with. */
export function servedSites(
	workspace: NormalizedWorkspace,
	reconciled: {
		manifest: ConstructManifest;
		background: Readonly<Record<string, readonly string[]>>;
		env: Readonly<Record<string, string>>;
	},
	stored: Readonly<Record<string, string>>,
	stage: string,
): ServedSite[] {
	const { manifest, background, env } = reconciled;
	return Object.values(manifest).flatMap((declaration) => {
		if (declaration.kind !== 'site') return [];
		const name = appKey(declaration.id);
		const app = workspace.apps[name];
		if (!app) return [];
		return [
			{
				id: declaration.id,
				dir: isAbsolute(app.path) ? app.path : join(workspace.root, app.path),
				framework: String(app.framework),
				env: processEnv(
					manifest,
					appProcess(workspace, manifest, background, name),
					stored,
					env,
					mapsStageOf(workspace, manifest, stage),
				),
			},
		];
	});
}

/**
 * Stop here when a site's test packages are not installed.
 *
 * @throws {SiteTestsNeedPackages} naming the site and what to install.
 */
export function assertSitePackages(
	root: string,
	sites: readonly ServedSite[],
): void {
	for (const { id, dir } of sites) {
		const missing = [
			...SITE_TEST_PACKAGES,
			...(drawsReact(dir) ? REACT_TEST_PACKAGES : []),
		].filter((name) => !packageFrom([dir, root], name));
		if (missing.length > 0)
			throw new SiteTestsNeedPackages(id, missing, root, dir);
	}
}

/**
 * The entry of a package as the first of these folders to have it loads it.
 *
 * Looked for before it is resolved: a command started through pnpm is given a
 * `NODE_PATH` into everything the lockfile holds, where a package is found
 * that the project never installed.
 */
export function packageFrom(
	folders: readonly string[],
	name: string,
): string | undefined {
	for (const folder of folders) {
		if (!process.versions.pnp && !installedAbove(folder, name)) continue;
		try {
			return createRequire(join(folder, 'package.json')).resolve(name);
		} catch (error) {
			const { code } = error as NodeJS.ErrnoException;
			// Installed, with nothing for `require`: an ESM-only package is there.
			if (code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') return name;
		}
	}
	return undefined;
}

function installedAbove(folder: string, name: string): boolean {
	for (let dir = folder; ; dir = dirname(dir)) {
		if (existsSync(join(dir, 'node_modules', name))) return true;
		if (dirname(dir) === dir) return false;
	}
}

/** A site's definition: the file, its export, and the site it is of. */
export interface SiteDefinitionSource {
	file: string;
	export: string;
	site: string;
	/** Whether it says how somebody signs in. */
	signIn: boolean;
	/** Whether it names the providers its screens are drawn inside. */
	providers: boolean;
}

/**
 * The definitions in `test/sites/`, each matched to the site it was defined
 * with. A file with none, or for a site nobody declared, is refused rather
 * than skipped: no test would ever be handed what it says.
 */
export async function siteDefinitionsIn(
	folder: string,
	sites: readonly string[],
): Promise<SiteDefinitionSource[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return [];
			throw error;
		},
	);
	const found: SiteDefinitionSource[] = [];

	for (const entry of entries) {
		if (!entry.isFile() || !isModuleFile(entry.name)) continue;
		const file = join(folder, entry.name);
		const defined = Object.entries(
			(await import(pathToFileURL(file).href)) as Record<string, unknown>,
		).filter((named): named is [string, Defined] => isDefinition(named[1]));
		if (defined.length === 0) throw new SiteFileDefinesNone(file);

		for (const [name, { site, signIn, providers }] of defined) {
			if (!sites.includes(site)) throw new UnknownSiteFile(file, site, sites);
			const other = found.find((source) => source.site === site);
			if (other) throw new SiteDefinedTwice(site, other.file, file);
			found.push({
				file,
				export: name,
				site,
				signIn: signIn !== undefined,
				providers: providers !== undefined,
			});
		}
	}
	return found.sort((a, b) => (a.site < b.site ? -1 : 1));
}

/**
 * What `defineSite` returns. Told by its shape: importing the check would put
 * the whole harness on the start-up path of every `gkm` command.
 */
function isDefinition(value: unknown): value is Defined {
	const { site, signIn, providers } = (value ?? {}) as Partial<Defined>;
	return (
		typeof site === 'string' &&
		(typeof signIn === 'function' || typeof providers === 'function')
	);
}

type Defined = SiteDefinition & Partial<SiteSteps>;

/** Keep what the site server starts for the process that runs it. */
export async function writeServedSites(
	path: string,
	sites: readonly ServedSite[],
): Promise<void> {
	await writeFile(path, JSON.stringify(sites, null, 2), { mode: 0o600 });
}

/** A project declares a site, and a package its tests need is not installed. */
export class SiteTestsNeedPackages extends GkmError {
	constructor(
		readonly site: string,
		readonly packages: readonly string[],
		root: string,
		dir: string,
	) {
		const add = {
			pnpm: 'pnpm add -D',
			npm: 'npm install -D',
			yarn: 'yarn add -D',
			bun: 'bun add -D',
		}[detectPackageManager(dir)];
		const where = relative(root, dir);
		super(
			`'${site}' is a site, and its tests need ${packages.join(' and ')}.\n` +
				`Run${where ? ` in ${where}` : ''}: ${add} ${packages.join(' ')}`,
		);
		this.name = 'SiteTestsNeedPackages';
	}
}

/** A file in `test/sites/` that defines no site. */
export class SiteFileDefinesNone extends GkmError {
	constructor(readonly file: string) {
		super(
			`${file} says how nobody signs in: it exports no \`defineSite(…)\`. ` +
				`Export \`defineSite(site, { async signIn({ page, mailbox }, person) { … } })\`, ` +
				`or move a helper out of ${DEFAULT_SITES_DIR}.`,
		);
		this.name = 'SiteFileDefinesNone';
	}
}

/** A file in `test/sites/` for a site the project does not declare. */
export class UnknownSiteFile extends GkmError {
	constructor(
		readonly file: string,
		readonly site: string,
		readonly known: readonly string[],
	) {
		super(
			`${file} defines '${site}', which is no site of this project's. ` +
				`Its sites: ${known.join(', ') || 'none'}.`,
		);
		this.name = 'UnknownSiteFile';
	}
}

/** One site, defined twice. */
export class SiteDefinedTwice extends GkmError {
	constructor(
		readonly site: string,
		readonly first: string,
		readonly second: string,
	) {
		super(
			`'${site}' is defined in ${first} and in ${second}. Say it all in one ` +
				`of them, and remove the other.`,
		);
		this.name = 'SiteDefinedTwice';
	}
}

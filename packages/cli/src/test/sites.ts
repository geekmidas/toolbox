/**
 * What `gkm test` finds out about a project's sites before the suite starts.
 *
 * A declared `StaticSite` is the whole of the opt-in: its screens are drawn in
 * happy-dom and its journeys opened in Chrome, so what either needs is checked
 * here — once, before a test runs — rather than found missing by the first
 * test that wants it.
 */

import { readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SiteSteps } from '@geekmidas/constructs/testing';
import type { ConstructManifest } from '@geekmidas/manifest';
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
const SITE_TEST_PACKAGES = ['@playwright/test', 'happy-dom'] as const;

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
		const missing = SITE_TEST_PACKAGES.filter(
			(name) => !packageFrom([dir, root], name),
		);
		if (missing.length > 0)
			throw new SiteTestsNeedPackages(id, missing, root, dir);
	}
}

/** Where a package is, as the first of these folders to have it would load it. */
export function packageFrom(
	folders: readonly string[],
	name: string,
): string | undefined {
	for (const folder of folders) {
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

/** A site's steps: the file, its export, and the site they are for. */
export interface SiteStepsSource {
	file: string;
	export: string;
	site: string;
}

/**
 * The sign-in steps in `test/sites/`, each matched to the site it was defined
 * with. A file with none, or for a site nobody declared, is refused rather
 * than skipped: either is a `signIn` no test would ever be handed.
 */
export async function siteStepsIn(
	folder: string,
	sites: readonly string[],
): Promise<SiteStepsSource[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return [];
			throw error;
		},
	);
	const found: SiteStepsSource[] = [];

	for (const entry of entries) {
		if (!entry.isFile() || !isModuleFile(entry.name)) continue;
		const file = join(folder, entry.name);
		const steps = Object.entries(
			(await import(pathToFileURL(file).href)) as Record<string, unknown>,
		).filter((named): named is [string, SiteSteps] => isSteps(named[1]));
		if (steps.length === 0) throw new SiteFileHasNoSteps(file);

		for (const [name, { site }] of steps) {
			if (!sites.includes(site)) throw new UnknownSiteFile(file, site, sites);
			const other = found.find((source) => source.site === site);
			if (other) throw new SiteDefinedTwice(site, other.file, file);
			found.push({ file, export: name, site });
		}
	}
	return found.sort((a, b) => (a.site < b.site ? -1 : 1));
}

/**
 * What `defineSite` returns. Told by its shape: importing the check would put
 * the whole harness on the start-up path of every `gkm` command.
 */
function isSteps(value: unknown): value is SiteSteps {
	const steps = value as Partial<SiteSteps> | null;
	return typeof steps?.site === 'string' && typeof steps.signIn === 'function';
}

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
export class SiteFileHasNoSteps extends GkmError {
	constructor(readonly file: string) {
		super(
			`${file} says how nobody signs in: it exports no \`defineSite(…)\`. ` +
				`Export \`defineSite(site, { async signIn({ page, mailbox }, person) { … } })\`, ` +
				`or move a helper out of ${DEFAULT_SITES_DIR}.`,
		);
		this.name = 'SiteFileHasNoSteps';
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

/** Two sets of sign-in steps for one site. */
export class SiteDefinedTwice extends GkmError {
	constructor(
		readonly site: string,
		readonly first: string,
		readonly second: string,
	) {
		super(
			`'${site}' has sign-in steps in ${first} and in ${second}. A site has ` +
				`one sign-in: keep one of them.`,
		);
		this.name = 'SiteDefinedTwice';
	}
}

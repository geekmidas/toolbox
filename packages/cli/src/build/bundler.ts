import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import type { Construct } from '@geekmidas/constructs';
import {
	bundleChunksDir,
	bundleExternals,
	externalsManifestName,
	importedPackages,
} from './native';

/**
 * Banner to inject into ESM bundle for CJS compatibility.
 * Creates a `require` function using Node's createRequire for packages
 * that internally use CommonJS require() for Node builtins.
 *
 * The import is aliased: the banner is text esbuild does not see, so it cannot
 * rename around it, and a bundled ESM package that imports `createRequire`
 * itself (OpenTelemetry 3's do) would otherwise declare the name twice.
 */
export const ESM_CJS_COMPAT_BANNER =
	'import { createRequire as __gkmCreateRequire } from "node:module"; const require = __gkmCreateRequire(import.meta.url);';

/**
 * Banner that makes a production bundle production when it runs, not only
 * when it was built.
 *
 * The bundle defines `process.env.NODE_ENV` as `"production"`, which replaces
 * the expression where it is written: `process.env[key]`, a destructured
 * `NODE_ENV` and envkit's `get('NODE_ENV')` still read the process's own
 * value. Run with `NODE_ENV=development`, half the app would think it was in
 * development. Setting it here makes every reader agree.
 *
 * `NODE_ENV` is how the code runs, not where: a deployed `dev` stage is a
 * production build, and the stage is `STAGE`. Hence the warning.
 *
 * In every chunk, because a module's imports run before its body: whichever
 * runs first sets it, and the rest find it set. A block, so its name cannot
 * meet one esbuild chose — the banner is text esbuild does not see.
 */
export const PRODUCTION_ENV_BANNER =
	'{ const __gkmNodeEnv = process.env.NODE_ENV; if (__gkmNodeEnv !== "production") { if (__gkmNodeEnv !== undefined) process.emitWarning(`NODE_ENV is "${__gkmNodeEnv}", but this is a production bundle, so it runs as "production". A deployed stage is STAGE, not NODE_ENV.`, "ProductionBundle"); process.env.NODE_ENV = "production"; } }';

export interface BundleOptions {
	/** Entry point file (e.g., .gkm/server/server.ts) */
	entryPoint: string;
	/** Output directory for bundled files */
	outputDir: string;
	/** The bundle's file name in `outputDir`. Defaults to `server.mjs`. */
	outfile?: string;
	/** Minify the output (default: true) */
	minify: boolean;
	/** Generate sourcemaps (default: false) */
	sourcemap: boolean;
	/**
	 * Packages to leave out of the bundle besides its native ones, which are
	 * always left out and recorded beside it — see `externalsManifestName`.
	 */
	external: string[];
	/** Stage for secrets injection (optional) */
	stage?: string;
	/** `--profile`: the AWS profile for the stage's account. */
	profile?: string;
	/** Constructs to validate environment variables for */
	constructs?: Construct[];
}

export interface BundleResult {
	/** Path to the bundled output */
	outputPath: string;
	/** Ephemeral master key for deployment (only if stage was provided) */
	masterKey?: string;
	/** What the bundle left out, at the version to install beside it. */
	externals: Record<string, string>;
}

/** The app a bundle is built for: the nearest `package.json` above its entry. */
function appRootOf(entryPoint: string): string {
	let dir = dirname(entryPoint);
	while (!existsSync(join(dir, 'package.json'))) {
		const parent = dirname(dir);
		if (parent === dir) return dirname(entryPoint);
		dir = parent;
	}
	return dir;
}

/**
 * The esbuild binary, resolved from this package rather than from PATH.
 *
 * It used to be `npx esbuild`, which is two assumptions: that esbuild is
 * installed somewhere npx can find, and that the *app's* directory is where to
 * look. Neither holds — the CLI did not depend on esbuild at all, so a deploy
 * run from an app that had not installed it failed at the bundle step with
 * `sh: esbuild: command not found`, after provisioning had already happened.
 *
 * The same fix `bin/gkm.mjs` makes for tsx: resolve from this package's own
 * `node_modules`, so the tool the CLI shells out to is the one it depends on.
 */
function esbuildBinary(): string {
	const require = createRequire(import.meta.url);

	try {
		// The package root, then its bin — `require.resolve('esbuild')` gives the
		// JS entry point, which is a library rather than the CLI.
		const pkg = require.resolve('esbuild/package.json');
		return join(dirname(pkg), 'bin', 'esbuild');
	} catch {
		// Better a PATH lookup than a hard failure: a project that installed
		// esbuild itself still works.
		return 'esbuild';
	}
}

/**
 * Collect the environment variables a build cannot proceed without.
 *
 * Uses the SnifferEnvironmentParser to detect which env vars each service
 * reads, and keeps only the ones it cannot do without. `markOptional` is what
 * separates them: the sniffer already knows which reads went through
 * `.optional()` or `.default()`, and asking for that distinction is the
 * difference between a build that stops and one that proceeds correctly.
 *
 * Without it, a key that is *absent by design* failed the build. A surface
 * publishes `AUTH_COOKIE_DOMAIN` only when there is a domain to widen a cookie
 * to — one host has nothing to share it with, so the derivation correctly
 * yields nothing, and Better Auth reads it as optional for exactly that
 * reason. Treating every sniffed read as required made the honest answer
 * indistinguishable from a missing secret.
 *
 * @param constructs - Array of constructs to analyze
 * @returns Deduplicated, sorted names of the required variables
 */
async function collectRequiredEnvVars(
	constructs: Construct[],
): Promise<string[]> {
	// A key read optionally by one construct and required by another stays
	// required: the strictest read is the one that fails at runtime, and taking
	// the union of the required reads is what says so.
	const required = new Set<string>();

	for (const construct of constructs) {
		for (const name of await construct.getEnvironment({ markOptional: true })) {
			if (!name.endsWith('?')) required.add(name);
		}
	}

	return Array.from(required).sort();
}

/**
 * Bundle the server application using esbuild.
 * Creates a fully standalone bundle with all dependencies included.
 *
 * @param options - Bundle configuration options
 * @returns Bundle result with output path and optional master key
 */

export async function bundleServer(
	options: BundleOptions,
): Promise<BundleResult> {
	const {
		entryPoint,
		outputDir,
		minify,
		sourcemap,
		external,
		stage,
		profile,
		constructs,
	} = options;

	// Ensure output directory exists
	await mkdir(outputDir, { recursive: true });

	const outfile = options.outfile ?? 'server.mjs';
	const mjsOutput = join(outputDir, outfile);

	// A package with native code loads a binary from beside its own source,
	// built for the platform it was installed on: inlined, it finds neither.
	// Every one the app could reach stays out of the bundle, and the ones the
	// bundle imports are installed for the image's platform at this version.
	const candidates = bundleExternals(appRootOf(entryPoint), external);
	const metafile = join(outputDir, `.${outfile}.meta.json`);

	// Split, so what the constructs load with `import()` — their optional
	// peers — is a chunk of its own. In one file esbuild wraps what a dynamic
	// import reaches in lazy initialisers, and keeps modules it would otherwise
	// drop: one re-exported with `export *` that sets up a CommonJS package
	// at its top. `@geekmidas/emailkit`'s one `render` carried all of React
	// Email that way, Prism and Tailwind included — a fifth of a server.
	// The previous build's chunks go first; their names are hashes.
	const chunks = bundleChunksDir(outfile);
	await rm(join(outputDir, chunks), { recursive: true, force: true });

	// Build command-line arguments for esbuild
	const args = [
		esbuildBinary(),
		entryPoint,
		'--bundle',
		'--platform=node',
		'--target=node26',
		'--format=esm',
		'--splitting',
		`--outdir=${outputDir}`,
		`--entry-names=${outfile.replace(/\.mjs$/, '')}`,
		`--chunk-names=${chunks}/[name]-[hash]`,
		'--out-extension:.js=.mjs',
		'--packages=bundle', // Bundle all dependencies for standalone output
		// CJS compatibility for packages like pino, and NODE_ENV made to agree
		// with the define below — in every chunk.
		`--banner:js=${ESM_CJS_COMPAT_BANNER} ${PRODUCTION_ENV_BANNER}`,
		`--metafile=${metafile}`,
		// A bundle is only ever built for production (`gkm build --production`).
		// Constant, NODE_ENV lets esbuild drop the development builds packages
		// like react-dom choose between at run time; PRODUCTION_ENV_BANNER makes
		// the process agree.
		'--define:process.env.NODE_ENV="production"',
	];

	if (minify) {
		// Names kept: an error's class name is what a log line's `err.type` and
		// a response's `name` say, and minified they read `_6`.
		args.push('--minify', '--keep-names');
	}

	if (sourcemap) {
		args.push('--sourcemap');
	}

	for (const ext of Object.keys(candidates)) {
		args.push(`--external:${ext}`);
	}

	// Handle secrets injection if stage is provided
	let masterKey: string | undefined;

	if (stage) {
		const {
			toEmbeddableSecrets,
			validateEnvironmentVariables,
			initStageSecrets,
		} = await import('../secrets/storage');
		const { FileSecretsStore, secretsStoreFor } = await import(
			'../secrets/store'
		);
		const { ConfigNotFound, loadWorkspaceSettings } = await import('../config');
		const { encryptSecrets, generateDefineOptions } = await import(
			'../secrets/encryption'
		);

		// The stage's own store — SSM or Secrets Manager for a deployed stage
		// kept there. Outside
		// any workspace nothing names one, so it is the file.
		const store = await loadWorkspaceSettings().then(
			(workspace) =>
				secretsStoreFor(workspace, stage, profile ? { profile } : {}),
			(error) => {
				if (error instanceof ConfigNotFound) {
					return new FileSecretsStore(process.cwd());
				}
				throw error;
			},
		);
		let secrets = await store.read(stage);

		if (!secrets) {
			// Auto-initialize secrets for the stage
			console.log(`  Initializing secrets for stage "${stage}"...`);
			secrets = initStageSecrets(stage);
			await store.write(stage, secrets);
			console.log(`  ✓ Created the "${stage}" secrets (${store.name})`);
		}

		// Validate environment variables if constructs are provided
		if (constructs && constructs.length > 0) {
			console.log('  Analyzing environment variable requirements...');
			const requiredVars = await collectRequiredEnvVars(constructs);

			if (requiredVars.length > 0) {
				const validation = validateEnvironmentVariables(requiredVars, secrets);

				if (!validation.valid) {
					const errorMessage = [
						`Missing environment variables for stage "${stage}":`,
						'',
						...validation.missing.map((v) => `  ❌ ${v}`),
						'',
						'To fix this, either:',
						`  1. Add the missing variables to the "${stage}" secrets using:`,
						`     gkm secrets:set <KEY> <VALUE> --stage ${stage}`,
						'',
						`  2. Or import from a JSON file:`,
						`     gkm secrets:import secrets.json --stage ${stage}`,
						'',
						'Required variables:',
						...validation.required.map((v) =>
							validation.missing.includes(v) ? `  ❌ ${v}` : `  ✓ ${v}`,
						),
					].join('\n');

					throw new Error(errorMessage);
				}

				console.log(
					`  ✓ All ${requiredVars.length} required environment variables found`,
				);
			}
		}

		// Convert to embeddable format and encrypt
		const embeddable = toEmbeddableSecrets(secrets);
		const encrypted = encryptSecrets(embeddable);
		masterKey = encrypted.masterKey;

		// Add define options for build-time injection using esbuild's --define:KEY=VALUE format
		const defines = generateDefineOptions(encrypted);
		for (const [key, value] of Object.entries(defines)) {
			// `value` is already a JS string literal; quoting it again would
			// embed the quotes, and the IV would not parse as hex.
			args.push(`--define:${key}=${value}`);
		}

		console.log(`  Secrets encrypted for stage "${stage}"`);
	} else {
		// Credentials encrypted elsewhere — an image build hands them in as a
		// BuildKit secret and writes them beside the app's `.gkm/server` — are
		// embedded as they are; whoever encrypted them holds the key. They sit
		// in the app's `.gkm`, however deep under it this bundle is written —
		// an app sharing its directory builds into `.gkm/server/<app>/dist`.
		const gkmDir = gkmDirOf(outputDir);
		const encryptedPath = join(gkmDir, 'credentials.enc');
		const ivPath = join(gkmDir, 'credentials.iv');
		if (existsSync(encryptedPath) && existsSync(ivPath)) {
			const { generateDefineOptions } = await import('../secrets/encryption');
			const defines = generateDefineOptions({
				encrypted: readFileSync(encryptedPath, 'utf-8').trim(),
				iv: readFileSync(ivPath, 'utf-8').trim(),
				masterKey: '',
			});
			for (const [key, value] of Object.entries(defines)) {
				args.push(`--define:${key}=${value}`);
			}
			console.log('  Embedded the encrypted credentials the build was given');
		}
	}

	try {
		// Run esbuild with command-line arguments
		const [cmd, ...cmdArgs] = args as [string, ...string[]];
		const result = spawnSync(cmd, cmdArgs, {
			cwd: process.cwd(),
			stdio: 'inherit',
			shell: process.platform === 'win32', // Only use shell on Windows for npx resolution
		});

		if (result.error) {
			throw result.error;
		}
		if (result.status !== 0) {
			throw new Error(`esbuild exited with code ${result.status}`);
		}

		// Add shebang to the bundled file
		const { readFile } = await import('node:fs/promises');
		const content = await readFile(mjsOutput, 'utf-8');
		if (!content.startsWith('#!')) {
			await writeFile(mjsOutput, `#!/usr/bin/env node\n${content}`);
		}
		// An image copies the chunks with the entry, chunks or none.
		await mkdir(join(outputDir, chunks), { recursive: true });
	} catch (error) {
		throw new Error(
			`Failed to bundle server: ${error instanceof Error ? error.message : 'Unknown error'}`,
		);
	}

	// Declared ones always; a native package only where the bundle imports it
	// — an app that depends on `@geekmidas/cli` reaches esbuild, and never
	// runs it.
	const imported = importedPackages(metafile);
	await rm(metafile, { force: true });
	const externals = Object.fromEntries(
		Object.entries(candidates).filter(
			([name]) => external.includes(name) || imported.has(name),
		),
	);
	await writeFile(
		join(outputDir, externalsManifestName(outfile)),
		`${JSON.stringify({ private: true, dependencies: externals }, null, 2)}\n`,
	);
	if (Object.keys(externals).length > 0) {
		console.log(
			`  Left out of the bundle, installed beside it: ${Object.keys(externals).join(', ')}`,
		);
	}

	return {
		outputPath: mjsOutput,
		masterKey,
		externals,
	};
}

/**
 * The `.gkm` directory a bundle's output is under: the nearest ancestor of
 * that name, else two levels up, where `.gkm/server/dist` puts it.
 */
function gkmDirOf(outputDir: string): string {
	for (let dir = resolve(outputDir); dir !== dirname(dir); dir = dirname(dir)) {
		if (basename(dir) === '.gkm') return dir;
	}
	return join(outputDir, '..', '..');
}

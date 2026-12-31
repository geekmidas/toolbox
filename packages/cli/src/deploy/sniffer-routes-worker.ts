/**
 * Subprocess worker for route-based app sniffing.
 *
 * This script is executed in a subprocess with tsx loader,
 * which handles TypeScript compilation and path alias resolution.
 *
 * Usage:
 *   node --import tsx ./sniffer-routes-worker.ts "/path/to/app" "./src/endpoints/**\/*.ts"
 *
 * Output (JSON to stdout):
 *   { "environment": { ... }, "error": null }
 */

import { isRunnableConstruct } from '@geekmidas/constructs';
import { type Environment, mergeEnvironmentReads } from '@geekmidas/manifest';
import fg from 'fast-glob';
import { constructFileOptions } from '../constructFiles.js';

// Get args from command line
const appPathArg = process.argv[2];
const routesPatternArg = process.argv[3];

if (!appPathArg || !routesPatternArg) {
	console.log(
		JSON.stringify({
			environment: {},
			error: 'App path and routes pattern are required',
		}),
	);
	process.exit(1);
}

// After validation, these are guaranteed to be strings
const appPath: string = appPathArg;
const routesPattern: string = routesPatternArg;

/**
 * Main sniffing function
 */
async function sniff(): Promise<void> {
	const environments: Environment[] = [];
	let error: string | null = null;

	try {
		// Find all route files matching the pattern
		const files = await fg(routesPattern, {
			...constructFileOptions,
			cwd: appPath,
			absolute: true,
		});

		// Import each route file and find constructs
		for (const file of files) {
			try {
				const module = await import(file);

				// Check all exports for constructs
				for (const [, exportValue] of Object.entries(module)) {
					if (isRunnableConstruct(exportValue)) {
						try {
							environments.push(await exportValue.getEnvironment());
						} catch {
							// Individual construct may fail, continue with others
						}
					}
				}
			} catch (e) {
				// Log import errors but continue with other files
				const msg = e instanceof Error ? e.message : String(e);
				console.error(`[sniffer] Failed to import ${file}: ${msg}`);
			}
		}
	} catch (e) {
		error = e instanceof Error ? e.message : String(e);
	}

	// Output result as JSON (last line of stdout)

	console.log(
		JSON.stringify({
			environment: mergeEnvironmentReads(...environments),
			error,
		}),
	);
}

// Handle unhandled rejections
process.on('unhandledRejection', () => {
	// Silently ignore - we only care about env var capture
});

// Run the sniffer
sniff().catch((e) => {
	console.log(
		JSON.stringify({ environment: {}, error: e.message || String(e) }),
	);
	process.exit(1);
});

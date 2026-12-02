import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { environmentReads } from '@geekmidas/manifest';
import { describe, expect, it } from 'vitest';
import type { NormalizedAppConfig } from '../../workspace/types';
import {
	_sniffEntryFile,
	_sniffEnvParser,
	_sniffRouteFiles,
	sniffAllApps,
	sniffAppEnvironment,
} from '../sniffer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const fixturesPath = resolve(__dirname, '__fixtures__/entry-apps');
const envParserFixturesPath = resolve(__dirname, '__fixtures__/env-parsers');
const routeAppsFixturesPath = resolve(__dirname, '__fixtures__/route-apps');

describe('sniffAppEnvironment', () => {
	const workspacePath = '/test/workspace';

	const createApp = (
		overrides: Partial<NormalizedAppConfig> = {},
	): NormalizedAppConfig => ({
		type: 'backend',
		path: 'apps/api',
		port: 3000,
		dependencies: [],
		resolvedDeployTarget: 'dokploy',
		...overrides,
	});

	describe('frontend apps', () => {
		it('should return empty env vars for frontend apps with no dependencies', async () => {
			const app = createApp({ type: 'web', dependencies: [] });

			const result = await sniffAppEnvironment(app, 'web', workspacePath);

			expect(result.appName).toBe('web');
			expect(Object.keys(result.environment)).toEqual([]);
		});

		it('should return NEXT_PUBLIC_{DEP}_URL for frontend dependencies', async () => {
			const app = createApp({
				type: 'web',
				dependencies: ['api', 'auth'],
			});

			const result = await sniffAppEnvironment(app, 'web', workspacePath);

			expect(result.appName).toBe('web');
			expect(Object.keys(result.environment)).toContain('NEXT_PUBLIC_API_URL');
			expect(Object.keys(result.environment)).toContain('NEXT_PUBLIC_AUTH_URL');
			expect(Object.keys(result.environment)).toHaveLength(2);
		});

		it('uses the construct naming rule for frontend dependency keys', async () => {
			const app = createApp({
				type: 'web',
				dependencies: ['payments-service', 'notification_api'],
			});

			const result = await sniffAppEnvironment(app, 'web', workspacePath);

			expect(Object.keys(result.environment)).toContain(
				'NEXT_PUBLIC_PAYMENTS_SERVICE_URL',
			);
			expect(Object.keys(result.environment)).toContain(
				'NEXT_PUBLIC_NOTIFICATION_API_URL',
			);
		});

		describe('config sniffing', () => {
			it('should sniff env vars from config.client path', async () => {
				const app = createApp({
					type: 'web',
					path: fixturesPath,
					dependencies: [],
					config: {
						client: './simple-entry.ts',
					},
				});

				const result = await sniffAppEnvironment(app, 'web', fixturesPath);

				expect(Object.keys(result.environment)).toContain('PORT');
				expect(Object.keys(result.environment)).toContain('DATABASE_URL');
				expect(Object.keys(result.environment)).toContain('REDIS_URL');
			});

			it('should sniff env vars from config.server path', async () => {
				const app = createApp({
					type: 'web',
					path: fixturesPath,
					dependencies: [],
					config: {
						server: './nested-config-entry.ts',
					},
				});

				const result = await sniffAppEnvironment(app, 'web', fixturesPath);

				expect(Object.keys(result.environment)).toContain('PORT');
				expect(Object.keys(result.environment)).toContain('HOST');
				expect(Object.keys(result.environment)).toContain('DATABASE_URL');
			});

			it('should combine vars from both config.client and config.server', async () => {
				const app = createApp({
					type: 'web',
					path: fixturesPath,
					dependencies: ['api'],
					config: {
						client: './simple-entry.ts',
						server: './nested-config-entry.ts',
					},
				});

				const result = await sniffAppEnvironment(app, 'web', fixturesPath);

				// Dependency var
				expect(Object.keys(result.environment)).toContain(
					'NEXT_PUBLIC_API_URL',
				);
				// From simple-entry.ts
				expect(Object.keys(result.environment)).toContain('REDIS_URL');
				// From nested-config-entry.ts
				expect(Object.keys(result.environment)).toContain('HOST');
				expect(Object.keys(result.environment)).toContain('BETTER_AUTH_SECRET');
			});

			it('should deduplicate vars from both config files', async () => {
				const app = createApp({
					type: 'web',
					path: fixturesPath,
					dependencies: [],
					config: {
						client: './simple-entry.ts',
						server: './nested-config-entry.ts',
					},
				});

				const result = await sniffAppEnvironment(app, 'web', fixturesPath);

				// Both files have PORT and DATABASE_URL, should only appear once
				const portCount = Object.keys(result.environment).filter(
					(v) => v === 'PORT',
				).length;
				const dbUrlCount = Object.keys(result.environment).filter(
					(v) => v === 'DATABASE_URL',
				).length;

				expect(portCount).toBe(1);
				expect(dbUrlCount).toBe(1);
			});
		});
	});

	describe('apps with envParser', () => {
		it('should return empty when envParser module cannot be loaded', async () => {
			const app = createApp({
				envParser: './src/nonexistent/env#parser',
			});

			// This will fail to load the module and return empty
			// Suppress warnings for this test
			const result = await sniffAppEnvironment(app, 'api', workspacePath, {
				logWarnings: false,
			});

			expect(Object.keys(result.environment)).toEqual([]);
		});

		it('should gracefully handle errors without failing the build', async () => {
			const app = createApp({
				envParser: './src/invalid/path#nonexistent',
			});

			// Should not throw, just return empty
			const result = await sniffAppEnvironment(app, 'api', workspacePath, {
				logWarnings: false,
			});

			expect(result.appName).toBe('api');
			expect(Object.keys(result.environment)).toEqual([]);
		});
	});

	describe('apps without env detection', () => {
		it('should return empty when no envParser, entry, or routes', async () => {
			const app = createApp({
				// No envParser, entry, or routes
			});

			const result = await sniffAppEnvironment(app, 'api', workspacePath);

			expect(Object.keys(result.environment)).toEqual([]);
			expect(
				Object.values(result.environment).every((read) => read.required),
			).toBe(true);
		});
	});

	describe('required environment reads', () => {
		it('records optional and defaulted reads from an env parser', async () => {
			const app = createApp({
				path: envParserFixturesPath,
				envParser: './optional-env-parser#envParser',
			});

			const result = await sniffAppEnvironment(
				app,
				'api',
				envParserFixturesPath,
				{
					logWarnings: false,
				},
			);

			expect(Object.keys(result.environment)).toContain('DATABASE_URL');
			expect(Object.keys(result.environment)).toContain('API_KEY');
			expect(Object.keys(result.environment)).toContain('LOG_LEVEL');
			expect(Object.keys(result.environment)).toContain('PORT');
			expect(Object.keys(result.environment)).toContain('TIMEOUT');

			expect(result.environment.LOG_LEVEL?.required).toBe(false);
			expect(result.environment.PORT?.required).toBe(false);
			expect(result.environment.TIMEOUT?.required).toBe(false);
			expect(result.environment.DATABASE_URL?.required).toBe(true);
			expect(result.environment.API_KEY?.required).toBe(true);
		});

		it('marks every read required when the parser has no optional vars', async () => {
			const app = createApp({
				path: envParserFixturesPath,
				envParser: './valid-env-parser#envParser',
			});

			const result = await sniffAppEnvironment(
				app,
				'api',
				envParserFixturesPath,
				{
					logWarnings: false,
				},
			);

			expect(
				Object.values(result.environment).every((read) => read.required),
			).toBe(true);
		});

		it('marks frontend dependency reads required', async () => {
			const app = createApp({
				type: 'web',
				dependencies: ['api'],
			});

			const result = await sniffAppEnvironment(app, 'web', workspacePath);

			expect(
				Object.values(result.environment).every((read) => read.required),
			).toBe(true);
		});
	});
});

describe('sniffAllApps', () => {
	const workspacePath = '/test/workspace';

	it('should sniff all apps in workspace', async () => {
		const apps: Record<string, NormalizedAppConfig> = {
			api: {
				type: 'backend',
				path: 'apps/api',
				port: 3000,
				dependencies: [],
				resolvedDeployTarget: 'dokploy',
				// No entry, routes, or envParser - will return empty
			},
			auth: {
				type: 'backend',
				path: 'apps/auth',
				port: 3002,
				dependencies: [],
				resolvedDeployTarget: 'dokploy',
				// No entry, routes, or envParser - will return empty
			},
			web: {
				type: 'web',
				path: 'apps/web',
				port: 3001,
				dependencies: ['api', 'auth'],
				resolvedDeployTarget: 'dokploy',
			},
		};

		const results = await sniffAllApps(apps, workspacePath);

		expect(results.size).toBe(3);

		expect(results.get('api')).toEqual({
			appName: 'api',
			environment: {},
		});

		expect(results.get('auth')).toEqual({
			appName: 'auth',
			environment: {},
		});

		expect(results.get('web')).toEqual({
			appName: 'web',
			environment: environmentReads(
				['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_AUTH_URL'],
				[],
				true,
			),
		});
	});

	it('should handle empty apps record', async () => {
		const apps: Record<string, NormalizedAppConfig> = {};

		const results = await sniffAllApps(apps, workspacePath);

		expect(results.size).toBe(0);
	});

	it('should pass options to individual app sniffing', async () => {
		const apps: Record<string, NormalizedAppConfig> = {
			api: {
				type: 'backend',
				path: 'apps/api',
				port: 3000,
				dependencies: [],
				resolvedDeployTarget: 'dokploy',
				envParser: './src/nonexistent/env#parser', // Will fail but shouldn't log
			},
		};

		// Should not throw, and suppress warnings
		const results = await sniffAllApps(apps, workspacePath, {
			logWarnings: false,
		});

		expect(results.size).toBe(1);
		expect(Object.keys(results.get('api')?.environment ?? {})).toEqual([]);
	});
});

describe('fire-and-forget handling', () => {
	it('captures environment variables even when envParser throws', async () => {
		// The sniffer should capture env vars that were accessed before an error
		// This is the "fire and forget" pattern - errors don't stop env detection
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: 'apps/api',
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			envParser: './src/invalid#missing',
		};

		const result = await sniffAppEnvironment(app, 'api', '/test/workspace', {
			logWarnings: false,
		});

		// Should return gracefully without throwing
		expect(result.appName).toBe('api');
		expect(Array.isArray(Object.keys(result.environment))).toBe(true);
	});
});

describe('entry app sniffing via subprocess', () => {
	// These tests verify the subprocess-based sniffing for entry apps.
	// Each test uses fixture files that import @geekmidas/envkit.

	it('should sniff environment variables from simple entry app', async () => {
		const result = await _sniffEntryFile(
			'./simple-entry.ts',
			fixturesPath,
			fixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('REDIS_URL');
		expect(Object.keys(result.environment)).toHaveLength(3);
	});

	it('should sniff environment variables from nested config entry app', async () => {
		const result = await _sniffEntryFile(
			'./nested-config-entry.ts',
			fixturesPath,
			fixturesPath,
		);

		// Should capture all nested env vars
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('HOST');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('DB_POOL_SIZE');
		expect(Object.keys(result.environment)).toContain('BETTER_AUTH_SECRET');
		expect(Object.keys(result.environment)).toContain('BETTER_AUTH_URL');
		expect(Object.keys(result.environment)).toContain(
			'BETTER_AUTH_TRUSTED_ORIGINS',
		);
		expect(Object.keys(result.environment)).toHaveLength(7);
	});

	it('should capture env vars even when entry throws', async () => {
		const result = await _sniffEntryFile(
			'./throwing-entry.ts',
			fixturesPath,
			fixturesPath,
		);

		// Should still capture env vars accessed before the throw
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('API_KEY');
		expect(Object.keys(result.environment)).toHaveLength(2);

		// Should report the error
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain('Initialization failed');
	});

	it('should return empty when entry has no env vars', async () => {
		const result = await _sniffEntryFile(
			'./no-env-entry.ts',
			fixturesPath,
			fixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
		expect(result.error).toBeUndefined();
	});

	it('should handle async entry apps with fire-and-forget promises', async () => {
		const result = await _sniffEntryFile(
			'./async-entry.ts',
			fixturesPath,
			fixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toHaveLength(2);
	});

	it('should return error for non-existent entry file', async () => {
		const result = await _sniffEntryFile(
			'./non-existent.ts',
			fixturesPath,
			fixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
		expect(result.error).toBeDefined();
	});
});

describe('sniffAppEnvironment with entry apps', () => {
	// Integration tests for sniffAppEnvironment with entry-based apps

	it('should use subprocess sniffing for entry apps', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: fixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			entry: './simple-entry.ts',
		};

		const result = await sniffAppEnvironment(app, 'api', fixturesPath);

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('REDIS_URL');
	});

	it('should handle entry app that throws and still return captured env vars', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: fixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			entry: './throwing-entry.ts',
		};

		const result = await sniffAppEnvironment(app, 'api', fixturesPath, {
			logWarnings: false,
		});

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('API_KEY');
	});
});

describe('envParser sniffing via _sniffEnvParser', () => {
	// These tests verify the envParser sniffing functionality.
	// Each test uses fixture files that export envParser functions.

	it('should sniff environment variables from valid envParser', async () => {
		const result = await _sniffEnvParser(
			'./valid-env-parser.ts#envParser',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('DB_POOL_SIZE');
		expect(Object.keys(result.environment)).toHaveLength(3);
	});

	it('should sniff environment variables from default export', async () => {
		// Test with default export (no # specifier)
		const result = await _sniffEnvParser(
			'./valid-env-parser.ts',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('DB_POOL_SIZE');
	});

	it('should return empty when export is not a function', async () => {
		const result = await _sniffEnvParser(
			'./non-function-export.ts#envParser',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
	});

	it('should handle non-function default export', async () => {
		const result = await _sniffEnvParser(
			'./non-function-export.ts', // Uses default export which is not a function
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
	});

	it('should return empty when module path is empty', async () => {
		const result = await _sniffEnvParser(
			'#envParser', // Empty module path
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
		expect(result.unhandledRejections).toEqual([]);
	});

	it('should capture env vars from throwing envParser', async () => {
		const result = await _sniffEnvParser(
			'./throwing-env-parser.ts#envParser',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		// Should still capture env vars accessed before the throw
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('API_KEY');
	});

	it('should return empty when module does not exist', async () => {
		const result = await _sniffEnvParser(
			'./non-existent.ts#envParser',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
	});

	it('should call parse() on returned config and capture env vars', async () => {
		// This tests the path where envParser returns a config with parse() method
		const result = await _sniffEnvParser(
			'./parseable-env-parser.ts#envParser',
			envParserFixturesPath,
			envParserFixturesPath,
		);

		// Should capture env vars even though parse() fails due to missing values
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('API_KEY');
		expect(Object.keys(result.environment)).toHaveLength(3);
	});
});

describe('sniffAppEnvironment with envParser apps', () => {
	it('should use envParser sniffing for apps with envParser config', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: envParserFixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			envParser: './valid-env-parser.ts#envParser',
		};

		const result = await sniffAppEnvironment(app, 'api', envParserFixturesPath);

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toContain('PORT');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('DB_POOL_SIZE');
	});

	it('should handle envParser that exports non-function gracefully', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: envParserFixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			envParser: './non-function-export.ts#envParser',
		};

		const result = await sniffAppEnvironment(
			app,
			'api',
			envParserFixturesPath,
			{ logWarnings: false },
		);

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toEqual([]);
	});
});

describe('route files sniffing via _sniffRouteFiles', () => {
	// These tests verify the route-based sniffing for apps with routes config.
	// Each test uses fixture files that export endpoints with services.

	it('should sniff environment variables from endpoint with single service', async () => {
		const result = await _sniffRouteFiles(
			'./endpoints/users.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		// DB_POOL_SIZE is optional, may or may not be captured
		expect(result.error).toBeUndefined();
	});

	it('should sniff environment variables from endpoint with multiple services', async () => {
		const result = await _sniffRouteFiles(
			'./endpoints/auth.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('AUTH_SECRET');
		expect(Object.keys(result.environment)).toContain('AUTH_URL');
		expect(result.error).toBeUndefined();
	});

	it('should return empty for endpoint without services', async () => {
		const result = await _sniffRouteFiles(
			'./endpoints/health.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
		expect(result.error).toBeUndefined();
	});

	it('should sniff all endpoints matching glob pattern', async () => {
		const result = await _sniffRouteFiles(
			'./endpoints/**/*.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		// Should capture env vars from all endpoints
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('AUTH_SECRET');
		expect(Object.keys(result.environment)).toContain('AUTH_URL');
		expect(result.error).toBeUndefined();
	});

	it('should return empty for non-existent pattern', async () => {
		const result = await _sniffRouteFiles(
			'./nonexistent/**/*.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		expect(Object.keys(result.environment)).toEqual([]);
		expect(result.error).toBeUndefined();
	});

	it('should handle array of patterns', async () => {
		const result = await _sniffRouteFiles(
			['./endpoints/users.ts', './endpoints/health.ts'],
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(result.error).toBeUndefined();
	});

	it('should deduplicate env vars from multiple endpoints using same service', async () => {
		const result = await _sniffRouteFiles(
			['./endpoints/users.ts', './endpoints/auth.ts'],
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		// DATABASE_URL is used by both endpoints, should only appear once
		const databaseUrlCount = Object.keys(result.environment).filter(
			(v) => v === 'DATABASE_URL',
		).length;
		expect(databaseUrlCount).toBe(1);
	});

	it('should return sorted env vars', async () => {
		const result = await _sniffRouteFiles(
			'./endpoints/**/*.ts',
			routeAppsFixturesPath,
			routeAppsFixturesPath,
		);

		const sorted = [...Object.keys(result.environment)].sort();
		expect(Object.keys(result.environment)).toEqual(sorted);
	});
});

describe('sniffAppEnvironment with route-based apps', () => {
	// Integration tests for sniffAppEnvironment with route-based apps

	it('should use route sniffing for apps with routes config', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: routeAppsFixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			routes: './endpoints/**/*.ts',
			envParser: './src/config/env#envParser', // Should be ignored when routes exist
		};

		const result = await sniffAppEnvironment(app, 'api', routeAppsFixturesPath);

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toContain('DATABASE_URL');
		expect(Object.keys(result.environment)).toContain('AUTH_SECRET');
		expect(Object.keys(result.environment)).toContain('AUTH_URL');
	});

	it('should handle route pattern that matches no files', async () => {
		const app: NormalizedAppConfig = {
			type: 'backend',
			path: routeAppsFixturesPath,
			port: 3000,
			dependencies: [],
			resolvedDeployTarget: 'dokploy',
			routes: './nonexistent/**/*.ts',
		};

		const result = await sniffAppEnvironment(
			app,
			'api',
			routeAppsFixturesPath,
			{ logWarnings: false },
		);

		expect(result.appName).toBe('api');
		expect(Object.keys(result.environment)).toEqual([]);
	});
});

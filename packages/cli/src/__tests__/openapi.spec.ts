import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
	dependenciesOf,
	problemTypeBaseKey,
	providedKeyFor,
} from '@geekmidas/manifest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discover } from '../reconcile/discover';
import type { GkmConfig } from '../types';
import {
	cleanupDir,
	createMockEndpointFile,
	createSurfaceFile,
	createTempDir,
	createTestFile,
} from './test-helpers';

const spawnCalls: Array<{ cmd: string; args: string[]; cwd: string }> = [];
let mockSpawnExitCode = 0;

vi.mock('node:child_process', async (importOriginal) => {
	const actual = await importOriginal<typeof import('node:child_process')>();
	return {
		...actual,
		spawn: vi.fn((cmd: string, args: string[], opts: any) => {
			spawnCalls.push({ cmd, args: args ?? [], cwd: opts?.cwd ?? '' });
			const child: any = {
				on(event: string, cb: (code?: number) => void) {
					if (event === 'close') queueMicrotask(() => cb(mockSpawnExitCode));
					return child;
				},
			};
			return child;
		}),
	};
});

const {
	generateOpenApiFrom,
	openApiPathFor,
	openapiCommand,
	resolveOpenApiConfig,
} = await import('../openapi');

describe('resolveOpenApiConfig', () => {
	const baseConfig: GkmConfig = {
		stages: { local: 'development', deployed: ['production'] },
		constructs: './src/endpoints/**/*.ts',
	};

	it('should return disabled when openapi is false', () => {
		const result = resolveOpenApiConfig({ ...baseConfig, openapi: false });
		expect(result).toEqual({ enabled: false });
	});

	it('should return enabled with defaults when openapi is true', () => {
		const result = resolveOpenApiConfig({ ...baseConfig, openapi: true });
		expect(result).toEqual({
			enabled: true,
			title: 'API Documentation',
			version: '1.0.0',
			description: 'Auto-generated API documentation from endpoints',
		});
	});

	it('should return enabled by default when openapi is undefined', () => {
		const result = resolveOpenApiConfig({ ...baseConfig });
		expect(result.enabled).toBe(true);
	});

	it('should use custom config values when provided', () => {
		const result = resolveOpenApiConfig({
			...baseConfig,
			openapi: {
				enabled: true,
				title: 'My API',
				version: '2.0.0',
				description: 'Custom description',
			},
		});
		expect(result).toEqual({
			enabled: true,
			title: 'My API',
			version: '2.0.0',
			description: 'Custom description',
		});
	});

	it('should use defaults for missing optional config values', () => {
		const result = resolveOpenApiConfig({
			...baseConfig,
			openapi: { enabled: true },
		});
		expect(result).toEqual({
			enabled: true,
			title: 'API Documentation',
			version: '1.0.0',
			description: 'Auto-generated API documentation from endpoints',
		});
	});

	it('should be enabled by default when object provided without enabled field', () => {
		const result = resolveOpenApiConfig({
			...baseConfig,
			openapi: { title: 'Custom Title' },
		});
		expect(result.enabled).toBe(true);
	});
});

describe('generateOpenApi', () => {
	let tempDir: string;
	const originalCwd = process.cwd();

	beforeEach(async () => {
		tempDir = realpathSync(await createTempDir('openapi-gen-'));
		// Change to temp dir so output goes there
		process.chdir(tempDir);
	});

	afterEach(async () => {
		process.chdir(originalCwd);
		await cleanupDir(tempDir);
		vi.restoreAllMocks();
	});

	it('should return null when openapi is disabled', async () => {
		const routes = './src/endpoints/**/*.ts';
		const openapi = false;

		const result = await generateOpenApiFrom(routes, { openapi });
		expect(result).toBeNull();
	});

	it('should return null when no endpoints are found', async () => {
		// Path doesn't exist.
		const result = await generateOpenApiFrom('./src/endpoints/**/*.ts', {
			openapi: { enabled: true },
		});
		expect(result).toBeNull();
	});

	it('names the spec after the surface that serves it', async () => {
		await createMockEndpointFile(tempDir, 'test.ts', 'test', '/test', 'GET');

		const routes = `${tempDir}/**/*.ts`;
		const openapi = { enabled: true };

		const result = await generateOpenApiFrom(routes, { openapi, silent: true });

		expect(result).not.toBeNull();
		expect(result?.endpointCount).toBe(1);
		expect(result?.outputPath).toBe(join(tempDir, openApiPathFor('Test')));
		expect(existsSync(join(tempDir, openApiPathFor('Test')))).toBe(true);
	});

	it('cuts one spec per surface, not one per directory', async () => {
		// The case this replaces: two surfaces whose endpoints sit side by side
		// produced a single spec describing both, under a filename that named
		// neither. The directory is not the surface.
		const twoSurfaces = `
import { z } from 'zod';
import { RestApi } from '@geekmidas/constructs/rest-api';

const api = new RestApi('Api', { path: '.', defaultAuthorizer: 'none' });
const webhooks = new RestApi('Webhooks', { path: '.', defaultAuthorizer: 'none' });

export const listUsers = api
  .get('/users')
  .output(z.object({ ok: z.boolean() }))
  .handle(async () => ({ ok: true }));

export const receive = webhooks
  .post('/hooks/stripe')
  .output(z.object({ ok: z.boolean() }))
  .handle(async () => ({ ok: true }));
`;
		await createTestFile(tempDir, 'both.ts', twoSurfaces);

		const routes = `${tempDir}/**/*.ts`;
		const openapi = { enabled: true };

		const result = await generateOpenApiFrom(routes, { openapi, silent: true });

		expect(result?.endpointCount).toBe(2);
		expect(result?.outputPaths).toHaveLength(2);
		expect(existsSync(join(tempDir, openApiPathFor('Api')))).toBe(true);
		expect(existsSync(join(tempDir, openApiPathFor('Webhooks')))).toBe(true);

		// And each one describes only its own routes.
		const api = await readFile(join(tempDir, openApiPathFor('Api')), 'utf-8');
		const hooks = await readFile(
			join(tempDir, openApiPathFor('Webhooks')),
			'utf-8',
		);

		expect(api).toContain('/users');
		expect(api).not.toContain('/hooks/stripe');
		expect(hooks).toContain('/hooks/stripe');
		expect(hooks).not.toContain('/users');
	});

	it('kebab-cases a multi-word surface, as every physical name is', async () => {
		const content = `
import { z } from 'zod';
import { RestApi } from '@geekmidas/constructs/rest-api';

const adminApi = new RestApi('AdminApi', { path: '.', defaultAuthorizer: 'none' });

export const listAll = adminApi
  .get('/admin/users')
  .output(z.object({ ok: z.boolean() }))
  .handle(async () => ({ ok: true }));
`;
		await createTestFile(tempDir, 'admin.ts', content);

		const result = await generateOpenApiFrom(`${tempDir}/**/*.ts`, {
			openapi: { enabled: true },
			silent: true,
		});

		expect(result?.outputPaths).toEqual([
			join(tempDir, './.gkm/client/admin-api.ts'),
		]);
	});

	it('should generate TypeScript content', async () => {
		await createMockEndpointFile(tempDir, 'test.ts', 'test', '/test', 'GET');

		const routes = `${tempDir}/**/*.ts`;
		const openapi = { enabled: true };

		await generateOpenApiFrom(routes, { openapi, silent: true });

		const content = await readFile(
			join(tempDir, openApiPathFor('Test')),
			'utf-8',
		);
		expect(content).toContain('// Auto-generated by @geekmidas/cli');
		expect(content).toContain('export const securitySchemes');
		expect(content).toContain('export interface paths');
	});

	it('should log no endpoints message when none found', async () => {
		const routes = `${tempDir}/nonexistent/**/*.ts`;
		const openapi = { enabled: true };

		const consoleSpy = vi.spyOn(console, 'log');
		const result = await generateOpenApiFrom(routes, { openapi });

		expect(result).toBeNull();
		expect(consoleSpy).toHaveBeenCalledWith(
			'No valid endpoints found for OpenAPI generation',
		);
	});
});

describe('openapiCommand', () => {
	let tempDir: string;
	const originalCwd = process.cwd();

	beforeEach(async () => {
		tempDir = realpathSync(await createTempDir('openapi-cmd-'));
	});

	afterEach(async () => {
		process.chdir(originalCwd);
		// Clean up any generated .gkm folder in current directory
		await rm(join(originalCwd, '.gkm'), { recursive: true, force: true });
		await cleanupDir(tempDir);
		vi.restoreAllMocks();
	});

	it('should generate an OpenAPI client per surface', async () => {
		await createMockEndpointFile(
			tempDir,
			'test.ts',
			'testEndpoint',
			'/test',
			'GET',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		// Change to temp dir so output goes there
		process.chdir(tempDir);

		await openapiCommand({ cwd: tempDir });

		const outputPath = join(tempDir, openApiPathFor('Test'));
		expect(existsSync(outputPath)).toBe(true);

		const content = await readFile(outputPath, 'utf-8');
		expect(content).toContain('// Auto-generated by @geekmidas/cli');
	});

	it('should enable openapi with defaults when not configured', async () => {
		await createMockEndpointFile(
			tempDir,
			'test.ts',
			'testEndpoint',
			'/test',
			'GET',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
			}),
		);

		process.chdir(tempDir);
		const consoleSpy = vi.spyOn(console, 'log');

		await openapiCommand({ cwd: tempDir });

		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('Found 1 endpoints'),
		);
		expect(existsSync(join(tempDir, openApiPathFor('Test')))).toBe(true);
	});

	it('should include endpoint auth map', async () => {
		await createMockEndpointFile(
			tempDir,
			'getUser.ts',
			'getUser',
			'/users/:id',
			'GET',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);

		await openapiCommand({ cwd: tempDir });

		const content = await readFile(
			join(tempDir, openApiPathFor('Test')),
			'utf-8',
		);
		expect(content).toContain('endpointAuth');
		expect(content).toContain("'GET /users/{id}'");
	});

	it('should handle no endpoints found', async () => {
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/nonexistent/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);
		const consoleSpy = vi.spyOn(console, 'log');

		await openapiCommand({ cwd: tempDir });

		// `openapi` configures one process, so this is a single app — one whose
		// glob matched nothing, which is what it says. (It was read as a
		// workspace, with `openapi` silently dropped, until the workspace schema
		// became strict.)
		expect(consoleSpy).toHaveBeenCalledWith(
			'No valid endpoints found for OpenAPI generation',
		);
	});

	it('should generate with multiple endpoints', async () => {
		await createMockEndpointFile(
			tempDir,
			'getUsers.ts',
			'getUsers',
			'/users',
			'GET',
		);
		await createMockEndpointFile(
			tempDir,
			'createUser.ts',
			'createUser',
			'/users',
			'POST',
		);
		await createMockEndpointFile(
			tempDir,
			'deleteUser.ts',
			'deleteUser',
			'/users/:id',
			'DELETE',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);
		const consoleSpy = vi.spyOn(console, 'log');

		await openapiCommand({ cwd: tempDir });

		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('Found 3 endpoints'),
		);
	});

	it('should create .gkm directory if it does not exist', async () => {
		await createMockEndpointFile(
			tempDir,
			'endpoint.ts',
			'testEndpoint',
			'/test',
			'GET',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);

		await openapiCommand({ cwd: tempDir });

		expect(existsSync(join(tempDir, '.gkm'))).toBe(true);
		expect(existsSync(join(tempDir, openApiPathFor('Test')))).toBe(true);
	});

	it('should throw error when config loading fails', async () => {
		process.chdir(tempDir);

		// No config file at all, which is not something to carry on from.
		await expect(openapiCommand({ cwd: tempDir })).rejects.toThrow(
			/OpenAPI generation failed/,
		);
	});

	it('should throw error for invalid TypeScript files', async () => {
		await createTestFile(
			tempDir,
			'invalid.ts',
			'this is not valid typescript {[}]',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);

		// A single app's endpoints are what it generates from, so a file among
		// them that does not parse is the failure, not something to skip.
		await expect(openapiCommand({ cwd: tempDir })).rejects.toThrow(
			'OpenAPI generation failed',
		);
	});

	it('should log generation success', async () => {
		await createMockEndpointFile(
			tempDir,
			'endpoint.ts',
			'testEndpoint',
			'/test',
			'GET',
		);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);
		const consoleSpy = vi.spyOn(console, 'log');

		await openapiCommand({ cwd: tempDir });

		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('OpenAPI client generated'),
		);
		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('Found 1 endpoints'),
		);
	});

	it('should handle endpoints with complex schemas', async () => {
		// The surface is shared and exported, because discovery has to *find* one
		// to derive an app — a `const api` local to this file is invisible to it.
		await createSurfaceFile(tempDir);

		const complexEndpointContent = `
import { z } from 'zod';
import { api } from './src/constructs/api.js';

export const complexEndpoint = api
  .post('/complex')
  .body(z.object({
    user: z.object({
      name: z.string(),
      email: z.email(),
      age: z.number().optional(),
    }),
    tags: z.array(z.string()),
  }))
  .output(z.object({
    id: z.string(),
    status: z.enum(['active', 'inactive']),
  }))
  .handle(async () => ({ id: '123', status: 'active' as const }));
`;

		await createTestFile(tempDir, 'complex.ts', complexEndpointContent);

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				constructs: [`${tempDir}/**/*.ts`],
				openapi: { enabled: true },
			}),
		);

		process.chdir(tempDir);

		await openapiCommand({ cwd: tempDir });

		const content = await readFile(
			join(tempDir, openApiPathFor('Test')),
			'utf-8',
		);
		expect(content).toContain('export interface paths');
	});
});

describe('openapiCommand - workspace mode', () => {
	let tempDir: string;
	const originalCwd = process.cwd();

	beforeEach(async () => {
		tempDir = realpathSync(await createTempDir('openapi-workspace-'));
	});

	afterEach(async () => {
		process.chdir(originalCwd);
		await cleanupDir(tempDir);
		vi.restoreAllMocks();
	});

	it.each([
		'compose',
		'dokploy',
		'sst',
	])('exports the docs site URI on %s for deployed stages and the local edge', async (target) => {
		const routes = './constructs/*.ts';
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				name: 'problem-links',
				stages: { local: 'development', deployed: ['staging', 'production'] },
				domains: {
					staging: 'staging.example.test',
					production: 'example.test',
				},
				deploy: { default: target },
				constructs: [routes],
			}),
		);
		const apiFile = await createTestFile(
			tempDir,
			'constructs/api.ts',
			`
import { RestApi } from '@geekmidas/constructs/rest-api';
export const api = new RestApi('Api', {
  path: '.',
  errors: 'problem',
});
export const route = api.get('/record')
  .error(404, 'record_missing')
  .handle(async () => ({}));
`,
		);
		const siteFile = await createTestFile(
			tempDir,
			'constructs/developers.ts',
			`
import { StaticSite } from '@geekmidas/constructs/site';
import { api } from './api';
export const site = new StaticSite('Developers', { path: 'apps/developers', root: true })
  .dependsOn([api])
  .documentsErrorsOf(api, { path: '/errors' });
`,
		);
		await mkdir(join(tempDir, 'apps/developers'), { recursive: true });
		await createTestFile(
			tempDir,
			'.gkm/ports.json',
			JSON.stringify({ caddy: 27443 }),
		);

		const manifest = await discover({
			patterns: [siteFile, apiFile],
			cwd: tempDir,
		});
		expect(dependenciesOf(manifest.Api!)).toEqual([]);
		expect(dependenciesOf(manifest.Developers!)).toContainEqual({
			target: 'Api',
			kind: 'rest-api',
		});
		expect(manifest.Api?.environment?.server).toMatchObject({
			[problemTypeBaseKey('Api')]: { required: true, public: false },
			[providedKeyFor('Developers', 'site', 'url')]: {
				from: { construct: 'Developers', role: 'url' },
			},
		});

		for (const [stage, prefix] of [
			['staging', 'https://staging.example.test/errors/'],
			['production', 'https://example.test/errors/'],
			['development', 'https://problem-links.localhost:27443/errors/'],
		]) {
			await openapiCommand({ cwd: tempDir, app: 'api', stage });
			const document = JSON.parse(
				await readFile(
					join(tempDir, '.gkm/openapi', stage!, 'api.json'),
					'utf8',
				),
			);
			expect(
				document.components.schemas.Problem.properties.type.description,
			).toContain(prefix);
		}
	});

	it('should generate OpenAPI for a single app via --app flag', async () => {
		// Create workspace structure
		const apiDir = join(tempDir, 'apps/api');
		await mkdir(apiDir, { recursive: true });

		// Create endpoint in backend app
		await createMockEndpointFile(
			apiDir,
			'src/endpoints/users.ts',
			'getUsers',
			'/users',
			'GET',
		);

		// Create workspace config (gkm.config.json)
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				apps: {
					api: {
						type: 'backend',
						path: 'apps/api',
						port: 3000,
						constructs: './src/endpoints/**/*.ts',
						openapi: { enabled: true },
					},
				},
			}),
		);

		// Subprocess invocation simulated: CWD = appPath, --app passed
		process.chdir(apiDir);
		const consoleSpy = vi.spyOn(console, 'log');

		await openapiCommand({ cwd: tempDir, app: 'api' });

		// At the workspace root, whichever app it was generated from — where a
		// site's `@<name>/client/<surface>` alias points.
		const outputPath = join(tempDir, openApiPathFor('Test'));
		expect(existsSync(outputPath)).toBe(true);
		expect(existsSync(join(apiDir, openApiPathFor('Test')))).toBe(false);

		const content = await readFile(outputPath, 'utf-8');
		expect(content).toContain('export interface paths');
		expect(content).toContain("'/users'");

		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('[api] Generated OpenAPI'),
		);
	});

	it('reads the app through the constructs globs, never its tests or gkm output', async () => {
		const apiDir = join(tempDir, 'apps/api');
		await createMockEndpointFile(
			apiDir,
			'endpoints/users.ts',
			'getUsers',
			'/users',
			'GET',
		);
		// Neither may be imported: a test file runs its suite at import, and
		// gkm's generated harness needs the test runner that imports it.
		const loaded = "throw new Error('imported a file the globs do not name');";
		await createTestFile(apiDir, '__tests__/users.spec.ts', loaded);
		await createTestFile(apiDir, '.gkm/test/index.ts', loaded);
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				constructs: ['./apps/*/endpoints/**/*.ts'],
				apps: {
					api: { type: 'backend', path: 'apps/api', port: 3000 },
				},
			}),
		);
		process.chdir(apiDir);

		await openapiCommand({ cwd: tempDir, app: 'api' });

		const content = await readFile(
			join(tempDir, openApiPathFor('Test')),
			'utf-8',
		);
		expect(content).toContain("'/users'");
	});

	it('writes the client with trace propagation on when told to (--telemetry)', async () => {
		const apiDir = join(tempDir, 'apps/api');
		await mkdir(apiDir, { recursive: true });
		await createMockEndpointFile(
			apiDir,
			'src/endpoints/users.ts',
			'getUsers',
			'/users',
			'GET',
		);
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				apps: {
					api: {
						type: 'backend',
						path: 'apps/api',
						port: 3000,
						constructs: './src/endpoints/**/*.ts',
					},
				},
			}),
		);
		process.chdir(apiDir);
		vi.spyOn(console, 'log').mockImplementation(() => {});

		await openapiCommand({
			cwd: tempDir,
			app: 'api',
			telemetry: { sampleRate: 0.25 },
		});

		const content = await readFile(
			join(tempDir, openApiPathFor('Test')),
			'utf-8',
		);
		expect(content).toContain(
			'export const telemetryDefault: boolean | ClientTelemetryOptions = { sampleRate: 0.25 };',
		);
	});

	it('passes telemetry and stage options on to the subprocess for each app', async () => {
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				apps: {
					api: {
						type: 'backend',
						path: 'apps/api',
						port: 3000,
						constructs: './src/endpoints/**/*.ts',
					},
				},
			}),
		);
		await mkdir(join(tempDir, 'apps/api'), { recursive: true });
		spawnCalls.length = 0;

		await openapiCommand({
			cwd: tempDir,
			telemetry: true,
			stage: 'production',
			profile: 'prod',
		});

		expect(spawnCalls[0]?.args.slice(1)).toEqual([
			'openapi',
			'--app',
			'api',
			'--telemetry',
			'--stage',
			'production',
			'--profile',
			'prod',
		]);
	});

	it('should throw when --app references unknown app', async () => {
		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				apps: {
					api: {
						type: 'backend',
						path: 'apps/api',
						port: 3000,
						constructs: './src/endpoints/**/*.ts',
						openapi: { enabled: true },
					},
				},
			}),
		);

		await expect(
			openapiCommand({ cwd: tempDir, app: 'missing' }),
		).rejects.toThrow(/App "missing" not found/);
	});

	it('should spawn one subprocess per backend app in multi-app mode', async () => {
		// Create workspace with two backend apps
		const apiDir = join(tempDir, 'apps/api');
		const adminDir = join(tempDir, 'apps/admin');
		await mkdir(apiDir, { recursive: true });
		await mkdir(adminDir, { recursive: true });

		await createTestFile(
			tempDir,
			'gkm.config.json',
			JSON.stringify({
				stages: { local: 'development', deployed: ['production'] },
				name: 'test-workspace',
				apps: {
					api: {
						type: 'backend',
						path: 'apps/api',
						port: 3000,
						constructs: './src/endpoints/**/*.ts',
						openapi: { enabled: true },
					},
					admin: {
						type: 'backend',
						path: 'apps/admin',
						port: 3001,
						constructs: './src/endpoints/**/*.ts',
						openapi: { enabled: true },
					},
				},
			}),
		);

		spawnCalls.length = 0;
		mockSpawnExitCode = 0;

		await openapiCommand({ cwd: tempDir });

		expect(spawnCalls).toHaveLength(2);
		expect(spawnCalls[0]?.cwd).toBe(apiDir);
		expect(spawnCalls[0]?.args).toContain('--app');
		expect(spawnCalls[0]?.args).toContain('api');
		expect(spawnCalls[1]?.cwd).toBe(adminDir);
		expect(spawnCalls[1]?.args).toContain('--app');
		expect(spawnCalls[1]?.args).toContain('admin');
	});
});

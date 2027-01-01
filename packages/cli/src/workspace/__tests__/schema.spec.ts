import { describe, expect, it } from 'vitest';
import {
	formatValidationErrors,
	getDeployTargetError,
	isDeployTargetSupported,
	isPhase2DeployTarget,
	safeValidateWorkspaceConfig,
	validateWorkspaceConfig,
} from '../schema.ts';

describe('WorkspaceConfigSchema', () => {
	describe('validateWorkspaceConfig', () => {
		it('should validate a minimal valid workspace config', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/endpoints/**/*.ts',
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api).toMatchObject({
				type: 'backend',
				path: 'apps/api',
				port: 3000,
				routes: './src/endpoints/**/*.ts',
			});
		});

		it('should validate a complete workspace config', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				name: 'my-saas',
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/endpoints/**/*.ts',
						envParser: './src/config/env',
						logger: './src/logger',
						telescope: true,
						openapi: { enabled: true, title: 'My API' },
					},
					web: {
						type: 'web' as const,
						path: 'apps/web',
						port: 3001,
						framework: 'nextjs' as const,
						dependencies: ['api'],
						client: { output: './src/api' },
					},
				},
				shared: {
					packages: ['packages/*'],
					models: { path: 'packages/models', schema: 'zod' as const },
				},
				deploy: {
					default: 'dokploy' as const,
					dokploy: {
						endpoint: 'https://dokploy.example.com',
						projectId: 'proj-123',
					},
				},
				secrets: {
					enabled: true,
					algorithm: 'aes-256-gcm',
					kdf: 'scrypt' as const,
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.name).toBe('my-saas');
			expect(result.apps.api.type).toBe('backend');
			expect(result.apps.web.type).toBe('web');
			expect(result.apps.web.dependencies).toEqual(['api']);
			expect(result.shared?.packages).toEqual(['packages/*']);
			expect(result.deploy?.default).toBe('dokploy');
		});

		it('rejects a key it does not have, a leftover services block included', () => {
			// Strict: silently dropping `services:` would hide that its answers
			// moved to the constructs and the deploy target.
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				services: { cache: 'db' },
			};

			expect(() => validateWorkspaceConfig(config)).toThrow(
				/Unrecognized key.*services/s,
			);
		});

		it('takes a deploy namespace only as a name a target can use', () => {
			const withNamespace = (namespace: string) => ({
				stages: { local: 'development', deployed: ['production'] },
				deploy: { namespace },
			});

			expect(
				validateWorkspaceConfig(withNamespace('acme-platform')).deploy,
			).toMatchObject({ namespace: 'acme-platform' });
			for (const bad of ['Acme', 'acme corp', '-acme', 'acme/shop']) {
				expect(safeValidateWorkspaceConfig(withNamespace(bad)).success).toBe(
					false,
				);
			}
		});

		it('should default app type to backend', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						path: 'apps/api',
						port: 3000,
						routes: './src/endpoints/**/*.ts',
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.type).toBe('backend');
		});

		it('should accept array of route globs', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: ['./src/endpoints/**/*.ts', './src/routes/**/*.ts'],
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.routes).toEqual([
				'./src/endpoints/**/*.ts',
				'./src/routes/**/*.ts',
			]);
		});
	});

	describe('validation errors', () => {
		it('accepts a config with no apps', () => {
			// A `site` is an app and so is a `rest-api` that named one, so the
			// list is read off the graph. A config that names none is the normal
			// case, not a mistake.
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				name: 'test',
				constructs: './constructs/**/*.ts',
			};

			expect(() => validateWorkspaceConfig(config)).not.toThrow();
		});

		it('accepts an empty apps object', () => {
			const result = safeValidateWorkspaceConfig({
				stages: { local: 'development', deployed: ['production'] },
				apps: {},
			});

			expect(result.success).toBe(true);
		});

		it('still rejects an app missing what nothing can derive', () => {
			// A configured app is the escape hatch for something no construct
			// describes, and an escape hatch that says nothing is a typo.
			const result = safeValidateWorkspaceConfig({
				stages: { local: 'development', deployed: ['production'] },
				apps: { api: { type: 'backend' } },
			});

			expect(result.success).toBe(false);
			expect(result.error).toBeDefined();
		});

		it('should allow backend app without routes (e.g., auth servers)', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3000,
						// Routes are optional for backend apps
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(true);
		});

		it('should reject frontend app without framework', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					web: {
						type: 'web' as const,
						path: 'apps/web',
						port: 3001,
						// Missing framework
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});

		it('should reject invalid port', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: -1,
						routes: './src/**/*.ts',
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});

		it('should reject dependency referencing non-existent app', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					web: {
						type: 'web' as const,
						path: 'apps/web',
						port: 3001,
						framework: 'nextjs' as const,
						dependencies: ['nonexistent'],
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});

		it('should reject self-referential dependency', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						dependencies: ['api'],
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});

		it('should reject circular dependencies', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						dependencies: ['worker'],
					},
					worker: {
						type: 'backend' as const,
						path: 'apps/worker',
						port: 3001,
						routes: './src/**/*.ts',
						dependencies: ['api'],
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});

		it('should reject invalid dokploy endpoint URL', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
					},
				},
				deploy: {
					dokploy: {
						endpoint: 'not-a-url',
						projectId: 'proj-123',
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});
	});

	describe('formatValidationErrors', () => {
		it('should format errors with paths', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: '',
						port: 3000,
						routes: './src/**/*.ts',
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
			if (result.error) {
				const formatted = formatValidationErrors(result.error);
				expect(formatted).toContain(
					'Workspace configuration validation failed',
				);
			}
		});

		it('should format root-level errors', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: { api: { type: 'backend' } },
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
			if (result.error) {
				const formatted = formatValidationErrors(result.error);
				expect(formatted).toContain('apps.api.path');
			}
		});
	});

	describe('telescope configuration', () => {
		it('should accept boolean telescope config', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						telescope: true,
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.telescope).toBe(true);
		});

		it('should accept string telescope config', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						telescope: './src/telescope',
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.telescope).toBe('./src/telescope');
		});

		it('should accept object telescope config', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						telescope: {
							enabled: true,
							port: 9000,
							path: '/__debug',
							ignore: ['/health'],
							recordBody: false,
							maxEntries: 500,
							websocket: true,
						},
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.telescope).toEqual({
				enabled: true,
				port: 9000,
				path: '/__debug',
				ignore: ['/health'],
				recordBody: false,
				maxEntries: 500,
				websocket: true,
			});
		});
	});

	describe('deploy configuration', () => {
		it('should accept dokploy as per-app deploy target', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						deploy: 'dokploy' as const,
					},
				},
				deploy: {
					default: 'dokploy' as const,
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.deploy).toBe('dokploy');
			expect(result.deploy?.default).toBe('dokploy');
		});

		it('should reject Phase 2 deploy target in deploy.default', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
					},
				},
				deploy: {
					default: 'vercel' as const,
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
			expect(result.error).toBeDefined();
			if (result.error) {
				const formatted = formatValidationErrors(result.error);
				expect(formatted).toContain('coming in Phase 2');
			}
		});

		it('should reject Phase 2 deploy target in per-app deploy', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						deploy: 'cloudflare' as const,
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
			expect(result.error).toBeDefined();
			if (result.error) {
				const formatted = formatValidationErrors(result.error);
				expect(formatted).toContain('coming in Phase 2');
				expect(formatted).toContain('api');
			}
		});

		it('should reject unknown deploy target', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/**/*.ts',
						deploy: 'kubernetes' as const,
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});
	});

	describe('deploy.targets', () => {
		const withDeploy = (deploy: Record<string, unknown>) => ({
			stages: { local: 'development', deployed: ['production'] },
			apps: {
				api: { type: 'backend' as const, path: 'apps/api', port: 3000 },
			},
			deploy,
		});
		const target = {
			name: 'inline',
			runtime: 'server',
			capabilities: { rollback: false, migrations: 'app', images: false },
			validate: async () => {},
			plan: async () => {},
			release: async () => {},
			result: () => ({}),
		};

		it('accepts a default named by a package, an object or a pair', () => {
			for (const entry of [
				'@acme/gkm-target',
				target,
				['@acme/gkm-target', { region: 'ams' }],
				[target, { region: 'ams' }],
			]) {
				const result = safeValidateWorkspaceConfig(
					withDeploy({ default: 'acme', targets: { acme: entry } }),
				);
				expect(result.success).toBe(true);
			}
		});

		it('accepts an app deploying through a configured target', () => {
			const config = withDeploy({ targets: { acme: '@acme/gkm-target' } });
			(config.apps.api as Record<string, unknown>).deploy = 'acme';

			expect(safeValidateWorkspaceConfig(config).success).toBe(true);
		});

		it('refuses a default nothing provides, saying where to name it', () => {
			const result = safeValidateWorkspaceConfig(
				withDeploy({ default: 'acme' }),
			);

			expect(result.success).toBe(false);
			expect(formatValidationErrors(result.error!)).toContain('deploy.targets');
		});

		it('refuses an entry under a built-in name', () => {
			const result = safeValidateWorkspaceConfig(
				withDeploy({ targets: { dokploy: '@acme/gkm-target' } }),
			);

			expect(result.success).toBe(false);
			expect(formatValidationErrors(result.error!)).toContain(
				'"dokploy" is a built-in target',
			);
		});

		it('refuses an entry that is no target', () => {
			const result = safeValidateWorkspaceConfig(
				withDeploy({ targets: { acme: { name: 'acme' } } }),
			);

			expect(result.success).toBe(false);
		});
	});

	describe('auth app configuration', () => {
		it('should accept auth app as backend with better-auth framework', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3002,
						framework: 'better-auth' as const,
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.auth.type).toBe('backend');
			expect(result.apps.auth.framework).toBe('better-auth');
		});

		it('should accept auth backend without explicit framework', () => {
			// Backend type defaults are permissive — framework is optional.
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3002,
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.auth.type).toBe('backend');
			expect(result.apps.auth.framework).toBeUndefined();
		});

		it('should allow auth backend with additional backend properties', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3002,
						framework: 'better-auth' as const,
						envParser: './src/config/env',
						logger: './src/logger',
						telescope: true,
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.auth.framework).toBe('better-auth');
			expect(result.apps.auth.envParser).toBe('./src/config/env');
			expect(result.apps.auth.telescope).toBe(true);
		});

		it('should validate fullstack workspace with auth backend', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				name: 'fullstack-app',
				apps: {
					api: {
						type: 'backend' as const,
						path: 'apps/api',
						port: 3000,
						routes: './src/endpoints/**/*.ts',
						dependencies: ['auth'],
					},
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3002,
						framework: 'better-auth' as const,
					},
					web: {
						type: 'web' as const,
						path: 'apps/web',
						port: 3001,
						framework: 'nextjs' as const,
						dependencies: ['api', 'auth'],
					},
				},
			};

			const result = validateWorkspaceConfig(config);

			expect(result.apps.api.dependencies).toEqual(['auth']);
			expect(result.apps.auth.framework).toBe('better-auth');
			expect(result.apps.web.dependencies).toEqual(['api', 'auth']);
		});

		it('should reject auth backend with invalid framework value', () => {
			const config = {
				stages: { local: 'development', deployed: ['production'] },
				apps: {
					auth: {
						type: 'backend' as const,
						path: 'apps/auth',
						port: 3002,
						framework: 'invalid-framework',
					},
				},
			};

			const result = safeValidateWorkspaceConfig(config);

			expect(result.success).toBe(false);
		});
	});

	describe('DNS configuration', () => {
		const base = {
			stages: { local: 'development', deployed: ['production'] },
			apps: {
				api: {
					type: 'backend' as const,
					path: 'apps/api',
					port: 3000,
					routes: './src/**/*.ts',
				},
			},
		};

		it('takes dns at the root, keyed by root domain', () => {
			const result = validateWorkspaceConfig({
				...base,
				dns: {
					'geekmidas.dev': { provider: 'hostinger' as const },
					'geekmidas.com': {
						provider: 'route53' as const,
						region: 'us-east-1' as const,
					},
					'example.org': { provider: 'godaddy' as const },
				},
			});

			expect(result.dns).toEqual({
				'geekmidas.dev': { provider: 'hostinger' },
				'geekmidas.com': { provider: 'route53', region: 'us-east-1' },
				'example.org': { provider: 'godaddy' },
			});
		});

		it('refuses the single-domain shape at the root', () => {
			const result = safeValidateWorkspaceConfig({
				...base,
				dns: { provider: 'hostinger', domain: 'example.com' },
			});

			expect(result.success).toBe(false);
		});

		it('takes the manual provider', () => {
			const result = validateWorkspaceConfig({
				...base,
				dns: { 'example.com': { provider: 'manual' as const } },
			});

			expect(result.dns).toEqual({ 'example.com': { provider: 'manual' } });
		});

		it('takes a TTL, and refuses one under GoDaddy’s 600 seconds', () => {
			const result = validateWorkspaceConfig({
				...base,
				dns: { 'example.com': { provider: 'hostinger' as const, ttl: 600 } },
			});
			expect(result.dns?.['example.com']).toMatchObject({ ttl: 600 });

			const low = safeValidateWorkspaceConfig({
				...base,
				dns: { 'example.com': { provider: 'godaddy', ttl: 300 } },
			});
			expect(low.success).toBe(false);
			expect(JSON.stringify(low.error)).toContain('600');
		});

		it('takes a CNAME records mode whose target is under the domain', () => {
			const result = validateWorkspaceConfig({
				...base,
				dns: {
					'example.com': {
						provider: 'godaddy' as const,
						records: {
							mode: 'cname' as const,
							target: { production: 'server.example.com' },
						},
					},
				},
			});

			expect(result.dns?.['example.com']).toMatchObject({
				records: { mode: 'cname' },
			});
		});

		it('refuses a CNAME target outside its domain with DnsTargetInvalid', () => {
			const result = safeValidateWorkspaceConfig({
				...base,
				dns: {
					'example.com': {
						provider: 'godaddy',
						records: { mode: 'cname', target: 'server.other.org' },
					},
				},
			});

			expect(result.success).toBe(false);
			expect(JSON.stringify(result.error)).toContain(
				"dns['example.com'].records.target",
			);
		});

		it('refuses a per-stage target for a stage it does not deploy', () => {
			const result = safeValidateWorkspaceConfig({
				...base,
				dns: {
					'example.com': {
						provider: 'godaddy',
						records: {
							mode: 'cname',
							target: { staging: 'server.example.com' },
						},
					},
				},
			});

			expect(result.success).toBe(false);
			expect(JSON.stringify(result.error)).toContain(
				"names the stage 'staging'",
			);
		});
	});

	describe('per-stage maps', () => {
		const base = {
			stages: { local: 'development', deployed: ['production', 'staging'] },
		};

		it.each([
			['domains', { domains: { preview: 'preview.example.com' } }],
			['deploy.objects', { deploy: { objects: { preview: 'external' } } }],
			['deploy.telemetry', { deploy: { telemetry: { preview: false } } }],
		])('refuses %s keyed by a stage it does not deploy, naming them', (setting, extra) => {
			const result = safeValidateWorkspaceConfig({ ...base, ...extra });

			expect(result.success).toBe(false);
			const message = JSON.stringify(result.error);
			expect(message).toContain(`${setting} names the stage 'preview'`);
			expect(message).toContain("'production', 'staging'");
		});

		it.each([
			['a package kind', '@acme/newsletter', '@acme/newsletter#acme'],
			['a kind gkm ships', 'email', '@acme/mail#acme'],
		])('takes a package provider, keeping it, for %s', (_what, kind, provider) => {
			const deploy = {
				[kind]: { production: { provider, options: { a: 1 } } },
			};

			expect(
				validateWorkspaceConfig({ ...base, deploy } as never).deploy,
			).toMatchObject(deploy);
		});

		it.each([
			[
				'a stage it does not deploy',
				{ preview: 'external' },
				"stage 'preview'",
			],
			['no provider at all', { production: 'nowhere' }, 'nowhere'],
		])('refuses a package kind with %s', (_what, stages, text) => {
			const result = safeValidateWorkspaceConfig({
				...base,
				deploy: { '@acme/newsletter': stages },
			} as never);

			expect([result.success, JSON.stringify(result.error)]).toEqual([
				false,
				expect.stringContaining(text),
			]);
		});

		it('refuses the local stage in domains', () => {
			const result = safeValidateWorkspaceConfig({
				...base,
				domains: { development: 'dev.example.com' },
			});

			expect(result.success).toBe(false);
			expect(JSON.stringify(result.error)).toContain('the local stage');
		});

		it('takes deployed stages', () => {
			const result = validateWorkspaceConfig({
				...base,
				domains: { production: 'example.com', staging: 'staging.example.com' },
			});

			expect(result.domains).toEqual({
				production: 'example.com',
				staging: 'staging.example.com',
			});
		});
	});

	describe('deploy target helpers', () => {
		it('isDeployTargetSupported should return true for dokploy', () => {
			expect(isDeployTargetSupported('dokploy')).toBe(true);
		});

		it('isDeployTargetSupported should return false for Phase 2 targets', () => {
			expect(isDeployTargetSupported('vercel')).toBe(false);
			expect(isDeployTargetSupported('cloudflare')).toBe(false);
		});

		it('isPhase2DeployTarget should identify Phase 2 targets', () => {
			expect(isPhase2DeployTarget('vercel')).toBe(true);
			expect(isPhase2DeployTarget('cloudflare')).toBe(true);
			expect(isPhase2DeployTarget('dokploy')).toBe(false);
			expect(isPhase2DeployTarget('unknown')).toBe(false);
		});

		it('getDeployTargetError should return Phase 2 message', () => {
			const error = getDeployTargetError('vercel');
			expect(error).toContain('coming in Phase 2');
			expect(error).toContain('vercel');
			expect(error).toContain('dokploy');
		});

		it('getDeployTargetError should include app name when provided', () => {
			const error = getDeployTargetError('cloudflare', 'web');
			expect(error).toContain('coming in Phase 2');
			expect(error).toContain('cloudflare');
			expect(error).toContain('web');
		});

		it('getDeployTargetError should handle unknown targets', () => {
			const error = getDeployTargetError('kubernetes');
			expect(error).toContain('Unknown deploy target');
			expect(error).toContain('kubernetes');
			expect(error).toContain('Coming in Phase 2');
		});
	});
});

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { generateAgentFiles } from '../generators/agents.js';
import { generateAuthAppFiles } from '../generators/auth.js';
import { generateAuthPackage } from '../generators/auth-package.js';
import { generateConfigFiles } from '../generators/config.js';
import { generateDeployFiles } from '../generators/deploy';
import { generateEnvFiles } from '../generators/env.js';
import { generateExpoAppFiles } from '../generators/mobile-expo.js';
import { generateModelsPackage } from '../generators/models.js';
import {
	generateMonorepoFiles,
	generateRootConstructs,
} from '../generators/monorepo.js';
import { generatePackageJson } from '../generators/package.js';
import { generateSiteFiles } from '../generators/sites.js';
import {
	generateTestFactoryFiles,
	generateTestFiles,
} from '../generators/test.js';
import { apiTemplate } from '../templates/api.js';
import type { TemplateOptions } from '../templates/index.js';
import { minimalTemplate } from '../templates/minimal.js';
import { serverlessTemplate } from '../templates/serverless.js';
import { workerTemplate } from '../templates/worker.js';

/**
 * A `@geekmidas/*` range `gkm init` writes: `~x.y.z` on a stable line, and on
 * a prerelease line one that stops below the release (`>=x.y.z-alpha.N
 * <x.y.z`), so a stray `x.y.z` on npm is never installed (#371).
 */
const RELEASE_LINE = /^(~\d+\.\d+\.\d+|>=\d+\.\d+\.\d+-\S+ <\d+\.\d+\.\d+)$/;

const baseOptions: TemplateOptions = {
	stages: { local: 'development', deployed: ['production'] },
	name: 'test-project',
	template: 'minimal',
	telescope: true,
	loggerType: 'pino',
	routesStructure: 'centralized-endpoints',
	monorepo: false,
	apiPath: '',
	packageManager: 'pnpm',
	deployTarget: 'dokploy',
	constructs: { database: true, cache: true, mail: false, uploads: false },
};

describe('generatePackageJson', () => {
	it('pins pnpm for a standalone pnpm app, so Corepack cannot pick a newer one', () => {
		// pnpm 11 fails a first install on esbuild's unapproved build script.
		const standalone = JSON.parse(
			generatePackageJson(baseOptions, apiTemplate)[0]!.content,
		);
		expect(standalone.packageManager).toMatch(/^pnpm@10\./);

		const npm = JSON.parse(
			generatePackageJson(
				{ ...baseOptions, packageManager: 'npm' },
				apiTemplate,
			)[0]!.content,
		);
		expect(npm.packageManager).toBeUndefined();

		// In a workspace the root pins it, not the app.
		const app = JSON.parse(
			generatePackageJson(
				{ ...baseOptions, monorepo: true, apiPath: 'apps/api' },
				apiTemplate,
			)[0]!.content,
		);
		expect(app.packageManager).toBeUndefined();
	});

	it('should generate package.json with correct name', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		expect(files).toHaveLength(1);
		expect(files[0].path).toBe('package.json');

		const pkg = JSON.parse(files[0].content);
		expect(pkg.name).toBe('test-project');
		expect(pkg.type).toBe('module');
		expect(pkg.private).toBe(true);
	});

	it('should include telescope, and its live feed, when enabled', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies['@geekmidas/telescope']).toMatch(RELEASE_LINE);
		expect(pkg.dependencies['@hono/node-ws']).toMatch(/^~/);
	});

	it('should include database dependencies when enabled', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies['@geekmidas/db']).toMatch(RELEASE_LINE);
		expect(pkg.dependencies.kysely).toBeDefined();
		expect(pkg.dependencies.pg).toBeDefined();
	});

	it('should exclude telescope when disabled', () => {
		const options = { ...baseOptions, telescope: false };
		const files = generatePackageJson(options, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies['@geekmidas/telescope']).toBeUndefined();
		expect(pkg.dependencies['@hono/node-ws']).toBeUndefined();
	});

	it('should keep @geekmidas packages on the CLI release line', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies['@geekmidas/constructs']).toMatch(RELEASE_LINE);
		expect(pkg.dependencies['@geekmidas/envkit']).toMatch(RELEASE_LINE);
		expect(pkg.dependencies['@geekmidas/logger']).toMatch(RELEASE_LINE);
	});

	it('should use tilde versions for external packages', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies.hono).toMatch(/^~/);
		expect(pkg.dependencies.pino).toMatch(/^~/);
		expect(pkg.devDependencies.typescript).toMatch(/^~/);
	});

	it('should include biome and turbo for non-monorepo', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.devDependencies['@biomejs/biome']).toBeDefined();
		expect(pkg.devDependencies.turbo).toBeDefined();
		expect(pkg.scripts.lint).toBeDefined();
		expect(pkg.scripts.fmt).toBeDefined();
	});

	it('should exclude biome and turbo for monorepo apps', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generatePackageJson(options, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.devDependencies['@biomejs/biome']).toBeUndefined();
		expect(pkg.devDependencies.turbo).toBeUndefined();
		expect(pkg.scripts.lint).toBeUndefined();
		expect(pkg.scripts.fmt).toBeUndefined();
	});

	it('should include models package for monorepo apps', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generatePackageJson(options, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.dependencies['@test-project/models']).toBe('workspace:*');
		expect(pkg.dependencies.zod).toBeUndefined(); // zod is in models
	});

	it('should use scoped package name for monorepo apps', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generatePackageJson(options, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.name).toBe('@test-project/api');
	});
});

describe('generateConfigFiles', () => {
	it('should generate gkm.config.ts and tsconfig.json for non-monorepo', () => {
		const files = generateConfigFiles(baseOptions, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('gkm.config.ts');
		expect(paths).toContain('tsconfig.json');
		expect(paths).toContain('biome.json');
		expect(paths).toContain('turbo.json');
	});

	it('should only generate gkm.config.ts and tsconfig.json for monorepo', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateConfigFiles(options, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('gkm.config.ts');
		expect(paths).toContain('tsconfig.json');
		expect(paths).not.toContain('biome.json');
		expect(paths).not.toContain('turbo.json');
	});

	it('should include telescope config when enabled', () => {
		const files = generateConfigFiles(baseOptions, minimalTemplate);
		const gkmConfig = files.find((f) => f.path === 'gkm.config.ts');
		expect(gkmConfig?.content).toContain('telescope');
	});

	it('should include functions config for serverless template', () => {
		const options = { ...baseOptions, template: 'serverless' as const };
		const files = generateConfigFiles(options, serverlessTemplate);
		const gkmConfig = files.find((f) => f.path === 'gkm.config.ts');
		expect(gkmConfig?.content).toContain('functions');
	});

	it('should include paths config for monorepo apps', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateConfigFiles(options, minimalTemplate);
		const tsConfig = files.find((f) => f.path === 'tsconfig.json');
		expect(tsConfig).toBeDefined();
		const config = JSON.parse(tsConfig!.content);
		expect(config.extends).toBe('../../tsconfig.json');
		expect(config.compilerOptions.paths).toBeDefined();
		expect(config.compilerOptions.paths['@test-project/*']).toBeDefined();
	});
});

describe('generateEnvFiles', () => {
	it('should only generate .gitignore for non-monorepo', () => {
		// .env files are no longer generated - secrets are encrypted instead
		const files = generateEnvFiles(baseOptions, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('.gitignore');
		expect(paths).not.toContain('.env');
		expect(paths).not.toContain('.env.example');
		expect(paths).not.toContain('.env.development');
		expect(paths).not.toContain('.env.test');
	});

	it('should not generate any files for monorepo (gitignore at root)', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateEnvFiles(options, minimalTemplate);
		expect(files).toHaveLength(0);
	});

	it('should include .gkm in gitignore', () => {
		const files = generateEnvFiles(baseOptions, minimalTemplate);
		const gitignore = files.find((f) => f.path === '.gitignore');
		expect(gitignore?.content).toContain('.gkm/');
	});
});

describe('generateMonorepoFiles', () => {
	it('should return empty array for non-monorepo', () => {
		const files = generateMonorepoFiles(baseOptions, minimalTemplate);
		expect(files).toHaveLength(0);
	});

	it('should generate root files for monorepo', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateMonorepoFiles(options, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('package.json');
		expect(paths).toContain('pnpm-workspace.yaml');
		expect(paths).toContain('tsconfig.json');
		expect(paths).toContain('biome.json');
		expect(paths).toContain('turbo.json');
		expect(paths).toContain('.gitignore');
	});

	it('keeps an SST workspace’s state and deployed secrets in the project bucket', () => {
		const options: TemplateOptions = {
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
			deployTarget: 'sst',
			region: 'af-south-1',
		};
		const config = generateMonorepoFiles(options, minimalTemplate).find(
			(f) => f.path === 'gkm.config.ts',
		);
		expect(config?.content).toContain(
			"state: { provider: 's3', region: 'af-south-1' },",
		);
		expect(config?.content).toContain("store: { provider: 's3' },");
		expect(config?.content).not.toContain("provider: 'ssm'");
	});

	it('leaves a Dokploy workspace on the default file store', () => {
		const options: TemplateOptions = {
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
		};
		const config = generateMonorepoFiles(options, minimalTemplate).find(
			(f) => f.path === 'gkm.config.ts',
		);
		expect(config?.content).toContain('secrets: {');
		expect(config?.content).not.toContain('store:');
		expect(config?.content).not.toContain('state:');
	});

	it('installs the Expo plugin the auth server loads for a mobile app', () => {
		const rootDependencies = (mobileApp: boolean) =>
			(
				JSON.parse(
					generateMonorepoFiles(
						{
							...baseOptions,
							template: 'fullstack',
							monorepo: true,
							apiPath: 'apps/api',
							frontendFramework: 'nextjs',
							mobileApp,
						},
						minimalTemplate,
					).find((f) => f.path === 'package.json')!.content,
				) as { dependencies: Record<string, string> }
			).dependencies;

		expect(rootDependencies(true)).toHaveProperty('@better-auth/expo');
		expect(rootDependencies(false)).not.toHaveProperty('@better-auth/expo');
	});

	it('installs what the root test factory imports, at the root', () => {
		// The factory lives at the root, so its imports resolve from the root
		// `node_modules` — not from the API app's, where testkit used to be.
		const rootPackage = (options: TemplateOptions) =>
			JSON.parse(
				generateMonorepoFiles(options, minimalTemplate).find(
					(f) => f.path === 'package.json',
				)!.content,
			) as { devDependencies: Record<string, string> };

		const withDb = rootPackage({
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
			constructs: { ...baseOptions.constructs, database: true },
		});
		expect(withDb.devDependencies).toHaveProperty('@geekmidas/testkit');
		expect(withDb.devDependencies).toHaveProperty('@faker-js/faker');

		// An API monorepo's root installs nothing for the constructs, so the
		// factory's Kysely types come from here too.
		const api = rootPackage({
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
			constructs: { ...baseOptions.constructs, database: true },
		});
		expect(api.devDependencies).toHaveProperty('kysely');

		const withoutDb = rootPackage({
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
			constructs: { ...baseOptions.constructs, database: false },
		});
		expect(withoutDb.devDependencies).not.toHaveProperty('@geekmidas/testkit');
	});

	it('should include correct workspace paths', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateMonorepoFiles(options, minimalTemplate);
		const workspace = files.find((f) => f.path === 'pnpm-workspace.yaml');
		expect(workspace?.content).toContain("'apps/*'");
		expect(workspace?.content).toContain("'packages/*'");
	});

	it('should include root scripts', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateMonorepoFiles(options, minimalTemplate);
		const pkgJson = files.find((f) => f.path === 'package.json');
		expect(pkgJson).toBeDefined();
		const pkg = JSON.parse(pkgJson!.content);
		expect(pkg.scripts.dev).toBe('turbo dev');
		expect(pkg.scripts.build).toBe('turbo build');
		expect(pkg.scripts.lint).toBe('biome lint .');
	});
});

describe('generateSiteFiles - TanStack Start', () => {
	const fullstackOptions: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
		frontendFramework: 'tanstack-start',
	};

	it('returns empty array for non-fullstack template', () => {
		expect(
			generateSiteFiles({
				...baseOptions,
				frontendFramework: 'tanstack-start',
			}),
		).toHaveLength(0);
	});

	it('generates the expected file paths', () => {
		const files = generateSiteFiles(fullstackOptions);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('apps/web/package.json');
		expect(paths).toContain('apps/web/vite.config.ts');
		expect(paths).toContain('apps/web/src/router.tsx');
		expect(paths).toContain('apps/web/src/routes/__root.tsx');
		expect(paths).toContain('apps/web/src/routes/index.tsx');
		expect(paths).toContain('packages/ui/src/config.ts');
	});

	it('uses VITE_ prefix in client config, not NEXT_PUBLIC_', () => {
		const files = generateSiteFiles(fullstackOptions);
		const clientConfig = files.find(
			(f) => f.path === 'packages/ui/src/config.ts',
		);
		expect(clientConfig).toBeDefined();
		expect(clientConfig!.content).toContain('VITE_API_URL');
		expect(clientConfig!.content).toContain('VITE_AUTH_URL');
		expect(clientConfig!.content).not.toContain('NEXT_PUBLIC_');
	});

	it('declares tanstack and vite as dependencies', () => {
		const files = generateSiteFiles(fullstackOptions);
		const pkg = JSON.parse(
			files.find((f) => f.path === 'apps/web/package.json')!.content,
		);
		expect(pkg.dependencies['@tanstack/react-start']).toBeDefined();
		expect(pkg.dependencies['@tanstack/react-router']).toBeDefined();
		expect(pkg.devDependencies.vite).toBeDefined();
		expect(pkg.dependencies.next).toBeUndefined();
	});
});

describe('generateExpoAppFiles', () => {
	const fullstackOptions: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
		frontendFramework: 'nextjs',
		mobileApp: true,
	};

	it('returns empty array for non-fullstack template', () => {
		expect(
			generateExpoAppFiles({ ...baseOptions, mobileApp: true }),
		).toHaveLength(0);
	});

	it('generates the expected Expo file paths', () => {
		const files = generateExpoAppFiles(fullstackOptions);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('apps/app/package.json');
		expect(paths).toContain('apps/app/app.config.ts');
		expect(paths).toContain('apps/app/eas.json');
		expect(paths).toContain('apps/app/babel.config.js');
		expect(paths).toContain('apps/app/metro.config.js');
		expect(paths).toContain('apps/app/app/_layout.tsx');
		expect(paths).toContain('apps/app/app/index.tsx');
		expect(paths).toContain('apps/app/app/signing-in.tsx');
		expect(paths).toContain('apps/app/app/+native-intent.tsx');
		expect(paths).toContain('apps/app/lib/auth-client.ts');
		expect(paths).not.toContain('apps/app/app/login.tsx');
	});

	it('builds app.config.ts from what gkm injects, into extra.config', () => {
		// The scheme and both URLs come from the MobileApp construct's edges —
		// nothing about the stage is written into the app.
		const appConfig = generateExpoAppFiles(fullstackOptions).find(
			(f) => f.path === 'apps/app/app.config.ts',
		)!.content;

		expect(appConfig).toContain("get('APP_SCHEME')");
		expect(appConfig).toContain("get('EXPO_PUBLIC_API_URL')");
		expect(appConfig).toContain("get('EXPO_PUBLIC_AUTH_URL')");
		expect(appConfig).toContain('scheme: config.scheme');
		expect(appConfig).toContain('extra: { ...base.extra, config }');
		expect(appConfig).not.toMatch(/scheme: '/);
	});

	it('reads its config at runtime, pointed at the host Metro served it from', () => {
		const configTs = generateExpoAppFiles(fullstackOptions).find(
			(f) => f.path === 'apps/app/config.ts',
		)!.content;

		expect(configTs).toContain('Constants.expoConfig?.extra?.config');
		expect(configTs).toContain('Constants.expoConfig?.hostUri');
		expect(configTs).toContain('apiUrl: reachable(built.apiUrl)');
		expect(configTs).toContain('authUrl: reachable(built.authUrl)');
		// The emulator's \`localhost\` is itself, so it reaches the host at
		// 10.0.2.2 — and a tunnel's host is never one the servers sit behind.
		expect(configTs).toContain("Platform.OS === 'android' && !Device.isDevice");
		expect(configTs).toContain("'10.0.2.2'");
		expect(configTs).toContain('isLan(metro) ? metro');
		expect(configTs).not.toMatch(/\\`/);
	});

	it('tracks one Expo SDK — 57 — for every package the SDK versions', () => {
		const pkg = JSON.parse(
			generateExpoAppFiles(fullstackOptions).find(
				(f) => f.path === 'apps/app/package.json',
			)!.content,
		);
		const sdk = Object.entries(pkg.dependencies as Record<string, string>)
			.filter(([name]) => name === 'expo' || name.startsWith('expo-'))
			.map(([, version]) => version.replace(/^[~^]/, '').split('.')[0]);

		expect(new Set(sdk)).toEqual(new Set(['57']));
		// Reanimated 4 runs on worklets, which the SDK pins beside it.
		expect(pkg.dependencies['react-native-worklets']).toBeDefined();
	});

	it('installs expo-device, which tells the emulator from a phone', () => {
		const pkg = JSON.parse(
			generateExpoAppFiles(fullstackOptions).find(
				(f) => f.path === 'apps/app/package.json',
			)!.content,
		);
		expect(pkg.dependencies['expo-device']).toBeDefined();
	});

	it('gives each deployed stage a store profile, and no value a sync would be overridden by', () => {
		const eas = JSON.parse(
			generateExpoAppFiles({
				...fullstackOptions,
				stages: {
					local: 'development',
					deployed: ['staging', 'production'],
					protected: ['production'],
				},
			}).find((f) => f.path === 'apps/app/eas.json')!.content,
		);

		// As `gkm eas:sync` writes them: the values live in each stage's EAS
		// environment, so no profile — dev included — carries an `env`.
		expect(eas.build).toEqual({
			dev: {
				developmentClient: true,
				distribution: 'internal',
				environment: 'development',
			},
			staging: {
				autoIncrement: true,
				environment: 'preview',
				channel: 'staging',
			},
			production: {
				autoIncrement: true,
				environment: 'production',
				channel: 'production',
			},
		});
		expect(eas.submit).toEqual({
			staging: { android: { track: 'internal', releaseStatus: 'draft' } },
			production: { android: { track: 'production', releaseStatus: 'draft' } },
		});
	});

	it("writes each deployed stage's EAS workflow", () => {
		const files = generateExpoAppFiles({
			...fullstackOptions,
			stages: {
				local: 'development',
				deployed: ['staging', 'production'],
				protected: ['production'],
			},
		});
		const workflow = (stage: string) =>
			parse(
				files.find(
					(f) => f.path === `apps/app/.eas/workflows/publish-${stage}.yml`,
				)!.content,
			);

		expect(workflow('production').on).toEqual({ push: { tags: ['v*'] } });
		expect(workflow('production').jobs.fingerprint.environment).toBe(
			'production',
		);
		expect(workflow('staging').on).toEqual({ push: { branches: ['main'] } });
		expect(workflow('staging').jobs.update_android.params.channel).toBe(
			'staging',
		);
	});

	it('declares expo + better-auth/expo as dependencies', () => {
		const files = generateExpoAppFiles(fullstackOptions);
		const pkg = JSON.parse(
			files.find((f) => f.path === 'apps/app/package.json')!.content,
		);
		expect(pkg.dependencies.expo).toBeDefined();
		expect(pkg.dependencies['@better-auth/expo']).toBeDefined();
		expect(pkg.dependencies['expo-router']).toBeDefined();
		expect(pkg.dependencies.next).toBeUndefined();
	});
});

describe('generateRootConstructs - the apps, as constructs', () => {
	const fullstackBase: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
	};

	const at = (files: GeneratedFile[], path: string) =>
		files.find((f) => f.path === path);

	it('names its resources plainly, since the workspace name scopes them', () => {
		// `name: 'shop'` already makes the cache `production-shop-cache`
		// on deploy; `ShopCache` would make it `…-shop-shop-cache`.
		const files = generateRootConstructs({
			...fullstackBase,
			name: 'shop',
			constructs: { database: true, cache: true, mail: true, uploads: true },
		});
		const all = files.map((f) => f.content).join('\n');

		expect(at(files, 'constructs/cache.ts')!.content).toContain(
			"new Cache('Cache')",
		);
		expect(at(files, 'constructs/storage.ts')!.content).toContain(
			"new ObjectStorage('Uploads')",
		);
		expect(at(files, 'constructs/email.ts')!.content).toContain(
			"new Email('Mail'",
		);
		expect(at(files, 'constructs/database.ts')!.content).toContain(
			"('Database', {",
		);
		expect(all).not.toMatch(/Shop/);
	});

	it('leaves the sites and the mobile app to their own generators', () => {
		const files = generateRootConstructs({ ...fullstackBase, mobileApp: true });

		expect(at(files, 'constructs/site.ts')).toBeUndefined();
		expect(at(files, 'constructs/admin.ts')).toBeUndefined();
		expect(at(files, 'constructs/app.ts')).toBeUndefined();
		expect(
			at(
				generateExpoAppFiles({ ...fullstackBase, mobileApp: true }),
				'constructs/app.ts',
			)!.content,
		).toMatch(/new MobileApp\('App', \{\s*path: 'apps\/app',/);
	});

	it('declares the site with the path it lives at, at the root domain', () => {
		const site = at(
			generateSiteFiles({ ...fullstackBase, frontendFramework: 'nextjs' }),
			'constructs/site.ts',
		)!.content;

		// Written down: nothing infers `apps/web` from the id.
		expect(site).toContain("new StaticSite('Web', {");
		expect(site).toContain("path: 'apps/web'");
		expect(site).toContain("variant: 'next'");
		expect(site).toContain('root: true');
	});

	it('carries the framework as the site variant', () => {
		const files = generateSiteFiles({
			...fullstackBase,
			frontendFramework: 'tanstack-start',
		});

		expect(at(files, 'constructs/site.ts')!.content).toContain(
			"variant: 'tanstack'",
		);
		expect(at(files, 'constructs/admin.ts')!.content).toContain(
			"variant: 'tanstack'",
		);
	});

	it('gives the auth server a construct and no hand-written entry', () => {
		const files = generateRootConstructs(fullstackBase);
		const auth = at(files, 'constructs/auth.ts');

		expect(auth!.content).toContain("new BetterAuth('Auth'");
		expect(auth!.content).toContain("basePath: '/api/auth'");
		// Its schema in the declared Postgres, not a second database.
		expect(auth!.content).toContain('database: authDatabase');
	});

	it('signs in with a magic link the mailer sends, limited per address', () => {
		const auth = at(
			generateRootConstructs({ ...fullstackBase, name: 'shop' }),
			'constructs/auth.ts',
		)!.content;

		expect(auth).toContain("from '@shop/auth/server'");
		expect(auth).toContain('magicLinkSignIn({');
		expect(auth).toContain('magicLinkEmailLimit(MAGIC_LINK_LIMITS.perEmail)');
		expect(auth).toContain('dependsOn: [email]');
		expect(auth).toContain("sendTemplate('magicLink'");
		expect(auth).toContain("rateLimit: { enabled: true, storage: 'database' }");
	});

	it('gives the auth server the Expo plugin and reviewer links only with a mobile app', () => {
		const withApp = at(
			generateRootConstructs({ ...fullstackBase, mobileApp: true }),
			'constructs/auth.ts',
		)!.content;
		const without = at(
			generateRootConstructs({ ...fullstackBase, mobileApp: false }),
			'constructs/auth.ts',
		)!.content;

		expect(withApp).toContain("import { expo } from '@better-auth/expo';");
		expect(withApp).toContain('expo(),');
		expect(withApp).toContain('reviewerLinks(),');
		expect(without).not.toContain('@better-auth/expo');
		expect(without).not.toContain('expo()');
		expect(without).not.toContain('reviewerLinks');
	});

	it('sends mail from a template, beside the construct that sends it', () => {
		const files = generateRootConstructs(fullstackBase);

		expect(at(files, 'constructs/email.ts')!.content).toContain(
			'templates: { magicLink: MagicLink }',
		);
		expect(at(files, 'constructs/templates/MagicLink.tsx')).toBeDefined();
		expect(at(files, 'constructs/templates/layout.tsx')).toBeDefined();
	});

	it('declares the access-control tables and their seeds', () => {
		const files = generateRootConstructs(fullstackBase);
		const paths = files.map((f) => f.path);

		const database = at(files, 'constructs/database.ts')!.content;
		for (const table of [
			'permissions',
			'roles',
			'rolePermissions',
			'userRoles',
		]) {
			expect(database).toContain(`${table}: {`);
		}
		expect(database).toContain('authUserId: string');
		expect(paths).toContainEqual(
			expect.stringMatching(
				/^db\/database\/migrations\/\d{14}_create_access_control\.ts$/,
			),
		);
		expect(paths).toContain('db/database/seeds/01_permissions.ts');
		expect(paths).toContain('db/database/seeds/02_system_roles.ts');
		expect(paths).not.toContain('scripts/grant-admin.ts');
	});

	it('seeds the admin init was given, lowercased, as a Super admin', () => {
		const admins = (adminEmail?: string) =>
			at(
				generateRootConstructs({ ...fullstackBase, adminEmail }),
				'db/database/seeds/03_admins.ts',
			)!.content;

		expect(admins('ada@example.com')).toContain(
			"const ADMINS: string[] = [\n  'ada@example.com',\n];",
		);
		expect(admins('ada@example.com')).toContain('SYSTEM_ROLES.SuperAdmin.name');
		// Nobody given: the list is there to fill in, and seeds no one.
		expect(admins()).toContain("// 'you@example.com',");
		expect(admins()).not.toMatch(/^\s+'[^']+@/m);
	});

	it("leaves a seeded admin's auth user empty until they sign in", () => {
		const files = generateRootConstructs(fullstackBase);
		const users = files.find((f) => f.path.endsWith('_create_users.ts'))!;

		expect(at(files, 'constructs/database.ts')!.content).toContain(
			'authUserId: string | null;',
		);
		expect(users.content).toContain(
			".addColumn('auth_user_id', 'text', (col) => col.unique())",
		);
	});

	it('types reviewer_links on the auth tenant only with a mobile app', () => {
		const database = (mobileApp: boolean) =>
			at(
				generateRootConstructs({ ...fullstackBase, mobileApp }),
				'constructs/database.ts',
			)!.content;

		expect(database(true)).toContain('reviewer_links: {');
		expect(database(false)).not.toContain('reviewer_links');
	});

	it('wires the edges the deploy order and the CORS origins come from', () => {
		expect(
			at(generateRootConstructs(fullstackBase), 'constructs/api.ts')!.content,
		).toContain('.auth(auth)');
		const sites = generateSiteFiles({
			...fullstackBase,
			frontendFramework: 'nextjs',
		});
		expect(at(sites, 'constructs/site.ts')!.content).toContain(
			'.dependsOn([api, auth])',
		);
		expect(at(sites, 'constructs/admin.ts')!.content).toContain(
			'.dependsOn([api, auth])',
		);
	});

	it('says nothing about where the API lives or where its code is', () => {
		// `Api` is `apps/api`, and its handlers are in `apps/api/endpoints/`.
		// A surface has no `app` to restate either with.
		const api = at(generateRootConstructs(fullstackBase), 'constructs/api.ts');

		expect(api!.content).not.toContain('app:');
		expect(api!.content).not.toContain('code:');
	});

	it('declares nothing for a single-app project, which has no root', () => {
		expect(
			generateRootConstructs({ ...fullstackBase, monorepo: false }),
		).toEqual([]);
	});
});

describe('the workspace root, for the constructs that live there', () => {
	const fullstackBase: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
		constructs: { database: true, cache: true, mail: true, uploads: true },
	};

	const root = (options: TemplateOptions, path: string) =>
		JSON.parse(
			generateMonorepoFiles(options, minimalTemplate).find(
				(f) => f.path === path,
			)!.content,
		);

	it('installs what the root constructs import, beside them', () => {
		// They resolve from the root `node_modules`, not from any app's.
		const { dependencies } = root(fullstackBase, 'package.json');

		for (const pkg of [
			'@geekmidas/constructs',
			'@geekmidas/logger',
			'@geekmidas/auth',
			'@geekmidas/db',
			'@geekmidas/telescope',
			'@geekmidas/storage',
			'@geekmidas/emailkit',
			'@geekmidas/cache',
			'better-auth',
			'kysely',
			'pg',
			'pino',
		]) {
			expect(dependencies[pkg], pkg).toBeDefined();
		}
	});

	it('installs a service peer only when that service was chosen', () => {
		const { dependencies } = root(
			{
				...fullstackBase,
				constructs: {
					database: true,
					cache: false,
					mail: false,
					uploads: false,
				},
			},
			'package.json',
		);

		expect(dependencies['@geekmidas/storage']).toBeUndefined();
		expect(dependencies['@geekmidas/emailkit']).toBeUndefined();
		expect(dependencies['@geekmidas/cache']).toBeUndefined();
	});

	it('installs the shared auth and models packages and the mail templates', () => {
		const { dependencies } = root(fullstackBase, 'package.json');

		expect(dependencies['@test-project/auth']).toBe('workspace:*');
		expect(dependencies['@test-project/models']).toBe('workspace:*');
		expect(dependencies['@react-email/components']).toBeDefined();
	});

	it('installs the S3 SDK only with uploads', () => {
		const sdk = [
			'@aws-sdk/client-s3',
			'@aws-sdk/s3-presigned-post',
			'@aws-sdk/s3-request-presigner',
		];
		const withUploads = root(fullstackBase, 'package.json').dependencies;
		const without = root(
			{
				...fullstackBase,
				constructs: { ...fullstackBase.constructs, uploads: false },
			},
			'package.json',
		).dependencies;

		for (const pkg of sdk) {
			expect(withUploads[pkg], pkg).toBeDefined();
			expect(without[pkg], pkg).toBeUndefined();
		}
	});

	it('lets the root constructs import each other with `.ts`', () => {
		const { compilerOptions } = root(fullstackBase, 'tsconfig.json');

		expect(compilerOptions.allowImportingTsExtensions).toBe(true);
		expect(compilerOptions.noEmit).toBe(true);
	});

	it('adds nothing to the root of a workspace with no root constructs', () => {
		const { dependencies } = root(
			{ ...fullstackBase, template: 'api' },
			'package.json',
		);

		expect(dependencies['@geekmidas/constructs']).toBeUndefined();
	});
});

describe('what a workspace runs its tools with', () => {
	const options: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
	};
	const file = (files: GeneratedFile[], path: string) =>
		files.find((f) => f.path === path)!.content;

	it('writes a Biome config Biome 2 accepts', () => {
		// `organizeImports` and `files.ignore` are 1.x keys; Biome 2 refuses the
		// whole config over either.
		const biome = JSON.parse(
			file(generateMonorepoFiles(options, minimalTemplate), 'biome.json'),
		);

		expect(biome.organizeImports).toBeUndefined();
		expect(biome.files.ignore).toBeUndefined();
		expect(biome.files.includes).toContain('!**/node_modules');
		expect(biome.assist.actions.source.organizeImports).toBe('on');
	});

	it('runs each app’s tests under that app’s own config', () => {
		// Without projects, the API's `globalSetup` never ran from the root.
		const vitest = file(
			generateMonorepoFiles(options, minimalTemplate),
			'vitest.config.ts',
		);

		expect(vitest).toContain("projects: ['apps/*', 'packages/*']");
	});

	it('gives the example test the fixture testkit provides', () => {
		const files = generateTestFiles(options, apiTemplate);

		expect(files.some((f) => f.path.endsWith('.spec.ts'))).toBe(false);
		// The root construct, not a client of its own: the workspace's API has no
		// hand-rolled database service to import one from.
		const config = file(files, 'test/config.ts');
		expect(config).toContain('connection: database');
		expect(config).toContain('/constructs/database.ts');
		expect(config).not.toContain('services/');
	});

	// The API reaches its database and its auth server through the root's
	// constructs. A hand-rolled service beside them was a second client — its
	// own pool, its own copy of the schema — that nothing kept in step.
	it('gives the API no hand-rolled services', () => {
		const files = apiTemplate.files(options);

		expect(files.map((f) => f.path)).not.toContainEqual(
			expect.stringMatching(/^src\/services\//),
		);
		const router = file(files, 'src/router.ts');
		expect(router).toContain('export const memberRouter = router.session(');
		expect(router).toContain('export const staffRouter = router.session(');
		expect(router).toContain('await auth.getSession()');
		// No hand-written database browser either: `gkm dev` serves the declared
		// database's JSON API itself.
		expect(files.map((f) => f.path)).not.toContain('src/config/studio.ts');
	});

	it('ships the migration its endpoints and tests expect, at the root', () => {
		// A workspace keeps migrations beside its constructs, in the folder the
		// database construct's name gives — not inside the API.
		const api = apiTemplate.files(options).map((f) => f.path);
		const root = generateRootConstructs(options).map((f) => f.path);

		expect(api.filter((path) => path.includes('migration'))).toEqual([]);
		expect(root).toContainEqual(
			expect.stringMatching(
				/^db\/database\/migrations\/\d{14}_create_users\.ts$/,
			),
		);
	});
});

describe('the API, in a workspace', () => {
	const options = (
		routesStructure: TemplateOptions['routesStructure'],
	): TemplateOptions => ({
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
		routesStructure,
	});

	it.each([
		['centralized-endpoints', 'src/endpoints/profiles/me.ts'],
		['centralized-routes', 'src/routes/profiles/me.ts'],
		['domain-based', 'src/profiles/routes/me.ts'],
	] as const)('keeps the %s layout', (structure, path) => {
		const paths = apiTemplate.files(options(structure)).map((f) => f.path);

		expect(paths).toContain(path);
		expect(paths).toContain(path.replace('me.ts', '__tests__/me.spec.ts'));
	});

	it('lists people only to staff, never publicly', () => {
		const files = apiTemplate.files(options('centralized-endpoints'));
		const paths = files.map((f) => f.path);

		expect(paths).not.toContainEqual(expect.stringContaining('users/list'));
		expect(paths).toContain('src/endpoints/admin/__tests__/users.spec.ts');
		expect(
			files.find(
				(f) => f.path === 'src/endpoints/admin/__tests__/users.spec.ts',
			)!.content,
		).toContain("factory.seed('superAdmin'");
		const users = files.find(
			(f) => f.path === 'src/endpoints/admin/users.ts',
		)!.content;
		expect(users).toContain('staffRouter');
		expect(users).toContain(".authorize(can('users.view'))");
	});

	it.each([
		['centralized-endpoints', './apps/*/src/endpoints/**/*.ts'],
		['centralized-routes', './apps/*/src/routes/**/*.ts'],
		['domain-based', './apps/*/src/**/routes/*.ts'],
	] as const)('covers the %s handlers from the root constructs glob', (structure, glob) => {
		// Every app's handlers, not only the API's: the build sorts endpoints
		// by the surface they were built from, so naming one app here would
		// only decide whose endpoints never load.
		const config = generateMonorepoFiles(
			options(structure),
			minimalTemplate,
		).find((f) => f.path === 'gkm.config.ts')!.content;

		expect(config).toContain("'./constructs/**/*.ts'");
		expect(config).toContain(`'${glob}'`);
		expect(config).not.toContain('./apps/api/');
	});
});

describe('generateSiteFiles - Next.js', () => {
	it('typechecks without project references to non-composite packages', () => {
		// `paths` point at the sources; a reference to a project that is not
		// `composite` turns the app's `tsc --noEmit` into TS6306.
		const tsconfig = generateSiteFiles({
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
			frontendFramework: 'nextjs',
		}).find((f) => f.path === 'apps/web/tsconfig.json');

		expect(JSON.parse(tsconfig!.content).references).toBeUndefined();
	});
});

describe('generateAuthPackage', () => {
	const options = (mobileApp: boolean): TemplateOptions => ({
		...baseOptions,
		name: 'shop',
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
		frontendFramework: 'nextjs',
		mobileApp,
	});
	const paths = (mobileApp: boolean) =>
		generateAuthPackage(options(mobileApp)).map((f) => f.path);

	it('writes nothing outside the fullstack workspace', () => {
		expect(generateAuthPackage(baseOptions)).toEqual([]);
	});

	it('exports the server plugins, the client hooks and the shared constants', () => {
		const pkg = JSON.parse(
			generateAuthPackage(options(false)).find(
				(f) => f.path === 'packages/auth/package.json',
			)!.content,
		);

		expect(pkg.name).toBe('@shop/auth');
		expect(pkg.exports).toEqual({
			'./server': './src/server/index.ts',
			'./client': './src/client/index.ts',
			'./*': './src/*.ts',
		});
		expect(paths(false)).toEqual(
			expect.arrayContaining([
				'packages/auth/src/magic-link.ts',
				'packages/auth/src/server/index.ts',
				'packages/auth/src/server/magic-link.ts',
				'packages/auth/src/server/email-limit.ts',
				'packages/auth/src/client/index.ts',
				'packages/auth/src/client/provider.tsx',
				'packages/auth/src/client/hooks.ts',
				'packages/auth/src/client/sign-in-link.ts',
			]),
		);
	});

	it('keeps store reviewers only with a mobile app', () => {
		expect(paths(true)).toContain('packages/auth/src/reviewers.ts');
		expect(paths(true)).toContain('packages/auth/src/server/reviewer-links.ts');
		expect(paths(false)).not.toContain('packages/auth/src/reviewers.ts');
		expect(paths(false)).not.toContain(
			'packages/auth/src/server/reviewer-links.ts',
		);

		const server = (mobileApp: boolean) =>
			generateAuthPackage(options(mobileApp)).find(
				(f) => f.path === 'packages/auth/src/server/index.ts',
			)!.content;
		expect(server(true)).toContain('reviewerLinks');
		expect(server(false)).not.toContain('reviewer');
	});

	it('is headless: the client imports neither the DOM nor React Native', () => {
		const client = generateAuthPackage(options(true))
			.filter((f) => f.path.startsWith('packages/auth/src/client/'))
			.map((f) => f.content)
			.join('\n');

		expect(client).toContain('export function AuthProvider(');
		expect(client).not.toContain('react-native');
		expect(client).not.toContain('react-dom');
		expect(client).not.toMatch(/\bwindow\./);
	});
});

describe('generateAuthAppFiles', () => {
	const options: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
	};

	it('builds and runs through gkm, since its entry is generated', () => {
		// No `src/` for `tsc` to find: the `BetterAuth` construct is the server.
		const pkg = JSON.parse(
			generateAuthAppFiles(options).find(
				(f) => f.path === 'apps/auth/package.json',
			)!.content,
		);

		expect(pkg.scripts.build).toBe('gkm build');
		expect(pkg.scripts.dev).toBe('gkm dev');
		expect(pkg.scripts.typecheck).toBeUndefined();
		expect(pkg.dependencies['@geekmidas/constructs']).toBeDefined();
	});

	it('leaves `@<name>/auth` to the shared sign-in package', () => {
		const pkg = JSON.parse(
			generateAuthAppFiles(options).find(
				(f) => f.path === 'apps/auth/package.json',
			)!.content,
		);

		expect(pkg.name).toBe('@test-project/auth-server');
		expect(pkg.dependencies['@test-project/auth']).toBe('workspace:*');
	});
});

describe('generateWorkspaceConfig, through generateMonorepoFiles', () => {
	const fullstackBase: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
	};

	const config = (options: Partial<TemplateOptions> = {}) =>
		generateMonorepoFiles(
			{ ...fullstackBase, ...options } as TemplateOptions,
			minimalTemplate,
		).find((f) => f.path === 'gkm.config.ts')!.content;

	it('names no apps — they are the constructs that said they have a process', () => {
		const cfg = config();

		expect(cfg).toContain("'./constructs/**/*.ts',");
		expect(cfg).not.toContain('apps: {');
		expect(cfg).not.toContain('envParser:');
		expect(cfg).not.toContain('logger:');
	});

	it('globs the directory the API was put in, when it is not apps/', () => {
		expect(config({ apiPath: 'services/api' })).toContain(
			"'./services/*/src/endpoints/**/*.ts',",
		);
	});

	it('names no services — every one of them is derived or defaulted', () => {
		const cfg = config({
			constructs: { database: true, cache: true, mail: true, uploads: true },
		});

		expect(cfg).not.toContain('services:');
	});

	it('names no deploy target — that is picked at deploy time', () => {
		expect(config({ deployTarget: 'dokploy' })).not.toContain('deploy:');
	});

	it('names no shared block, which nothing reads', () => {
		expect(config()).not.toContain('shared:');
	});
});

describe('generateModelsPackage', () => {
	it('should return empty array for non-monorepo', () => {
		const files = generateModelsPackage(baseOptions);
		expect(files).toHaveLength(0);
	});

	it('should generate models package for monorepo', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateModelsPackage(options);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('packages/models/package.json');
		expect(paths).toContain('packages/models/tsconfig.json');
		expect(paths).toContain('packages/models/src/common.ts');
		expect(paths).toContain('packages/models/src/user.ts');
	});

	it('should use correct package name', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateModelsPackage(options);
		const pkgJson = files.find(
			(f) => f.path === 'packages/models/package.json',
		);
		expect(pkgJson).toBeDefined();
		const pkg = JSON.parse(pkgJson!.content);
		expect(pkg.name).toBe('@test-project/models');
	});

	it('should have empty dependencies (zod is at root level)', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateModelsPackage(options);
		const pkgJson = files.find(
			(f) => f.path === 'packages/models/package.json',
		);
		expect(pkgJson).toBeDefined();
		const pkg = JSON.parse(pkgJson!.content);
		// zod is now at root level in monorepo, not in models package
		expect(pkg.dependencies).toEqual({});
	});

	it('should include example schemas', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateModelsPackage(options);
		const userTs = files.find((f) => f.path === 'packages/models/src/user.ts');
		const commonTs = files.find(
			(f) => f.path === 'packages/models/src/common.ts',
		);
		expect(userTs?.content).toContain('UserSchema');
		expect(userTs?.content).toContain('UserResponseSchema');
		expect(userTs?.content).toContain("import { z } from 'zod'");
		expect(commonTs?.content).toContain('PaginationSchema');
		expect(commonTs?.content).toContain('IdSchema');
	});

	it('should extend root tsconfig', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateModelsPackage(options);
		const tsConfig = files.find(
			(f) => f.path === 'packages/models/tsconfig.json',
		);
		expect(tsConfig).toBeDefined();
		const config = JSON.parse(tsConfig!.content);
		expect(config.extends).toBe('../../tsconfig.json');
	});
});

describe('shared shadcn components', () => {
	const fullstackOptions: TemplateOptions = {
		...baseOptions,
		template: 'fullstack',
		monorepo: true,
		apiPath: 'apps/api',
	};

	const COMPONENTS = [
		'button',
		'input',
		'card',
		'label',
		'badge',
		'separator',
		'tabs',
		'tooltip',
		'dialog',
	];

	describe.each([
		{
			framework: 'Next.js',
			generate: (options: TemplateOptions) =>
				generateSiteFiles({ ...options, frontendFramework: 'nextjs' }),
			rsc: true,
		},
		{
			framework: 'TanStack Start',
			generate: (options: TemplateOptions) =>
				generateSiteFiles({ ...options, frontendFramework: 'tanstack-start' }),
			rsc: false,
		},
	])('$framework', ({ generate, rsc }) => {
		const files = () => generate(fullstackOptions);
		const content = (path: string) =>
			files().find((f) => f.path === path)?.content;

		it('writes one component and story per primitive', () => {
			const paths = files().map((f) => f.path);

			for (const name of COMPONENTS) {
				expect(paths).toContain(`packages/ui/src/components/${name}.tsx`);
			}
			expect(paths).toContain('packages/ui/src/lib/utils.ts');
			expect(
				paths.some(
					(p) =>
						p.startsWith('apps/') &&
						(p.includes('components/ui/') || p.endsWith('lib/utils.ts')),
				),
			).toBe(false);
			for (const name of COMPONENTS) {
				expect(paths).toContain(
					`packages/ui/src/components/${name}.stories.tsx`,
				);
			}
		});

		it('installs the component dependencies in the UI package', () => {
			const pkg = JSON.parse(content('packages/ui/package.json')!);
			expect(pkg.devDependencies['@storybook/react-vite']).toBeDefined();
			for (const app of ['web', 'admin']) {
				const site = JSON.parse(content(`apps/${app}/package.json`)!);
				expect(site.dependencies['@test-project/ui']).toBe('workspace:*');
				expect(site.dependencies['tailwind-merge']).toBeUndefined();
			}
			expect(pkg.dependencies['@radix-ui/react-slot']).toBeDefined();
			expect(pkg.dependencies['class-variance-authority']).toBeDefined();
			expect(pkg.dependencies['tailwind-merge']).toBeDefined();
		});

		it('points the shadcn CLI at the UI package', () => {
			const config = JSON.parse(content('packages/ui/components.json')!);

			expect(config.tailwind.css).toBe('src/globals.css');
			expect(config.rsc).toBe(rsc);
			expect(config.aliases.ui).toBe('~/components');
		});

		it('carries the theme in the stylesheet the app imports', () => {
			const styles = content('packages/ui/src/globals.css')!;

			expect(styles).toContain('@import "tailwindcss"');
			expect(styles).toContain('--color-primary');
			expect(styles).toContain('apps/admin/src');
		});

		it('resolves `~` to the app alone', () => {
			const tsconfig = JSON.parse(content('apps/web/tsconfig.json')!);

			expect(tsconfig.compilerOptions.paths['~/*']).toEqual(['./src/*']);
			expect(
				Object.keys(tsconfig.compilerOptions.paths).some((k) =>
					k.includes('/ui'),
				),
			).toBe(false);
		});
	});

	it('builds the Next.js home page from the shared components', () => {
		const page = generateSiteFiles({
			...fullstackOptions,
			frontendFramework: 'nextjs',
		}).find((f) => f.path === 'apps/web/src/app/page.tsx')!.content;

		expect(page).toContain("from '@test-project/ui/components/card'");
	});

	it('marks the radix-based components as client components', () => {
		const dialog = generateSiteFiles({
			...fullstackOptions,
			frontendFramework: 'nextjs',
		}).find((f) => f.path === 'packages/ui/src/components/dialog.tsx')!.content;

		expect(dialog.startsWith("'use client';")).toBe(true);
	});
});

describe('generateTestFiles', () => {
	it('should return empty array when database is disabled', () => {
		const options = {
			...baseOptions,
			constructs: { ...baseOptions.constructs, database: false },
		};
		const files = generateTestFiles(options, minimalTemplate);
		expect(files).toHaveLength(0);
	});

	it('should generate all test infrastructure files when database is enabled', () => {
		const files = generateTestFiles(baseOptions, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('test/config.ts');
		expect(paths).toContain('src/constructs/__tests__/database.spec.ts');
		// The factory is the project's, not the app's.
		expect(paths.filter((path) => path.includes('factor'))).toEqual([]);
	});

	it('should use wrapVitestKyselyTransaction in config', () => {
		const files = generateTestFiles(baseOptions, minimalTemplate);
		const configFile = files.find((f) => f.path === 'test/config.ts');
		expect(configFile).toBeDefined();
		expect(configFile!.content).toContain('wrapVitestKyselyTransaction');
		expect(configFile!.content).toContain('@geekmidas/testkit/kysely');
		// The declared database's schema type, and the key it publishes.
		expect(configFile!.content).toContain('../src/constructs/database.ts');
		// Connects through the construct, so the tests use the plugins the app
		// does — a hand-rolled client without `CamelCasePlugin` writes
		// `createdAt` where the app writes `created_at`.
		expect(configFile!.content).toContain('connection: database');
		expect(configFile!.content).not.toContain('new Kysely');
	});

	// `@geekmidas/cli/vitest` migrates every construct before any test runs,
	// as its owner. A migrator of the project's own is a second one to keep in
	// step — with the folder, the role, and which constructs there are.
	it('writes no migrator of its own', () => {
		const paths = generateTestFiles(baseOptions, minimalTemplate).map(
			(f) => f.path,
		);

		expect(paths).not.toContain('test/globalSetup.ts');
		expect(paths).not.toContain('kysely.config.ts');
	});

	it('writes one factory per database, named after it, at the project root', () => {
		const files = generateTestFactoryFiles(baseOptions);
		expect(files.map((f) => f.path)).toEqual(['test/factories/database.ts']);

		const factory = files[0]!.content;
		expect(factory).toContain('KyselyFactory.createBuilder');
		expect(factory).toContain('export function createFactory');
		expect(factory).toContain("factories.get('database')");
		// From the root: a single app's constructs live under src/.
		expect(factory).toContain("from '../../src/constructs/database.ts'");

		// A fullstack monorepo declares its constructs at the root, through the
		// path the root tsconfig maps.
		const fullstack = generateTestFactoryFiles({
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
		})[0]!.content;
		expect(fullstack).toContain('superAdmin: KyselyFactory.createSeed');
		expect(fullstack).toContain(
			`from '@${baseOptions.name}/constructs/database.ts'`,
		);

		// An API monorepo keeps them in the app, where the root has no alias.
		const api = generateTestFactoryFiles({
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		})[0]!.content;
		expect(api).toContain("from '../../apps/api/src/constructs/database.ts'");
	});

	it('writes no factory without a database', () => {
		expect(
			generateTestFactoryFiles({
				...baseOptions,
				constructs: { ...baseOptions.constructs, database: false },
			}),
		).toEqual([]);
	});

	it('should generate example spec with transaction-wrapped it', () => {
		const files = generateTestFiles(baseOptions, minimalTemplate);
		const exampleSpec = files.find(
			(f) => f.path === 'src/constructs/__tests__/database.spec.ts',
		);
		expect(exampleSpec).toBeDefined();
		expect(exampleSpec!.content).toContain("from '../../../test/config.ts'");
		expect(exampleSpec!.content).toContain('{ trx }');
	});

	it('should work with fullstack template options', () => {
		const options: TemplateOptions = {
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateTestFiles(options, apiTemplate);
		expect(files.length).toBeGreaterThan(0);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('test/config.ts');
		expect(paths).not.toContain('test/globalSetup.ts');
	});
});

describe('generateConfigFiles - vitest.config.ts', () => {
	it('should generate vitest.config.ts when database is enabled (standalone)', () => {
		const files = generateConfigFiles(baseOptions, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('vitest.config.ts');

		const vitestConfig = files.find((f) => f.path === 'vitest.config.ts');
		expect(vitestConfig!.content).toContain(
			"globalSetup: ['@geekmidas/cli/vitest']",
		);
		expect(vitestConfig!.content).toContain('tsconfigPaths: true');
		expect(vitestConfig!.content).not.toContain('vite-tsconfig-paths');
		expect(vitestConfig!.content).not.toContain('globals: true');
	});

	it('should not generate vitest.config.ts when database is disabled', () => {
		const options = {
			...baseOptions,
			constructs: { ...baseOptions.constructs, database: false },
		};
		const files = generateConfigFiles(options, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).not.toContain('vitest.config.ts');
	});

	it('should generate vitest.config.ts for monorepo app with database', () => {
		const options: TemplateOptions = {
			...baseOptions,
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateConfigFiles(options, minimalTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('vitest.config.ts');
	});

	it('should generate vitest.config.ts for fullstack template with database', () => {
		const options: TemplateOptions = {
			...baseOptions,
			template: 'fullstack',
			monorepo: true,
			apiPath: 'apps/api',
		};
		const files = generateConfigFiles(options, apiTemplate);
		const paths = files.map((f) => f.path);
		expect(paths).toContain('vitest.config.ts');
	});
});

describe('generatePackageJson - testkit dependencies', () => {
	it('should include testkit and faker when database is enabled', () => {
		const files = generatePackageJson(baseOptions, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.devDependencies['@geekmidas/testkit']).toMatch(RELEASE_LINE);
		expect(pkg.devDependencies['@faker-js/faker']).toMatch(/^~/);
	});

	it('should not include testkit when database is disabled', () => {
		const options = {
			...baseOptions,
			constructs: { ...baseOptions.constructs, database: false },
		};
		const files = generatePackageJson(options, minimalTemplate);
		const pkg = JSON.parse(files[0].content);
		expect(pkg.devDependencies['@geekmidas/testkit']).toBeUndefined();
		expect(pkg.devDependencies['@faker-js/faker']).toBeUndefined();
	});
});

describe('generateAgentFiles', () => {
	it('writes AGENTS.md and a CLAUDE.md that imports it', () => {
		const files = generateAgentFiles(baseOptions, minimalTemplate);

		expect(files.map((f) => f.path)).toEqual(['AGENTS.md', 'CLAUDE.md']);

		// The instructions live in one file. `CLAUDE.md` imports it rather than
		// repeating it, because the copy that drifts is the one nobody opened —
		// and imports it rather than linking, because a link is not loaded.
		const claude = files.find((f) => f.path === 'CLAUDE.md')!.content;
		expect(claude).toMatch(/^@AGENTS\.md$/m);
		expect(claude).not.toContain('## Commands');
	});

	it('shows handlers the `db` the router gives them', () => {
		const withDb: TemplateOptions = {
			...baseOptions,
			constructs: { ...baseOptions.constructs, database: true },
		};
		const agents = generateAgentFiles(withDb, minimalTemplate)[0].content;

		// What the scaffold's own endpoints use — not a service lookup, and not
		// a factory reached through `.endpoints`.
		expect(agents).toContain('async ({ db }) =>');
		expect(agents).toContain('export const router = api.database(database);');
		expect(agents).toContain("import { router } from '~/router.ts';");
		expect(agents).not.toContain('services.database');
		expect(agents).not.toContain('.endpoints');
	});

	it('keeps data out of migrations, and reference data in seeds', () => {
		const withDb: TemplateOptions = {
			...baseOptions,
			constructs: { ...baseOptions.constructs, database: true },
		};
		const agents = generateAgentFiles(withDb, minimalTemplate)[0].content;

		// A permission catalogue inserted by a migration is data in the wrong
		// place — the guide says where it goes before an agent writes one.
		expect(agents).toContain('Migrations hold schema, never data.');
		expect(agents).toContain('Reference data is a seed.');
		expect(agents).toContain('A seed is an upsert, run every time.');
		expect(agents).toContain('db/database/migrations/');
		expect(agents).toContain('gkm dev --seed');
	});

	it('names the glob the workspace actually uses', () => {
		// A monorepo keeps constructs at its root; a single app keeps them under
		// `src/`. The guide quotes the config, so quoting the wrong one is the
		// first thing a reader would check and the first reason to distrust it.
		const single = generateAgentFiles(baseOptions, minimalTemplate)[0].content;
		expect(single).toContain("constructs: './src/constructs/**/*.ts'");

		const workspace = generateAgentFiles(
			{ ...baseOptions, monorepo: true, apiPath: 'apps/api' },
			minimalTemplate,
		)[0].content;
		expect(workspace).toContain("constructs: './constructs/**/*.ts'");
		expect(workspace).not.toContain('./src/constructs/**/*.ts');
	});

	it('documents only what was generated', () => {
		// A worker has no HTTP surface, so an endpoint guide beside it would be
		// teaching an API this project does not have.
		const worker = generateAgentFiles(
			{ ...baseOptions, template: 'worker' },
			workerTemplate,
		)[0].content;
		expect(worker).not.toContain('## Adding an endpoint');

		const api = generateAgentFiles(baseOptions, apiTemplate)[0].content;
		expect(api).toContain('## Adding an endpoint');
	});

	it('omits the database section when there is no database', () => {
		const without = generateAgentFiles(
			{
				...baseOptions,
				constructs: { ...baseOptions.constructs, database: false },
			},
			minimalTemplate,
		)[0].content;
		expect(without).not.toContain('## Database');

		expect(
			generateAgentFiles(baseOptions, minimalTemplate)[0].content,
		).toContain('## Database');
	});

	it('states the Zod convention, which is the easiest thing here to get wrong', () => {
		const agents = generateAgentFiles(baseOptions, minimalTemplate)[0].content;
		expect(agents).toContain('z.email()');
		expect(agents).toContain('z.string().email()');
	});

	it('uses the package manager the project was scaffolded with', () => {
		const npm = generateAgentFiles(
			{ ...baseOptions, packageManager: 'npm' },
			minimalTemplate,
		)[0].content;
		expect(npm).toContain('npx gkm dev');

		const pnpm = generateAgentFiles(baseOptions, minimalTemplate)[0].content;
		expect(pnpm).toContain('pnpm exec gkm dev');
	});
});

describe('generateDeployFiles', () => {
	const sst = (overrides: Partial<TemplateOptions>) =>
		generateDeployFiles({
			...baseOptions,
			deployTarget: 'sst',
			region: 'eu-west-1',
			...overrides,
		} as TemplateOptions);

	it('writes nothing for a target that is not SST', () => {
		expect(sst({ deployTarget: 'dokploy' })).toEqual([]);
		expect(sst({ deployTarget: 'none' })).toEqual([]);
	});

	it('asks for a sender only when the project sends mail', () => {
		const withMail = sst({
			constructs: { database: true, cache: false, mail: true, uploads: false },
		})[0]!.content;
		const without = sst({
			constructs: { database: true, cache: false, mail: false, uploads: false },
		})[0]!.content;

		expect(withMail).toContain('Mail: { from: process.env.MAIL_FROM');
		expect(without).not.toContain('MAIL_FROM');
	});

	it('creates no network for a project with no database', () => {
		const content = sst({
			template: 'api',
			constructs: {
				database: false,
				cache: false,
				mail: false,
				uploads: false,
			},
		})[0]!.content;

		expect(content).not.toContain('Vpc');
		expect(content).not.toContain('Database:');
	});
});

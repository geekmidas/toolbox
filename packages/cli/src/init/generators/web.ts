import { DEPENDENCY_VERSIONS, TOOLCHAIN_VERSIONS } from '../dependencies.js';
import type { GeneratedFile, TemplateOptions } from '../templates/index.js';
import { GEEKMIDAS_VERSIONS } from '../versions.js';
import {
	workspaceReact,
	workspaceReactDom,
	workspaceReactDomTypes,
	workspaceReactTypes,
} from './react.js';
import type { SiteApp } from './site-auth.js';
import { siteTestDependencies } from './site-tests.js';

/**
 * One of the fullstack template's sites — the web site or the admin panel —
 * as a Next.js app.
 */
export function nextSiteFiles(
	options: TemplateOptions,
	app: SiteApp,
): GeneratedFile[] {
	const packageName = `@${options.name}/${app.key}`;
	const modelsPackage = `@${options.name}/models`;
	const ui = `@${options.name}/ui`;

	// package.json for web app
	const packageJson = {
		name: packageName,
		version: '0.0.1',
		private: true,
		type: 'module',
		scripts: {
			dev: 'gkm exec -- next dev --turbopack',
			build: 'gkm exec -- next build',
			start: 'next start',
			typecheck: 'tsc --noEmit',
		},
		dependencies: {
			[modelsPackage]: 'workspace:*',
			[ui]: 'workspace:*',
			[`@${options.name}/auth`]: 'workspace:*',
			'@tanstack/react-query': DEPENDENCY_VERSIONS['@tanstack/react-query'],
			'@geekmidas/envkit': GEEKMIDAS_VERSIONS['@geekmidas/envkit'],
			next: DEPENDENCY_VERSIONS['next'],
			react: workspaceReact(options),
			'react-dom': workspaceReactDom(options),
		},
		devDependencies: {
			'@geekmidas/cli': GEEKMIDAS_VERSIONS['@geekmidas/cli'],
			'@tailwindcss/postcss': DEPENDENCY_VERSIONS['@tailwindcss/postcss'],
			'@types/node': DEPENDENCY_VERSIONS['@types/node'],
			'@types/react': workspaceReactTypes(options),
			'@types/react-dom': workspaceReactDomTypes(options),
			tailwindcss: DEPENDENCY_VERSIONS['tailwindcss'],
			tsx: TOOLCHAIN_VERSIONS['tsx'],
			typescript: TOOLCHAIN_VERSIONS['typescript'],
			...siteTestDependencies(),
		},
		// The harness `gkm test` generates for this site.
		imports: { '#test': './.gkm/test/index.ts' },
	};

	// next.config.ts
	const nextConfig = `import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  // The app without its tests: they import \`#test\`, which \`gkm test\`
  // generates and a build has not.
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  // Workspace packages ship TypeScript, not a build.
  transpilePackages: ['${modelsPackage}', '@${options.name}/auth', '${ui}'],
};

export default nextConfig;
`;

	// postcss.config.mjs for Tailwind v4
	const postcssConfig = `export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};
`;

	// tsconfig.json for Next.js
	// Note: Next.js handles compilation, so noEmit: true
	const tsConfig = {
		extends: '../../tsconfig.json',
		compilerOptions: {
			lib: ['dom', 'dom.iterable', 'ES2022'],
			allowJs: true,
			skipLibCheck: true,
			strict: true,
			noEmit: true,
			allowImportingTsExtensions: true,
			esModuleInterop: true,
			module: 'ESNext',
			moduleResolution: 'bundler',
			resolveJsonModule: true,
			isolatedModules: true,
			jsx: 'preserve',
			incremental: true,
			plugins: [
				{
					name: 'next',
				},
			],
			paths: {
				'~/*': ['./src/*'],
				// Every API's client, generated at the workspace root.
				[`@${options.name}/client/*`]: ['../../.gkm/client/*'],
				// The harness types itself by the constructs, which import each
				// other this way.
				[`@${options.name}/constructs/*`]: ['../../constructs/*'],
				[`${modelsPackage}`]: ['../../packages/models/src'],
				[`${modelsPackage}/*`]: ['../../packages/models/src/*'],
			},
		},
		include: ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
		exclude: ['node_modules'],
		// No project `references`: the `paths` above already point at the
		// sources, and a reference to a project that is not `composite` makes
		// `tsc --noEmit` — the app's `typecheck` — an error.
	};

	// What `next build` typechecks. `exclude` replaces the one it extends.
	const tsConfigBuild = {
		extends: './tsconfig.json',
		exclude: ['node_modules', '**/__tests__/**', 'vitest.config.ts'],
	};

	// App layout
	const layoutTsx = `import type { Metadata } from 'next';
export { RootLayout as default } from '${ui}/layout';

export const metadata: Metadata = {
  title: '${app.title(options)}',
  description: 'Created with gkm init',
};
`;

	const pages = app.key === 'admin' ? adminPages() : webPages(options);

	// .gitignore for Next.js
	const gitignore = `.next/
next-env.d.ts
node_modules/
.env.local
*.log
`;

	return [
		{
			path: `${app.dir}/package.json`,
			content: `${JSON.stringify(packageJson, null, 2)}\n`,
		},
		{ path: `${app.dir}/next.config.ts`, content: nextConfig },
		{ path: `${app.dir}/postcss.config.mjs`, content: postcssConfig },
		{
			path: `${app.dir}/tsconfig.json`,
			content: `${JSON.stringify(tsConfig, null, 2)}\n`,
		},
		{
			path: `${app.dir}/tsconfig.build.json`,
			content: `${JSON.stringify(tsConfigBuild, null, 2)}\n`,
		},
		{ path: `${app.dir}/src/app/layout.tsx`, content: layoutTsx },
		...[...pages, ...signInPages(ui)].map(({ path, content }) => ({
			path: `${app.dir}/src/app/${path}`,
			content,
		})),

		{ path: `${app.dir}/.gitignore`, content: gitignore },
	];
}

/** `/login` and `/signing-in`, the same on both sites. */
function signInPages(ui: string): GeneratedFile[] {
	return [
		{
			path: 'login/page.tsx',
			content: `export { LoginPage as default } from '${ui}/pages';
`,
		},
		{
			path: 'signing-in/page.tsx',
			content: `export { SigningInPage as default } from '${ui}/pages';
`,
		},
	];
}

/** The web site's pages: its home, and signing in. */
function webPages(options: TemplateOptions): GeneratedFile[] {
	return [
		{
			path: 'page.tsx',
			content: `import { api } from '@${options.name}/ui/api';
import { Account } from '~/auth/account.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@${options.name}/ui/components/card';

export default async function Home() {
  // Type-safe API call using the generated client
  const health = await api('GET /health').catch(() => null);

  return (
    <main className="min-h-screen bg-background p-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex items-center justify-between">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">Welcome to ${options.name}</h1>
            <p className="text-muted-foreground">Your fullstack application is ready.</p>
          </div>
          <Account />
        </header>

        <Card>
          <CardHeader>
            <CardTitle>API Status</CardTitle>
            <CardDescription>Connection to your backend API</CardDescription>
          </CardHeader>
          <CardContent>
            {health ? (
              <pre className="rounded-lg bg-muted p-4 text-sm">
                {JSON.stringify(health, null, 2)}
              </pre>
            ) : (
              <p className="text-destructive">Unable to connect to API</p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
`,
		},
	];
}

/** The admin panel's pages: everything behind the staff gate, and signing in. */
function adminPages(): GeneratedFile[] {
	return [
		{
			path: 'page.tsx',
			content: `'use client';

import { useRouter } from 'next/navigation';
import { Dashboard } from '~/admin/dashboard.tsx';
import { StaffGate } from '~/auth/staff-gate.tsx';

export default function AdminHome() {
  const router = useRouter();
  const toLogin = () => router.replace('/login');

  return (
    <StaffGate toLogin={toLogin}>
      <Dashboard onSignedOut={toLogin} />
    </StaffGate>
  );
}
`,
		},
	];
}

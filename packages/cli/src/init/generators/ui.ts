import {
	TOOLCHAIN_VERSIONS as tools,
	DEPENDENCY_VERSIONS as versions,
} from '../dependencies.js';
import type { GeneratedFile, TemplateOptions } from '../templates/index.js';
import { GEEKMIDAS_VERSIONS } from '../versions.js';
import {
	workspaceReact,
	workspaceReactDom,
	workspaceReactDomTypes,
	workspaceReactTypes,
} from './react.js';
import {
	SHADCN_DEPENDENCIES,
	SHADCN_GLOBALS_CSS,
	shadcnFiles,
} from './shadcn.js';

/** Both sites compile the same source, including the public URLs for their stage. */
export function uiFiles(options: TemplateOptions): GeneratedFile[] {
	const next = options.frontendFramework !== 'tanstack-start';
	const framework = next ? 'next' : '@tanstack/react-router';
	const storybook = versions.storybook;
	const pkg = {
		name: `@${options.name}/ui`,
		private: true,
		type: 'module',
		exports: {
			'./globals.css': './src/globals.css',
			'./api': './src/api.ts',
			'./lib/*': './src/lib/*.ts',
			'./components/*': './src/components/*.tsx',
			'./*': './src/*.tsx',
		},
		scripts: {
			typecheck: 'tsc --noEmit',
			storybook: 'storybook dev -p 6006',
			'build-storybook': 'storybook build',
		},
		dependencies: {
			...SHADCN_DEPENDENCIES,
			[`@${options.name}/auth`]: 'workspace:*',
			'@geekmidas/envkit': GEEKMIDAS_VERSIONS['@geekmidas/envkit'],
			'@tanstack/react-query': versions['@tanstack/react-query'],
			'better-auth': versions['better-auth'],
			[framework]: versions[framework],
			...(!next && {
				'@tanstack/react-start': versions['@tanstack/react-start'],
			}),
			react: workspaceReact(options),
			'react-dom': workspaceReactDom(options),
			tailwindcss: versions.tailwindcss,
		},
		devDependencies: {
			'@geekmidas/testkit': GEEKMIDAS_VERSIONS['@geekmidas/testkit'],
			'@storybook/react-vite': storybook,
			vitest: tools.vitest,
			'@tailwindcss/vite': versions['@tailwindcss/vite'],
			'@types/node': versions['@types/node'],
			'@types/react': workspaceReactTypes(options),
			'@types/react-dom': workspaceReactDomTypes(options),
			'@vitejs/plugin-react': tools['@vitejs/plugin-react'],
			storybook,
			typescript: tools.typescript,
			vite: tools.vite,
		},
	};
	const tsconfig = {
		extends: '../../tsconfig.json',
		compilerOptions: {
			lib: ['DOM', 'DOM.Iterable', 'ES2022'],
			module: 'ESNext',
			moduleResolution: 'bundler',
			types: ['node', 'vite/client'],
			paths: {
				'~/*': ['./src/*'],
				[`@${options.name}/client/*`]: ['../../.gkm/client/*'],
			},
		},
		include: ['src', '.storybook'],
	};
	return [
		{
			path: 'packages/ui/package.json',
			content: `${JSON.stringify(pkg, null, 2)}\n`,
		},
		{
			path: 'packages/ui/tsconfig.json',
			content: `${JSON.stringify(tsconfig, null, 2)}\n`,
		},
		{ path: 'packages/ui/.gitignore', content: 'storybook-static/\n' },
		...shadcnFiles(next),
		...storybookFiles(),
		...(next ? nextLayout() : tanstackLayout()),
		{
			path: 'packages/ui/src/globals.css',
			content: `${SHADCN_GLOBALS_CSS}
@source ".";
@source "../../../apps/web/src";
@source "../../../apps/admin/src";
`,
		},
		{
			path: 'packages/ui/src/config.ts',
			content: `import { EnvironmentParser } from '@geekmidas/envkit';

const env = new EnvironmentParser({
  apiUrl: ${next ? 'process.env.NEXT_PUBLIC_API_URL' : 'import.meta.env.VITE_API_URL'},
  authUrl: ${next ? 'process.env.NEXT_PUBLIC_AUTH_URL' : 'import.meta.env.VITE_AUTH_URL'},
});

export const clientConfig = env.create((get) => ({
  apiUrl: get('apiUrl').string(),
  authUrl: get('authUrl').string(),
})).parse();
`,
		},
		{
			path: 'packages/ui/src/lib/query-client.ts',
			content: `import { QueryClient } from '@tanstack/react-query';

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient() {
  // Server requests must never share a cache.
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
`,
		},
		{
			path: 'packages/ui/src/api.ts',
			content: `import { createApi } from '@${options.name}/client/api';
import { clientConfig } from './config.ts';
import { getQueryClient } from './lib/query-client.ts';

export function createAppApi(options?: { headers?: Record<string, string> }) {
  return createApi({
    baseURL: clientConfig.apiUrl,
    queryClient: getQueryClient(),
    headers: options?.headers,
    onRequest: (config) => ({ ...config, credentials: 'include' }),
  });
}

export const api = createAppApi();
`,
		},
		{
			path: 'packages/ui/src/providers.tsx',
			content: `'use client';

import { AuthProvider } from '@${options.name}/auth/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { magicLinkClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import type { ReactNode } from 'react';
import { clientConfig } from './config.ts';
import { getQueryClient } from './lib/query-client.ts';

const authClient = createAuthClient({
  baseURL: clientConfig.authUrl,
  plugins: [magicLinkClient()],
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider client={authClient}>
      <QueryClientProvider client={getQueryClient()}>{children}</QueryClientProvider>
    </AuthProvider>
  );
}
`,
		},
		{
			path: 'packages/ui/src/pages.tsx',
			content: `'use client';

import { ${next ? 'useRouter' : 'useNavigate'} } from '${next ? 'next/navigation' : framework}';
import type { ReactNode } from 'react';
import { LoginForm } from './login-form.tsx';
import { SigningIn } from './signing-in.tsx';

function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-8">
      {children}
    </main>
  );
}

export function LoginPage() {
  return <SignInLayout><LoginForm /></SignInLayout>;
}

export function SigningInPage() {
  const ${next ? 'router = useRouter()' : 'navigate = useNavigate()'};
  return (
    <SignInLayout>
      <SigningIn onSignedIn={() => ${next ? "router.replace('/')" : "navigate({ to: '/', replace: true })"}} />
    </SignInLayout>
  );
}
`,
		},
	];
}

function storybookFiles(): GeneratedFile[] {
	return [
		{
			path: 'packages/ui/.storybook/main.ts',
			content: `import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  async viteFinal(config) {
    config.plugins = [...(config.plugins ?? []), tailwindcss()];
    return config;
  },
};

export default config;
`,
		},
		{
			path: 'packages/ui/.storybook/preview.ts',
			content: "import '../src/globals.css';\n",
		},
	];
}

function nextLayout(): GeneratedFile[] {
	return [
		{
			path: 'packages/ui/src/layout.tsx',
			content: `import './globals.css';
import { Providers } from './providers.tsx';
import type { ReactNode } from 'react';

export function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
`,
		},
	];
}

function tanstackLayout(): GeneratedFile[] {
	return [
		{
			path: 'packages/ui/src/lib/vite.ts',
			content: `import { Credentials } from '@geekmidas/envkit/credentials';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export const siteConfig = defineConfig({
  // Vite resolves tsconfig \`paths\` itself; no plugin needed.
  resolve: { tsconfigPaths: true },
  server: {
    port: Number(Credentials.PORT ?? 3001),
    // The local edge is a container: on Linux it cannot reach a server that
    // listens on localhost alone, and the site answers 502.
    host: true,
  },
  // VITE_* vars are inlined automatically; no manual loadEnv needed.
  envPrefix: 'VITE_',
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
});
`,
		},
		{
			path: 'packages/ui/src/lib/router.ts',
			content: `import { createRouter, type AnyRoute } from '@tanstack/react-router';

export function createSiteRouter<T extends AnyRoute>(routeTree: T) {
  return createRouter({
    routeTree,
    context: {},
    scrollRestoration: true,
    defaultPreload: 'intent',
  });
}
`,
		},
		{
			path: 'packages/ui/src/layout.tsx',
			content: `import './globals.css';

import { Providers } from './providers.tsx';
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';

export function createSiteRoot(title: string) {
  return createRootRoute({
    head: () => ({
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title },
      ],
    }),
    component: RootComponent,
  });
}

function RootComponent() {
  return (
    <RootDocument>
      <Providers>
        <Outlet />
      </Providers>
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
`,
		},
	];
}

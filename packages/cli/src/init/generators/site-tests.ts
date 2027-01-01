import { databaseFor } from '../constructs.js';
import { DEPENDENCY_VERSIONS, TOOLCHAIN_VERSIONS } from '../dependencies.js';
import type { GeneratedFile, TemplateOptions } from '../templates/index.js';
import { GEEKMIDAS_VERSIONS } from '../versions.js';
import type { SiteApp } from './site-auth.js';

/** What a site's tests import, and what `gkm test` checks is installed. */
export function siteTestDependencies(): Record<string, string> {
	return {
		'@geekmidas/constructs': GEEKMIDAS_VERSIONS['@geekmidas/constructs'],
		'@geekmidas/testkit': GEEKMIDAS_VERSIONS['@geekmidas/testkit'],
		'@playwright/test': DEPENDENCY_VERSIONS['@playwright/test'],
		'@testing-library/jest-dom':
			DEPENDENCY_VERSIONS['@testing-library/jest-dom'],
		'@testing-library/react': DEPENDENCY_VERSIONS['@testing-library/react'],
		'@testing-library/user-event':
			DEPENDENCY_VERSIONS['@testing-library/user-event'],
		'happy-dom': DEPENDENCY_VERSIONS['happy-dom'],
		kysely: DEPENDENCY_VERSIONS.kysely,
		msw: DEPENDENCY_VERSIONS.msw,
		vitest: TOOLCHAIN_VERSIONS.vitest,
	};
}

/** What the root's `e2e/` and `test/sites/` import, beside the constructs'. */
export function rootSiteTestDependencies(
	options: TemplateOptions,
): Record<string, string> {
	return {
		[`@${options.name}/ui`]: 'workspace:*',
		'@playwright/test': DEPENDENCY_VERSIONS['@playwright/test'],
	};
}

/** A site's Vitest config: the one both share. */
function siteVitestConfig(
	options: TemplateOptions,
	app: SiteApp,
): GeneratedFile {
	return {
		path: `${app.dir}/vitest.config.ts`,
		content: `export { siteTestConfig as default } from '@${options.name}/ui/lib/vitest';
`,
	};
}

/** Every site's Vitest config: its screens drawn in happy-dom. */
function sharedVitestConfig(): GeneratedFile {
	return {
		path: 'packages/ui/src/lib/vitest.ts',
		content: `import { screens } from '@geekmidas/testkit/screen';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export const siteTestConfig = defineConfig({
  // Vite resolves tsconfig \`paths\` itself; no plugin needed.
  resolve: { tsconfigPaths: true },
  plugins: [viteReact()],
  // What \`render\` from \`#test\` draws in.
  test: { ...screens() },
});
`,
	};
}

/**
 * How the sites are tested: who signs in on each and how, and one example of
 * each kind — a screen, a journey, and the one path that is an e2e test.
 */
export function siteTestFiles(
	options: TemplateOptions,
	sites: readonly SiteApp[],
): GeneratedFile[] {
	return [
		sharedVitestConfig(),
		...sites.map((site) => siteVitestConfig(options, site)),
		...sites.map(siteDefinition),
		signInSteps(options),
		...(options.constructs.database ? [screenSpec(), journeySpec()] : []),
		e2eTest(options),
	];
}

const CONSTRUCT_FILES = { web: 'site', admin: 'admin' } as const;

/** `test/sites/<site>.ts` */
function siteDefinition(site: SiteApp): GeneratedFile {
	return {
		path: `test/sites/${site.key}.ts`,
		content: `import { defineSite } from '@geekmidas/constructs/testing';
import { ${site.exportName} as site } from '../../constructs/${CONSTRUCT_FILES[site.key]}.ts';
import { providers, signInByEmail } from '../signInByEmail.ts';

/** What \`render\` draws inside, and what \`sites.${site.exportName}.signIn(person)\` does. */
export const ${site.exportName} = defineSite(site, { providers, signIn: signInByEmail });
`,
	};
}

/** What both sites are tested with: they share their sign-in page. */
function signInSteps(options: TemplateOptions): GeneratedFile {
	return {
		path: 'test/signInByEmail.ts',
		content: `import type { SignInTools } from '@geekmidas/constructs/testing';

/** What \`render\` draws a screen inside. Imported only when one is drawn. */
export const providers = async () =>
  (await import('@${options.name}/ui/providers')).Providers;

/** Sign in on a site's own page, with the link it emails. */
export async function signInByEmail(
  { page, mailbox }: SignInTools,
  { email }: { email: string },
) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await page.getByText('Check your email').waitFor();
  await page.goto((await mailbox(email).last()).link!);
}
`,
	};
}

/** A screen: drawn in happy-dom, answered by the real API. */
function screenSpec(): GeneratedFile {
	return {
		path: 'apps/web/src/auth/__tests__/account.spec.tsx',
		content: `import { describe, expect } from 'vitest';
import { it } from '#test';
import { Account } from '../account.tsx';

describe('the account corner', () => {
  it('says who is signed in, and signs them out', async ({
    browser,
    factories,
    render,
  }) => {
    const factory = await factories.get('${databaseFor().service}');
    const member = await factory.insert('users');
    await browser.signIn(member);

    const { screen, user } = render(<Account />);
    expect(
      await screen.findByText(\`Signed in as \${member.email}\`),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(browser.api.get('/profiles/me')).rejects.toMatchObject({
      status: 401,
    });
  });
});
`,
	};
}

/** A journey: a site opened in Chrome, still rolled back. */
function journeySpec(): GeneratedFile {
	return {
		path: 'apps/admin/src/admin/__tests__/users.spec.ts',
		content: `// @vitest-environment node
import { expect } from '@playwright/test';
import { describe } from 'vitest';
import { it } from '#test';

describe('the users page', () => {
  it('lists everyone to a Super admin', async ({ factories, sites }) => {
    const factory = await factories.get('${databaseFor().service}');
    const member = await factory.insert('users');
    const admin = await factory.seed('superAdmin');

    await sites.admin.signIn(admin);
    const page = await sites.admin.open('/');

    await expect(page.getByText(member.email)).toBeVisible();
  });

  it('is closed to a member', async ({ factories, sites }) => {
    const factory = await factories.get('${databaseFor().service}');

    await sites.admin.signIn(await factory.insert('users'));
    const page = await sites.admin.open('/');

    await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible();
  });
});
`,
	};
}

/** The one path every product has that people cannot do without: getting in. */
function e2eTest(options: TemplateOptions): GeneratedFile {
	return {
		path: 'e2e/sign-in.e2e.ts',
		content: `import { expect, test } from '#test/e2e';

// Every app running, and the rows saved. Keep these to what ${options.name}
// cannot be without: getting in, paying, the one thing it is for.
test('someone signs in with the link they are emailed', async ({
  faker,
  mailbox,
  sites,
}) => {
  const email = faker.internet.email();
  const page = await sites.web.open('/login');

  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.goto((await mailbox(email).last()).link!);

  await expect(page.getByText(\`Signed in as \${email}\`)).toBeVisible();
});
`,
	};
}

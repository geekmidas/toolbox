import { expect } from '@playwright/test';
import { describe } from 'vitest';
import { it } from '#test';

/**
 * Both sites in Chrome, on this test's transaction: the admin is Next and the
 * other is Vite, so each kind of dev server is opened once.
 */
describe('the sites', () => {
	it('shows whoever signed in what the API has', async ({
		browser,
		faker,
		sites,
	}) => {
		// Through the API rather than the factory: the list is cached outside the
		// test's transaction, and creating a user is what empties that.
		const user = await browser.api.post('/users', {
			body: { name: faker.person.fullName(), email: faker.internet.email() },
		});

		await sites.admin.signIn(user);
		const page = await sites.admin.open('/');

		await expect(page.getByText(`Signed in as ${user.email}`)).toBeVisible();
		await expect(page.getByRole('listitem')).toContainText([user.name]);
	});

	it('gives the page the addresses of this stage', async ({ sites }) => {
		const page = await sites.web.open('/');

		await expect(page.getByText(/^https?:\/\/api-test\./)).toBeVisible();
	});
});

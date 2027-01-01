import { describe, expect } from 'vitest';
import { it } from '#test';
import { ApiUsers } from '../users';

/**
 * A screen, drawn on its own and answered by the real API: what it lists is in
 * this test's transaction, created through the same API.
 */
describe('the users screen', () => {
	it('lists who the API has', async ({ browser, faker, render }) => {
		// Through the API rather than the factory: the list is cached outside the
		// test's transaction, and creating a user is what empties that.
		const user = await browser.api.post('/users', {
			body: { name: faker.person.fullName(), email: faker.internet.email() },
		});

		const { screen } = render(<ApiUsers />);

		expect(await screen.findByText(user.name)).toBeVisible();
	});
});

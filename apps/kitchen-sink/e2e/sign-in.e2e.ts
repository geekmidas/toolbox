import { expect, test } from '#test/e2e';

// Every app running as its own process, and the rows saved. One journey, the
// one nothing else works without: getting in, and being shown what is there.
test('someone signs in with the link they are emailed', async ({
	factories,
	sites,
}) => {
	const factory = await factories.get('database');
	const user = await factory.insert('users');

	await sites.admin.signIn(user);
	const page = await sites.admin.open('/');

	await expect(page.getByText(`Signed in as ${user.email}`)).toBeVisible();
	await expect(page.getByText(user.name)).toBeVisible();
});

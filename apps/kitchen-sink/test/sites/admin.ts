import { defineSite } from '@geekmidas/constructs/testing';
import { admin as site } from '../../constructs/site.js';

/** What `sites.admin.signIn(person)` does: the sign-in page, and its email. */
export const admin = defineSite(site, {
	async signIn({ page, mailbox }, { email }: { email: string }) {
		await page.goto('/login');
		await page.getByLabel('Email').fill(email);
		await page.getByRole('button', { name: 'Email me a link' }).click();
		await page.getByText('Check your email').waitFor();
		await page.goto((await mailbox(email).last()).link!);
	},
});

import { defineSite } from '@geekmidas/constructs/testing';
import { web as site } from '../../sites/web.js';

export const web = defineSite(site, {
	providers:
		async () =>
		({ children }) =>
			children,
	async signIn({ page }, { email }: { email: string }) {
		await page.goto(`/login?email=${email}`);
	},
});

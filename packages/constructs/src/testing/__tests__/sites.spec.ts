import { describe, expect, it } from 'vitest';
import {
	defineSite,
	NobodySignedIn,
	NotAWildcardSite,
	type OpenSiteOptions,
	openSite,
	type SignInSite,
} from '../sites';

/**
 * What `sites.<site>` does with the steps `test/sites/` gives it. The Chrome it
 * opens is a stand-in that notes where it was sent: the real one is driven by
 * kitchen-sink's journey, through `gkm test`.
 */
function siteWith({
	signedIn = true,
	url = 'https://shop.test',
	...definition
}: {
	signedIn?: boolean;
	url?: string;
	signIn?: Parameters<typeof defineSite<any>>[1]['signIn'];
} = {}) {
	const visited: string[] = [];
	const options = {
		source: {
			id: 'Web',
			...(definition.signIn && {
				definition: defineSite({ id: 'Web' }, { signIn: definition.signIn }),
			}),
		},
		url,
		tab: {
			context: async () => ({
				newPage: async () => ({
					goto: async (to: string) => void visited.push(to),
					waitForLoadState: async () => {},
					close: async () => {},
				}),
			}),
			get: async () => (signedIn ? { user: {} } : undefined),
		},
		mailbox: () => undefined,
		sessions: ['https://auth.shop.test/api/auth/get-session'],
	} as unknown as OpenSiteOptions;
	return { site: openSite(options) as SignInSite<any>, visited };
}

describe('sites.<site>', () => {
	it('opens its front page, or the path it is given', async () => {
		const { site, visited } = siteWith();

		await site.open();
		await site.open('/members?page=2');

		expect(visited).toEqual([
			'https://shop.test/',
			'https://shop.test/members?page=2',
		]);
	});

	it('hands the steps the person, and only an address as one', async () => {
		const people: unknown[] = [];
		const { site } = siteWith({
			signIn: async (_tools, person) => void people.push(person),
		});
		const member = { id: '1', email: 'ada@shop.test', role: 'member' };

		await site.signIn(member);
		await site.signIn('grace@shop.test');

		expect(people).toEqual([member, { email: 'grace@shop.test' }]);
	});

	it('says so when the steps ended with nobody signed in', async () => {
		const { site } = siteWith({ signedIn: false, signIn: async () => {} });

		const failure = await site
			.signIn({ email: 'ada@shop.test', password: 'hunter2' })
			.catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(NobodySignedIn);
		expect(failure).toMatchObject({ site: 'Web', person: 'ada@shop.test' });
		expect(String(failure)).not.toContain('hunter2');
	});

	it('has no signIn where test/sites says nothing of one', () => {
		expect(siteWith().site).not.toHaveProperty('signIn');
	});

	it('opens one tenant’s of a site on every subdomain', async () => {
		const { site, visited } = siteWith({ url: 'https://*.shop.test' });

		await site.on('acme').open('/orders');

		expect(visited).toEqual(['https://acme.shop.test/orders']);
		expect(() => siteWith().site.on('acme')).toThrow(NotAWildcardSite);
	});
});

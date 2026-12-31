import { describe, expect, it } from 'vitest';
import { Email } from '../email';
import { BucketOptionOnOrigin, FileServer } from '../file-server';
import { Inbox } from '../inbox';
import { Maps } from '../maps';
import { MobileApp } from '../mobile-app';
import { ObjectStorage } from '../object-storage';
import { isProviderChoice } from '../provider';

describe('isProviderChoice', () => {
	it.for([
		['fake', true],
		['external', true],
		['s3', false],
		[{ provider: 's3' }, true],
		[{ provider: 's3', options: { region: 'eu' } }, true],
		[{ provider: '' }, false],
		[{ provider: 's3', options: null }, false],
		[null, false],
		[undefined, false],
	] as const)('%o is one: %s', ([value, expected]) => {
		expect(isProviderChoice(value)).toBe(expected);
	});
});

describe('a construct gkm ships', () => {
	const provider = () => 'external' as const;

	it('carries the provider it names, for discovery to ask', () => {
		const constructs = [
			new ObjectStorage('Uploads', { provider }),
			new FileServer('Assets', { provider }),
			new Email('Mail', { templates: {}, provider }),
			new Inbox('Requests', { addresses: ['requests'], provider }),
			new Maps('Maps', { apis: ['maps'], provider }),
			new MobileApp('App', { path: 'apps/app', provider }),
		];

		expect(constructs.map((construct) => construct.provider)).toEqual(
			constructs.map(() => provider),
		);
	});

	it('refuses one on a file server fronting a bucket declared elsewhere', () => {
		const origin = new ObjectStorage('Uploads');

		expect(() => new FileServer('Assets', { origin, provider })).toThrow(
			expect.objectContaining({
				constructor: BucketOptionOnOrigin,
				option: 'provider',
			}),
		);
	});
});

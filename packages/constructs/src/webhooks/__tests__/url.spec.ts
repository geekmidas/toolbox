import { describe, expect, it } from 'vitest';
import { isPrivateAddress, mappedIPv4 } from '../../privateAddress';
import { webhookTransport } from '../transport';
import {
	assertDeliverableUrl,
	isNonPublicAddress,
	WebhookUrlNotDeliverable,
} from '../url';

describe('isNonPublicAddress', () => {
	it.for([
		'127.0.0.1',
		'10.0.0.1',
		'169.254.169.254',
		'100.64.0.1',
		'0.0.0.0',
		'224.0.0.1',
		'::',
		'::1',
		'0:0:0:0:0:0:0:1',
		'fe80::1%eth0',
		'fd00::1',
		'ff02::1',
		'::ffff:127.0.0.1',
		'::ffff:7f00:1',
		'::ffff:a9fe:a9fe',
		'0:0:0:0:0:ffff:0a00:0001',
		'::7f00:1',
		'::127.0.0.1',
		'64:ff9b::7f00:1',
		'64:ff9b::10.0.0.1',
		'64:ff9b:1::1',
		'2002:7f00:1::',
		'2002:a9fe:a9fe::1',
		'2001:0:4136:e378:8000:63bf:3fff:fdd2',
		'fec0::1',
		'100::1',
		'2001:db8::1',
	])('refuses %s', (address) => {
		expect(isNonPublicAddress(address)).toBe(true);
	});

	it.for([
		'93.184.216.34',
		'::ffff:5db8:d822',
		'::ffff:93.184.216.34',
		'64:ff9b::5db8:d822',
		'2002:5db8:d822::1',
		'2606:2800:220:1:248:1893:25c8:1946',
		'example.com',
	])('lets %s through', (address) => {
		expect(isNonPublicAddress(address)).toBe(false);
	});
});

describe('isPrivateAddress', () => {
	it('reads an IPv4 address mapped into IPv6 in either spelling', () => {
		expect(
			['::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:c0a8:101'].map(
				isPrivateAddress,
			),
		).toEqual([true, true, true]);
	});

	it('leaves the ranges that only reach IPv4 by translation alone', () => {
		expect(
			['2002:7f00:1::', '64:ff9b::7f00:1', '2001::1'].map(isPrivateAddress),
		).toEqual([false, false, false]);
	});

	it('gives back the IPv4 address a mapped one names', () => {
		expect(mappedIPv4('::ffff:7f00:1')).toBe('127.0.0.1');
	});
});

describe('assertDeliverableUrl', () => {
	it.for([
		'https://[::ffff:127.0.0.1]/hook',
		'https://[::ffff:a9fe:a9fe]/latest/meta-data',
		'https://[64:ff9b::a00:1]/hook',
		'https://[2002:7f00:1::]/hook',
	])('refuses %s, an IPv4 address inside IPv6', (url) => {
		expect(() => assertDeliverableUrl(url, false)).toThrow(
			WebhookUrlNotDeliverable,
		);
	});
});

describe('webhookTransport', () => {
	it('refuses a name that resolves to a mapped loopback address', async () => {
		const send = webhookTransport({
			local: false,
			lookup: ((_host, _options, done) =>
				done(null, [{ address: '::ffff:7f00:1', family: 6 }])) as never,
		});

		await expect(
			send(new Request('https://receiver.example/hook', { method: 'POST' })),
		).rejects.toMatchObject({ name: 'WebhookAddressRefused' });
	});
});

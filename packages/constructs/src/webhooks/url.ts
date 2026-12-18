import { isIPv4 } from 'node:net';
import {
	ipv4From,
	ipv6Groups,
	isPrivateAddress,
	mappedIPv4,
} from '../privateAddress';

/**
 * A URL a subscription can't deliver to — not a URL, not HTTPS where it has
 * to be, or pointing at this network rather than the receiver's.
 */
export class WebhookUrlNotDeliverable extends Error {
	constructor(
		readonly url: string,
		readonly reason: string,
	) {
		super(
			`'${url}' can't receive webhooks: ${reason}. Register a public https:// URL the receiver serves.`,
		);
		this.name = 'WebhookUrlNotDeliverable';
	}
}

/**
 * Whether deliveries may go to this machine's network and over plain HTTP:
 * under `gkm dev` and in tests, where the receiver is `localhost`. A deployed
 * stage sends to public HTTPS only.
 */
export function deliversLocally(): boolean {
	return (
		process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
	);
}

/** Host names that are never on the public internet. */
const LOCAL_HOSTS = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i;

function isNonPublicIPv4(address: string): boolean {
	if (isPrivateAddress(address)) return true;
	const [a, b] = address.split('.').map(Number) as [number, number];
	return (
		a === 0 ||
		(a === 100 && b >= 64 && b <= 127) ||
		a >= 224 ||
		(a === 192 && b === 0) ||
		(a === 198 && (b === 18 || b === 19))
	);
}

/**
 * An address no receiver on the internet has — this network, the carrier's,
 * the unspecified, link-local and multicast ranges — beyond the private
 * ranges {@link isPrivateAddress} already knows.
 *
 * An IPv6 address that carries an IPv4 one is judged by the IPv4 address it
 * reaches: mapped (`::ffff:0:0/96`, in either spelling), IPv4-compatible
 * (`::/96`), NAT64 (`64:ff9b::/96`) and 6to4 (`2002::/16`). Teredo
 * (`2001::/32`), local NAT64 (`64:ff9b:1::/48`), site-local (`fec0::/10`),
 * discard (`100::/64`) and documentation (`2001:db8::/32`) are refused
 * outright.
 */
export function isNonPublicAddress(address: string): boolean {
	if (isIPv4(address)) return isNonPublicIPv4(address);

	const groups = ipv6Groups(address);
	if (!groups) return false;
	if (isPrivateAddress(address)) return true;
	const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = groups;

	const mapped = mappedIPv4(address);
	if (mapped) return isNonPublicIPv4(mapped);
	// The unspecified address, and IPv4-compatible `::a.b.c.d`.
	if (!a && !b && !c && !d && !e && !f) {
		return (!g && !h) || isNonPublicIPv4(ipv4From(g, h));
	}
	if (a === 0x64 && b === 0xff9b) {
		if (!c && !d && !e && !f) return isNonPublicIPv4(ipv4From(g, h));
		return c === 1;
	}
	if (a === 0x2002) return isNonPublicIPv4(ipv4From(b, c));

	return (
		(a & 0xff00) === 0xff00 ||
		(a & 0xffc0) === 0xfec0 ||
		(a === 0x2001 && b === 0) ||
		(a === 0x2001 && b === 0xdb8) ||
		(a === 0x100 && !b && !c && !d)
	);
}

/**
 * The checks a URL passes before it is stored as a subscription: it parses,
 * it is HTTPS (or HTTP, delivering locally), and it does not name a local
 * host or a non-public address literally.
 *
 * What a name resolves to is checked again at every delivery — a public name
 * can be pointed at a private address after it was registered.
 *
 * @throws {WebhookUrlNotDeliverable}
 */
export function assertDeliverableUrl(
	url: string,
	local: boolean = deliversLocally(),
): URL {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new WebhookUrlNotDeliverable(url, 'it is not a URL');
	}

	if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
		throw new WebhookUrlNotDeliverable(url, 'it is not https://');
	}
	if (parsed.username || parsed.password) {
		throw new WebhookUrlNotDeliverable(url, 'it carries credentials');
	}
	if (local) return parsed;

	const host = parsed.hostname.replace(/^\[|\]$/g, '');
	if (LOCAL_HOSTS.test(host)) {
		throw new WebhookUrlNotDeliverable(url, `'${host}' is a local name`);
	}
	if (isNonPublicAddress(host)) {
		throw new WebhookUrlNotDeliverable(
			url,
			`'${host}' is not a public address`,
		);
	}
	return parsed;
}

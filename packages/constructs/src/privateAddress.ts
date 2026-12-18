import { isIPv4, isIPv6 } from 'node:net';

/**
 * The eight 16-bit groups of an IPv6 address, however it is written —
 * shortened with `::`, ending in a dotted IPv4 address, or with a zone — or
 * `undefined` when `address` isn't one.
 */
export function ipv6Groups(address: string): number[] | undefined {
	let text = address.toLowerCase();
	const zone = text.indexOf('%');
	if (zone >= 0) text = text.slice(0, zone);
	if (!isIPv6(text)) return undefined;

	const dotted = text.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
	if (dotted) {
		const [a, b, c, d] = dotted.slice(2).map(Number) as [
			number,
			number,
			number,
			number,
		];
		text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
	}

	const parse = (part: string) =>
		part ? part.split(':').map((group) => Number.parseInt(group, 16)) : [];
	const [head = '', tail] = text.split('::');
	const left = parse(head);
	if (tail === undefined) return left;
	const right = parse(tail);
	return [
		...left,
		...new Array<number>(8 - left.length - right.length).fill(0),
		...right,
	];
}

/** The dotted IPv4 address held in two IPv6 groups. */
export function ipv4From(high: number, low: number): string {
	return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/**
 * The IPv4 address an IPv6 one is mapped from (`::ffff:0:0/96`), in either
 * spelling — `::ffff:127.0.0.1` or `::ffff:7f00:1`, which is how a URL
 * writes it.
 */
export function mappedIPv4(address: string): string | undefined {
	const groups = ipv6Groups(address);
	if (!groups) return undefined;
	const [a, b, c, d, e, f, g = 0, h = 0] = groups;
	if (a || b || c || d || e || f !== 0xffff) return undefined;
	return ipv4From(g, h);
}

function isPrivateIPv4(address: string): boolean {
	const [a, b] = address.split('.').map(Number) as [number, number];
	return (
		a === 127 ||
		a === 10 ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 169 && b === 254)
	);
}

/**
 * Whether `address` is loopback or private: 127/8, 10/8, 172.16/12,
 * 192.168/16, 169.254/16, `::1`, `fc00::/7`, `fe80::/10`, and an IPv4 one
 * mapped into IPv6, in either spelling.
 */
export function isPrivateAddress(address: string | undefined): boolean {
	if (!address) return false;
	const ip = mappedIPv4(address) ?? address;
	if (isIPv4(ip)) return isPrivateIPv4(ip);

	const groups = ipv6Groups(ip);
	if (!groups) return false;
	const [first = 0] = groups;
	const loopback = groups.every((group, i) => group === (i === 7 ? 1 : 0));
	return loopback || (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
}

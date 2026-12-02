/**
 * How a send reaches the process holding the socket.
 *
 * A connection id names the process it lives on — `<instance>.<n>` — so a send
 * needs no registry: it is published to that instance's channel and nowhere
 * else. A broadcast goes to every instance. On a stack the channels are Redis
 * pub/sub, so an endpoint in another container reaches a socket the same way a
 * route beside it does; in one process (a test, a single dev server) they are
 * a map.
 */

import { loadIoredis } from '../optionalPeers';
import {
	MemoryLimitStore,
	RedisLimitStore,
	type WebSocketLimitStore,
} from './limits';
import type { WebSocketSink } from './publisher';

/** What one process is asked to do with the sockets it holds. */
export type Delivery =
	| { kind: 'send'; ids: readonly string[]; payload: string }
	| { kind: 'broadcast'; payload: string; except?: readonly string[] }
	| { kind: 'close'; ids: readonly string[]; code: number; reason: string };

export interface WebSocketTransport {
	/** Deliver to one instance, or to every instance when it is `'*'`. */
	publish(instance: string, delivery: Delivery): Promise<void>;
	/** Receive what is published to `instance`, and every broadcast. */
	subscribe(
		instance: string,
		receive: (delivery: Delivery) => void,
	): Promise<void>;
	close(): Promise<void>;
	/**
	 * Where the surface's limits are counted — somewhere every process on
	 * this transport sees, so a limit holds across them. Absent, each
	 * process counts its own.
	 */
	limits?(): WebSocketLimitStore;
}

/** Every instance — what a broadcast is published to. */
export const EVERY_INSTANCE = '*';

/** The instance a connection id was issued by: everything before its dot. */
export function instanceOf(connectionId: string): string | undefined {
	const dot = connectionId.indexOf('.');
	return dot > 0 ? connectionId.slice(0, dot) : undefined;
}

/**
 * A publisher's sink over a transport: a send goes to the instance each
 * connection id names, a broadcast to every instance. What `services.<id>`
 * sends through, and what the Node adaptor's own `sockets` do.
 */
export class TransportSink implements WebSocketSink {
	constructor(
		private readonly transport: WebSocketTransport,
		/**
		 * Delivers to this process's own sockets without a round trip through
		 * the transport — set by the process that holds them.
		 */
		private readonly local?: {
			instance: string;
			deliver(delivery: Delivery): void;
		},
	) {}

	send(ids: readonly string[], payload: string): Promise<void> {
		return this.each(ids, (group) => ({ kind: 'send', ids: group, payload }));
	}

	async broadcast(payload: string, except?: readonly string[]): Promise<void> {
		await this.transport.publish(EVERY_INSTANCE, {
			kind: 'broadcast',
			payload,
			...(except?.length ? { except } : {}),
		});
	}

	close(ids: readonly string[], code: number, reason: string): Promise<void> {
		return this.each(ids, (group) => ({
			kind: 'close',
			ids: group,
			code,
			reason,
		}));
	}

	/** One delivery per process that holds any of `ids`. */
	private async each(
		ids: readonly string[],
		delivery: (group: string[]) => Delivery,
	): Promise<void> {
		const byInstance = new Map<string, string[]>();
		for (const id of ids) {
			const instance = instanceOf(id);
			if (!instance) continue;
			const group = byInstance.get(instance) ?? [];
			group.push(id);
			byInstance.set(instance, group);
		}

		await Promise.all(
			[...byInstance].map(([instance, group]) =>
				this.local?.instance === instance
					? this.local.deliver(delivery(group))
					: this.transport.publish(instance, delivery(group)),
			),
		);
	}
}

/** A connection string names no transport this package knows. */
export class UnsupportedWebSocketTransport extends Error {
	constructor(readonly connectionString: string) {
		super(
			`'${redact(connectionString)}' is not a WebSocket publisher connection string. ` +
				'Use redis://, rediss:// or memory:// — gkm composes it as <ID>_PUBLISHER_CONNECTION_STRING.',
		);
		this.name = 'UnsupportedWebSocketTransport';
	}
}

/** The scheme alone, so an error never prints a password. */
function redact(connectionString: string): string {
	const scheme = connectionString.split('://')[0];
	return scheme && scheme !== connectionString
		? `${scheme}://…`
		: connectionString.slice(0, 12);
}

// On globalThis, as the shutdown hooks are: a package loaded as ESM and CJS
// would otherwise hold two maps, and a publisher would talk to the empty one.
const key = Symbol.for('@geekmidas/constructs/websocket/memory');
const registry = globalThis as Record<
	symbol,
	Map<string, Map<string, (delivery: Delivery) => void>> | undefined
>;
registry[key] ??= new Map();
const channels = registry[key];

// The limits each channel counts in, beside it: two servers on one channel
// are replicas, and share them.
const limitsKey = Symbol.for('@geekmidas/constructs/websocket/memory-limits');
const limitRegistry = globalThis as Record<
	symbol,
	Map<string, MemoryLimitStore> | undefined
>;
limitRegistry[limitsKey] ??= new Map();
const limitStores = limitRegistry[limitsKey];

/**
 * In one process: the server and whoever sends meet in a map, keyed by the
 * channel the connection string names.
 */
export class MemoryTransport implements WebSocketTransport {
	private readonly subscribed = new Set<string>();

	constructor(private readonly channel: string) {}

	async publish(instance: string, delivery: Delivery): Promise<void> {
		const instances = channels.get(this.channel);
		if (!instances) return;
		if (instance === EVERY_INSTANCE) {
			for (const receive of instances.values()) receive(delivery);
			return;
		}
		instances.get(instance)?.(delivery);
	}

	async subscribe(
		instance: string,
		receive: (delivery: Delivery) => void,
	): Promise<void> {
		let instances = channels.get(this.channel);
		if (!instances) {
			instances = new Map();
			channels.set(this.channel, instances);
		}
		instances.set(instance, receive);
		this.subscribed.add(instance);
	}

	async close(): Promise<void> {
		const instances = channels.get(this.channel);
		for (const instance of this.subscribed) instances?.delete(instance);
		this.subscribed.clear();
		// The last process on the channel is gone: what it counted goes too.
		if (!instances?.size) limitStores.delete(this.channel);
	}

	limits(): WebSocketLimitStore {
		let store = limitStores.get(this.channel);
		if (!store) {
			store = new MemoryLimitStore();
			limitStores.set(this.channel, store);
		}
		return store;
	}
}

/** The subset of an ioredis client the transport uses. */
interface RedisClient {
	publish(channel: string, message: string): Promise<number>;
	subscribe(...channels: string[]): Promise<unknown>;
	on(
		event: 'message',
		listener: (channel: string, message: string) => void,
	): unknown;
	duplicate(): RedisClient;
	quit(): Promise<unknown>;
	eval(
		script: string,
		numKeys: number,
		...args: (string | number)[]
	): Promise<unknown>;
}

/**
 * Over Redis pub/sub: one channel per instance and one for broadcasts, under
 * a prefix that keeps two surfaces — or two projects on one Redis — apart.
 * Channels are not scoped by database index, so the prefix is what does it.
 *
 * Publishing and subscribing take separate connections, because a connection
 * that has subscribed can do nothing else.
 */
export class RedisTransport implements WebSocketTransport {
	private subscriber?: RedisClient;
	private closed?: Promise<void>;

	constructor(
		private readonly client: RedisClient,
		private readonly prefix: string,
	) {}

	private channel(instance: string): string {
		return `${this.prefix}:${instance}`;
	}

	async publish(instance: string, delivery: Delivery): Promise<void> {
		await this.client.publish(this.channel(instance), JSON.stringify(delivery));
	}

	async subscribe(
		instance: string,
		receive: (delivery: Delivery) => void,
	): Promise<void> {
		const subscriber = this.client.duplicate();
		this.subscriber = subscriber;
		const own = this.channel(instance);
		const every = this.channel(EVERY_INSTANCE);
		subscriber.on('message', (channel, message) => {
			if (channel !== own && channel !== every) return;
			receive(JSON.parse(message) as Delivery);
		});
		await subscriber.subscribe(own, every);
	}

	/** Counted in this Redis, under the transport's prefix. */
	limits(): WebSocketLimitStore {
		return new RedisLimitStore(this.client, this.prefix);
	}

	/** Idempotent: the server and a shutdown hook may both close it. */
	close(): Promise<void> {
		this.closed ??= Promise.all([
			this.subscriber?.quit(),
			this.client.quit(),
		]).then(() => undefined);
		return this.closed;
	}
}

/**
 * The transport a connection string names.
 *
 * `redis://` and `rediss://` take an optional `channel` query parameter, the
 * prefix every channel is named under; `memory://<channel>` is in-process.
 * Absent, the channel is `fallback` — the surface's own.
 */
export async function transportFromConnectionString(
	connectionString: string,
	fallback: string,
): Promise<WebSocketTransport> {
	// Not parsed as a URL: a channel is `gkm:ws:<id>`, colons and all.
	if (connectionString.startsWith('memory://')) {
		return new MemoryTransport(
			connectionString.slice('memory://'.length) || fallback,
		);
	}

	const url = URL.canParse(connectionString)
		? new URL(connectionString)
		: undefined;
	if (!url) throw new UnsupportedWebSocketTransport(connectionString);

	if (url.protocol === 'redis:' || url.protocol === 'rediss:') {
		const channel = url.searchParams.get('channel') || fallback;
		url.searchParams.delete('channel');
		// A split ESM bundle exposes ioredis's CommonJS constructor as default.
		const { default: Redis } = await loadIoredis();
		const client = new Redis(url.toString(), {
			// A publish while Redis restarts waits for it rather than failing the
			// request that sent it.
			maxRetriesPerRequest: null,
			lazyConnect: false,
		});
		return new RedisTransport(client as unknown as RedisClient, channel);
	}

	throw new UnsupportedWebSocketTransport(connectionString);
}

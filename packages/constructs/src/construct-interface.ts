/**
 * The construct contract.
 *
 * A construct is three things at once — an infrastructure requirement at build
 * time, a runtime capability, and something other code can consume — which is
 * what forces exactly these three members.
 *
 * An **interface**, not a base class: `Endpoint`, `Cron`, `Queue`, and `Topic`
 * can satisfy it without inheritance surgery, a lifted `Service` can satisfy it
 * as a plain object, and `.dependsOn()` gets its enforcement structurally — a
 * `Service` (`{ serviceName, register }`) simply does not match
 * `{ id, declare, service }`, with no `instanceof` anywhere.
 *
 * One contract for every construct: the ones this package ships and the ones a
 * package defines (`defineConstruct`) implement the same interface, carry the
 * same mark ({@link CONSTRUCT}) and are found by the same guard
 * ({@link isConstruct}). gkm has no list of the classes it knows.
 *
 * Lives in its own module while the existing abstract `Construct` class is
 * still in use; it takes that name once the class is gone.
 */

import type { EnvironmentParser } from '@geekmidas/envkit';
import type {
	Declaration,
	Dependency,
	Environment,
	Reader,
} from '@geekmidas/manifest';
import type { Service, ServiceRegisterOptions } from '@geekmidas/services';
import type { ProviderOption } from './provider';

/**
 * The mark every construct carries.
 *
 * A registered symbol, so one built by a second copy of this package — a
 * construct package with its own, two versions in a lockfile — carries the
 * same mark, where `instanceof` would say it is something else.
 *
 * Absent from the interfaces below on purpose: a type that demanded it would
 * make two copies' constructs incompatible at compile time, which is the
 * problem it exists to avoid.
 */
export const CONSTRUCT = Symbol.for('gkm.construct');

/**
 * Mark a value as a construct. `defineConstruct` and the classes this package
 * ships do it for themselves; a construct written by hand against
 * {@link Construct} calls it once.
 *
 * On a class's prototype it marks every instance. Not enumerable, so a spread
 * copy — which is no construct — does not carry it.
 */
export function markConstruct<T extends object>(value: T): T {
	Object.defineProperty(value, CONSTRUCT, { value: true });
	return value;
}

/** Whether a value carries the mark, whatever its shape. */
export function isMarkedConstruct(value: unknown): value is object {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { [CONSTRUCT]?: unknown })[CONSTRUCT] === true
	);
}

/**
 * Whether a value is a construct: it carries the mark, has an id, and can say
 * what it declares and what it gives the processes that depend on it.
 *
 * The one check, for gkm and for anyone else. Never `instanceof` — see
 * {@link CONSTRUCT}. It says nothing of `service`: a `MobileApp` or a `Worker`
 * hands nobody a client and is a construct all the same. {@link isConsumable}
 * is the narrower question.
 */
export function isConstruct(
	value: unknown,
): value is Omit<Construct, 'service'> {
	if (!isMarkedConstruct(value)) return false;
	const candidate = value as Partial<Construct>;

	return (
		typeof candidate.id === 'string' &&
		candidate.id.length > 0 &&
		typeof candidate.declare === 'function' &&
		typeof candidate.environment === 'function'
	);
}

/**
 * @typeParam TName - the construct's canonical id, PascalCase. Keeping it a
 * literal is what lets the service key be `Uncapitalize<TName>` — a TypeScript
 * intrinsic, so no custom transform needs a runtime twin.
 * @typeParam TClient - what consuming this construct hands you. `never` means it
 * owns no address and cannot be consumed: a `Cron` is fired by a schedule and a
 * `Subscriber` is reached through its topic, so `.dependsOn()` on either is a
 * compile error rather than a stub that throws.
 */
export interface Construct<TName extends string = string, TClient = never> {
	/** Canonical, PascalCase, unique within the manifest. */
	readonly id: TName;

	/**
	 * The build-time face: what this construct contributes to the manifest.
	 *
	 * Returns an array because some constructs contribute more than one node — a
	 * queue declares the queue and its worker, a database declares its migrator
	 * and seeder. Most return one.
	 */
	declare(): Declaration[];

	/** What this construct gives to the process represented by the reader. */
	environment(reader: Reader): Environment;

	/**
	 * The consumable face — the address this construct owns, as a client.
	 *
	 * A field assigned once rather than a getter. `Construct.getEnvironment`
	 * and `ServiceDiscovery` cache by service *object*, so a getter returning a
	 * fresh literal on every access would never hit either cache.
	 */
	readonly service: [TClient] extends [never]
		? never
		: Service<Uncapitalize<TName>, TClient>;

	/**
	 * What backs it on each stage, for a kind a provider can create. Read at
	 * build and deploy only; see {@link ProviderOption}.
	 */
	readonly provider?: ProviderOption | undefined;
}

/**
 * The build-time face alone — an id and what it contributes to the manifest.
 *
 * Weaker than {@link Consumable} on purpose. An edge is not always an
 * injection: a site depending on an API needs that API's *address at build
 * time* and has no service record to put a client into, so requiring one would
 * make the weakest kind of edge impossible to express with the strongest
 * interface. Discovery asks this same question and nothing more.
 */
export interface Declarable<TName extends string = string> {
	readonly id: TName;
	declare(): Declaration[];
}

/**
 * A construct that authenticates requests — what `RestApi.auth()` takes.
 *
 * `verify` is the one thing every provider shares: given a request's headers,
 * whose request is it — the session, or `null` when there is none. Whether the
 * provider is a server mounted beside the API, deployed elsewhere, or an issuer
 * somebody else runs is its own business; a surface only ever asks this.
 */
export interface Authenticator<TSession = unknown> extends Declarable {
	verify(
		headers: Headers,
		envParser: EnvironmentParser<{}>,
	): Promise<TSession | null>;
}

/**
 * The edge that points at a construct.
 *
 * A construct's *canonical* node is the one carrying its own id — the others are
 * things it owns rather than things it is, like the signing secret beside an
 * auth server — so the kind an edge records is read off that node instead of
 * being written down beside it. Hand-written kinds are the same fact stated
 * twice, and the copy is what goes stale when a construct changes what it
 * declares.
 *
 * @throws {NotAConstruct} when the value declares nothing under its own id.
 */
export function edgeTo(construct: Declarable): Dependency {
	const canonical = construct
		.declare()
		.find((declaration) => declaration.id === construct.id);

	if (!canonical) throw new NotAConstruct(construct);

	return { target: construct.id, kind: canonical.kind };
}

/**
 * A construct whose public half is a node of its own: what a site's or a
 * mobile app's plain edge points at instead of the construct itself.
 *
 * A `FileServer` is the one: its own node is the bucket, which presigns and
 * writes, and a frontend that only shows the objects needs the address they
 * are served on and nothing that can write to them.
 */
export interface HasPublicFace {
	readonly publicFace: Declarable;
}

/**
 * A construct's server half, as a frontend names it: `documents.server`,
 * `assets.server`.
 *
 * A `Declarable` and not a `Consumable`, so only a site or a mobile app can
 * depend on it — a backend's plain edge is already the full one. A frontend's
 * plain edge to a bucket holds where its links are signed and nothing that
 * writes to it; this one hands its server half the connection and the key
 * pair too.
 */
export interface ServerHalf extends Declarable {
	readonly serverHalf: true;
}

/** A frontend dependency usable from a bundle-only app. */
export type ClientDependency = Declarable & { readonly serverHalf?: never };

/** `construct`, as the server half a frontend's edge can name. */
export function serverHalfOf(construct: Declarable): ServerHalf;
export function serverHalfOf<T extends (...args: never[]) => unknown>(
	construct: Declarable,
	handler: T,
): ServerHalf & T;
export function serverHalfOf(
	construct: Declarable,
	handler?: (...args: never[]) => unknown,
): ServerHalf {
	const half: ServerHalf = {
		id: construct.id,
		declare: () => construct.declare(),
		serverHalf: true,
	};
	return handler ? Object.assign(handler, half) : half;
}

/**
 * The edge a frontend — a site or a mobile app — has to a construct: to its
 * server half when it named one (`.server`, marked `server: true`), to its
 * public face where it has one, to the construct itself otherwise.
 */
export function frontendEdgeTo(construct: Declarable): Dependency {
	if ((construct as Partial<ServerHalf>).serverHalf) {
		return { ...edgeTo(construct), server: true };
	}
	const face = (construct as Partial<HasPublicFace>).publicFace;
	return edgeTo(face ?? construct);
}

/** What consuming a construct hands you. */
export type Infer<C> =
	C extends Construct<string, infer TClient> ? TClient : never;

/** A construct's canonical id. */
export type NameOf<C> =
	C extends Construct<infer TName, unknown> ? TName : never;

/**
 * What `.dependsOn([…])` accepts: a construct that owns a client.
 *
 * Structural, and deliberately narrower than {@link Construct} — it is the
 * face a *consumer* needs, so the builders can accept a database, a bucket, a
 * mail sender, a queue, or a topic without importing any of them. A plain
 * `Service` is not one of these, which is the point: constructs-only confines
 * env sniffing to `.services()` and the explicit lift, so retiring that method
 * retires implicit inference with it.
 */
export interface Consumable<TName extends string = string, TClient = unknown> {
	readonly id: TName;
	readonly service: Service<Uncapitalize<TName>, TClient>;
	declare(): Declaration[];
}

/**
 * The services a list of constructs dissolves into.
 *
 * A mapped tuple, so `[db, uploads]` types as `[Service<'orders', Kysely<DB>>,
 * Service<'uploads', StorageClient>]` and the handler's service record gains
 * both keys — the same machinery `.services()` already uses, which is why
 * `dependsOn` needs no type plumbing of its own.
 */
export type ServicesOf<T extends readonly Consumable[]> = {
	[K in keyof T]: T[K]['service'];
};

/**
 * The services of a list of constructs, at runtime.
 *
 * @throws {NotAConstruct} when handed something else. The type already refuses
 * it, but a JavaScript caller gets no such warning, and a `Service` slipping
 * through would fail later as an undefined key in the handler.
 */
export function servicesOf<const T extends readonly Consumable[]>(
	constructs: T,
): ServicesOf<T> {
	return constructs.map((construct) => {
		if (!isConsumable(construct)) throw new NotAConstruct(construct);

		return construct.service;
	}) as ServicesOf<T>;
}

/**
 * The other half of `servicesOf`: the same edge, as the manifest records it.
 *
 * `.dependsOn()` used to keep only the services, which is what a handler runs
 * with — and an id cannot be recovered from a service name reliably, so the
 * edges were gone by the time the build could read them. Both halves are taken
 * from one call now, and `existing` is folded in so repeated `.dependsOn()`
 * calls accumulate the way `.services()` already does.
 */
export function idsOf(
	constructs: readonly Consumable[],
	existing: readonly string[] = [],
): string[] {
	return [...new Set([...existing, ...constructs.flatMap(edgesOf)])];
}

/**
 * A construct's id, and the ids of what a runnable reaches through it — the
 * `reaches` a construct like `Webhooks` lists, whose client opens its tenant
 * and its key. Each is an edge of its own, so the deploy grants exactly them.
 */
function edgesOf(construct: Consumable): string[] {
	const reaches = (construct as { reaches?: readonly Consumable[] }).reaches;
	return [construct.id, ...(reaches ?? []).flatMap(edgesOf)];
}

/**
 * The edges after `.database(source)` names a builder's database.
 *
 * A database replaces the one before it — a worker's default, overridden by a
 * runnable that names its own — so the edge the previous one added goes with
 * it. Left behind, a Lambda built from a queue that moved to another database
 * would still be granted the worker's.
 *
 * Only an edge `.database()` added is removed, which is why it is returned as
 * `_databaseEdge` for the next call to read — and not even that one when
 * `.dependsOn()` has since named the same construct, since the handler still
 * reaches it through `services`.
 */
export function databaseEdges(
	current: {
		constructs: readonly string[];
		edge: string | undefined;
		service: Service | undefined;
		services: readonly Service[];
	},
	source: unknown,
): { _constructs: string[]; _databaseEdge: string | undefined } {
	const stillDependedOn =
		current.service !== undefined && current.services.includes(current.service);
	const kept =
		current.edge && !stillDependedOn
			? current.constructs.filter((id) => id !== current.edge)
			: [...current.constructs];

	if (!isConsumable(source) || kept.includes(source.id)) {
		return { _constructs: kept, _databaseEdge: undefined };
	}

	return { _constructs: [...kept, source.id], _databaseEdge: source.id };
}

/**
 * Whether a value has a construct's shape without its mark — which is written
 * by hand and never marked, not something else.
 */
export function looksLikeConstruct(value: unknown): value is { id: string } {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Partial<Construct>;
	return (
		!isMarkedConstruct(value) &&
		typeof candidate.id === 'string' &&
		typeof candidate.declare === 'function' &&
		typeof candidate.environment === 'function'
	);
}

/** Something that is not a construct was passed to `.dependsOn()`. */
export class NotAConstruct extends Error {
	constructor(readonly value: unknown) {
		const name =
			typeof value === 'object' && value !== null && 'serviceName' in value
				? `the service '${String((value as { serviceName: unknown }).serviceName)}'`
				: `a ${typeof value}`;

		super(
			`.dependsOn() takes constructs, and was given ${name}. ` +
				(looksLikeConstruct(value)
					? `It has a construct's shape and not its mark: build it with ` +
						`defineConstruct(…), or pass it to markConstruct(…), from ` +
						`@geekmidas/constructs.`
					: `Pass it to .services([…]) instead.`),
		);
		this.name = 'NotAConstruct';
	}
}

/**
 * Whether a value is a construct that hands out a client — {@link isConstruct},
 * and a `service` — rather than a bare `Service` or a construct with none.
 */
export function isConsumable(value: unknown): value is Consumable {
	return (
		isConstruct(value) &&
		typeof (value as Partial<Consumable>).service?.serviceName === 'string'
	);
}

/**
 * The service behind either face.
 *
 * `.database()` and the auditor slot take a construct now; they took a
 * `Service` before and still do, because not every hand-written service has a
 * construct to stand for it.
 */
export function serviceOf<TName extends string, TClient>(
	source: Consumable<TName, TClient> | Service<TName, TClient>,
): Service<TName, TClient> {
	// A construct's service key is `Uncapitalize<TName>` and the slot is typed
	// by `TName`; the two describe the same key, and only the cast says so.
	return isConsumable(source)
		? (source.service as unknown as Service<TName, TClient>)
		: (source as Service<TName, TClient>);
}

/**
 * A surface's or a site's public address, read from its `<ID>_URL` — the
 * client a `RestApi` or a `StaticSite` hands whatever `.dependsOn()` it.
 */
export function publicUrl(
	options: ServiceRegisterOptions,
	key: string,
): string {
	return options.envParser.create((get) => ({ url: get(key).string() })).parse()
		.url;
}

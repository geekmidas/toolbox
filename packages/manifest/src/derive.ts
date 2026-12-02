/**
 * Derived constructs — the ones that provision nothing of their own.
 *
 * A reader is an endpoint on an existing cluster; a schema tenant is a schema
 * inside an existing database. Both name their parent through `of`, and both
 * stay top-level entries so that `dependencies[].target` keeps resolving as
 * `m[target]` and every id remains a key in the map.
 *
 * The rules here are pure and manifest-only: they hold for any target adapter,
 * so an app is wrong before a deploy is attempted rather than during one.
 */

import type {
	ConstructId,
	ConstructManifest,
	Declaration,
	DeclarationKind,
	Dependency,
	DerivedDeclaration,
	Fn,
	PublicDeclaration,
} from './declaration';
import {
	DERIVES_FROM,
	isPublicDeclaration,
	isWildcardSite,
	PUBLIC,
} from './declaration';
import type { Environment, Reader } from './environment';
import { IllegalDerivation, UnknownParent } from './errors';
import { mapsEnvironment } from './maps';
import { providedKeyFor } from './naming';

/** Whether a declaration names a parent. */
export function isDerived(
	declaration: Declaration,
): declaration is DerivedDeclaration & { of: ConstructId } {
	// Both halves, because one kind is *optionally* derived: a cache declared
	// from a database names it, and a cache declared on its own names nothing.
	// Testing only the kind would make every standalone cache look like a
	// derivation with a missing parent.
	return (
		declaration.kind in DERIVES_FROM &&
		'of' in declaration &&
		typeof declaration.of === 'string'
	);
}

/**
 * Check every derived construct against its parent.
 *
 * Two rules: the parent exists, and its kind may vend this one. Together they
 * make cycles unreachable — a reader is terminal, so no chain of `of` can
 * return to where it started, and no walk is needed to prove it.
 */
export function assertDerivations(manifest: ConstructManifest): void {
	for (const [id, declaration] of Object.entries(manifest)) {
		if (!isDerived(declaration)) continue;

		const parent = manifest[declaration.of];
		if (!parent) {
			throw new UnknownParent(id, declaration.of, Object.keys(manifest));
		}

		const allowed = DERIVES_FROM[declaration.kind];
		if (!allowed.includes(parent.kind)) {
			throw new IllegalDerivation(id, declaration.kind, parent.kind, allowed);
		}
	}
}

/**
 * The order constructs must be provisioned in: every parent before its children.
 *
 * Resources are leaves and so come first in any order; only derived nodes
 * constrain the sequence, and they form a shallow forest rather than a general
 * graph. This walks each node's ancestors on demand instead of running a full
 * topological sort, which is the same result at this depth and reads as what it
 * is.
 *
 * Assumes {@link assertDerivations} has passed — a missing parent would
 * otherwise be a silent omission here rather than an error.
 */
export function provisionOrder(manifest: ConstructManifest): string[] {
	const ordered: string[] = [];
	const placed = new Set<string>();

	const place = (id: string): void => {
		if (placed.has(id)) return;
		const declaration = manifest[id];
		if (!declaration) return;

		// Mark before recursing: `assertDerivations` rules cycles out, and marking
		// first means a manifest that skipped that check terminates anyway.
		placed.add(id);
		if (isDerived(declaration)) place(declaration.of);
		ordered.push(id);
	};

	for (const id of Object.keys(manifest)) place(id);

	return ordered;
}

/**
 * Every edge a declaration carries, wherever the kind happens to keep them.
 *
 * Dependencies live in two places by design: on a node when the whole construct
 * is the consumer (a site), and on each nested handler when the construct is a
 * surface (a `rest-api`, whose routes each depend on their own things and
 * nothing more). Flattening that difference here is what lets every consumer of
 * the graph — reverse lookups, filtering, reference checks — ask one question.
 */
export function dependenciesOf(
	declaration: Declaration | Fn,
): readonly Dependency[] {
	if (!('kind' in declaration)) return declaration.dependencies;
	const own =
		'dependencies' in declaration ? (declaration.dependencies ?? []) : [];

	// What authenticates a surface is an edge to it: the auth server learns
	// this surface's origin, and the two share a cookie domain.
	const auth =
		(declaration.kind === 'rest-api' || declaration.kind === 'websocket-api') &&
		declaration.auth
			? [declaration.auth]
			: [];

	const nested =
		declaration.kind === 'rest-api'
			? declaration.endpoints.flatMap((endpoint) => endpoint.dependencies)
			: declaration.kind === 'websocket-api'
				? (declaration.routes ?? []).flatMap((route) => route.dependencies)
				: [];

	// The `Telemetry` node a process emits through: an edge like any other, so
	// the keys it provides follow it to exactly the processes that use it.
	const telemetry =
		'telemetry' in declaration && typeof declaration.telemetry === 'string'
			? [{ target: declaration.telemetry, kind: 'telemetry' as const }]
			: [];

	return [...own, ...auth, ...nested, ...telemetry];
}

/**
 * The ids that depend on one construct — the graph read backwards.
 *
 * This is the whole mechanism behind CORS origins and trusted origins. Both are
 * lists of *callers*, and a caller is exactly an inbound edge, so neither is
 * ever written down: a surface that listed its own callers would have to be
 * edited every time something new called it, which is the hand-maintained list
 * this replaces.
 *
 * Sorted, because it feeds a comma-separated env value that would otherwise
 * change whenever the manifest's key order did — and a value that churns is a
 * container that redeploys for no reason.
 */
export function dependentsOf(
	manifest: ConstructManifest,
	id: ConstructId,
): string[] {
	const callers: string[] = [];

	for (const [callerId, declaration] of Object.entries(manifest)) {
		if (callerId === id) continue;
		if (dependenciesOf(declaration).some((edge) => edge.target === id)) {
			callers.push(callerId);
		}
	}

	return callers.sort();
}

/**
 * How each site variant names a value it ships to the browser.
 *
 * The prefix *is* the framework's contract — `VITE_`, `NEXT_PUBLIC_` and
 * `EXPO_PUBLIC_` all mean "inline this into the bundle" — so it is the one thing
 * a variant changes, and it changes nothing else.
 */
export const PUBLIC_PREFIX: Record<PublicDeclaration['variant'], string> = {
	static: 'VITE_',
	tanstack: 'VITE_',
	next: 'NEXT_PUBLIC_',
	expo: 'EXPO_PUBLIC_',
};

/**
 * The key a frontend's build reads its stage under — `NEXT_PUBLIC_STAGE`,
 * `VITE_STAGE`, `EXPO_PUBLIC_STAGE`: the build-time counterpart of the
 * `STAGE` every deployed process is handed.
 *
 * Inlined, so it is the stage the bundle was *built* for: an image promoted
 * to another stage carries it along. A stage secret of the same name wins —
 * it is how a stage said its name to the bundle before gkm did.
 */
export function publicStageKey(
	declaration: Pick<PublicDeclaration, 'variant'>,
): string {
	return `${PUBLIC_PREFIX[declaration.variant]}STAGE`;
}

/** Every key a frontend's stage can be inlined under, one per prefix. */
export const PUBLIC_STAGE_KEYS: readonly string[] = [
	...new Set(Object.values(PUBLIC_PREFIX).map((prefix) => `${prefix}STAGE`)),
];

/** One public value a frontend's edges reach: whose, which role, its key. */
export interface PublicValue {
	id: string;
	kind: DeclarationKind;
	role: string;
	/** `providedKeyFor(id, kind, role)` — the unprefixed key. */
	key: string;
}

/** The client side of a frontend dependency. */
export function frontendReader(declaration: PublicDeclaration): Reader {
	const reader: Reader = {
		construct: declaration.id,
		side: 'client',
		relation: 'caller',
	};
	if (declaration.kind !== 'mobile-app') return reader;
	return {
		...reader,
		mobile: [
			...(declaration.android ? (['android'] as const) : []),
			...(declaration.ios ? (['ios'] as const) : []),
		],
	};
}

/**
 * Every public value a site's or a mobile app's edges reach — the one walk of
 * its edges that every target makes, so what a bundle inlines cannot differ
 * between `gkm dev`, a compose build and the AWS target.
 *
 * Each edge's `PUBLIC` roles, and, because a bucket and the file server over
 * it are one construct to a page:
 *
 * - an edge to a bucket (a full-stack site's `.dependsOn([assets.server])`)
 *   also reaches each file server over it — its objects are shown from there;
 * - an edge to a file server also reaches its bucket's public values — where
 *   the bucket signs the links to its private objects.
 *
 * A bucket's connection is never one: `PUBLIC.objects` does not list it.
 */
export function publicValues(
	declaration: PublicDeclaration,
	manifest: ConstructManifest,
): PublicValue[] {
	const values = new Map<string, PublicValue>();
	const reach = (id: string) => {
		const target = manifest[id];
		if (!target) return;
		if (target.kind === 'maps') {
			for (const value of Object.values(
				mapsEnvironment(id, frontendReader(declaration)),
			)) {
				if (value.from) {
					values.set(value.name, {
						id,
						kind: target.kind,
						role: value.from.role,
						key: value.name,
					});
				}
			}
			return;
		}
		for (const role of PUBLIC[target.kind] ?? []) {
			const key = providedKeyFor(id, target.kind, role as string);
			values.set(key, { id, kind: target.kind, role: role as string, key });
		}
	};

	for (const edge of declaration.dependencies) {
		const target = manifest[edge.target];
		if (!target || (target.kind === 'maps' && edge.server)) continue;
		reach(edge.target);
		if (target.kind === 'objects') {
			for (const [id, other] of Object.entries(manifest)) {
				if (other.kind === 'file-server' && other.of === edge.target) {
					reach(id);
				}
			}
		}
		if (target.kind === 'file-server') reach(target.of);
	}

	return [...values.values()];
}

/**
 * Whether an edge hands its caller what a server holds of the target — a
 * bucket's connection and the key pair that signs for it — or only the
 * target's public values.
 *
 * A server process's edge always does: it presigns and writes. A site's or a
 * mobile app's does only when it named the server half
 * (`.dependsOn([documents.server])`), for a server half that uploads or
 * presigns. Its plain edge to a bucket is to where the bucket's links are
 * signed (`<T>_SIGNED_ORIGIN`): a page that shows presigned links needs to
 * allow their host, and nothing that writes to the bucket.
 */
export function reachesServerHalf(
	caller: Declaration,
	edge: Dependency,
): boolean {
	return !isPublicDeclaration(caller) || edge.server === true;
}

/**
 * The keys a site's bundle needs, mapped to the key each value comes from —
 * `{ VITE_API_URL: 'API_URL' }` — its edges' public values, and a site's own
 * address (`{ VITE_WEB_URL: 'WEB_URL' }`).
 *
 * A rename, not a second derivation: `API_URL` is resolved once, by whatever
 * resolved it for the server, and the site reads the same value under the name
 * its bundler will inline. That is what keeps a site and its API from coming to
 * disagree about where the API is.
 *
 * Filtered by `PUBLIC` rather than by what the site asked for. A site may
 * legitimately depend on anything — its server half, where it has one, reads env
 * exactly as a function does — so this is not a restriction on edges. It decides
 * one thing: which values may be prefixed into a bundle, which is what keeps
 * `ORDERS_URL` and its password out of a JavaScript file served to the public.
 *
 * Shared by every target for the same reason `providedKeyFor` is: a site built
 * locally and the same site built by a deploy must inline the same names.
 */
export function publicEnvFor(
	declaration: PublicDeclaration,
	manifest: ConstructManifest,
): Record<string, string> {
	const prefix = PUBLIC_PREFIX[declaration.variant];
	return Object.fromEntries(
		Object.keys(publicEnvironmentReads(declaration, manifest)).map((name) => [
			`${prefix}${name}`,
			name,
		]),
	);
}

/** The input variables a frontend can inline, under their unprefixed names. */
export function publicEnvironmentReads(
	declaration: PublicDeclaration,
	manifest: ConstructManifest,
	answer?: (construct: string, reader: Reader) => Environment | undefined,
): Environment {
	const reads: Environment = {};
	const add = (construct: Declaration, role: string) => {
		const name = providedKeyFor(construct.id, construct.kind, role);
		const recorded = declaration.environment?.client?.[name];
		reads[name] =
			recorded?.from?.construct === construct.id && recorded.from.role === role
				? recorded
				: {
						name,
						public: true,
						required: false,
						source: 'derived',
						from: { construct: construct.id, role },
					};
	};

	if (declaration.kind === 'site') add(declaration, 'url');
	if (isWildcardSite(declaration)) {
		add(declaration, 'domain');
		add(declaration, 'protectedSubdomains');
	}
	const reader = frontendReader(declaration);
	const answered = new Set<string>();
	for (const { id, role } of publicValues(declaration, manifest)) {
		const construct = manifest[id];
		if (!construct || answered.has(id)) continue;
		const given =
			answer?.(id, reader) ??
			(construct.kind === 'maps' ? mapsEnvironment(id, reader) : undefined);
		if (given) {
			Object.assign(reads, given);
			answered.add(id);
		} else {
			add(construct, role);
		}
	}
	const dependencies = new Set(
		dependenciesOf(declaration)
			.filter((edge) => !edge.server)
			.map((edge) => edge.target),
	);
	for (const variable of Object.values(declaration.environment?.client ?? {})) {
		if (variable.from && dependencies.has(variable.from.construct)) {
			reads[variable.name] = variable;
		}
	}
	return reads;
}

/**
 * The key, under a site's public prefix, that lists every origin its pages
 * load files from: `NEXT_PUBLIC_GKM_IMAGE_ORIGINS`. Comma-separated.
 *
 * One composed key rather than a rule over names, because a file server's
 * `<ID>_URL` and an API's look the same: which of a bundle's addresses serve
 * files is a fact about the graph, so the graph says it.
 */
export const IMAGE_ORIGINS_KEY = 'GKM_IMAGE_ORIGINS';

/**
 * The keys whose values are the origins a site's pages load files from: each
 * file server it reaches, and where each bucket it reaches signs its links —
 * by either edge, read off {@link publicValues}. Sorted, so the
 * value composed from them does not churn.
 */
export function imageOriginSources(
	declaration: PublicDeclaration,
	manifest: ConstructManifest,
): string[] {
	return publicValues(declaration, manifest)
		.filter(
			({ kind, role }) =>
				(kind === 'file-server' && role === 'url') ||
				(kind === 'objects' && role === 'signedOrigin'),
		)
		.map(({ key }) => key)
		.sort();
}

/**
 * {@link IMAGE_ORIGINS_KEY}'s value: the origin of each source that resolved,
 * de-duplicated and comma-separated. `undefined` when none did, so a site
 * that shows no files is built without the key at all.
 */
export function imageOrigins(
	sources: readonly string[],
	resolve: (key: string) => string | undefined,
): string | undefined {
	const origins = new Set<string>();
	for (const source of sources) {
		const value = resolve(source);
		if (!value) continue;
		try {
			origins.add(new URL(value).origin);
		} catch {
			// Not an address: nothing a page could load from.
		}
	}
	return origins.size > 0 ? [...origins].sort().join(',') : undefined;
}

/**
 * Where a frontend lists the origins its pages load files from: the
 * {@link IMAGE_ORIGINS_KEY} under its public prefix
 * (`NEXT_PUBLIC_GKM_IMAGE_ORIGINS`), and the keys whose origins make it up
 * ({@link imageOriginSources}). `undefined` for one that shows no files —
 * then it is handed no such key at all.
 *
 * The one place the key is named for a declaration: the dev env, a process's
 * keys and an image build's arguments all read it from here.
 */
export function imageOriginsFor(
	declaration: PublicDeclaration,
	manifest: ConstructManifest,
): { key: string; sources: string[] } | undefined {
	const sources = imageOriginSources(declaration, manifest);
	if (sources.length === 0) return undefined;
	return {
		key: `${PUBLIC_PREFIX[declaration.variant]}${IMAGE_ORIGINS_KEY}`,
		sources,
	};
}

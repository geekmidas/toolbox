import {
	type ConstructManifest,
	imageOrigins,
	imageOriginsFor,
	PUBLIC_PREFIX,
	type PublicDeclaration,
	providedKeyFor,
	publicEnvFor,
	publicEnvironmentReads,
	publicStageKey,
	publicValues,
	type SiteDeclaration,
} from '@geekmidas/manifest';
import { environmentOf } from '../environment/index.js';
import { GkmError } from '../errors.js';
import { signedOrigins } from '../reconcile/signedOrigins.js';
import { appKey } from '../workspace/derive.js';

/**
 * A site's build inlines where it loads files from — a file server's URL, a
 * bucket's signed origin — and the stage has not resolved it yet: a provider
 * writes it on the stage's first deploy. Built anyway, the bundle would ship
 * without its own asset host, and every image from it would be refused.
 */
export class SiteBuildValueUnresolved extends GkmError {
	constructor(
		readonly site: string,
		readonly key: string,
		readonly stage: string,
		/** The stored key it is derived from, where it is derived. */
		readonly from?: string,
	) {
		super(
			`'${site}' inlines ${key} into its build, and the stage '${stage}' ` +
				`has ${from ? `no ${from} to derive it from` : 'no value for it'} yet. ` +
				`Where deploy.objects.${stage} names a provider, a build provisions ` +
				`it first — gkm provision --stage ${stage} makes it on its own. ` +
				`Otherwise set it: gkm secrets:set ${from ?? key} '…' --stage ${stage}`,
		);
		this.name = 'SiteBuildValueUnresolved';
	}
}

/** The stage a site is built for, and how a missing value is treated. */
export interface PublicBuildOptions {
	/** The stage being built for: inlined as `publicStageKey`. */
	stage: string;
	/**
	 * Refuse a build whose file origins — each file server's URL, each
	 * bucket's signed origin — the stage has not resolved, naming the stage.
	 * A deployed stage's build; locally every one resolves.
	 */
	requireFileOrigins?: boolean;
	/** The generated local compose file can be written before credentials exist. */
	deferRequiredValues?: boolean;
}

/**
 * What a site's image is built with — or a mobile app's EAS build: every
 * value its build reads, resolved for the stage, and so every `ARG` a site's
 * Dockerfile declares.
 *
 * - **Its edges' public values and its own address**, under the variant's
 *   public prefix (`publicEnvFor`): what the bundler inlines.
 * - **Its own address under its own name** (`WEB_URL`). Server code runs at
 *   build too — `next build` prerenders, and a page's `metadataBase` is read
 *   then — and `gkm exec -- next build` has it locally, so the image build
 *   must, or a site that builds locally fails in CI. A mobile app has no
 *   address: its own value is its scheme (`APP_SCHEME`), which its
 *   `app.config.ts` reads when EAS builds it.
 * - **Every stage secret already named for the bundle**: a key carrying the
 *   variant's public prefix (`NEXT_PUBLIC_APP_STORE_URL` on a `next` site) was
 *   declared public by whoever named it, so it is passed. Anything else is
 *   not: a secret without the prefix never reaches a site's build.
 * - **The stage it is built for**, under the prefix (`NEXT_PUBLIC_STAGE`):
 *   what a bundle gates production-only code on, as a process reads `STAGE`.
 *   A stage secret of that name wins, unlike every other derived value.
 *
 * A value the stage resolves to nothing is left out rather than passed empty
 * — except, with `requireFileOrigins`, where its pages load files from.
 * A derived value wins over a stage secret of the same name: the site's
 * addresses are the construct's, not a copy someone set.
 */
export function publicBuildValues(
	site: PublicDeclaration,
	manifest: ConstructManifest,
	resolve: (key: string) => string | undefined,
	secrets: Readonly<Record<string, string>>,
	options: PublicBuildOptions,
): Record<string, string> {
	const args: Record<string, string> = {};

	const own = providedKeyFor(
		site.id,
		site.kind,
		site.kind === 'site' ? 'url' : 'scheme',
	);
	const ownValue = resolve(own);
	if (ownValue) args[own] = ownValue;

	// A bucket's signed origin is derived from its connection, wherever that
	// resolved — so it is resolved here too, rather than looked up.
	const derived = signedOrigins(
		Object.keys(manifest).filter((id) => manifest[id]?.kind === 'objects'),
		resolve,
	);
	const reads = publicEnvironmentReads(site, manifest);
	if (options.deferRequiredValues) {
		for (const [name, read] of Object.entries(reads)) {
			reads[name] = { ...read, required: false };
		}
	}
	Object.assign(
		args,
		environmentOf(
			manifest,
			{ construct: site.id, side: 'client', relation: 'self' },
			({ name }) => (resolve(name) ?? derived[name]) || undefined,
			reads,
		),
	);

	const prefix = PUBLIC_PREFIX[site.variant];
	if (options.requireFileOrigins) {
		for (const value of publicValues(site, manifest)) {
			if (value.kind === 'file-server' && value.role === 'url') {
				if (!resolve(value.key)) {
					throw new SiteBuildValueUnresolved(site.id, value.key, options.stage);
				}
			}
			// A signed origin is derived: what has to resolve is the connection.
			// One that resolved to no knowable host is not a missing value.
			if (value.kind === 'objects' && value.role === 'signedOrigin') {
				const connection = providedKeyFor(
					value.id,
					'objects',
					'connectionString',
				);
				if (!resolve(value.key) && !resolve(connection)) {
					throw new SiteBuildValueUnresolved(
						site.id,
						value.key,
						options.stage,
						connection,
					);
				}
			}
		}
	}
	const images = imageOriginsFor(site, manifest);
	const origins =
		images &&
		imageOrigins(
			images.sources,
			(source) => resolve(source) ?? derived[source],
		);
	if (images && origins) args[images.key] = origins;

	for (const [key, value] of Object.entries(secrets)) {
		if (key.startsWith(prefix) && args[key] === undefined && value) {
			args[key] = value;
		}
	}
	args[publicStageKey(site)] ??= options.stage;

	return args;
}

/**
 * Where a site's own hosts point during its image build: this loopback
 * address, on which nothing in a build container listens — so a request to
 * one is refused at once instead of waiting on a host that is not up yet.
 */
export const OFFLINE_BUILD_ADDRESS = '127.0.0.1';

/**
 * The hosts a site's image build must not wait on: its own and those of the
 * constructs its `.dependsOn()` names, as this stage serves them.
 *
 * None of them answers while the image is built — the stack the site belongs
 * to is started after it — and a fetch to a public host that does not answer
 * yet can stall until the framework's prerender limit (Next's 60s). Mapped to
 * {@link OFFLINE_BUILD_ADDRESS} in the build's `/etc/hosts`, each is refused
 * at once, and the page renders on its first request instead.
 *
 * The mapping is the build's only: the URLs the bundle inlines are the real
 * ones, and the running container resolves them as anything else does. A
 * stage secret named for the bundle is someone else's host (an analytics
 * service, a store) and is left alone, as are `localhost` and an address.
 *
 * None for a site that pre-renders against its stage (`prerender: 'stage'`):
 * it is built once those hosts answer, and has to reach them.
 */
export function offlineBuildHosts(
	site: SiteDeclaration,
	manifest: ConstructManifest,
	resolve: (key: string) => string | undefined,
): string[] {
	if (site.prerender === 'stage') return [];
	const sources = [
		providedKeyFor(site.id, site.kind, 'url'),
		...Object.values(publicEnvFor(site, manifest)),
	];
	const hosts = new Set<string>();
	for (const source of sources) {
		const host = hostOf(resolve(source));
		if (host) hosts.add(host);
	}
	return [...hosts].sort();
}

/** A URL's host, where it is a name `/etc/hosts` can map. */
function hostOf(value: string | undefined): string | undefined {
	if (!value || !URL.canParse(value)) return undefined;
	const { protocol, hostname } = new URL(value);
	if (!/^(https?|wss?):$/.test(protocol)) return undefined;
	// A wildcard is no one name: `/etc/hosts` maps names, not patterns.
	if (hostname === 'localhost' || hostname.includes('*')) return undefined;
	// An address is reached as it is; only a name is looked up.
	if (/^[\d.]+$/.test(hostname) || hostname.startsWith('[')) return undefined;
	return hostname;
}

/**
 * {@link offlineBuildHosts} for a target that knows each app's public URL by
 * its app key rather than by construct key — the site's own, and each app it
 * calls. None, for an app that declares no site.
 */
export function siteOfflineHosts(
	manifest: ConstructManifest,
	appName: string,
	ownUrl: string,
	urls: Readonly<Record<string, string>>,
): string[] {
	const entries = Object.entries(manifest);
	const site = entries.find(
		([id, d]) => d.kind === 'site' && appKey(id) === appName,
	)?.[1];
	if (site?.kind !== 'site') return [];

	const byKey = new Map<string, string>();
	for (const [id] of entries) {
		const name = appKey(id);
		const url = name === appName ? ownUrl : urls[name];
		if (url) byKey.set(providedKeyFor(id, manifest[id]!.kind, 'url'), url);
	}
	return offlineBuildHosts(site, manifest, (key) => byKey.get(key));
}

/**
 * Whether a site runs a server of its own — Next's, TanStack Start's — which
 * reads an environment at runtime as a backend does: its edges' public URLs
 * and the stage's secrets. A `static` site is a finished bundle, and reads
 * nothing once it is built.
 */
export function runsServer(site: Pick<SiteDeclaration, 'variant'>): boolean {
	return site.variant !== 'static';
}

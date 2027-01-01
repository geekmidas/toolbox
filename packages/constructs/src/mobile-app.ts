/**
 * `MobileApp` — an Expo app, declared like a site.
 *
 * Its edges are the point, as a site's are. One `.dependsOn([api, auth])` is
 * the fact behind everything a mobile app otherwise has written down by hand:
 *
 * - its `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_AUTH_URL`, which locally are
 *   the servers' own ports — reachable once the app swaps `localhost` for the
 *   address Metro is served from, which is what makes a phone on the LAN work;
 * - with an `Email` among them, Mailpit's inbox on a local stage
 *   (`EXPO_PUBLIC_<ID>_INBOX_URL`), so a sign-in link can be opened from the
 *   app — unset deployed, where there is no inbox;
 * - its URL scheme (`shop`), the same on every stage;
 * - the scheme in the auth server's and the API's trusted origins — and, on a
 *   local stage, the `exp://` origins Expo Go sends from;
 * - Better Auth's Expo plugin on the auth server, and sign-in links an app asks
 *   for built on an address the phone can open.
 *
 * ```ts
 * export const app = new MobileApp('App', { path: 'apps/app' })
 *   .dependsOn([api, auth]);
 * ```
 *
 * Like a site it has no `.service`: it is built by its own toolchain, and
 * consumes addresses rather than connections. EAS builds it and the stores
 * ship it, so the targets derive *for* it and never run it — but the deploy
 * sets up its store side: with `deploy.mobile.<stage>` on `google-play`,
 * `gkm deploy` makes what EAS Submit needs to publish it to Google Play, from
 * its `android.package`, its `eas.projectId` and each stage's track. A
 * `Maps` it calls restricts its keys to `android.package` and
 * `ios.bundleIdentifier`.
 *
 * ```ts
 * export const app = new MobileApp('App', {
 *   path: 'apps/app',
 *   android: { package: 'com.acme.shop' },
 *   ios: { bundleIdentifier: 'com.acme.shop' },
 *   eas: { projectId: '4f1c…' },
 * }).dependsOn([api, auth]);
 * ```
 */

import type { Environment, Reader } from '@geekmidas/manifest';
import {
	type ConstructName,
	canonicalId,
	type Declaration,
	type Dependency,
	type MobileAppDeclaration,
	type MobileAppStage,
	providedKeyFor,
} from '@geekmidas/manifest';
import {
	type ClientDependency,
	type Declarable,
	frontendEdgeTo,
	markConstruct,
} from './construct-interface';
import { environmentValues } from './environment';
import type { MobileProvider, ProviderOption } from './provider';

export interface MobileAppConfig {
	/**
	 * Where its source lives, relative to the workspace root — `'apps/app'`.
	 * Required, the same field a site and a surface take.
	 */
	path: string;
	/**
	 * The port Metro serves it on locally.
	 *
	 * Normally omitted: ports are assigned in a stable order, as a site's are,
	 * and `gkm exec` hands it to Expo as `RCT_METRO_PORT`.
	 */
	port?: number;
	/**
	 * Modules to import when sniffing which env vars the app reads — its
	 * values are inlined at build time, as a site's are.
	 */
	config?: { client?: string; server?: string };
	/**
	 * Which toolchain builds it — the same field a site names its framework
	 * by. Expo is the one that ships, and the default.
	 */
	variant?: MobileAppDeclaration['variant'];
	/**
	 * Its URL scheme.
	 *
	 * Normally omitted: it is the project's name — `shop` — on every stage.
	 * Give one only when the app is known by another name.
	 */
	scheme?: string;
	/**
	 * How a deployed stage ships it, where that differs from the defaults: the
	 * protected stage reads EAS's `production` environment and submits to
	 * Play's `production` track, every other deployed stage `preview` and
	 * `internal`, and every Android release is a `draft` until someone
	 * releases it in Play Console.
	 *
	 * ```ts
	 * stages: { beta: { environment: 'preview', android: { track: 'alpha' } } }
	 * ```
	 */
	stages?: Readonly<Record<string, MobileAppStage>>;
	/**
	 * How Play knows it: its Android package, `com.acme.shop` — the same one
	 * its `app.config.ts` builds with. What `deploy.mobile` sets it up on
	 * Google Play by.
	 */
	android?: { package: string };
	/**
	 * How the App Store knows it: its bundle identifier, `com.acme.shop` —
	 * the same one its `app.config.ts` builds with. What a `Maps` it calls
	 * restricts its iOS key to.
	 */
	ios?: { bundleIdentifier: string };
	/**
	 * Its EAS project, as `eas init` linked it (`extra.eas.projectId`):
	 * where the key EAS Submit publishes with is kept.
	 */
	eas?: { projectId: string };
	/**
	 * What backs it on each stage: a provider, or a function of
	 * `{ stage, env }` returning one. Defaults to the stage's
	 * `deploy.mobile.<stage>`, which this replaces. See {@link ProviderOption}.
	 */
	provider?: MobileProvider;
}

export class MobileApp<TName extends string = string>
	implements Declarable<TName>
{
	static {
		markConstruct(MobileApp.prototype);
	}

	/** What backs it, as written: see {@link ProviderOption}. */
	get provider(): ProviderOption | undefined {
		return this.config.provider;
	}

	readonly id: TName;
	/** The key its scheme arrives under — what its `app.config.ts` reads. */
	readonly keys: { scheme: string };

	constructor(
		id: ConstructName<TName>,
		private readonly config: MobileAppConfig,
		/** Internal: how `.dependsOn()` carries edges into the copy it returns. */
		private readonly dependencies: readonly Dependency[] = [],
	) {
		this.id = canonicalId(id as string) as TName;
		this.keys = { scheme: providedKeyFor(this.id, 'mobile-app', 'scheme') };
	}

	/**
	 * What this app calls — the surfaces it is built with the URLs of, and the
	 * ones that come to trust its scheme.
	 *
	 * Immutable, like every other builder: it returns a new app rather than
	 * changing this one.
	 *
	 * A plain edge to a `FileServer` is to its public face — the address its
	 * objects are served on, inlined — never to the bucket a phone has no
	 * business holding a key to. A plain edge to an `ObjectStorage` is to where
	 * its links are signed, and nothing else of it.
	 */
	dependsOn(constructs: readonly ClientDependency[]): MobileApp<TName> {
		return new MobileApp<TName>(this.id as ConstructName<TName>, this.config, [
			...this.dependencies,
			...constructs.map(frontendEdgeTo),
		]);
	}

	environment(reader: Reader): Environment {
		if (reader.relation === 'self' || reader.relation === 'callee') {
			return environmentValues(this.id, 'mobile-app', ['scheme'], {
				public: reader.side === 'client',
			});
		}
		return {};
	}

	declare(): Declaration[] {
		return [
			{
				kind: 'mobile-app',
				id: this.id,
				variant: this.config.variant ?? 'expo',
				app: {
					path: this.config.path,
					...(this.config.port ? { port: this.config.port } : {}),
					...(this.config.config ? { config: this.config.config } : {}),
				},
				...(this.config.scheme ? { scheme: this.config.scheme } : {}),
				...(this.config.stages ? { stages: this.config.stages } : {}),
				...(this.config.android ? { android: this.config.android } : {}),
				...(this.config.ios ? { ios: this.config.ios } : {}),
				...(this.config.eas ? { eas: this.config.eas } : {}),
				dependencies: this.dependencies,
				provides: [this.keys.scheme],
			},
		];
	}
}

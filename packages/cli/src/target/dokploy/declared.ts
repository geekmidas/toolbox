/**
 * The declared half of a Dokploy deploy.
 *
 * `fromManifest.ts` decides what each construct resolves to; this runs it —
 * discovers the manifest, walks it parents-first, and applies the DDL the
 * provisioners deferred.
 *
 * It is deliberately separate from the engine in `index.ts`. That file deploys
 * *applications*: images, registries, domains, the things a project has whether
 * or not it declares anything. This is the part that exists because the app
 * declared it, and keeping the two apart is what lets a project adopt the model
 * without rewriting its deploy — and lets this one be tested without one.
 */

import {
	type ConstructManifest,
	problemDocsReferences,
	problemDocsValues,
	provisionOrder,
} from '@geekmidas/manifest';
import type { DevService } from '../../deploy/devServices.js';
import { deployedProblemDocsUrl } from '../../problemDocsStage.js';
import { discover } from '../../reconcile/discover.js';
import {
	applyPostgres,
	type SqlClient,
	type Statement,
} from '../../reconcile/provision.js';
import { constructGlobs } from '../../reconcile/workspace.js';
import {
	cacheBackendFor,
	eventsBackendFor,
	providerOf,
	storageBackendFor,
} from '../../workspace/backends.js';
import { appKey } from '../../workspace/derive.js';
import type { NormalizedWorkspace } from '../../workspace/types.js';
import type { DokployApi } from './dokploy-api';
import {
	type DokployCluster,
	type DokployProvisionContext,
	type Provisioned,
	provisionerFor,
} from './fromManifest';

export interface DeclaredResult {
	/** Every env key the manifest resolved, and its value. */
	env: Record<string, string>;
	/** The DDL still to run, once a connection to the cluster exists. */
	statements: Statement[];
	/** What was provisioned, keyed by construct id. */
	provisioned: Record<string, Provisioned>;
	/**
	 * The cluster each statement's database lives in, keyed by database name.
	 *
	 * The DDL has to run against the Postgres *the manifest created*. A project
	 * may also have a legacy `services.postgres`, and applying a construct's
	 * roles there would create them where nothing connects.
	 */
	clusters: Record<string, DokployCluster>;
}

export interface DeclaredOptions {
	api: DokployApi;
	workspace: NormalizedWorkspace;
	projectId: string;
	environmentId: string;
	stage: string;
	/**
	 * The prefix every provisioned name carries — the deploy identity's
	 * `scope`. Defaults to the workspace name, as before identities.
	 */
	scope?: string;
	/**
	 * Where each app answers, keyed by *app* name — `https://api.example.com`.
	 *
	 * Computed by the engine before it saves any environment, which is what
	 * makes a surface's own URL available to the constructs that depend on it.
	 */
	appUrls: Readonly<Record<string, string>>;
	/** The stage's random seed, which every derived password is salted with. */
	seed: string;
	/** The stage's values by key: given by hand, and generated once. */
	supplied?: Readonly<Record<string, string>>;
	/** A manifest already in hand, for a caller that has discovered one. */
	manifest?: ConstructManifest;
	/**
	 * The dev services the run uses for mail and buckets the stage does not
	 * account for (`--allow-dev-services`).
	 */
	devServices?: readonly DevService[];
}

/**
 * Provision everything the workspace declares, and return what it resolved.
 */
export async function provisionDeclared(
	options: DeclaredOptions,
): Promise<DeclaredResult> {
	const { workspace } = options;
	const empty: DeclaredResult = {
		env: {},
		statements: [],
		provisioned: {},
		clusters: {},
	};

	const manifest =
		options.manifest ??
		(await discover({
			patterns: constructGlobs(workspace),
			cwd: workspace.root,
		}));

	if (Object.keys(manifest).length === 0) return empty;

	const context: DokployProvisionContext = {
		manifest,
		provisioned: {},
		api: options.api,
		projectId: options.projectId,
		environmentId: options.environmentId,
		stage: options.stage,
		project: workspace.name,
		scope: options.scope ?? workspace.name,
		// Every backend from the target this deploy goes to, and from nothing
		// else — the same answer reconcile gave locally.
		cache: cacheBackendFor(providerOf(workspace)),
		events: eventsBackendFor(providerOf(workspace)),
		storage: storageBackendFor(providerOf(workspace)),
		...(options.devServices ? { devServices: options.devServices } : {}),
		...(workspace.domains?.[options.stage]
			? { domain: workspace.domains[options.stage] }
			: {}),
		addresses: surfaceAddresses(manifest, options.appUrls),
		seed: options.seed,
		...(options.supplied ? { supplied: options.supplied } : {}),
		deferred: [],
		clusters: {},
	};

	const env: Record<string, string> = {};

	// Parents first. A derived construct reads its parent's resolved URL, and
	// `provisionOrder` is what guarantees there is one to read.
	for (const id of carriersLast(provisionOrder(manifest), manifest)) {
		const declaration = manifest[id];
		if (!declaration) continue;

		const provisioner = provisionerFor(declaration.kind);

		// A kind this target cannot provision yet is skipped rather than fatal.
		// Mail and buckets are not among them: a deployed stage's are its own,
		// from its secrets — and `validate` has refused one that lacks them.
		if (!provisioner) continue;

		const result = await provisioner(declaration, context);
		context.provisioned[id] = result;
		Object.assign(env, result.provides);
	}

	for (const [surface, reference] of problemDocsReferences(manifest)) {
		if (!context.addresses?.[surface]) continue;
		const url = deployedProblemDocsUrl(
			workspace,
			manifest,
			options.stage,
			reference.site,
		);
		Object.assign(env, problemDocsValues(surface, reference, url));
	}

	return {
		env,
		statements: context.deferred.map((statement) => ({
			id: statement.id,
			describe: statement.describe,
			...(statement.database ? { database: statement.database } : {}),
			...(statement.exists ? { exists: statement.exists } : {}),
			// `create` is what the applier calls it — the same convergent applier
			// the local target runs, so a statement that already applied reports
			// unchanged here exactly as it does there.
			create: statement.sql,
		})),
		provisioned: context.provisioned,
		clusters: context.clusters,
	};
}

/**
 * Run the deferred DDL against a cluster that is now reachable.
 *
 * The same applier the local target uses: every statement asks whether it is
 * needed first, so a redeploy is free and a half-applied run recovers by being
 * run again.
 */
export async function applyDeclared(
	client: SqlClient,
	statements: readonly Statement[],
): Promise<number> {
	const applied = await applyPostgres(client, statements);

	return applied.filter((entry) => entry.created).length;
}

/**
 * The provisioning order, with queues and topics moved to the end.
 *
 * `provisionOrder` walks `of` edges, and a carrier has none: a topic is not
 * *derived from* a database, because under SNS it does not live in one. Where
 * it lives is a fact about the backend, which is config — so the dependency is
 * real under pg-boss and absent under SNS, and writing it into the declaration
 * would state it in the one place that cannot know.
 *
 * Here it can. This runs where the backend is known, and the rule needs no
 * branch on it: nothing depends on a carrier. A queue's worker and a topic's
 * subscribers are *bound* to it rather than dependent on it, which is why
 * neither holds a key of its own — so a carrier can always go last, and under
 * pg-boss that is exactly late enough for the database it reads to be there.
 */
function carriersLast(
	ordered: readonly string[],
	manifest: ConstructManifest,
): string[] {
	const carries = (id: string) => {
		const kind = manifest[id]?.kind;
		return kind === 'queue' || kind === 'topic';
	};

	return [...ordered.filter((id) => !carries(id)), ...ordered.filter(carries)];
}

/**
 * Where each declared surface answers: its own app's address.
 *
 * Every surface is an app of its own, keyed by its id the way the derivation
 * keyed it — `Api` is `api`, `Webhooks` is `webhooks` — and answers on that
 * app's host, `{subdomain}.{domain}`. It used to be handed the first backend's
 * address, so a workspace with two APIs pointed both at the same one.
 */
function surfaceAddresses(
	manifest: ConstructManifest,
	appUrls: Readonly<Record<string, string>>,
): Record<string, string> {
	const addresses: Record<string, string> = {};

	for (const [id, declaration] of Object.entries(manifest)) {
		if (declaration.kind !== 'rest-api') continue;
		const url = appUrls[appKey(id)];
		if (url) addresses[id] = url;
	}

	return addresses;
}

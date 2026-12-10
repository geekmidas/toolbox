import { EnvironmentParser } from '@geekmidas/envkit';
import {
	type ConstructManifest,
	providedKeyFor,
	provisionOrder,
} from '@geekmidas/manifest';
import { appHostOn } from './compose/stack.js';
import { loadPortState } from './credentials/index.js';
import { GkmError } from './errors.js';
import { localEdgePort, localHttpAddress } from './reconcile/env.js';
import { planFor } from './reconcile/plan.js';
import {
	backendsOf,
	localEdgeFor,
	surfaceAddresses,
} from './reconcile/workspace.js';
import { sstStageSurfaceUrls } from './target/sst/outputs.js';
import { appKey } from './workspace/derive.js';
import type { NormalizedWorkspace } from './workspace/types.js';

export interface OpenApiStage {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	stage: string;
	profile?: string;
}

/** The stage's public site URLs, with no containers started or secrets injected. */
export async function openApiStageEnvironment(
	{ workspace, manifest, stage, profile }: OpenApiStage,
	sites: ReadonlySet<string>,
): Promise<EnvironmentParser<{}>> {
	const environment: Record<string, string> = {};
	if (sites.size === 0) return new EnvironmentParser(environment);

	const local = stage === workspace.stages.local;
	const plan = local
		? planFor(manifest, stage, provisionOrder(manifest), {
				localStage: workspace.stages.local,
				...backendsOf(workspace),
				edge: localEdgeFor(workspace, stage),
			})
		: undefined;
	const edge = plan && localEdgePort(plan, await loadPortState(workspace.root));
	const addresses = plan ? surfaceAddresses(workspace, manifest) : {};
	const sstApps = local
		? []
		: [...sites]
				.map(appKey)
				.filter((app) => workspace.apps[app]?.resolvedDeployTarget === 'sst');
	const sstUrls = sstApps.length
		? await sstStageSurfaceUrls(workspace.root, stage, sstApps, profile)
		: {};

	for (const site of sites) {
		const key = providedKeyFor(site, 'site', 'url');
		const app = appKey(site);
		let url: string | undefined;
		if (plan) {
			const resource = plan.resources.find(({ id }) => id === site);
			if (resource) {
				url = localHttpAddress(resource, workspace.name, addresses[site], edge);
			}
		} else if (sstApps.includes(app)) {
			url = sstUrls[app];
		} else {
			const host = appHostOn(workspace, manifest, stage, site);
			if (host) url = `https://${host}`;
		}
		if (!url) throw new ProblemDocsUrlMissing(site, stage);
		environment[key] = url;
	}
	return new EnvironmentParser(environment);
}

export class ProblemDocsUrlMissing extends GkmError {
	constructor(
		readonly site: string,
		readonly stage: string,
	) {
		super(
			`Could not resolve the documentation site '${site}' on '${stage}'. Export the site from a discovered construct file and publish its URL as a stack output on SST.`,
		);
		this.name = 'ProblemDocsUrlMissing';
	}
}

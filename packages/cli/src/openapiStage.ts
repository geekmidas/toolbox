import { EnvironmentParser } from '@geekmidas/envkit';
import {
	type ConstructManifest,
	problemDocsReferences,
	problemDocsValues,
	provisionOrder,
} from '@geekmidas/manifest';
import { loadPortState } from './credentials/index.js';
import {
	deployedProblemDocsUrl,
	ProblemDocsUrlMissing,
} from './problemDocsStage.js';
import { localEdgePort, localHttpAddress } from './reconcile/env.js';
import { planFor } from './reconcile/plan.js';
import {
	backendsOf,
	localEdgeFor,
	surfaceAddresses,
} from './reconcile/workspace.js';
import type { NormalizedWorkspace } from './workspace/types.js';

export interface OpenApiStage {
	workspace: NormalizedWorkspace;
	manifest: ConstructManifest;
	stage: string;
	/** The CLI profile forwarded to workspace app subprocesses. */
	profile?: string;
}

/** The problem type prefixes in the exported stage document. */
export async function openApiStageEnvironment(
	{ workspace, manifest, stage }: OpenApiStage,
	surfaces: ReadonlySet<string>,
): Promise<EnvironmentParser<{}>> {
	const environment: Record<string, string> = {};
	const references = [...problemDocsReferences(manifest)].filter(([id]) =>
		surfaces.has(id),
	);
	if (references.length === 0) return new EnvironmentParser(environment);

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

	for (const [surface, reference] of references) {
		const resource = plan?.resources.find(({ id }) => id === reference.site);
		const url = local
			? resource &&
				localHttpAddress(
					resource,
					workspace.name,
					addresses[reference.site],
					edge,
				)
			: deployedProblemDocsUrl(workspace, manifest, stage, reference.site);
		if (!url) throw new ProblemDocsUrlMissing(reference.site, stage);
		Object.assign(environment, problemDocsValues(surface, reference, url));
	}
	return new EnvironmentParser(environment);
}

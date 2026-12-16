import type { ConstructManifest } from '@geekmidas/manifest';
import { appHostOn } from './compose/stack.js';
import { GkmError } from './errors.js';
import type { NormalizedWorkspace } from './workspace/types.js';

/** The documentation site's address as planned for a deployment. */
export function deployedProblemDocsUrl(
	workspace: NormalizedWorkspace,
	manifest: ConstructManifest,
	stage: string,
	site: string,
): string {
	const host = appHostOn(workspace, manifest, stage, site);
	if (!host) throw new ProblemDocsUrlMissing(site, stage);
	return `https://${host}`;
}

export class ProblemDocsUrlMissing extends GkmError {
	constructor(
		readonly site: string,
		readonly stage: string,
	) {
		super(
			`Could not resolve the documentation site '${site}' on '${stage}'. Export the site from a discovered construct file and configure the stage's public domain.`,
		);
		this.name = 'ProblemDocsUrlMissing';
	}
}

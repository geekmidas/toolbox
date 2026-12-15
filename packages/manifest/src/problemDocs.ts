import type { ConstructId, ConstructManifest } from './declaration';
import { problemTypeBaseUrl } from './hosts';
import { environmentCase, providedKeyFor } from './naming';

export interface ProblemDocsReference {
	site: ConstructId;
	path: string;
}

export class InvalidProblemDocsSurface extends Error {
	constructor(
		readonly site: ConstructId,
		readonly surface: ConstructId,
	) {
		super(
			`'${site}' documents the errors of '${surface}', which must be an exported HTTP surface.`,
		);
		this.name = 'InvalidProblemDocsSurface';
	}
}

export class DuplicateProblemDocumentation extends Error {
	constructor(
		readonly surface: ConstructId,
		readonly sites: readonly ConstructId[],
	) {
		super(
			`'${surface}' has more than one .documentsErrorsOf() declaration from ${sites.join(', ')}. Give it one documentation directory.`,
		);
		this.name = 'DuplicateProblemDocumentation';
	}
}

/** Read and validate the site's references in the direction the surface needs. */
export function problemDocsReferences(
	manifest: ConstructManifest,
): ReadonlyMap<ConstructId, ProblemDocsReference> {
	const references = new Map<ConstructId, ProblemDocsReference>();
	for (const site of Object.values(manifest)) {
		if (site.kind !== 'site') continue;
		for (const { surface, path } of site.documentsErrors ?? []) {
			if (manifest[surface]?.kind !== 'rest-api') {
				throw new InvalidProblemDocsSurface(site.id, surface);
			}
			const previous = references.get(surface);
			if (previous) {
				throw new DuplicateProblemDocumentation(surface, [
					previous.site,
					site.id,
				]);
			}
			references.set(surface, { site: site.id, path });
		}
	}
	return references;
}

/** The sites whose public address must be known when a surface is provisioned. */
export function problemDocsSites(
	manifest: ConstructManifest,
): ReadonlySet<ConstructId> {
	return new Set(
		[...problemDocsReferences(manifest).values()].map(({ site }) => site),
	);
}

/** Internal to the surface's renderer. Callers of the surface do not receive it. */
export function problemTypeBaseKey(surface: ConstructId): string {
	return `${environmentCase(surface)}_PROBLEM_TYPE_BASE`;
}

/** The site URL a target hands its infrastructure before it provisions the site. */
export function plannedSiteUrlKey(site: ConstructId): string {
	return `GKM_PLANNED_${environmentCase(site)}_URL`;
}

/** The values a documented surface receives, from the site's stage address. */
export function problemDocsValues(
	surface: ConstructId,
	reference: ProblemDocsReference,
	siteUrl: string,
): Record<string, string> {
	return {
		[providedKeyFor(reference.site, 'site', 'url')]: siteUrl,
		[problemTypeBaseKey(surface)]: problemTypeBaseUrl(siteUrl, reference.path),
	};
}

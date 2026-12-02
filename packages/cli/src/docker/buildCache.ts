import { createHash } from 'node:crypto';

export function dockerBuildCache(image: string) {
	const mode = process.env.GKM_DOCKER_CACHE;
	if (mode !== 'gha') return { mode };

	const scope = createHash('sha256')
		.update(JSON.stringify([process.env.GKM_DOCKER_CACHE_STAGE, image]))
		.digest('hex')
		.slice(0, 24);
	const source = `type=gha,scope=gkm-${scope}`;
	return {
		mode,
		from: source,
		to: `${source},mode=max,ignore-error=true`,
	};
}

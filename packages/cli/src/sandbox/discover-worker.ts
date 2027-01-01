/**
 * Discovers a project's constructs in a sandbox and answers with the
 * manifest as data.
 *
 * Usage (by `discover` under a sandbox, never by hand):
 *   node --import=<tsx> discover-worker.ts '{"patterns":[…],"cwd":"…"}'
 *
 * Discovery imports every construct module — the project's code — which is
 * why it runs here rather than in the deploy. Its warnings go to stderr, where
 * the host passes them on.
 */

import { ProviderValuesNeeded } from '../providers/resolution.js';
import { type BoundSubscriber, discover } from '../reconcile/discover';
import {
	answer,
	errorData,
	liveValuePaths,
	mountedSecrets,
	registerAdjacentTsconfig,
} from './workerRuntime';

async function main(): Promise<void> {
	try {
		const request = JSON.parse(process.argv[2] ?? '{}') as {
			patterns: string[];
			cwd: string;
			/** The stage the constructs choose their providers for. */
			stage?: string;
			/** Kinds whose providers the run chose itself. */
			overridden?: string[];
		};
		await registerAdjacentTsconfig();

		const background: Record<string, string[]> = {};
		const subscribers: Record<string, BoundSubscriber[]> = {};
		const manifest = await discover({
			patterns: request.patterns,
			cwd: request.cwd,
			background,
			subscribers,
			...(request.stage !== undefined
				? {
						questions: {
							stage: request.stage,
							known: await mountedSecrets(),
							overridden: request.overridden ?? [],
						},
					}
				: {}),
		});

		const paths = liveValuePaths(manifest);
		answer(
			paths.length > 0
				? { reason: 'live', paths }
				: {
						reason: 'discovered',
						manifest,
						background,
						subscribers,
					},
		);
	} catch (error) {
		if (error instanceof ProviderValuesNeeded) {
			answer({ reason: 'needs', needs: [...error.needs] });
			return;
		}
		answer({ reason: 'failed', error: errorData(error) });
	}
}

void main();

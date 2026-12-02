/**
 * How a scaffolded workflow calls a Toolbox reusable workflow.
 *
 * A published CLI pins it to the commit it was released from: the release
 * build is given that commit as `GKM_RELEASE_COMMIT`, which the build writes
 * into the bundle (`define` in tsdown.config.ts). The workflow at that commit is
 * the one released beside this CLI, and a commit SHA cannot be moved under a
 * project the way a branch or a tag can.
 *
 * A CLI built anywhere else — a checkout, a local build — knows no released
 * commit, and names `main`.
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function cliVersion(): string {
	try {
		return require('../package.json').version;
	} catch {
		return require('../../package.json').version;
	}
}

const COMMIT = /^[0-9a-f]{40}$/;

/** Pin a generated reusable workflow to the CLI's released commit. */
export function toolboxWorkflowUses(
	workflow: 'project-ci' | 'project-deploy',
	commit: string | undefined = process.env.GKM_RELEASE_COMMIT,
	version: string = cliVersion(),
): string {
	const path = `geekmidas/toolbox/.github/workflows/${workflow}.yml`;
	return commit && COMMIT.test(commit)
		? `${path}@${commit} # @geekmidas/cli ${version}`
		: `${path}@main # pin to a Toolbox release commit`;
}

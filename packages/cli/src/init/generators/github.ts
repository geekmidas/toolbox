/** Thin callers pinned to the same Toolbox commit as the scaffold's CLI. */

import type { GeneratedFile, TemplateOptions } from '../templates/index.js';
import { toolboxWorkflowUses } from '../workflowRef.js';

function ci(options: TemplateOptions): string {
	const workspace = options.template === 'fullstack';
	return `name: CI

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  toolbox:
    uses: ${toolboxWorkflowUses('project-ci')}
    with:
      workspace: ${workspace}${workspace ? '\n      build-outputs: .gkm/client' : ''}
`;
}

const releaseDrafterWorkflow = `name: Release Drafter

on:
  push:
    branches: [main]
  pull_request:
    types: [opened, reopened, synchronize, edited]

permissions:
  contents: read

jobs:
  draft:
    name: Update release draft
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: release-drafter/release-drafter@v6
        with:
          commitish: main
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
`;

function releaseDrafterConfig(options: TemplateOptions): string {
	const mobile = options.mobileApp
		? `  - title: "📱 Mobile"
    labels: [mobile, ios, android]
    collapse-after: 10
`
		: '';

	return `name-template: "v$RESOLVED_VERSION"
tag-template: "v$RESOLVED_VERSION"

categories:
  - title: "✨ New Features"
    labels: [feature, enhancement]
    collapse-after: 10
  - title: "🐛 Bug Fixes"
    labels: [bug, fix]
    collapse-after: 10
${mobile}  - title: "🏗 Infrastructure"
    labels: [infrastructure, ci]
    collapse-after: 10
  - title: "📦 Dependencies"
    labels: [dependencies]
    collapse-after: 5
  - title: "🔒 Security"
    labels: [security]
  - title: "🧹 Maintenance"
    labels: [chore, refactor]
    collapse-after: 5

change-template: "- $TITLE @$AUTHOR (#$NUMBER)"
change-title-escapes: '\\<*_&'

version-resolver:
  major:
    labels: [breaking-change, major]
  minor:
    labels: [feature, enhancement, minor]
  patch:
    labels: [bug, fix, chore, dependencies, patch]
  default: patch

# Labelled from the conventional-commit prefix of the pull request title.
autolabeler:
  - label: feature
    title: ["/^feat/i"]
  - label: bug
    title: ["/^fix/i"]
  - label: chore
    title: ["/^chore/i", "/^refactor/i"]
  - label: dependencies
    title: ["/^deps/i", "/^chore\\\\(deps\\\\)/i"]
  - label: ci
    title: ["/^ci/i"]
  - label: breaking-change
    title: ["/^\\\\w+(\\\\(.+\\\\))?!:/"]

template: |
  ## What's Changed

  $CHANGES

  **Full Changelog**: https://github.com/$OWNER/$REPOSITORY/compare/$PREVIOUS_TAG...v$RESOLVED_VERSION
`;
}

function deploy(options: TemplateOptions): string {
	return `name: Deploy

# Which stages exist, and which are protected, is read from \`stages\` in
# gkm.config.ts by the project's own gkm through the Toolbox workflow:
#
#   push to main       deploys the unprotected stages
#   release published  the protected stages (publish the drafted release)
#   run workflow       the one stage you name, at the ref you name
on:
  push:
    branches: [main]
  release:
    types: [published]
  workflow_dispatch:
    inputs:
      stage:
        description: A deployed stage from gkm.config.ts
        required: true
        type: string
      ref:
        description: The commit, tag or branch to deploy (defaults to the workflow ref)
        required: false
        type: string

permissions:
  contents: read
  actions: read
  packages: write
  id-token: write

jobs:
  toolbox:
    uses: ${toolboxWorkflowUses('project-deploy')}
    with:
      stage: \${{ inputs.stage }}
      ref: \${{ inputs.ref }}${
				options.region && options.deployTarget === 'sst'
					? `
      aws-region: ${options.region}`
					: ''
			}
    secrets:
      CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}
      DEPLOY_SSH_KEY: \${{ secrets.DEPLOY_SSH_KEY }}
      DOKPLOY_API_TOKEN: \${{ secrets.DOKPLOY_API_TOKEN }}
      EXPO_TOKEN: \${{ secrets.EXPO_TOKEN }}
      GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL: \${{ secrets.GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL }}
      GKM_SECRETS_KEY: \${{ secrets.GKM_SECRETS_KEY }}
      GODADDY_API_TOKEN: \${{ secrets.GODADDY_API_TOKEN }}
      HOSTINGER_API_TOKEN: \${{ secrets.HOSTINGER_API_TOKEN }}
      REGISTRY_PASSWORD: \${{ secrets.REGISTRY_PASSWORD }}
`;
}

export function generateGithubFiles(options: TemplateOptions): GeneratedFile[] {
	const files: GeneratedFile[] = [
		{ path: '.github/workflows/ci.yml', content: ci(options) },
		{
			path: '.github/workflows/release-drafter.yml',
			content: releaseDrafterWorkflow,
		},
		{
			path: '.github/release-drafter.yml',
			content: releaseDrafterConfig(options),
		},
	];

	// Only where a target was picked, and only for a workspace scaffold: the
	// one whose gkm.config.ts says where its stages deploy.
	if (options.monorepo && options.deployTarget !== 'none') {
		files.push({
			path: '.github/workflows/deploy.yml',
			content: deploy(options),
		});
	}

	return files;
}

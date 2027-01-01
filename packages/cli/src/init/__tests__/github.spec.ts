import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { generateGithubFiles } from '../generators/github';
import type { TemplateOptions } from '../templates/index';
import { toolboxWorkflowUses } from '../workflowRef';

const workspace: TemplateOptions = {
	name: 'shop',
	template: 'fullstack',
	monorepo: true,
	apiPath: 'apps/api',
	telescope: true,
	loggerType: 'pino',
	routesStructure: 'centralized-endpoints',
	packageManager: 'pnpm',
	deployTarget: 'sst',
	region: 'af-south-1',
	stages: { local: 'dev', deployed: ['staging', 'prod'], protected: ['prod'] },
	constructs: { database: true, cache: false, mail: false, uploads: false },
};

const files = (options: Partial<TemplateOptions> = {}) =>
	Object.fromEntries(
		generateGithubFiles({ ...workspace, ...options }).map((f) => [
			f.path,
			f.content,
		]),
	);

describe('generateGithubFiles', () => {
	it('writes CI, the release drafter, and a deploy workflow — all valid YAML', () => {
		const written = files();

		expect(Object.keys(written).sort()).toEqual([
			'.github/release-drafter.yml',
			'.github/workflows/ci.yml',
			'.github/workflows/deploy.yml',
			'.github/workflows/release-drafter.yml',
		]);
		for (const content of Object.values(written)) {
			expect(() => parse(content)).not.toThrow();
		}
	});

	it('generates a thin CI caller with generated clients for the fullstack template', () => {
		const { on, jobs } = parse(files()['.github/workflows/ci.yml']!);
		expect(on).toEqual({
			pull_request: { branches: ['main'] },
			push: { branches: ['main'] },
		});
		expect(jobs.toolbox).toEqual({
			uses: expect.stringMatching(
				/geekmidas\/toolbox\/\.github\/workflows\/project-ci.yml@/,
			),
			with: { workspace: true, 'build-outputs': '.gkm/client' },
		});
	});

	it('runs standalone test scripts for a non-fullstack scaffold', () => {
		const ci = files({
			template: 'api',
			monorepo: false,
			deployTarget: 'none',
		});
		expect(parse(ci['.github/workflows/ci.yml']!).jobs.toolbox.with).toEqual({
			workspace: false,
		});
		expect(ci).not.toHaveProperty('.github/workflows/deploy.yml');
	});

	it.each([
		'compose',
		'dokploy',
		'sst',
	] as const)('calls the shared deploy workflow for %s', (deployTarget) => {
		const { on, jobs } = parse(
			files({ deployTarget })['.github/workflows/deploy.yml']!,
		);
		expect(on.release.types).toEqual(['published']);
		expect(Object.keys(jobs)).toEqual(['toolbox']);
		expect(jobs.toolbox).toEqual({
			uses: expect.stringMatching(
				/geekmidas\/toolbox\/\.github\/workflows\/project-deploy.yml@/,
			),
			with: {
				stage: '${{ inputs.stage }}',
				ref: '${{ inputs.ref }}',
				...(deployTarget === 'sst' ? { 'aws-region': 'af-south-1' } : {}),
			},
			secrets: expect.objectContaining({
				DEPLOY_SSH_KEY: '${{ secrets.DEPLOY_SSH_KEY }}',
			}),
		});
	});

	it('pins the workflows to the release commit', () => {
		const sha = 'a'.repeat(40);
		expect(toolboxWorkflowUses('project-ci', sha, '10.1.0')).toBe(
			`geekmidas/toolbox/.github/workflows/project-ci.yml@${sha} # @geekmidas/cli 10.1.0`,
		);
		expect(toolboxWorkflowUses('project-deploy', 'main')).toContain('@main #');
	});
});

function workflow(name: string) {
	return parse(
		readFileSync(
			new URL(`../../../../../.github/workflows/${name}.yml`, import.meta.url),
			'utf8',
		),
	);
}

describe('Toolbox reusable workflows', () => {
	it('gates CI on lint, build, typecheck, tests and combined coverage', () => {
		const { jobs } = workflow('project-ci');
		expect(jobs.passed.needs).toEqual([
			'matrix',
			'lint',
			'build',
			'typecheck',
			'test',
			'coverage',
		]);
		for (const job of ['lint', 'build', 'typecheck', 'test', 'coverage']) {
			expect(jobs[job].steps).toContainEqual(
				expect.objectContaining({
					uses: './.toolbox-ci-actions/actions/project-setup',
				}),
			);
		}
	});

	it('opens a project that has Playwright in Chrome, and runs its e2e tests once', () => {
		const steps: { name?: string; if?: string; run?: string }[] =
			workflow('project-ci').jobs.test.steps;
		const at = (name: string) => steps.findIndex((step) => step.name === name);

		expect(at('Install Chrome')).toBeGreaterThan(-1);
		expect(at('Install Chrome')).toBeLessThan(at('Run tests'));
		expect(at('Run tests')).toBeLessThan(at('Run e2e tests'));
		expect(steps[at('Run e2e tests')]).toMatchObject({
			if: expect.stringContaining('matrix.shard == 1'),
			run: 'project-run gkm test --e2e',
		});
	});

	it('builds and deploys the commit that supplied its stage plan', () => {
		const { jobs } = workflow('project-deploy');
		expect(jobs.stages.steps[0].with.ref).toBe(
			'${{ inputs.ref || github.sha }}',
		);
		for (const name of ['build', 'deploy', 'deploy-target']) {
			const checkout = jobs[name].steps.find(
				(step: { uses?: string }) => step.uses === 'actions/checkout@v4',
			);
			expect(checkout.with.ref).toBe('${{ needs.stages.outputs.commit }}');
			expect(jobs[name].environment).toBe('${{ matrix.stage }}');
		}
	});

	it('declares every secret the reusable deploy jobs use and the caller forwards', () => {
		const deploy = workflow('project-deploy');
		const used = [
			...JSON.stringify(deploy.jobs).matchAll(/secrets\.([A-Z_]+)/g),
		]
			.map(([, name]) => name)
			.filter((name) => name !== 'GITHUB_TOKEN');
		const declared = Object.keys(deploy.on.workflow_call.secrets).sort();
		const caller = parse(files()['.github/workflows/deploy.yml']!).jobs.toolbox;
		expect(declared).toEqual([...new Set(used)].sort());
		expect(Object.keys(caller.secrets).sort()).toEqual(declared);
		for (const name of declared) {
			expect(caller.secrets[name]).toBe('${{ secrets.' + name + ' }}');
		}
	});

	it('builds before publishing digests and checks unprotected stages', () => {
		const { jobs } = workflow('project-deploy');
		const steps = jobs.build.steps;
		const build = steps.find(
			(step: { name?: string }) => step.name === 'Build, check and push',
		);
		expect(build.run).toContain('check+=(--check)');
		expect(build.run).toContain('check+=(--skip-image-scan)');
		expect(build.run).toContain(
			'--push --tag "$SHA" --digests-file digests.json',
		);
		expect(steps.at(-1).with.name).toBe('digests-${{ matrix.stage }}');
		expect(jobs.deploy.needs).toEqual(['stages', 'build']);
	});
});

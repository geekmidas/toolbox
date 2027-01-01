import { describe, expect, it } from 'vitest';
import { stageClouds, stageGoogleGrants } from '../clouds';

const workspace = (extra: Record<string, unknown> = {}) =>
	({
		name: 'shop',
		stages: { local: 'development', deployed: ['prod'] },
		deploy: {},
		...extra,
	}) as never;

const names = async (
	of: ReturnType<typeof workspace>,
	stage: string,
	manifest: Record<string, unknown> = {},
) => (await stageClouds(of, manifest as never, stage)).map(({ name }) => name);

describe('the clouds a stage needs credentials for', () => {
	it('is none for a stage that keeps nothing in a cloud', async () => {
		expect(await names(workspace(), 'prod')).toEqual([]);
	});

	it.for([
		['a bucket on s3', { objects: { prod: { provider: 's3' } } }, ['aws']],
		[
			'its mobile apps are set up on Google Play',
			{
				mobile: { prod: { provider: 'google-play', developer: '5551234567' } },
			},
			['google'],
		],
		[
			"the stage's maps are made there",
			{ maps: { prod: { provider: 'google' } } },
			['google'],
		],
	] as const)("is a kind's default: %s", async ([, deploy, expected]) => {
		expect(await names(workspace({ deploy }), 'prod')).toEqual(expected);
	});

	it('is what each construct names, whatever its options', async () => {
		expect(
			await names(workspace(), 'prod', {
				Mail: {
					id: 'Mail',
					kind: 'email',
					provider: { provider: 'ses', options: { region: '<REGION>' } },
				},
				Alerts: { id: 'Alerts', kind: 'email', provider: 'external' },
				Maps: { id: 'Maps', kind: 'maps', provider: { provider: 'google' } },
			}),
		).toEqual(['aws', 'google']);
	});

	it.for([
		[
			'secrets',
			{ secrets: { store: { provider: 'ssm', region: 'eu-west-1' } } },
		],
		['state in SSM', { state: { provider: 'ssm', region: 'eu-west-1' } }],
		['state in S3', { state: { provider: 's3', region: 'eu-west-1' } }],
	] as const)('is AWS when it keeps its %s there', async ([, extra]) => {
		expect(await names(workspace(extra), 'prod')).toEqual(['aws']);
	});

	it('is none on the local stage, whatever the deployed ones use', async () => {
		expect(
			await names(
				workspace({
					deploy: { objects: { development: { provider: 's3' } } },
					secrets: { store: { provider: 'ssm', region: 'eu-west-1' } },
				}),
				'development',
			),
		).toEqual([]);
	});
});

describe("the roles a stage's CI identity holds in Google", () => {
	it("is what each of the stage's Google providers needs, and no more", async () => {
		expect(
			await stageGoogleGrants(
				workspace({
					deploy: {
						maps: { prod: { provider: 'google', project: 'shop-maps' } },
						mobile: {
							prod: { provider: 'google-play', developer: '5551234567' },
						},
					},
				}),
				{},
				'prod',
			),
		).toEqual([
			{ project: 'shop-play', role: 'roles/serviceusage.serviceUsageConsumer' },
			{
				project: 'shop-play',
				role: 'roles/iam.serviceAccountViewer',
				serviceAccount: 'shop-play@shop-play.iam.gserviceaccount.com',
			},
			{ project: 'shop-maps', role: 'roles/serviceusage.serviceUsageAdmin' },
			{ project: 'shop-maps', role: 'roles/serviceusage.apiKeysAdmin' },
			{ project: 'shop-maps', role: 'roles/browser' },
		]);
	});

	it('works in the project --project names', async () => {
		const projects = (
			await stageGoogleGrants(
				workspace({ deploy: { maps: { prod: { provider: 'google' } } } }),
				{},
				'prod',
				'acme-maps',
			)
		).map((grant) => grant.project);

		expect(new Set(projects)).toEqual(new Set(['acme-maps']));
	});

	it('is none for a stage that keeps nothing in Google', async () => {
		expect(
			await stageGoogleGrants(
				workspace({ deploy: { objects: { prod: { provider: 's3' } } } }),
				{},
				'prod',
			),
		).toEqual([]);
	});
});

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
	ImageScanReportInvalid,
	ImageScanReportsMissing,
	reportImageVulnerabilities,
} from '../report-image-vulnerabilities.mjs';

const context = {
	repo: { owner: 'geekmidas', repo: 'toolbox' },
	serverUrl: 'https://github.com',
	runId: 123,
};

const advisory = {
	VulnerabilityID: 'CVE-2026-1234',
	Severity: 'HIGH',
	PkgName: 'openssl',
	InstalledVersion: '3.6.0',
	FixedVersion: '3.6.1',
};

function fakeGitHub() {
	const items = [];
	const created = [];
	const updated = [];
	const listForRepo = () => {};
	return {
		items,
		created,
		updated,
		github: {
			paginate(list, filter) {
				assert.equal(list, listForRepo);
				assert.equal(filter.state, 'all');
				return [...items];
			},
			rest: {
				issues: {
					listForRepo,
					async create({ title, body }) {
						const issue = {
							number: items.length + 1,
							title,
							body,
							state: 'open',
							user: { login: 'github-actions[bot]' },
						};
						created.push(issue);
						items.push(issue);
					},
					async update({ owner, repo, issue_number, ...patch }) {
						assert.deepEqual({ owner, repo }, context.repo);
						updated.push({ issue_number, ...patch });
						Object.assign(
							items.find((item) => item.number === issue_number),
							patch,
						);
					},
				},
			},
		},
	};
}

async function reportDir(t) {
	const dir = await mkdtemp(join(tmpdir(), 'gkm-nightly-report-test-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	return dir;
}

function writeReport(dir, imageRef, ...vulnerabilities) {
	return writeFile(
		join(dir, `${imageRef.split(':')[0]}.json`),
		JSON.stringify({
			imageRef,
			report: {
				SchemaVersion: 2,
				ArtifactType: 'container_image',
				Results: [{ Vulnerabilities: vulnerabilities }],
			},
		}),
	);
}

test('tracks a high or critical advisory once per image across scans', async (t) => {
	const dir = await reportDir(t);
	const { github, created, updated } = fakeGitHub();
	await writeReport(
		dir,
		'api:latest',
		advisory,
		{ ...advisory, Severity: 'CRITICAL', PkgName: 'libssl' },
		{ ...advisory, VulnerabilityID: 'CVE-2026-4321', Severity: 'MEDIUM' },
	);
	await writeReport(dir, 'web:latest', advisory);

	assert.equal(await reportImageVulnerabilities(github, context, dir), 2);
	assert.equal(created.length, 2);
	const api = created.find(({ title }) => title.includes('api:latest'));
	assert.match(api.body, /CRITICAL/);
	assert.match(api.body, /libssl 3\.6\.0 \(fixed in 3\.6\.1\)/);
	assert.match(api.body, /openssl 3\.6\.0 \(fixed in 3\.6\.1\)/);
	assert.match(api.body, /actions\/runs\/123/);
	assert.notEqual(
		created[0].body.split('\n')[0],
		created[1].body.split('\n')[0],
	);

	assert.equal(await reportImageVulnerabilities(github, context, dir), 2);
	assert.equal(created.length, 2);
	assert.deepEqual(updated, []);
});

test('closes cleared findings and reopens their existing issue if they return', async (t) => {
	const dir = await reportDir(t);
	const { github, items, created, updated } = fakeGitHub();
	await writeReport(dir, 'api:latest', advisory);
	await writeReport(dir, 'web:latest', advisory);
	assert.equal(await reportImageVulnerabilities(github, context, dir), 2);
	items.push({
		number: 3,
		body: created[0].body,
		state: 'open',
		user: { login: 'contributor' },
	});

	await writeReport(dir, 'api:latest');
	await writeReport(dir, 'web:latest');
	assert.equal(await reportImageVulnerabilities(github, context, dir), 0);
	assert.deepEqual(updated, [
		{ issue_number: 1, state: 'closed', state_reason: 'completed' },
		{ issue_number: 2, state: 'closed', state_reason: 'completed' },
	]);

	await writeReport(dir, 'api:latest', advisory);
	assert.equal(await reportImageVulnerabilities(github, context, dir), 1);
	assert.equal(created.length, 2);
	assert.equal(updated[2].issue_number, 1);
	assert.equal(updated[2].state, 'open');
	assert.equal(items[2].state, 'open');
});

test('does not mutate issues with missing or invalid reports', async (t) => {
	const dir = await reportDir(t);
	const github = {
		paginate() {
			assert.fail('Reports must be validated before reading GitHub issues.');
		},
		rest: { issues: { listForRepo() {} } },
	};

	await assert.rejects(
		reportImageVulnerabilities(github, context, dir),
		ImageScanReportsMissing,
	);
	await writeReport(dir, 'api:latest');
	await writeFile(
		join(dir, 'invalid.json'),
		'{"imageRef":"web:latest","report":{}}',
	);
	await assert.rejects(
		reportImageVulnerabilities(github, context, dir),
		ImageScanReportInvalid,
	);
});

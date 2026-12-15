import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const MARKER = /^<!-- gkm-nightly-image-advisory: ([a-f0-9]{64}) -->$/m;
const SEVERITY = { HIGH: 1, CRITICAL: 2 };

export class ImageScanReportsMissing extends Error {
	constructor(directory) {
		super(`No image scan reports to reconcile in '${directory}'.`);
		this.name = 'ImageScanReportsMissing';
		this.directory = directory;
	}
}

export class ImageScanReportInvalid extends Error {
	constructor(file) {
		super(`Unexpected image scan report in '${file}'.`);
		this.name = 'ImageScanReportInvalid';
		this.file = file;
	}
}

async function readFindings(dir) {
	const files = (await readdir(dir))
		.filter((file) => file.endsWith('.json'))
		.sort();
	if (!files.length) throw new ImageScanReportsMissing(dir);

	const images = new Set();
	const findings = new Map();
	for (const file of files) {
		const { imageRef, report } = JSON.parse(
			await readFile(join(dir, file), 'utf8'),
		);
		if (
			typeof imageRef !== 'string' ||
			!imageRef ||
			images.has(imageRef) ||
			report?.SchemaVersion !== 2 ||
			report.ArtifactType !== 'container_image' ||
			!Array.isArray(report.Results)
		) {
			throw new ImageScanReportInvalid(file);
		}
		images.add(imageRef);

		for (const result of report.Results) {
			const vulnerabilities = result.Vulnerabilities ?? [];
			if (!Array.isArray(vulnerabilities))
				throw new ImageScanReportInvalid(file);
			for (const vulnerability of vulnerabilities) {
				const { VulnerabilityID: id, Severity: severity } = vulnerability;
				if (!id || !severity) throw new ImageScanReportInvalid(file);
				if (!Object.hasOwn(SEVERITY, severity)) continue;
				const key = createHash('sha256')
					.update(JSON.stringify([imageRef, id]))
					.digest('hex');
				const finding = findings.get(key) ?? {
					key,
					imageRef,
					id,
					severity,
					packages: new Set(),
				};
				if (SEVERITY[severity] > SEVERITY[finding.severity]) {
					finding.severity = severity;
				}
				const { PkgName, InstalledVersion, FixedVersion } = vulnerability;
				const fix = FixedVersion ? ` (fixed in ${FixedVersion})` : '';
				finding.packages.add(`${PkgName} ${InstalledVersion}${fix}`);
				findings.set(key, finding);
			}
		}
	}
	return findings;
}

function issueBody(finding, runUrl) {
	return [
		`<!-- gkm-nightly-image-advisory: ${finding.key} -->`,
		'',
		`The nightly image scan found ${finding.severity} advisory ${finding.id} in \`${finding.imageRef}\`.`,
		'',
		...[...finding.packages].sort().map((pkg) => `- \`${pkg}\``),
		'',
		`[Scan run and report artifact](${runUrl})`,
	].join('\n');
}

/** Reconcile a complete nightly scan before failing the run for active findings. */
export async function reportImageVulnerabilities(
	github,
	{ repo, serverUrl, runId },
	dir,
) {
	// Validate the complete artifact before reading or changing any issue.
	const findings = await readFindings(dir);
	const issues = await github.paginate(github.rest.issues.listForRepo, {
		...repo,
		state: 'all',
		per_page: 100,
	});
	const tracked = new Map();
	for (const issue of issues) {
		if (issue.pull_request || issue.user?.login !== 'github-actions[bot]')
			continue;
		const key = MARKER.exec(issue.body ?? '')?.[1];
		if (key && (!tracked.has(key) || issue.state === 'open'))
			tracked.set(key, issue);
	}

	const runUrl = `${serverUrl}/${repo.owner}/${repo.repo}/actions/runs/${runId}`;
	for (const [key, finding] of findings) {
		const issue = tracked.get(key);
		const body = issueBody(finding, runUrl);
		if (!issue) {
			await github.rest.issues.create({
				...repo,
				title: `${finding.id} in generated image ${finding.imageRef}`,
				body,
			});
		} else if (issue.state === 'closed') {
			await github.rest.issues.update({
				...repo,
				issue_number: issue.number,
				state: 'open',
				body,
			});
		}
	}
	for (const [key, issue] of tracked) {
		if (!findings.has(key) && issue.state === 'open') {
			await github.rest.issues.update({
				...repo,
				issue_number: issue.number,
				state: 'closed',
				state_reason: 'completed',
			});
		}
	}
	return findings.size;
}

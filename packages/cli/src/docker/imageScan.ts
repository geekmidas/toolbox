import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GkmError } from '../errors';
import { output } from '../output';
import { CommandFailed, type RunOptions, run } from '../run';
import { validateImageRef } from './imageRef';

import { TRIVY_VERSION, trivyCommand } from './trivy';

export { TRIVY_VERSION } from './trivy';

const FINDINGS_EXIT_CODE = 42;

export const IMAGE_SCAN_SEVERITIES = [
	'low',
	'medium',
	'high',
	'critical',
] as const;
type ImageScanSeverity = (typeof IMAGE_SCAN_SEVERITIES)[number];

export interface ImageScanOptions {
	readonly skipImageScan?: boolean;
	readonly skipScanError?: boolean;
	readonly notifyImageScan?: boolean;
	readonly imageScanSeverity?: ImageScanSeverity;
}

export function imageScanOptions(options: ImageScanOptions): ImageScanOptions {
	const { skipImageScan, skipScanError, notifyImageScan, imageScanSeverity } =
		options;
	return {
		...(skipImageScan ? { skipImageScan } : {}),
		...(skipScanError ? { skipScanError } : {}),
		...(notifyImageScan ? { notifyImageScan } : {}),
		...(imageScanSeverity ? { imageScanSeverity } : {}),
	};
}

async function notifySlack(
	message: string,
	signal?: AbortSignal,
): Promise<void> {
	const webhook = process.env.GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL;
	if (!webhook) return;

	try {
		const url = new URL(webhook);
		if (
			!['https://hooks.slack.com', 'https://hooks.slack-gov.com'].includes(
				url.origin,
			) ||
			!url.pathname.startsWith('/services/')
		) {
			output.warn(
				'GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL must be a Slack incoming webhook URL.',
			);
			return;
		}

		const timeout = AbortSignal.timeout(5_000);
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ text: message, mrkdwn: false }),
			redirect: 'error',
			signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
		});
		await response.body?.cancel();
		if (!response.ok) {
			output.warn(
				`Slack image scan notification failed (HTTP ${response.status}).`,
			);
		}
	} catch {
		// Fetch errors can include the secret webhook URL.
		output.warn('Could not send the Slack image scan notification.');
	}
}

export class ImageVulnerabilitiesFound extends GkmError {
	constructor(
		readonly imageRef: string,
		readonly minimumSeverity: ImageScanSeverity,
		cause: unknown,
	) {
		super(
			`Docker image '${imageRef}' contains vulnerabilities at or above ${minimumSeverity.toUpperCase()} severity. See the Trivy report for affected packages and available fixes.`,
			{ cause },
		);
		this.name = 'ImageVulnerabilitiesFound';
	}
}

export class ImagesContainVulnerabilities extends GkmError {
	constructor(readonly findings: readonly ImageVulnerabilitiesFound[]) {
		super(
			`Vulnerabilities found in ${findings.map(({ imageRef }) => imageRef).join(', ')}. See the Trivy reports for affected packages and available fixes.`,
		);
		this.name = 'ImagesContainVulnerabilities';
	}
}

export class ImageScanFailed extends GkmError {
	constructor(
		readonly imageRef: string,
		cause: unknown,
	) {
		super(
			`Could not scan Docker image '${imageRef}'. Check Docker access and network connectivity to GitHub and the Trivy vulnerability database. ${cause instanceof Error ? cause.message : String(cause)}`,
			{ cause },
		);
		this.name = 'ImageScanFailed';
	}
}

/** Scan the final image from the same Docker engine that built it. */
export async function scanImage(
	imageRef: string,
	options: RunOptions,
	{
		skipImageScan,
		skipScanError,
		notifyImageScan,
		imageScanSeverity = 'high',
	}: ImageScanOptions,
): Promise<void> {
	validateImageRef(imageRef);
	if (skipImageScan) {
		output.warn(
			`Skipping scan for Docker image '${imageRef}' (--skip-image-scan).`,
		);
		return;
	}

	const { cwd, signal, env, stdio } = options;
	const severities = IMAGE_SCAN_SEVERITIES.slice(
		IMAGE_SCAN_SEVERITIES.indexOf(imageScanSeverity),
	)
		.join(',')
		.toUpperCase();
	output.log(
		`Scanning Docker image '${imageRef}' with Trivy ${TRIVY_VERSION}.`,
	);
	let dir: string | undefined;
	try {
		dir = await mkdtemp(join(tmpdir(), 'gkm-image-scan-'));
		// Use Trivy's defaults independently of the project's config, ignore
		// files, or inherited scanner settings that could hide findings.
		const scannerOptions = {
			cwd: dir,
			signal,
			env: Object.fromEntries(
				Object.entries(process.env).filter(
					([key]) => !key.startsWith('TRIVY_'),
				),
			),
		};
		const trivy = await trivyCommand(scannerOptions);

		// Export through Docker so named contexts and SSH engines use the same
		// image store as the builder, without falling back to a registry tag.
		const archive = join(dir, 'image.tar');
		await run('docker', ['image', 'save', `--output=${archive}`, imageRef], {
			cwd,
			env,
			signal,
			stdio,
		});
		// Nightly CI records the same scan as JSON for issue reporting.
		const reportDir = process.env.GKM_IMAGE_SCAN_REPORT_DIR;
		const reportPath = reportDir ? join(dir, 'trivy.json') : undefined;
		const findings = await run(
			trivy,
			[
				'image',
				...(process.env.GKM_TRIVY_CACHE_DIR
					? [`--cache-dir=${process.env.GKM_TRIVY_CACHE_DIR}`]
					: []),
				`--input=${archive}`,
				'--scanners=vuln',
				'--pkg-types=os,library',
				`--severity=${severities}`,
				'--ignore-unfixed=false',
				...(reportPath
					? ['--format=json', `--output=${reportPath}`]
					: ['--format=table']),
				`--exit-code=${FINDINGS_EXIT_CODE}`,
			],
			// Keep the vulnerability report visible, including for JSON deploys.
			{ ...scannerOptions, stdio: ['ignore', 2, 2] },
		).catch((error: unknown) => {
			if (
				error instanceof CommandFailed &&
				error.exitCode === FINDINGS_EXIT_CODE
			) {
				return new ImageVulnerabilitiesFound(
					imageRef,
					imageScanSeverity,
					error,
				);
			}
			throw error;
		});

		if (reportDir && reportPath) {
			const report = JSON.parse(await readFile(reportPath, 'utf8'));
			const filename = createHash('sha256').update(imageRef).digest('hex');
			await mkdir(reportDir, { recursive: true });
			await writeFile(
				join(reportDir, `${filename}.json`),
				JSON.stringify({ imageRef, report }),
			);
		}
		if (findings) throw findings;
	} catch (error) {
		if (signal?.aborted) throw error;
		if (error instanceof ImageVulnerabilitiesFound) {
			if (!notifyImageScan) throw error;
			const message = `${error.message} Continuing (--notify-image-scan).`;
			output.warn(message);
			await notifySlack(message, signal);
			signal?.throwIfAborted();
			return;
		}
		const failure = new ImageScanFailed(imageRef, error);
		if (!skipScanError) throw failure;
		output.warn(`${failure.message} Continuing (--skip-scan-error).`);
	} finally {
		if (dir) await rm(dir, { recursive: true, force: true });
	}
}

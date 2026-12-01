import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GkmError } from '../errors';
import { output } from '../output';
import { CommandFailed, type RunOptions, run, runOutput } from '../run';
import { validateImageRef } from './imageRef';

export const TRIVY_VERSION = '0.76.2';
const FINDINGS_EXIT_CODE = 42;

export class ImageVulnerabilitiesFound extends GkmError {
	constructor(
		readonly imageRef: string,
		cause: unknown,
	) {
		super(
			`Docker image '${imageRef}' contains high or critical vulnerabilities. See the Trivy report for affected packages and available fixes.`,
			{ cause },
		);
		this.name = 'ImageVulnerabilitiesFound';
	}
}

export class ImagesContainVulnerabilities extends GkmError {
	constructor(readonly findings: readonly ImageVulnerabilitiesFound[]) {
		super(
			`High or critical vulnerabilities found in ${findings.map(({ imageRef }) => imageRef).join(', ')}. See the Trivy reports for affected packages and available fixes.`,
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
			`Could not scan Docker image '${imageRef}'. Install Trivy ${TRIVY_VERSION} on PATH and check Docker access and Trivy vulnerability database connectivity. ${cause instanceof Error ? cause.message : String(cause)}`,
			{ cause },
		);
		this.name = 'ImageScanFailed';
	}
}

/** Scan the final image from the same Docker engine that built it. */
export async function scanImage(
	imageRef: string,
	options: RunOptions,
	skip?: boolean,
): Promise<void> {
	validateImageRef(imageRef);
	if (skip) {
		output.warn(
			`Skipping scan for Docker image '${imageRef}' (--skip-image-scan).`,
		);
		return;
	}

	const { cwd, signal, env, stdio } = options;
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
		const version = await runOutput('trivy', ['--version'], scannerOptions);
		const installed = /^Version: (.+)$/m.exec(version)?.[1]?.trim();
		if (installed !== TRIVY_VERSION) {
			throw new TrivyVersionMismatch(installed);
		}

		// Export through Docker so named contexts and SSH engines use the same
		// image store as the builder, without falling back to a registry tag.
		const archive = join(dir, 'image.tar');
		await run('docker', ['image', 'save', `--output=${archive}`, imageRef], {
			cwd,
			env,
			signal,
			stdio,
		});
		await run(
			'trivy',
			[
				'image',
				`--input=${archive}`,
				'--scanners=vuln',
				'--pkg-types=os,library',
				'--severity=HIGH,CRITICAL',
				'--ignore-unfixed=false',
				'--format=table',
				`--exit-code=${FINDINGS_EXIT_CODE}`,
			],
			// Keep the vulnerability report visible, including for JSON deploys.
			{ ...scannerOptions, stdio: ['ignore', 2, 2] },
		).catch((error: unknown) => {
			if (
				error instanceof CommandFailed &&
				error.exitCode === FINDINGS_EXIT_CODE
			) {
				throw new ImageVulnerabilitiesFound(imageRef, error);
			}
			throw error;
		});
	} catch (error) {
		if (signal?.aborted || error instanceof ImageVulnerabilitiesFound)
			throw error;
		throw new ImageScanFailed(imageRef, error);
	} finally {
		if (dir) await rm(dir, { recursive: true, force: true });
	}
}

export class TrivyVersionMismatch extends Error {
	constructor(readonly installed: string | undefined) {
		super(
			`Expected Trivy ${TRIVY_VERSION}, found ${installed ?? 'an unknown version'}.`,
		);
		this.name = 'TrivyVersionMismatch';
	}
}

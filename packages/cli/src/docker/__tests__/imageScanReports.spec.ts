import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandFailed, run, runOutput } from '../../run';
import { ImageScanFailed, scanImage, TRIVY_VERSION } from '../imageScan';

vi.mock('../../run', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../run')>()),
	run: vi.fn(),
	runOutput: vi.fn(),
}));

const imageRef = 'registry.example.com/shop/api:latest';
const report = {
	SchemaVersion: 2,
	ArtifactType: 'container_image',
	Results: [{ Target: 'temp/image.tar' }],
};

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetAllMocks();
});

describe('nightly image scan reports', () => {
	it.each([
		0, 42, 1,
	])('keeps only complete Trivy JSON reports (exit %i)', async (exitCode) => {
		const dir = await mkdtemp(join(tmpdir(), 'gkm-image-scan-report-test-'));
		vi.stubEnv('GKM_IMAGE_SCAN_REPORT_DIR', dir);
		vi.stubEnv('GKM_IMAGE_SCAN_SLACK_WEBHOOK_URL', undefined);
		vi.mocked(runOutput).mockResolvedValue(`Version: ${TRIVY_VERSION}\n`);
		vi.mocked(run).mockImplementation(async (command, args) => {
			if (command !== 'trivy') return;
			expect(args).toContain('--format=json');
			const path = args.find((arg) => arg.startsWith('--output='))!;
			await writeFile(path.slice('--output='.length), JSON.stringify(report));
			if (exitCode) throw new CommandFailed(command, args, exitCode, null);
		});

		try {
			const scan = scanImage(imageRef, {}, { notifyImageScan: true });
			if (exitCode === 1) {
				await expect(scan).rejects.toBeInstanceOf(ImageScanFailed);
				expect(await readdir(dir)).toEqual([]);
			} else {
				await scan;
				const files = await readdir(dir);
				expect(files).toHaveLength(1);
				expect(files[0]).toMatch(/^[a-f0-9]{64}\.json$/);
				expect(
					JSON.parse(await readFile(join(dir, files[0]!), 'utf8')),
				).toEqual({
					imageRef,
					report,
				});
			}
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});

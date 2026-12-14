import { randomUUID } from 'node:crypto';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { run } from '../../run';
import { buildImage } from '../buildImage';
import { securityUpdates } from '../securityUpdates';

it.runIf(process.env.GKM_E2E === '1' || process.env.GKM_TEST_IN_CI === 'true')(
	'runs the package upgrade on both builds while reusing the earlier layer',
	{ timeout: 120_000 },
	async () => {
		const context = await mkdtemp(join(tmpdir(), 'gkm-build-cache-'));
		const dockerfile = join(context, 'Dockerfile');
		const id = randomUUID();
		const imageRef = `gkm-build-cache:${id}`;

		vi.stubEnv('GKM_DOCKER_CACHE', 'builder');
		try {
			await writeFile(
				dockerfile,
				`FROM alpine:3.23
RUN echo before-security-update-${id}
${securityUpdates('true')}
`,
			);
			for (const [index, precedingResult] of ['DONE', 'CACHED'].entries()) {
				const logPath = join(context, `build-${index}.log`);
				const log = await open(logPath, 'w');
				try {
					await buildImage(
						{ context, dockerfile, imageRef },
						{
							env: { ...process.env, BUILDKIT_PROGRESS: 'plain' },
							stdio: ['ignore', log.fd, log.fd],
							skipImageScan: true,
						},
					);
				} finally {
					await log.close();
				}

				const progress = await readFile(logPath, 'utf8');
				const early = progress.match(
					/^(#\d+) \[.*\] RUN echo before-security-update-[a-f0-9-]+$/m,
				)?.[1];
				expect(early, progress).toBeDefined();
				expect(progress, progress).toMatch(
					new RegExp(`^${early} ${precedingResult}\\b`, 'm'),
				);
				const upgrade = progress.match(
					/^(#\d+) \[.*\] RUN apk upgrade --no-cache && true$/m,
				)?.[1];
				expect(upgrade, progress).toBeDefined();
				expect(progress, progress).toMatch(
					new RegExp(`^${upgrade} DONE\\b`, 'm'),
				);
			}
		} finally {
			vi.unstubAllEnvs();
			await run('docker', ['image', 'rm', imageRef], { stdio: 'ignore' }).catch(
				() => {},
			);
			await rm(context, { recursive: true, force: true });
		}
	},
);

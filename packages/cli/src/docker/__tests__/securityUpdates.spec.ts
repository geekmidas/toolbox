import { describe, expect, it } from 'vitest';
import { WALG_VERSION } from '../../backups/schedule';
import * as backups from '../../backups/service';
import { SECURITY_UPDATES_ARG } from '../securityUpdates';
import * as apps from '../templates';

const appOptions = {
	baseImage: apps.DEFAULT_BASE_IMAGE,
	port: 3000,
	appPath: 'apps/example',
	turboPackage: 'example',
	packageManager: 'pnpm',
	entry: 'src/main.ts',
	worker: 'Jobs',
	fileServer: 'Files',
	bundle: 'worker-jobs.mjs',
} as const;

describe('generated Dockerfile security updates', () => {
	const dockerfiles = [
		...Object.entries(apps)
			.filter(([name]) => /^generate.*Dockerfile$/.test(name))
			.map(([name, generate]) => [name, generate(appOptions)] as const),
		[
			'backupsDockerfile',
			backups.backupsDockerfile('postgres:18-alpine'),
		] as const,
		[
			'backupsDockerfile with PITR',
			backups.backupsDockerfile('postgres:18-alpine', WALG_VERSION),
		] as const,
		[
			'pitrPostgresDockerfile',
			backups.pitrPostgresDockerfile('postgres:18-alpine', WALG_VERSION),
		] as const,
	];

	it.each(
		dockerfiles,
	)('%s declares the cache key immediately before every upgrade', (_, dockerfile) => {
		const lines = dockerfile.replace(/\\\r?\n/g, ' ').split(/\r?\n/);
		for (const [index, line] of lines.entries()) {
			if (!/^RUN\b.*\b(?:apk|apt-get)\s+[^;&|]*\bupgrade\b/.test(line))
				continue;
			expect(lines[index - 1]).toBe(`ARG ${SECURITY_UPDATES_ARG}`);
		}
	});
});

import { createHash } from 'node:crypto';
import {
	access,
	mkdir,
	mkdtemp,
	rename,
	rm,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { gkmHome } from '../home';
import { output } from '../output';
import { type RunOptions, run, runOutput } from '../run';

export const TRIVY_VERSION = '0.76.2';

// Release asset digests from https://github.com/aquasecurity/trivy/releases/tag/v0.76.2.
const releases = {
	'linux-x64': [
		'Linux-64bit',
		'bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf',
	],
	'linux-arm64': [
		'Linux-ARM64',
		'ab9d51f86e6a5fb936f605faff6b593ac51bc378fff4d3e8b9d58358b9c367c3',
	],
	'darwin-x64': [
		'macOS-64bit',
		'e08bb9ea449ecf66c6bfb03cbb8697c503ff33d35fc585c9747e3eaeb7ed4c7b',
	],
	'darwin-arm64': [
		'macOS-ARM64',
		'ae7ea358326960406b703c77b2ac490190797d80b306b5b50c2a27221da0a5b8',
	],
} as const;

export async function trivyCommand(options: RunOptions): Promise<string> {
	const version = await runOutput('trivy', ['--version'], options).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code !== 'ENOENT') throw error;
			return '';
		},
	);
	const installed = /^Version: (.+)$/m.exec(version)?.[1]?.trim();
	if (installed === TRIVY_VERSION) return 'trivy';

	const platform = `${process.platform}-${process.arch}`;
	const release = releases[platform as keyof typeof releases];
	if (!release) {
		throw new Error(
			`Automatic Trivy installation is unavailable on ${platform}. Put Trivy ${TRIVY_VERSION} on PATH.`,
		);
	}

	const [asset, checksum] = release;
	const installRoot =
		process.env.GKM_TRIVY_INSTALL_DIR ?? join(gkmHome(), 'tools', 'trivy');
	const directory = join(installRoot, TRIVY_VERSION, asset);
	const binary = join(directory, 'trivy');
	const exists = await access(binary).then(
		() => true,
		(error: NodeJS.ErrnoException) => {
			if (error.code !== 'ENOENT') throw error;
			return false;
		},
	);
	if (exists) return binary;

	output.log(`Downloading Trivy ${TRIVY_VERSION} for ${platform}.`);
	const filename = `trivy_${TRIVY_VERSION}_${asset}.tar.gz`;
	const url = `https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/${filename}`;
	const timeout = AbortSignal.timeout(120_000);
	const signal = options.signal
		? AbortSignal.any([options.signal, timeout])
		: timeout;
	const response = await fetch(url, { signal });
	if (!response.ok)
		throw new Error(`Trivy download returned HTTP ${response.status}.`);
	const archive = Buffer.from(await response.arrayBuffer());
	if (createHash('sha256').update(archive).digest('hex') !== checksum) {
		throw new Error(`Checksum mismatch for ${filename}.`);
	}

	await mkdir(directory, { recursive: true, mode: 0o700 });
	const staging = await mkdtemp(join(directory, 'install-'));
	try {
		await writeFile(join(staging, filename), archive);
		await run('tar', ['-xzf', filename, 'trivy'], { cwd: staging, signal });
		// Publish the binary atomically so concurrent scans see a complete install.
		await rename(join(staging, 'trivy'), binary);
	} finally {
		await rm(staging, { recursive: true, force: true });
	}
	return binary;
}

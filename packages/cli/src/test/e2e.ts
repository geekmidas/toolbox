/**
 * `gkm test --e2e`: the `.e2e.ts` files, against every app running.
 *
 * The apps are started by `gkm dev` — nothing here knows how one runs — on a
 * stage of the CLI's own, so its databases, buckets and topics are its own and
 * a developer's are not touched. Playwright's runner opens the sites in Chrome
 * through the same edge a browser uses, and the databases are dropped when it
 * ends, however it does.
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { request } from 'node:https';
import { dirname, join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import fg from 'fast-glob';
import { loadWorkspaceConfig } from '../config';
import { prepareEntryCredentials } from '../credentials';
import { GkmError } from '../errors';
import type { WorkspaceReconciled } from '../reconcile/workspace.js';
import { E2E_STAGE, RUN_STAGE_ENV } from '../workspace/stages';
import type { NormalizedWorkspace } from '../workspace/types.js';
import {
	prepareStage,
	type TestOptions,
	teardown,
	testDatabases,
	writeProjectHarness,
} from './index';
import { readyFile, type TestReady } from './ready';
import { startChrome } from './siteServer';
import { packageFrom, SiteTestsNeedPackages, servedSites } from './sites';

/** What an e2e test's file ends in, wherever it is. */
export const E2E_FILES = '**/*.e2e.ts';

/** Read by `@geekmidas/constructs/testing`; written out for the same reason as `TEST_MANIFEST_ENV`. */
export const E2E_RUN_ENV = 'GKM_E2E';

/** What the run leaves for whoever reads why it failed, from the root. */
const E2E_DIR = '.gkm/e2e';

/** How long every app has to answer, counted from the first being started. */
const START_TIMEOUT = 180_000;
/** How long the apps have to stop by themselves. */
const STOP_TIMEOUT = 15_000;
/** How much of the apps' output a failure quotes. */
const OUTPUT_LINES = 40;

export async function e2eCommand(
	options: TestOptions & { cwd: string; stage: string },
): Promise<void> {
	const { stage } = options;
	const { workspace } = await loadWorkspaceConfig(options.cwd);
	// From wherever it was run: they belong to the product, not to one app.
	const { root } = workspace;

	const files = await fg(E2E_FILES, {
		cwd: root,
		ignore: ['**/node_modules/**', '**/.*/**', '**/dist/**'],
	});
	if (files.length === 0) throw new NoE2eTests(root);

	console.log(`\n🧪 Running ${files.length} e2e file(s)...\n`);
	await assertNotRunning(workspace);
	await prepareStage(root, stage, options);

	// Every process from here on, this one included, runs as the e2e stage.
	process.env[RUN_STAGE_ENV] = E2E_STAGE;
	// What a run killed before it could drop them left behind.
	await teardown(root, E2E_STAGE);

	let apps: RunningApps | undefined;
	const stop = async () => {
		await apps?.stop();
		await teardown(root, E2E_STAGE);
	};
	// Stopped half way, what was started is stopped and dropped all the same.
	const stopping = new AbortController();
	const interrupted = () => stopping.abort();
	process.on('SIGINT', interrupted);
	process.on('SIGTERM', interrupted);

	try {
		const result = await prepareEntryCredentials({
			cwd: root,
			stage,
			...(options.profile ? { profile: options.profile } : {}),
			startDocker: true,
			secretsFileName: 'e2e-secrets.json',
		});
		if (!result.reconciled) throw new NoSiteToOpen();
		assertLocalDatabases(result.credentials);

		const sites = servedSites(
			workspace,
			result.reconciled,
			result.credentials,
			stage,
		);
		if (sites.length === 0) throw new NoSiteToOpen();
		if (!packageFrom([root], '@playwright/test')) {
			throw new SiteTestsNeedPackages(
				sites[0]!.id,
				['@playwright/test'],
				root,
				root,
			);
		}
		await assertChrome(root);

		const addresses = addressesOf(result.reconciled);
		await assertFound(Object.values(addresses));

		const dir = join(root, E2E_DIR);
		await mkdir(dir, { recursive: true });
		await writeFile(
			join(root, readyFile(E2E_STAGE)),
			JSON.stringify(
				{
					env: result.secretsJsonPath,
					...testDatabases(result.reconciled),
				} satisfies TestReady,
				null,
				2,
			),
		);
		await writeProjectHarness(workspace, {
			stage: E2E_STAGE,
			env: result.credentials,
			sites,
		});

		console.log('🚀 Starting every app');
		apps = startApps(root, join(dir, 'apps.log'));
		await apps.answering(addresses, stopping.signal);

		await runPlaywright({
			...options,
			root,
			dir,
			env: result.credentials,
			signal: stopping.signal,
		});
	} finally {
		await stop();
		process.removeListener('SIGINT', interrupted);
		process.removeListener('SIGTERM', interrupted);
	}
}

/**
 * Refuse to start beside this project's own `gkm dev`: both would want its
 * ports, and a Next.js site runs one dev server to a folder.
 */
async function assertNotRunning(workspace: NormalizedWorkspace): Promise<void> {
	const { appTag, holderOf, savedAppPorts } = await import(
		'../dev/appPorts.js'
	);
	const saved = await savedAppPorts(workspace.root);
	const running = Object.entries(workspace.apps).flatMap(([name, app]) => {
		const port = saved[name] ?? app.port;
		const holder = port ? holderOf(port) : undefined;
		return holder?.tag === appTag(workspace.root, name) ? [name] : [];
	});
	if (running.length > 0) throw new AppsAlreadyRunning(running);
}

/** Each address a site or a surface answers on, by construct id. */
function addressesOf({
	plan,
	env,
}: WorkspaceReconciled): Record<string, string> {
	return Object.fromEntries(
		plan.resources.flatMap(({ id, kind, envKey }) => {
			const url = env[envKey];
			return url && (kind === 'site' || kind === 'rest-api')
				? [[id, url.replace('//*.', '//e2e.')]]
				: [];
		}),
	);
}

/**
 * Only ever a database on this machine: what these tests save is kept until
 * the database it is in is dropped.
 */
export function assertLocalDatabases(
	env: Readonly<Record<string, string>>,
): void {
	for (const [key, value] of Object.entries(env)) {
		if (!/^postgres(ql)?:\/\//.test(value)) continue;
		const { hostname } = new URL(value);
		if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
			throw new E2eDatabaseNotLocal(key, hostname);
		}
	}
}

/** Started and closed before anything slow is, so a missing one is said first. */
async function assertChrome(root: string): Promise<void> {
	const { chrome, answer } = await startChrome({ root, sites: [] });
	await chrome?.close();
	if (answer.install) throw new E2eNeedsChrome(answer.install);
}

/**
 * The apps call each other by these names, and a container without a local
 * resolver finds none of them: every session check would fail, and say that
 * the auth server is down.
 */
async function assertFound(urls: readonly string[]): Promise<void> {
	const hosts = [...new Set(urls.map((url) => new URL(url).hostname))];
	const found = await Promise.allSettled(hosts.map((host) => lookup(host)));
	const missing = hosts.filter(
		(_, index) => found[index]!.status !== 'fulfilled',
	);
	if (missing.length > 0) throw new LocalHostsNotFound(missing);
}

interface RunningApps {
	/** Resolves once each address is answered by its app, not by the edge. */
	answering(
		addresses: Readonly<Record<string, string>>,
		signal: AbortSignal,
	): Promise<void>;
	stop(): Promise<void>;
}

/** `gkm dev`, migrating and seeding first, as a process of its own. */
function startApps(root: string, logPath: string): RunningApps {
	const log = createWriteStream(logPath);
	// A group of its own, so Ctrl-C ends the tests before what they test.
	// The `gkm` running this one, whichever install of it that is.
	const child: ChildProcess = spawn(
		process.execPath,
		[process.argv[1]!, 'dev', '--seed'],
		{
			cwd: root,
			detached: true,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: process.env,
		},
	);
	child.stdout?.pipe(log, { end: false });
	child.stderr?.pipe(log, { end: false });
	const exited = new Promise<void>((resolve) => {
		child.once('error', () => resolve());
		child.once('exit', () => resolve());
	});
	let ended = false;
	void exited.then(() => {
		ended = true;
	});

	const shown = relative(root, logPath);
	const output = async () =>
		(await readFile(logPath, 'utf-8').catch(() => ''))
			.trimEnd()
			.split('\n')
			.slice(-OUTPUT_LINES)
			.join('\n');

	return {
		async answering(addresses, signal) {
			const waiting = new Map(Object.entries(addresses));
			const deadline = Date.now() + START_TIMEOUT;
			while (waiting.size > 0) {
				for (const [id, url] of waiting) {
					if (await answers(url)) waiting.delete(id);
				}
				if (waiting.size === 0) return;
				if (signal.aborted) throw new E2eInterrupted();
				if (ended || Date.now() > deadline) {
					throw new AppsDidNotStart([...waiting], shown, await output());
				}
				await delay(250);
			}
		},
		async stop() {
			if (!ended) {
				child.kill('SIGTERM');
				await Promise.race([
					exited,
					delay(STOP_TIMEOUT, undefined, { ref: false }),
				]);
			}
			if (!ended && child.pid !== undefined) {
				try {
					process.kill(-child.pid, 'SIGKILL');
				} catch {
					// Already gone.
				}
			}
			log.end();
		},
	};
}

/**
 * Whether an app answers at an address, through the edge. The edge's own
 * answers — it is up before they are — are the three a proxy gives for one
 * that is not.
 *
 * Asked at loopback by name: `*.localhost` is Chrome's to find, and not every
 * machine's.
 */
function answers(url: string): Promise<boolean> {
	const { hostname, port, pathname } = new URL(url);
	return new Promise((resolve) => {
		const asked = request(
			{
				host: '127.0.0.1',
				port: port || 443,
				path: pathname,
				servername: hostname,
				headers: { host: port ? `${hostname}:${port}` : hostname },
				// The local edge's own authority signed it.
				rejectUnauthorized: false,
				timeout: 10_000,
			},
			(response) => {
				response.resume();
				resolve(![502, 503, 504].includes(response.statusCode ?? 0));
			},
		);
		asked.once('timeout', () => asked.destroy());
		asked.once('error', () => resolve(false));
		asked.end();
	});
}

/** Playwright's runner, over the project's `.e2e.ts` files. */
async function runPlaywright(options: {
	root: string;
	dir: string;
	env: Readonly<Record<string, string>>;
	pattern?: string;
	shard?: string;
	ui?: boolean;
	signal: AbortSignal;
}): Promise<void> {
	const { root, dir, pattern, shard, ui, signal } = options;
	const config = join(dir, 'playwright.config.ts');
	await writeFile(config, await playwrightConfig(root, dir));

	// The one the tests import, or it refuses them as another copy's.
	const entry = packageFrom([root], '@playwright/test')!;
	const args = [
		join(dirname(entry), 'cli.js'),
		'test',
		'--config',
		config,
		...(shard ? ['--shard', shard] : []),
		...(ui ? ['--ui'] : []),
		...(pattern ? [pattern] : []),
	];
	const child = spawn(process.execPath, args, {
		cwd: root,
		stdio: 'inherit',
		env: {
			...process.env,
			...options.env,
			[E2E_RUN_ENV]: '1',
			NODE_ENV: 'test',
			// Playwright loads TypeScript itself.
			NODE_OPTIONS: (process.env.NODE_OPTIONS ?? '')
				.replace(/--import[= ]\S+/g, '')
				.trim(),
		},
	});
	// Ctrl-C reaches it by itself; asked twice, it ends without its report.
	signal.addEventListener('abort', () =>
		setTimeout(() => child.kill('SIGTERM'), 5_000).unref(),
	);
	const code = await new Promise<number | null>((resolve, reject) => {
		child.once('error', reject);
		child.once('exit', resolve);
	});
	if (signal.aborted) throw new E2eInterrupted();
	if (code !== 0) throw new E2eTestsFailed(code);
}

/**
 * The run's Playwright config: the project's own `playwright.config.ts` when
 * it has one, with which files are tests and how the edge is trusted said
 * here.
 */
async function playwrightConfig(root: string, dir: string): Promise<string> {
	const own = (await fg('playwright.config.{ts,mts,js,mjs}', { cwd: root }))[0];
	return `// Generated by \`gkm test --e2e\` — do not edit.
import { defineConfig } from '@playwright/test';
${own ? `import own from ${JSON.stringify(relative(dir, join(root, own)))};\n` : ''}
export default defineConfig({
${own ? '	...own,\n' : ''}	testDir: ${JSON.stringify(root)},
	outputDir: ${JSON.stringify(join(dir, 'results'))},
	testMatch: ${JSON.stringify(E2E_FILES)},
	testIgnore: '**/node_modules/**',
	use: { ignoreHTTPSErrors: true${own ? ', ...own.use' : ''} },
});
`;
}

/** `gkm test --e2e` with no `.e2e.ts` file to run. */
export class NoE2eTests extends GkmError {
	constructor(readonly root: string) {
		super(
			`No e2e tests in ${root}. One is a file ending in .e2e.ts: ` +
				`e2e/sign-in.e2e.ts.`,
		);
		this.name = 'NoE2eTests';
	}
}

/** An e2e run in a project that declares no site. */
export class NoSiteToOpen extends GkmError {
	constructor() {
		super(
			'An e2e test opens a site in Chrome, and this project declares none. ' +
				'Test an API through `#test`, with `gkm test`.',
		);
		this.name = 'NoSiteToOpen';
	}
}

/** An e2e run beside this project's own `gkm dev`. */
export class AppsAlreadyRunning extends GkmError {
	constructor(readonly apps: readonly string[]) {
		super(
			`${apps.join(', ')} ${apps.length === 1 ? 'is' : 'are'} already running. ` +
				'`gkm test --e2e` starts every app itself, on the same ports: stop ' +
				'`gkm dev` and run it again.',
		);
		this.name = 'AppsAlreadyRunning';
	}
}

/** The e2e stage resolved a database that is not on this machine. */
export class E2eDatabaseNotLocal extends GkmError {
	constructor(
		readonly key: string,
		readonly host: string,
	) {
		super(
			`${key} is on '${host}', and e2e tests save what they do: they run on a ` +
				`local database only. Nothing was started.`,
		);
		this.name = 'E2eDatabaseNotLocal';
	}
}

/** Chrome is not downloaded. */
export class E2eNeedsChrome extends GkmError {
	constructor(readonly install: string) {
		super(
			`e2e tests open sites in Chrome, and Chrome isn't installed.\nRun: ${install}`,
		);
		this.name = 'E2eNeedsChrome';
	}
}

/** This machine does not resolve the names the apps answer on. */
export class LocalHostsNotFound extends GkmError {
	constructor(readonly hosts: readonly string[]) {
		super(
			`This machine finds no address for ${hosts.join(', ')}, so the apps ` +
				`could not call each other. Add this line to /etc/hosts:\n` +
				`127.0.0.1 ${hosts.join(' ')}`,
		);
		this.name = 'LocalHostsNotFound';
	}
}

/** An app did not answer, through the edge, in time. */
export class AppsDidNotStart extends GkmError {
	constructor(
		readonly waiting: readonly (readonly [id: string, url: string])[],
		readonly log: string,
		readonly output: string,
	) {
		super(
			`No answer from ${waiting.map(([id, url]) => `'${id}' at ${url}`).join(', ')}. ` +
				`On Linux, a dev server listening on localhost alone is out of the ` +
				`edge's reach: a Vite site needs \`server: { host: true }\`.\n` +
				`What the apps said last (all of it is in ${log}):\n\n${output}`,
		);
		this.name = 'AppsDidNotStart';
	}
}

/** Stopped by a signal, once everything it started was. */
export class E2eInterrupted extends GkmError {
	constructor() {
		super(
			'The e2e run was stopped. Its apps are stopped and its databases dropped.',
		);
		this.name = 'E2eInterrupted';
	}
}

/** Playwright's runner ended with a failure, which it has already reported. */
export class E2eTestsFailed extends GkmError {
	constructor(readonly code: number | null) {
		super(`e2e tests failed with exit code ${code}`);
		this.name = 'E2eTestsFailed';
	}
}

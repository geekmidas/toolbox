/**
 * The run's Chrome and its sites' dev servers, started when a test asks.
 *
 * Every test file is a worker of its own and none of them outlives its tests,
 * so one that started Chrome would start it for itself. The Vitest process
 * outlives them all: it serves this, and the first test to open a site has
 * Chrome and that site started for everybody. A suite that opens none starts
 * neither.
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import type { ChromeAnswer, SiteAnswer } from '@geekmidas/constructs/testing';
import { createCredentialsPreload } from '../credentials';
import { detectPackageManager } from '../docker/templates';
import { packageFrom, type ServedSite } from './sites';

/** How long a site has to answer its first request. */
const START_TIMEOUT = 60_000;
/** How much of a dev server's output a failure quotes. */
const OUTPUT_LIMIT = 4_000;

export interface SiteServer {
	/** What a worker asks: `<url>/chrome`, `<url>/sites/<id>`. */
	url: string;
	close(): Promise<void>;
}

export interface SiteServerOptions {
	root: string;
	sites: readonly ServedSite[];
	/** Every key the suite was given. A site keeps only those that are its own. */
	suiteKeys: readonly string[];
}

export async function startSiteServer(
	options: SiteServerOptions,
): Promise<SiteServer> {
	const running = new Set<ChildProcess>();
	const answers = new Map<string, Promise<ChromeAnswer | SiteAnswer>>();
	let chrome: { close(): Promise<void> } | undefined;

	const starts: Record<string, () => Promise<ChromeAnswer | SiteAnswer>> = {
		'/chrome': async () => {
			const started = await startChrome(options);
			chrome = started.chrome;
			return started.answer;
		},
		...Object.fromEntries(
			options.sites.map((site) => [
				`/sites/${site.id}`,
				() => startSite(site, options, running),
			]),
		),
	};

	// Unguessable, so another page open on this machine cannot start anything.
	const base = `/${randomUUID()}`;
	const server = createServer(async (request, response) => {
		const path = request.url?.startsWith(base)
			? request.url.slice(base.length)
			: '';
		const start = starts[path];
		if (!start) {
			response.writeHead(404).end();
			return;
		}
		let answer = answers.get(path);
		if (!answer) {
			answer = start().catch((error: unknown) => ({ output: String(error) }));
			answers.set(path, answer);
		}
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify(await answer));
	}).listen(0, '127.0.0.1');
	await once(server, 'listening');
	// Never what keeps the suite from ending.
	server.unref();

	const stop = () => {
		for (const child of running) stopGroup(child);
	};
	process.once('exit', stop);

	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`,
		async close() {
			process.removeListener('exit', stop);
			// Whatever is still starting is stopped too, once it has started.
			await Promise.allSettled(answers.values());
			stop();
			await chrome?.close();
			server.closeAllConnections();
			server.close();
		},
	};
}

/** Chrome, by the Playwright the project installed. */
export async function startChrome({
	root,
	sites,
}: Pick<SiteServerOptions, 'root' | 'sites'>): Promise<{
	answer: ChromeAnswer;
	chrome?: { close(): Promise<void> };
}> {
	const playwright = pathToFileURL(
		packageFrom([...sites.map(({ dir }) => dir), root], '@playwright/test')!,
	).href;
	const module = (await import(playwright)) as {
		default: typeof import('@playwright/test');
	};
	try {
		const chrome = await module.default.chromium.launchServer({
			host: '127.0.0.1',
		});
		return { chrome, answer: { endpoint: chrome.wsEndpoint(), playwright } };
	} catch (error) {
		if (!/Executable doesn't exist/.test(String(error))) throw error;
		return {
			answer: { install: `${execCommandOf(root)} playwright install chromium` },
		};
	}
}

/** How this project runs a package's command. */
export function execCommandOf(root: string): string {
	return {
		pnpm: 'pnpm exec',
		npm: 'npx',
		yarn: 'yarn exec',
		bun: 'bunx',
	}[detectPackageManager(root)];
}

/** One site's dev server, on a port of its own, once it answers. */
async function startSite(
	site: ServedSite,
	options: SiteServerOptions,
	running: Set<ChildProcess>,
): Promise<SiteAnswer> {
	const port = await freePort();
	const [command, args] = devServerOf(site, port);
	const env = await siteEnv(site, port, options);

	// A group of its own: a dev server starts processes that outlive it.
	const child = spawn(command, args, {
		cwd: site.dir,
		env,
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	running.add(child);

	let output = '';
	const keep = (chunk: Buffer) => {
		output = (output + chunk).slice(-OUTPUT_LIMIT);
	};
	child.stdout.on('data', keep);
	child.stderr.on('data', keep);
	let ended = false;
	child.once('error', (error) => {
		ended = true;
		output += error.message;
	});
	child.once('exit', () => {
		ended = true;
	});

	const address = `http://127.0.0.1:${port}`;
	const deadline = Date.now() + START_TIMEOUT;
	while (!ended && Date.now() < deadline) {
		// Any answer: a site signed out may well redirect or refuse.
		const answered = await fetch(address, { redirect: 'manual' }).catch(
			() => undefined,
		);
		if (answered) return { address };
		await delay(100);
	}
	stopGroup(child);
	running.delete(child);
	return { output };
}

/** The dev server a site's framework has, held to one port on loopback. */
export function devServerOf(
	site: Pick<ServedSite, 'dir' | 'framework'>,
	port: number,
): [string, string[]] {
	return site.framework === 'nextjs'
		? [
				binOf(site.dir, 'next'),
				['dev', '--hostname', '127.0.0.1', '--port', String(port)],
			]
		: [
				binOf(site.dir, 'vite'),
				['dev', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
			];
}

/** A package's command, from the app or wherever its install was hoisted to. */
function binOf(from: string, name: string): string {
	for (let dir = from; ; dir = dirname(dir)) {
		const bin = join(dir, 'node_modules', '.bin', name);
		if (existsSync(bin)) return bin;
		if (dirname(dir) === dir) return name;
	}
}

/**
 * What a site's process is handed: this one's environment, with the suite's
 * keys taken out and the site's own put in — so a page cannot be tested with
 * a key it does not have deployed.
 */
async function siteEnv(
	site: ServedSite,
	port: number,
	{ root, suiteKeys }: SiteServerOptions,
): Promise<NodeJS.ProcessEnv> {
	const own = { ...site.env, PORT: String(port) };
	const dir = join(root, '.gkm', 'test-sites');
	await mkdir(dir, { recursive: true });
	const values = join(dir, `${site.id}.json`);
	const preload = join(dir, `${site.id}.mjs`);
	await writeFile(values, JSON.stringify(own, null, 2), { mode: 0o600 });
	await createCredentialsPreload(preload, values);

	const env: NodeJS.ProcessEnv = { ...process.env };
	for (const key of [...suiteKeys, 'VITEST', 'VITEST_MODE', 'TEST', 'DEV']) {
		delete env[key];
	}
	return {
		...env,
		...own,
		NODE_ENV: 'development',
		NODE_OPTIONS: [
			(process.env.NODE_OPTIONS ?? '').replace(/--import[= ]\S+/g, '').trim(),
			`--import=${preload}`,
		]
			.filter(Boolean)
			.join(' '),
	};
}

async function freePort(): Promise<number> {
	const probe = createServer().listen(0, '127.0.0.1');
	await once(probe, 'listening');
	const { port } = probe.address() as AddressInfo;
	probe.close();
	await once(probe, 'close');
	return port;
}

/** Stop a process and everything it started. */
export function stopGroup(child: ChildProcess): void {
	if (child.pid === undefined) return;
	try {
		process.kill(-child.pid, 'SIGTERM');
	} catch {
		// Already gone.
	}
}

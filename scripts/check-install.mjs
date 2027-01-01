#!/usr/bin/env node
/**
 * Every published entry point must load from a consumer's install.
 *
 * `check-exports` proves a declared path exists after a build. It cannot prove
 * the file at that path will *run*, because inside this repository every import
 * resolves whatever a `package.json` claims: pnpm links the whole workspace, so
 * an undeclared dependency and a correctly declared one look identical.
 *
 * They are not identical to anyone else. `10.0.0-alpha.1` shipped
 * `@geekmidas/constructs` with `envkit`, `errors`, `events`, `logger`,
 * `manifest`, `schema` and `services` as *optional* peers while importing all
 * of them from entries that always load. Installed on its own, not one entry
 * point loaded — and `gkm init` died on the first of them. Nothing here caught
 * it, because nothing here had ever installed a tarball.
 *
 * So this packs what would be published, installs it the way a consumer does
 * — into an empty project, with dependencies resolved from the packed set
 * rather than the workspace — and imports every entry the `exports` map
 * declares. An entry that throws `ERR_MODULE_NOT_FOUND` is a missing
 * dependency, whatever the peer block says about it.
 *
 * Optional peers are the point of the exercise, not a nuisance: an entry is
 * allowed to fail on one, because that is what opting in means. Each package
 * lists the ones it may fail on; anything else is a fault.
 */

import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { admitsRelease } = createRequire(import.meta.url)('../.pnpmfile.cjs');
const keep = process.argv.includes('--keep');

/**
 * Packages an entry is allowed to be missing, because installing them is how a
 * consumer opts into that integration.
 *
 * Keep this list short and justified. Every name here is a feature somebody has
 * to install something extra to use; a name added to silence a failure turns
 * this check back into the thing it replaced.
 */
const OPTIONAL = new Set([
	'@geekmidas/audit',
	'@geekmidas/cache',
	'@geekmidas/db',
	'@geekmidas/emailkit',
	'@geekmidas/rate-limit',
	'@geekmidas/storage',
	'@geekmidas/telescope',
	// Transport and provider SDKs: which broker or cloud you use is a choice,
	// and the entry for one you do not use has no business being installable.
	'@aws-sdk/client-apigatewaymanagementapi',
	'@aws-sdk/client-dynamodb',
	'@aws-sdk/client-kms',
	// `@geekmidas/edge/dns/route53`: a workspace on Hostinger or GoDaddy never
	// installs the Route 53 SDK or the profile resolver it signs with.
	'@aws-sdk/client-route-53',
	'@aws-sdk/credential-providers',
	'@aws-sdk/client-s3',
	'@aws-sdk/client-sns',
	'@aws-sdk/client-sqs',
	'amqplib',
	// The connection table of a WebSocketApi on API Gateway.
	'electrodb',
	'expo-secure-store',
	'ioredis',
	'pg-boss',
	// `Logger` is an interface; pino is one implementation of it. Reaching for
	// `@geekmidas/logger/pino` is the act of choosing that implementation, and
	// `ConsoleLogger` users never install either.
	'pino',
	'pino-abstract-transport',
	'pino-pretty',
	'@upstash/redis',
	// Frameworks and UI libraries a consumer brings.
	'@middy/core',
	'@tanstack/react-query',
	'@types/aws-lambda',
	'better-auth',
	'hono',
	'kysely',
	'msw',
	'pg',
	'react',
	// Test-only. `@geekmidas/testkit` is imported by test files, which run under
	// a runner the consumer already has.
	'vitest',
	// `@geekmidas/testkit/render` is Testing Library's `render`, inside a site's
	// providers. Only a React site's tests load it, and `gkm test` names both
	// when they are missing.
	'@testing-library/react',
	'@testing-library/user-event',
	// `@geekmidas/constructs/testing` is the feature-test harness, built on
	// testkit (see ALLOWED in check-optional-peers.mjs). It used to fail on
	// emailkit or audit first, which the harness no longer loads up front, so
	// testkit is now the first optional peer it reaches.
	'@geekmidas/testkit',
]);

function run(command, args, cwd) {
	return execFileSync(command, args, {
		cwd,
		encoding: 'utf-8',
		stdio: ['ignore', 'pipe', 'pipe'],
		maxBuffer: 64 * 1024 * 1024,
	});
}

/** The publishable packages, and where their tarball landed. */
function packAll(into) {
	const packed = new Map();

	for (const directory of readdirSync(join(root, 'packages'))) {
		const packagePath = join(root, 'packages', directory, 'package.json');
		if (!existsSync(packagePath)) continue;

		const manifest = JSON.parse(readFileSync(packagePath, 'utf-8'));
		if (manifest.private || !manifest.name) continue;

		// `pnpm pack`, not `npm pack`: only pnpm rewrites the `workspace:`
		// protocol into a real range, which is the manifest that gets published
		// and therefore the only one worth testing.
		const out = run(
			'pnpm',
			['pack', '--pack-destination', into],
			join(root, 'packages', directory),
		);
		const tarball = out.trim().split('\n').pop().trim();

		packed.set(manifest.name, { tarball, manifest });
	}

	return packed;
}

/** Entry specifiers a package declares, e.g. `@geekmidas/cli/openapi`. */
function entriesOf(manifest) {
	const out = [];

	for (const subpath of Object.keys(manifest.exports ?? { '.': {} })) {
		if (subpath.includes('*')) continue;
		out.push(
			subpath === '.' ? manifest.name : `${manifest.name}${subpath.slice(1)}`,
		);
	}

	return out;
}

const workdir = mkdtempSync(join(tmpdir(), 'gkm-install-check-'));
const tarballs = join(workdir, 'tgz');
run('mkdir', ['-p', tarballs]);

console.log('Packing publishable packages...');
const packed = packAll(tarballs);
console.log(`  ${packed.size} packages packed.\n`);

/**
 * A prerelease names its siblings with ranges that stop below the release.
 *
 * `^10.0.0-alpha.152` admits `10.0.0`, and a stray `10.0.0` is on npm (#371),
 * so a published alpha with such a range installs that release beneath
 * itself. `.pnpmfile.cjs` caps them at pack time; this reads the packed
 * manifests, which are what npm serves, to prove it did.
 */
const uncapped = [];
for (const [name, { tarball }] of packed) {
	const published = JSON.parse(
		run('tar', ['-xOf', tarball, 'package/package.json'], root),
	);
	if (!published.version.includes('-')) continue;
	for (const field of [
		'dependencies',
		'peerDependencies',
		'optionalDependencies',
	]) {
		for (const [dep, range] of Object.entries(published[field] ?? {})) {
			if (dep.startsWith('@geekmidas/') && admitsRelease(range)) {
				uncapped.push(`${name} ${field}.${dep}: ${range}`);
			}
		}
	}
}
if (uncapped.length > 0) {
	console.error(
		'Packed prereleases name a sibling with a range that admits its release:\n',
	);
	for (const line of uncapped) console.error(`  ${line}`);
	console.error(
		'\n`.pnpmfile.cjs` caps these at pack time. Is it loaded (pnpm, not npm)?\n',
	);
	process.exit(1);
}

/**
 * Every workspace package resolves to the tarball just built.
 *
 * An earlier version overrode only a package's own dependency closure, on the
 * reasoning that a consumer installs one package rather than all of them. But
 * npm still resolves an *optional* peer when it can, and those sat outside the
 * closure — so a package built here was checked against a **published** copy of
 * its sibling, and the version skew between the two was reported as this
 * package's fault. An override constrains only a package that actually gets
 * installed, so naming them all costs nothing and removes the one thing that
 * made this check lie.
 */
const overrides = Object.fromEntries(
	[...packed].map(([name, { tarball }]) => [name, `file:${tarball}`]),
);

const failures = [];
const ignored = [];
let checked = 0;

// One project per package, because that is how a consumer installs: reaching
// for `@geekmidas/constructs` alone, not for all twenty-one at once. Installing
// them together also forces every optional peer to resolve simultaneously,
// which manufactures version conflicts nobody would actually meet.
for (const [name, { tarball, manifest }] of packed) {
	const project = join(workdir, name.replace(/[@/]/g, '_'));
	run('mkdir', ['-p', project]);
	writeFileSync(
		join(project, 'package.json'),
		`${JSON.stringify(
			{
				name: 'install-check',
				type: 'module',
				private: true,
				dependencies: { [name]: `file:${tarball}` },
				// *Every* workspace package resolves to the tarball just built, not
				// only the ones in this package's closure. An optional peer is still
				// resolved by npm when it can be, and leaving it out meant one was
				// fetched from the registry — so a package built here was checked
				// against a published copy of its sibling, and the version skew
				// between them was reported as this package's fault. An override only
				// constrains a package that actually gets installed, so naming them
				// all costs nothing and removes the one thing that made this lie.
				overrides,
			},
			null,
			2,
		)}\n`,
	);

	try {
		try {
			run(
				'npm',
				['install', '--no-audit', '--no-fund', '--prefer-offline'],
				project,
			);
		} catch (error) {
			// `--prefer-offline` trusts a cached packument, and one cached before
			// a release lacks it: `nodemailer@~10.6.1` reads as no such version.
			// The registry is asked once more before that counts as a failure.
			const text = `${error.stdout ?? ''}${error.stderr ?? ''}`;
			if (!text.includes('ETARGET')) throw error;
			run(
				'npm',
				['install', '--no-audit', '--no-fund', '--prefer-online'],
				project,
			);
		}
	} catch (error) {
		const text = `${error.stdout ?? ''}${error.stderr ?? ''}`;
		failures.push({
			entry: name,
			reason: `install failed: ${(text.match(/npm error (.*)/)?.[1] ?? '').trim()}`,
		});
		continue;
	}

	for (const entry of entriesOf(manifest)) {
		checked++;
		try {
			run(
				'node',
				['--input-type=module', '-e', `await import(${JSON.stringify(entry)})`],
				project,
			);
		} catch (error) {
			const text = `${error.stdout ?? ''}${error.stderr ?? ''}`;
			const missing = text.match(/Cannot find package '([^']+)'/)?.[1];

			// This check is about one thing: a package an entry imports that a
			// consumer's install does not provide. An entry that loads and then
			// throws for its own reasons has resolved everything it needed, which
			// is what was being asked. `@geekmidas/cloud/sst` is TypeScript on
			// purpose, for SST's loader rather than bare node; `@geekmidas/ui/styles`
			// is a stylesheet; the CLI root runs a program when imported. None of
			// those is a missing dependency, and none belongs in an allowlist.
			if (!missing) {
				ignored.push(entry);
				continue;
			}

			// Opting in is allowed to be opted out of. OpenTelemetry is a family
			// rather than a package — telescope declares thirteen of them, all
			// optional — so it is matched by prefix instead of listed thirteen times.
			if (OPTIONAL.has(missing) || missing.startsWith('@opentelemetry/')) {
				continue;
			}

			failures.push({ entry, reason: `missing ${missing}` });
		}
	}
}

if (!keep) rmSync(workdir, { recursive: true, force: true });
else console.log(`Left the install at ${workdir}\n`);

if (failures.length > 0) {
	console.error(
		`\n${failures.length} of ${checked} entry points do not load when installed:\n`,
	);
	for (const { entry, reason } of failures)
		console.error(`  ${entry}  ->  ${reason}`);
	console.error(
		'\nAn entry that imports a package at runtime needs it in `dependencies`.\n' +
			'An optional peer is for something a consumer opts into by installing it —\n' +
			'not for something the entry imports unconditionally.\n',
	);
	process.exit(1);
}

console.log(
	`All ${checked} entry points resolve their dependencies from a consumer install.`,
);
if (ignored.length > 0) {
	console.log(
		`  (${ignored.length} did not execute under bare node — TypeScript, CSS or a program — but resolved.)`,
	);
}

/**
 * Providers and clouds from packages.
 *
 * A package says in its `package.json` what gkm loads at build and deploy:
 *
 * ```json
 * "gkm": { "providers": "./dist/provider.js", "clouds": "./dist/cloud.js" }
 * ```
 *
 * Found from the workspace root, as a deploy target is (`target/package.ts`),
 * and apart from the package's own entry, which is what an app bundles.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BUILTIN_CLOUDS } from '../clouds/builtins';
import { type Cloud, isCloud } from '../clouds/define';
import { GkmError } from '../errors';
import { type LocatedPackage, locatePackage } from '../target/package';
import { type AnyDefinedProvider, isDefinedProvider } from './defineProvider';

/** `'@acme/newsletter#acme'`, split. */
export interface ProviderReference {
	packageName: string;
	name: string;
}

/** A package's provider, by the reference a construct names it with. */
export function parseProviderReference(
	provider: string,
): ProviderReference | undefined {
	const at = provider.indexOf('#');
	if (at <= 0 || at === provider.length - 1) return undefined;
	return { packageName: provider.slice(0, at), name: provider.slice(at + 1) };
}

/** A construct's provider comes from a package that is not installed. */
export class ProviderPackageNotFound extends GkmError {
	constructor(
		readonly provider: string,
		readonly packageName: string,
		readonly from: string,
	) {
		super(
			`The provider '${provider}' comes from the package "${packageName}", ` +
				`which is not installed in ${from}. Add it to the workspace root: ` +
				`pnpm add -D ${packageName}`,
		);
		this.name = 'ProviderPackageNotFound';
	}
}

/** An installed package has no provider of that name. */
export class ProviderNotInPackage extends GkmError {
	constructor(
		readonly provider: string,
		readonly packageName: string,
		/** The references it does have. */
		readonly known: readonly string[],
	) {
		super(
			`"${packageName}" has no provider '${provider}'. ` +
				(known.length > 0
					? `It has ${known.join(', ')}.`
					: `Its package.json names none: a provider package has ` +
						`"gkm": { "providers": "./dist/provider.js" }.`),
		);
		this.name = 'ProviderNotInPackage';
	}
}

/** A package's cloud takes a name gkm's own, or another package's, has. */
export class CloudNameTaken extends GkmError {
	constructor(
		readonly cloud: string,
		readonly packageName: string,
		readonly by: string,
	) {
		super(
			`"${packageName}" registers a cloud named '${cloud}', which is ${by}'s. ` +
				`A login is stored under that name, so it has to be one cloud's.`,
		);
		this.name = 'CloudNameTaken';
	}
}

/** What `gkm login` and `gkm logout` already mean by a name. */
const GKM_LOGINS = ['dokploy', 'hostinger', 'godaddy', 'cloudflare', 'all'];

function entries(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	return Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === 'string')
		: [];
}

async function exportsOf(
	located: LocatedPackage,
	field: 'providers' | 'clouds',
): Promise<unknown[]> {
	const found = new Set<unknown>();
	for (const entry of entries(located.manifest.gkm?.[field])) {
		const module = (await import(
			pathToFileURL(join(located.dir, entry)).href
		)) as Record<string, unknown>;
		for (const value of Object.values(module)) {
			found.add(value);
			// `export default [a, b]`, and a CommonJS module's own exports.
			if (Array.isArray(value)) for (const each of value) found.add(each);
			else if (typeof value === 'object' && value !== null) {
				for (const each of Object.values(value)) found.add(each);
			}
		}
	}
	return [...found];
}

/**
 * The provider `provider` names, from the project's own `node_modules`.
 *
 * @throws {ProviderPackageNotFound}, {ProviderNotInPackage}
 */
export async function loadProvider(
	provider: string,
	from: string,
): Promise<AnyDefinedProvider> {
	const reference = parseProviderReference(provider);
	const packageName = reference?.packageName ?? provider;
	const located = reference ? locatePackage(packageName, from) : undefined;
	if (!reference || !located) {
		throw new ProviderPackageNotFound(provider, packageName, from);
	}
	const providers = (await exportsOf(located, 'providers')).filter(
		isDefinedProvider,
	);
	const found = providers.find((p) => p.name === reference.name);
	if (!found) {
		throw new ProviderNotInPackage(
			provider,
			packageName,
			providers.map((p) => `'${packageName}#${p.name}'`),
		);
	}
	return found;
}

/**
 * The clouds a workspace can sign in to: gkm's own, and those of the packages
 * its root depends on.
 *
 * @throws {CloudNameTaken}
 */
export async function registeredClouds(root: string): Promise<Cloud[]> {
	const clouds = [...BUILTIN_CLOUDS];
	const owners = new Map(
		[...clouds.map((cloud) => cloud.name), ...GKM_LOGINS].map((name) => [
			name,
			'gkm',
		]),
	);
	for (const packageName of rootDependencies(root)) {
		const located = locatePackage(packageName, root);
		if (!located?.manifest.gkm?.clouds) continue;
		for (const cloud of (await exportsOf(located, 'clouds')).filter(isCloud)) {
			const owner = owners.get(cloud.name);
			if (owner) throw new CloudNameTaken(cloud.name, packageName, owner);
			owners.set(cloud.name, packageName);
			clouds.push(cloud);
		}
	}
	return clouds;
}

function rootDependencies(root: string): string[] {
	let manifest: Record<string, Record<string, string> | undefined>;
	try {
		manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
	} catch {
		// No package.json here: nothing is installed, and gkm's own clouds are
		// what there is — `gkm login` runs anywhere.
		return [];
	}
	return [
		...new Set([
			...Object.keys(manifest.dependencies ?? {}),
			...Object.keys(manifest.devDependencies ?? {}),
		]),
	].sort();
}

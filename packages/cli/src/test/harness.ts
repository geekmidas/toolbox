/**
 * What `gkm test` writes for a feature test to be built from.
 *
 * `gkm test` already discovers an app's constructs and resolves the test
 * stage's environment; this keeps both, under `.gkm/test/`:
 *
 * - `manifest.json` — which construct and endpoint is exported where, and the
 *   environment the test stage resolved, keyed as the constructs derive keys.
 * - `clients/<surface>.ts` — each surface's typed client, from the same
 *   generator `gkm build` uses for the app's own.
 * - `modules.js` — every construct and endpoint module, imported. JavaScript
 *   beside a declaration, so typechecking one app's tests does not check
 *   another's source against this one's path aliases.
 * - `e2e.ts` — at the root, Playwright's `test` for `gkm test --e2e`, with
 *   the same sites and factories.
 * - `index.ts` — the configured `it`, and a `Browser` holding one client per
 *   surface and one per auth server, each on the browser's `fetch`.
 *
 * A test imports `it` from there and declares nothing — not a construct, not an
 * environment key, not a client.
 */

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { TestStage } from '@geekmidas/constructs';
import type { BetterAuth } from '@geekmidas/constructs/auth';
import type { Endpoint } from '@geekmidas/constructs/endpoints';
import type { TestManifest } from '@geekmidas/constructs/testing';
import { EnvironmentParser } from '@geekmidas/envkit';
import {
	type ConstructManifest,
	canonicalId,
	isCustomKind,
	kebabCase,
	providedKeyFor,
	serviceKey,
} from '@geekmidas/manifest';
import { serviceContext } from '@geekmidas/services';
import { GkmError } from '../errors';
import {
	cacheBackendsIn,
	driversFor,
	eventsBackendsIn,
	type RuntimeDrivers,
} from '../generators/drivers.js';
import { EndpointGenerator } from '../generators/EndpointGenerator.js';
import { OpenApiTsGenerator } from '../generators/OpenApiTsGenerator.js';
import { SubscriberGenerator } from '../generators/SubscriberGenerator.js';
import type { StageProviders } from '../providers/resolution.js';
import { type ConstructSource, discover } from '../reconcile/discover.js';
import {
	readFakes,
	readMapsFakes,
	readProviderFakes,
} from '../reconcile/fakes.js';
import type { CacheBackend, EventsBackend } from '../types.js';
import { isModuleFile } from './files';
import {
	drawsReact,
	type SiteDefinitionSource,
	siteDefinitionsIn,
} from './sites';

/**
 * The variable the manifest's path travels in — what
 * `@geekmidas/constructs/testing` reads. Its own constant rather than an import:
 * that entry carries the whole harness (MSW, Hono, Vitest), and importing it
 * here put all of it on the start-up path of every `gkm` command.
 */
export const TEST_MANIFEST_ENV = 'GKM_TEST_MANIFEST';

/** Where the run's site server answers, read by the same entry. */
export const SITE_SERVER_ENV = 'GKM_TEST_SITES';

/** Where the harness lives, relative to the workspace root. */
export const TEST_HARNESS_DIR = '.gkm/test';

/**
 * Better-auth's client plugin for each server plugin id.
 *
 * Written down rather than derived: the ids and the client names do not follow
 * one rule (`admin` pairs with `adminClient`, `email-otp` with
 * `emailOTPClient`), and a guess that missed would hand a test a client
 * silently lacking every method of that plugin. A server plugin not listed has
 * no client counterpart — `bearer`, `open-api` — or needs one from another
 * package, and is left out.
 */
const CLIENT_PLUGINS: Readonly<Record<string, string>> = {
	admin: 'adminClient',
	anonymous: 'anonymousClient',
	'device-authorization': 'deviceAuthorizationClient',
	'email-otp': 'emailOTPClient',
	jwt: 'jwtClient',
	'last-login-method': 'lastLoginMethodClient',
	'magic-link': 'magicLinkClient',
	'multi-session': 'multiSessionClient',
	'oauth-popup': 'oauthPopupClient',
	'one-tap': 'oneTapClient',
	'one-time-token': 'oneTimeTokenClient',
	organization: 'organizationClient',
	'phone-number': 'phoneNumberClient',
	siwe: 'siweClient',
	'two-factor': 'twoFactorClient',
	username: 'usernameClient',
};

export interface WriteTestHarnessOptions {
	/** The workspace root: where discovery runs from. */
	root: string;
	/**
	 * The directories to write `.gkm/test/` into — each app's own. A package
	 * maps its `#test` import only to a path inside itself, so each app gets its
	 * own copy of the harness rather than one at the root it cannot reach.
	 */
	targets: string[];
	/** The constructs glob — the same patterns reconcile and the build use. */
	patterns: string[];
	/** The stage the environment was resolved for: `test`, or `e2e`. */
	stage: TestStage;
	/** What the constructs are asked what backs them with. */
	providers?: StageProviders;
	/** The environment the suite runs with. */
	env: Record<string, string>;
	/**
	 * Where a cache lives when it names nowhere — the target's default, which
	 * the build's server entry registers a driver for.
	 */
	cacheBackend: CacheBackend;
	/**
	 * The broker the target puts topics and queues on, which the server entry
	 * registers a driver for when the app declares one.
	 */
	eventsBackend: EventsBackend;
	/**
	 * The folder of test factories, absolute: `test/factories` at the root, or
	 * where `test.factories` in the config points. Absent or empty, a test is
	 * handed no factories.
	 */
	factories?: string;
	/** The folder of each site's sign-in steps, absolute: `test/sites`. */
	sites?: string;
	/**
	 * Write the client a site's own code imports for one surface. A screen is
	 * drawn from that code, and a fresh clone has built nothing yet.
	 */
	writeSiteClient?: (
		surface: string,
		endpoints: readonly Endpoint<any, any, any, any, any>[],
		manifest: ConstructManifest,
	) => Promise<void>;
	/** Which site each site's app is, by the target it is written into. */
	siteApps?: Readonly<Record<string, string>>;
}

/** A declared site, with what `test/sites/` says of it. */
interface HarnessSite {
	id: string;
	definition?: SiteDefinitionSource;
}

/** Where a project keeps its test factories, relative to its root. */
export const DEFAULT_FACTORIES_DIR = 'test/factories';

/** A file in the factories folder that names no database construct. */
export class UnknownFactoryFile extends GkmError {
	constructor(
		readonly file: string,
		readonly known: readonly string[],
	) {
		super(
			`${file} names no database construct, so no test could be handed it. ` +
				(known.length > 0
					? `The databases: ${known.join(', ')}. `
					: 'This project declares no database. ') +
				`Name a factory after its database: test/factories/<construct>.ts.`,
		);
		this.name = 'UnknownFactoryFile';
	}
}

/** A factory file that exports no `createFactory`. */
export class FactoryHasNoCreate extends GkmError {
	constructor(readonly file: string) {
		super(
			`${file} is a test factory but exports no \`createFactory\`. ` +
				`Export \`function createFactory(db: Kysely<Database>)\` returning ` +
				`the factory.`,
		);
		this.name = 'FactoryHasNoCreate';
	}
}

/** One database's factory: the file, and the service name a test keys it by. */
export interface FactorySource {
	file: string;
	service: string;
}

/**
 * The factories in a folder, each matched to the database it is named after.
 *
 * A file that names no database, or exports no `createFactory`, is refused
 * rather than skipped: either is a factory no test would ever be handed.
 */
export async function factorySources(
	folder: string | undefined,
	databases: readonly string[],
): Promise<FactorySource[]> {
	if (!folder) return [];

	const entries = await readdir(folder, { withFileTypes: true }).catch(
		(error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return [];
			throw error;
		},
	);

	const found: FactorySource[] = [];
	for (const entry of entries) {
		if (!entry.isFile() || !isModuleFile(entry.name)) continue;

		const file = join(folder, entry.name);
		const id = canonicalId(entry.name.slice(0, -extname(entry.name).length));
		if (!databases.includes(id)) {
			throw new UnknownFactoryFile(file, databases);
		}

		const module = (await import(pathToFileURL(file).href)) as {
			createFactory?: unknown;
		};
		if (typeof module.createFactory !== 'function') {
			throw new FactoryHasNoCreate(file);
		}

		found.push({ file, service: serviceKey(id) });
	}

	return found.sort((a, b) => (a.service < b.service ? -1 : 1));
}

/** Write the manifest, the clients and the harness; return the manifest path. */
export async function writeTestHarness(
	options: WriteTestHarnessOptions,
): Promise<string> {
	const sources: Record<string, ConstructSource> = {};
	const declared = await discover({
		patterns: options.patterns,
		cwd: options.root,
		sources,
		...(options.providers ? { providers: options.providers } : {}),
	});

	const loaded = await new EndpointGenerator().load(
		options.patterns,
		options.root,
	);
	const endpoints = loaded
		.map(({ key, construct, path }) => ({
			surface: construct.owner ?? construct.surface?.id,
			construct,
			source: { file: path.absolute, export: key },
		}))
		.filter(
			(endpoint): endpoint is typeof endpoint & { surface: string } =>
				endpoint.surface !== undefined,
		);

	// Topic subscribers, which a test delivers to. Not constructs, so the build
	// finds them the way it finds endpoints.
	const subscribers = (
		await new SubscriberGenerator().load(options.patterns, options.root)
	).map(({ key, path }) => ({ source: { file: path.absolute, export: key } }));

	const manifest: TestManifest = {
		stage: options.stage,
		constructs: Object.fromEntries(
			Object.entries(declared).flatMap(([id, declaration]) => {
				const source = sources[id];
				return source
					? [
							[
								id,
								{
									kind: declaration.kind,
									source: { file: source.file, export: source.exportName },
								},
							],
						]
					: [];
			}),
		),
		endpoints: endpoints.map(({ surface, source }) => ({ surface, source })),
		subscribers,
		processEnvironments: Object.fromEntries(
			Object.entries(declared).flatMap(([id, declaration]) => {
				const environment = declaration.environment?.server;
				return environment ? [[id, environment]] : [];
			}),
		),
		env: options.env,
	};
	// One typed client per surface, from the generator the build uses.
	const surfaces = [...new Set(endpoints.map(({ surface }) => surface))];
	const generator = new OpenApiTsGenerator();
	const clients = await Promise.all(
		surfaces.map(async (surface) => ({
			file: `${kebabCase(surface)}.ts`,
			content: await generator.generate(
				endpoints
					.filter((endpoint) => endpoint.surface === surface)
					.map(({ construct }) => construct as Endpoint<any, any, any, any>),
				{ title: surface, version: '1.0.0' },
			),
		})),
	);

	if (options.writeSiteClient && declaresSite(declared)) {
		for (const surface of surfaces) {
			await options.writeSiteClient(
				surface,
				endpoints
					.filter((endpoint) => endpoint.surface === surface)
					.map(({ construct }) => construct as Endpoint<any, any, any, any>),
				declared,
			);
		}
	}

	const auths = await authClients(declared, sources, options.env);
	// The drivers the server entry registers — which cache and storage clients
	// exist is the entry's decision, and the harness stands where the entry does.
	const drivers = driversFor({
		appRoot: options.root,
		cache: cacheBackendsIn(declared, options.cacheBackend),
		events: eventsBackendsIn(declared, options.eventsBackend),
	});

	// The app's own databases: not a tenant an auth server owns — reached
	// through that server — and not a reader of one. What a test is handed.
	const owners = new Set(auths.map((auth) => auth.databaseId));
	const databases = databaseSources(declared, sources).filter(
		({ id, kind }) => !owners.has(id) && kind !== 'database-reader',
	);
	const factories = await factorySources(
		options.factories,
		databases.map(({ id }) => id),
	);
	// Every declared site, which is all it takes to be handed one in Chrome.
	const siteIds = Object.values(declared)
		.filter(({ id, kind }) => kind === 'site' && sources[id])
		.map(({ id }) => id)
		.sort();
	const definitions = options.sites
		? await siteDefinitionsIn(options.sites, siteIds)
		: [];
	const sites = siteIds.map((id) => ({
		id,
		definition: definitions.find(({ site }) => site === id),
	}));
	// Each external API's fake, from the convention rather than the construct —
	// which is what keeps a fake out of every deployed bundle.
	// A Maps construct's is optional: without one, featureTest serves its own.
	const fakes = [
		...Object.entries({
			...(await readFakes(options.root, declared)),
			...(await readProviderFakes(options.root, declared)),
		}).map(([id, { file }]) => ({ id, file })),
		...(await readMapsFakes(options.root, declared)),
	];
	// Every construct a handler can depend on — what a test reaches through
	// `services.get(…)`, typed by the client its service registers. A tenant an
	// auth server owns is reached through that server, as databases are.
	const services = serviceSources(declared, sources).filter(
		({ id }) => !owners.has(id),
	);
	const files = [
		...new Set([
			...Object.values(manifest.constructs).map(({ source }) => source.file),
			...manifest.endpoints.map(({ source }) => source.file),
			// Delivery loads each subscriber too. Left to a dynamic import, it is
			// resolved by Node — which knows nothing of the app's tsconfig paths, so
			// a subscriber importing `~/…` failed every test file that delivered.
			...(manifest.subscribers ?? []).map(({ source }) => source.file),
		]),
	];
	const mail = Object.values(declared).find(({ kind }) => kind === 'email');
	const harnessFor = (dir: string, target: string) => {
		const own = options.siteApps?.[target];
		const backend = own === undefined && target !== options.root;
		return harnessModule({
			dir,
			databases,
			surfaces: surfaces.map((id, index) => ({
				id,
				// The client the generator writes for a surface with authorizers
				// takes a strategy per scheme; one without takes none.
				secured: clients[index]!.content.includes('authStrategies:'),
			})),
			auths,
			drivers,
			factories,
			fakes,
			services,
			// A backend's tests open no page, and typechecking them should not
			// take a site's providers, its JSX and its DOM.
			sites: backend ? [] : sites,
			screen:
				own !== undefined && drawsReact(target)
					? sites.find(({ id }) => id === own)
					: undefined,
			mail: mail !== undefined,
		});
	};
	const json = `${JSON.stringify(manifest, null, 2)}\n`;

	const written = await Promise.all(
		[...new Set(options.targets)].map(async (target) => {
			const dir = join(target, TEST_HARNESS_DIR);
			// Rewritten whole on every run: a client for a surface that no longer
			// exists is not something a test should be able to import.
			await rm(dir, { recursive: true, force: true });
			await mkdir(join(dir, 'clients'), { recursive: true });
			await writeFile(join(dir, 'manifest.json'), json);
			await writeFile(join(dir, 'index.ts'), harnessFor(dir, target));
			// At the root alone, where `e2e/` is: these run across every app.
			if (target === options.root && sites.length > 0) {
				await writeFile(
					join(dir, 'e2e.ts'),
					e2eModule({
						dir,
						sites,
						auths,
						databases,
						factories,
						inboxKey: mail && providedKeyFor(mail.id, 'email', 'inboxUrl'),
					}),
				);
			}
			await writeFile(join(dir, 'modules.js'), modulesModule(dir, files));
			await writeFile(join(dir, 'modules.d.ts'), MODULES_DECLARATION);
			for (const client of clients) {
				await writeFile(join(dir, 'clients', client.file), client.content);
			}
			return join(dir, 'manifest.json');
		}),
	);

	return written[0]!;
}

const declaresSite = (manifest: ConstructManifest) =>
	Object.values(manifest).some(({ kind }) => kind === 'site');

interface AuthClient {
	id: string;
	basePath: string;
	plugins: string[];
	/** The schema tenant it owns — reached through it, never by a test. */
	databaseId: string;
}

/** Each auth server, with the client plugins its server plugins pair with. */
async function authClients(
	declared: Awaited<ReturnType<typeof discover>>,
	sources: Record<string, ConstructSource>,
	env: Record<string, string>,
): Promise<AuthClient[]> {
	const clients: AuthClient[] = [];
	const envParser = new EnvironmentParser({ ...env });

	for (const [id, declaration] of Object.entries(declared)) {
		const source = sources[id];
		if (declaration.kind !== 'rest-api' || !source) continue;

		const exported = (await import(source.file))[source.exportName] as unknown;
		if (!isBetterAuth(exported) || exported.id !== id) continue;

		const ids = await exported.pluginIds({
			envParser,
			context: serviceContext,
		});
		clients.push({
			id,
			basePath: exported.basePath,
			plugins: ids.flatMap((plugin) => CLIENT_PLUGINS[plugin] ?? []),
			databaseId: exported.databaseId,
		});
	}

	return clients;
}

function isBetterAuth(value: unknown): value is BetterAuth {
	return (
		typeof value === 'object' &&
		value !== null &&
		'pluginIds' in value &&
		'basePath' in value
	);
}

/** `Api` → `api`, `AdminApi` → `adminApi`: a construct id as a property name. */
function propertyOf(id: string): string {
	return id.charAt(0).toLowerCase() + id.slice(1);
}

/**
 * The database a test's `db` is — the one the endpoints were given with
 * `.database()`, found by the service they hold, which is the construct's own.
 * The same rule `featureTest` applies at runtime, applied here so `db` can be
 * typed by the construct's schema.
 */
/** A database construct: its id, its service name, and where it is exported. */
interface DatabaseSource {
	id: string;
	kind: string;
	service: string;
	source: ConstructSource;
}

/**
 * Every database construct the app declares — a database, a schema tenant, a
 * reader — keyed as a test is handed its transaction.
 */
function databaseSources(
	declared: Awaited<ReturnType<typeof discover>>,
	sources: Record<string, ConstructSource>,
): DatabaseSource[] {
	return Object.entries(declared)
		.filter(([id, declaration]) =>
			Boolean(sources[id] && declaration.kind.startsWith('database')),
		)
		.map(([id, declaration]) => ({
			id,
			kind: declaration.kind,
			service: serviceKey(id),
			source: sources[id]!,
		}));
}

/** The kinds whose construct hands a handler a client — what `services` reaches. */
const SERVICE_KINDS = new Set([
	'cache',
	'credential',
	'database',
	'database-schema',
	'database-reader',
	'email',
	'encryption',
	'external-api',
	'file-server',
	'objects',
	'queue',
	'secret',
	'topic',
]);

function serviceSources(
	declared: Awaited<ReturnType<typeof discover>>,
	sources: Record<string, ConstructSource>,
): DatabaseSource[] {
	return Object.entries(declared)
		.filter(
			([id, declaration]) =>
				(SERVICE_KINDS.has(declaration.kind) ||
					isCustomKind(declaration.kind)) &&
				// The construct exported *is* this node, rather than declaring it
				// on the way to something else: an auth server's signing secret is
				// its own, and nothing depends on it.
				(sources[id]?.construct as { id?: string } | undefined)?.id === id,
		)
		.map(([id, declaration]) => ({
			id,
			kind: declaration.kind,
			service: serviceKey(id),
			source: sources[id]!,
		}));
}

/** An import specifier for `file`, from the harness written into `dir`. */
function specifierFrom(dir: string, file: string): string {
	const path = relative(dir, file).replace(/\.tsx?$/, '.js');
	return path.startsWith('.') ? path : `./${path}`;
}

/**
 * The app's modules, by the path the manifest records for each. Imported from
 * inside the app, where its tsconfig paths resolve, rather than by path from
 * the kit.
 */
function modulesModule(dir: string, files: readonly string[]): string {
	// The file's own extension: only a TypeScript importer may say `.js`.
	const from = (file: string) => {
		const path = relative(dir, file);
		return path.startsWith('.') ? path : `./${path}`;
	};
	return `// Generated by \`gkm test\` from the app's constructs — do not edit.
${files.map((file, index) => `import * as __module${index} from '${from(file)}';`).join('\n')}

export const modules = {
${files.map((file, index) => `\t${JSON.stringify(file)}: __module${index},`).join('\n')}
};
`;
}

const MODULES_DECLARATION = `// Generated by \`gkm test\` — do not edit.
export declare const modules: Record<string, Record<string, unknown>>;
`;

/** Type arguments up to the last that says anything; an empty one is `{}`. */
function genericsOf([first, ...rest]: [string, ...string[]]): string {
	while (rest.length > 0 && !rest.at(-1)) rest.pop();
	return rest.length === 0
		? ''
		: `<${[first, ...rest.map((type) => type || '{}')].join(', ')}>`;
}

function harnessModule(options: {
	dir: string;
	databases: DatabaseSource[];
	/** Every construct a test reaches through `services`, by service name. */
	services: DatabaseSource[];
	surfaces: { id: string; secured: boolean }[];
	auths: AuthClient[];
	drivers: RuntimeDrivers;
	factories: FactorySource[];
	/** Each external API's fake, by construct id and the file it lives in. */
	fakes: { id: string; file: string }[];
	/** Each site a test may open. */
	sites: HarnessSite[];
	/** The site whose screens this app's tests draw, when it is React's. */
	screen?: HarnessSite;
	/** Whether the app sends mail — what a magic-link sign-in is read from. */
	mail: boolean;
}): string {
	const {
		surfaces,
		auths,
		drivers,
		databases,
		services,
		dir,
		factories,
		fakes,
		sites,
		screen,
		mail,
	} = options;
	// One auth server a test can sign in to without a person: a magic link,
	// read from the app's inbox. With two, which one \`signIn\` means is a
	// guess, so neither gets it.
	const magicLinks = mail
		? auths.filter(({ plugins }) => plugins.includes('magicLinkClient'))
		: [];
	const signIn = magicLinks.length === 1 ? magicLinks[0] : undefined;
	const plugins = [...new Set(auths.flatMap(({ plugins }) => plugins))].sort();

	const imports = [
		`import {${services.length ? ' type ClientOf,' : ''}${databases.length ? ' type DatabaseOf,' : ''} featureTest, loadTestManifest${signIn ? ', signInWithMagicLink' : ''}${sites.length ? ', type SiteContext' : ''}${sites.some(({ definition }) => definition?.signIn) ? ', type SiteOf' : ''}${sites.some(({ definition }) => !definition?.signIn) ? ', type TestSite' : ''} } from '@geekmidas/constructs/testing';`,
		// A type import per construct the types name: each database, and each
		// construct a test reaches through `services` — once, though a database
		// is both.
		...[
			...new Map(
				[...databases, ...services].map((construct) => [
					construct.id,
					construct,
				]),
			).values(),
		].map(
			({ id, source }) =>
				`import type { ${source.exportName} as __${id} } from '${specifierFrom(dir, source.file)}';`,
		),
		`import { Browser as TestBrowser } from '@geekmidas/testkit/browser';`,
		...surfaces.map(
			({ id }) =>
				`import { createApi as create${id} } from './clients/${kebabCase(id)}.js';`,
		),
		...(auths.length
			? [`import { createAuthClient } from 'better-auth/client';`]
			: []),
		...(plugins.length
			? [`import { ${plugins.join(', ')} } from 'better-auth/client/plugins';`]
			: []),
		...(drivers.imports ? [drivers.imports] : []),
		...factories.map(
			({ file, service }) =>
				`import { createFactory as __${service}Factory } from '${specifierFrom(dir, file)}';`,
		),
		...fakes.map(
			({ id, file }) =>
				`import __${id}Fake from '${specifierFrom(dir, file)}';`,
		),
		...sites.flatMap(({ id, definition }) =>
			definition
				? [
						`import { ${definition.export} as __${id}Site } from '${specifierFrom(dir, definition.file)}';`,
					]
				: [],
		),
		...(screen
			? [
					`import type { Render } from '@geekmidas/testkit/render';`,
					// The types of `toBeVisible()` and its like, which the setup adds.
					`import type {} from '@testing-library/jest-dom/vitest';`,
				]
			: []),
		`import { modules } from './modules.js';`,
	];

	const url = (id: string) =>
		`manifest.env[${JSON.stringify(providedKeyFor(id, 'rest-api', 'url'))}]!`;

	const members = [
		...surfaces.map(
			({
				id,
				secured,
			}) => `	/** \`${id}\`, at ${providedKeyFor(id, 'rest-api', 'url')}. */
	readonly ${propertyOf(id)} = create${id}({
		baseURL: ${url(id)},
		fetch: this.fetch,${
			secured
				? `
		// Served in-process: no authorizer runs, so nothing is signed. A scheme
		// with no strategy sends its request without credentials.
		authStrategies: {} as never,`
				: ''
		}
	});`,
		),
		...auths.map(
			(
				auth,
			) => `	/** \`${auth.id}\`, at ${providedKeyFor(auth.id, 'rest-api', 'url')}. */
	readonly ${propertyOf(auth.id)} = createAuthClient({
		baseURL: \`\${${url(auth.id)}}${auth.basePath}\`,
		plugins: [${auth.plugins.map((plugin) => `${plugin}()`).join(', ')}],
		fetchOptions: { customFetchImpl: this.fetch },
	});`,
		),
		...(signIn
			? [
					`	/**
	 * Sign in as \`person\` through \`${signIn.id}\`'s magic link, the way a person
	 * does — the email opened, the link followed. The session it then reports.
	 * Without anybody, as somebody new: \`user.email\` says who.
	 */
	signIn(person?: string | { readonly email: string }) {
		return signInWithMagicLink(this, this.${propertyOf(signIn.id)}, person);
	}`,
				]
			: []),
	];

	// Each database's factory, keyed as the test is handed it.
	const factoriesType = factories.length
		? `{ ${factories.map(({ service }) => `${service}: typeof __${service}Factory`).join('; ')} }`
		: '';
	const factoriesOption = factories.length
		? `, factories: { ${factories.map(({ service }) => `${service}: __${service}Factory`).join(', ')} }`
		: '';
	const fakesOption = fakes.length
		? `, fakes: { ${fakes.map(({ id }) => `${id}: __${id}Fake`).join(', ')} }`
		: '';
	const sitesOption = sites.length
		? `, sites: { ${sites.map(({ id, definition }) => `${propertyOf(id)}: { id: ${JSON.stringify(id)}${definition ? `, definition: __${id}Site` : ''} }`).join(', ')} }` +
			`, sessions: [${auths.map((auth) => `\`\${${url(auth.id)}}${auth.basePath}/get-session\``).join(', ')}]`
		: '';
	const screenOption = screen
		? `, screen: async () => (await import('@geekmidas/testkit/render')).renderer(${screen.definition?.providers ? `__${screen.id}Site.providers` : ''})`
		: '';
	const sitesType = sites.length
		? `SiteContext<{ ${sites.map(({ id, definition }) => `${propertyOf(id)}: ${definition?.signIn ? `SiteOf<typeof __${id}Site>` : 'TestSite'}`).join('; ')} }${screen ? ', Render' : ''}>`
		: '';
	// Each database's schema, keyed as the test is handed its transaction.
	const databasesType = `{ ${databases.map(({ id, service }) => `${service}: DatabaseOf<typeof __${id}>`).join('; ')} }`;
	// Each construct's client, keyed as `services.get(…)` is called.
	const servicesType = services.length
		? `{ ${services.map(({ id, service }) => `${service}: ClientOf<typeof __${id}>`).join('; ')} }`
		: '';
	// Positional, so a later one needs those before it, even when empty.
	const generics = genericsOf([
		'Browser',
		databases.length ? databasesType : '',
		factoriesType,
		servicesType,
		sitesType,
	]);

	return `// Generated by \`gkm test\` from the app's constructs — do not edit.
${imports.join('\n')}

${drivers.setup ? `// The drivers the app's server entry registers, registered the same way.\n${drivers.setup}\n\n` : ''}const manifest = loadTestManifest(new URL('./manifest.json', import.meta.url));

/** A browser with a client for every surface the app declares. */
export class Browser extends TestBrowser {
${members.join('\n\n')}
}

/** \`it\`, for a test that drives the app the way it runs deployed. */
export const it = featureTest${generics}({ manifest, modules, browser: Browser${factoriesOption}${fakesOption}${sitesOption}${screenOption} });
`;
}

/**
 * `#test/e2e`: Playwright's `test`, with the product's sites and factories.
 *
 * Its addresses are read as it runs rather than from the manifest beside it:
 * they are the e2e stage's, and the manifest is the last suite's.
 */
function e2eModule(options: {
	dir: string;
	sites: HarnessSite[];
	auths: AuthClient[];
	databases: DatabaseSource[];
	factories: FactorySource[];
	inboxKey?: string;
}): string {
	const { dir, sites, auths, factories, inboxKey } = options;
	const saved = factories.map(({ file, service }) => ({
		file,
		service,
		database: options.databases.find((one) => one.service === service)!,
	}));
	const signsIn = sites.some(({ definition }) => definition?.signIn);
	const plain = sites.some(({ definition }) => !definition?.signIn);

	const imports = [
		`import { e2eTest${signsIn ? ', type SiteOf' : ''}${plain ? ', type TestSite' : ''} } from '@geekmidas/constructs/testing';`,
		`import { test as base } from '@playwright/test';`,
		...saved.flatMap(({ file, service, database: { id, source } }) => [
			`import { ${source.exportName} as __${id} } from '${specifierFrom(dir, source.file)}';`,
			`import { createFactory as __${service}Factory } from '${specifierFrom(dir, file)}';`,
		]),
		...sites.flatMap(({ id, definition }) =>
			definition
				? [
						`import { ${definition.export} as __${id}Site } from '${specifierFrom(dir, definition.file)}';`,
					]
				: [],
		),
	];
	const siteTypes = sites.map(
		({ id, definition }) =>
			`${propertyOf(id)}: ${definition?.signIn ? `SiteOf<typeof __${id}Site>` : 'TestSite'}`,
	);
	const siteValues = sites.map(
		({ id, definition }) =>
			`		${propertyOf(id)}: { id: ${JSON.stringify(id)}, urlKey: ${JSON.stringify(providedKeyFor(id, 'site', 'url'))}${definition ? `, definition: __${id}Site` : ''} },`,
	);
	const factoryTypes = saved.map(
		({ service, database: { id } }) =>
			`${service}: { database: typeof __${id}; create: typeof __${service}Factory }`,
	);

	return `// Generated by \`gkm test\` from the app's constructs — do not edit.
${imports.join('\n')}

export { expect } from '@playwright/test';

/** \`test\`, for an e2e test: every app running, its rows saved. */
export const test = e2eTest<{ ${siteTypes.join('; ')} }${factoryTypes.length ? `, { ${factoryTypes.join('; ')} }` : ''}>({
	test: base,
	sites: {
${siteValues.join('\n')}
	},
	sessions: [${auths.map(({ id, basePath }) => `{ urlKey: ${JSON.stringify(providedKeyFor(id, 'rest-api', 'url'))}, path: ${JSON.stringify(`${basePath}/get-session`)} }`).join(', ')}],
${inboxKey ? `	inboxKey: ${JSON.stringify(inboxKey)},\n` : ''}${saved.length ? `	factories: {\n${saved.map(({ service, database: { id } }) => `		${service}: { database: __${id}, create: __${service}Factory },`).join('\n')}\n	},\n` : ''}});
`;
}

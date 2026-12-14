import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, parse, posix } from 'node:path';
import { ESM_CJS_COMPAT_BANNER } from '../build/bundler';
import { bundleChunksDir, externalsManifestName } from '../build/native';
import {
	NEXT_ACTIONS_KEY,
	NEXT_DEPLOYMENT_ID_KEY,
} from '../deploy/nextRelease';
import { BUILD_OFFLINE_ENV, IMAGE_BUILD_ENV } from '../exec/imageBuild';
import {
	type ClientTelemetryDefault,
	telemetryArgs,
} from '../generators/clientTelemetry';
import type { CacheBackend, DockerConfig, GkmConfig } from '../types';
import { securityUpdates } from './securityUpdates';

export type PackageManager = 'pnpm' | 'npm' | 'yarn' | 'bun';

/**
 * The turbo every image prunes and builds with when the build root resolves
 * none of its own: a repository without turbo still needs `turbo prune` to
 * cut its slice of the workspace, and an unpinned `turbo` is whatever the
 * registry says on the day of the build.
 */
export const TURBO_VERSION = '2.5.4';

// Alpine supplies the static runner's NGINX package and security updates.
export const STATIC_SITE_IMAGE = 'alpine:3.24.4';

/**
 * The image generated Dockerfiles build on unless one is configured. Pinned to
 * a specific Node release, not the floating `node:26-alpine` tag, so a cached
 * or older image can't put a build below the patched version — and the
 * Dockerfile says which version it runs.
 */
export const DEFAULT_BASE_IMAGE = 'node:26.14.0-alpine';

// Runtime images keep the base release pinned and pick up Alpine security
// updates available when the image is built.
const NODE_RUNNER_PACKAGES = 'apk add --no-cache tini';

// Runners that start with node only need the runtime. npm and npx are
// installed in the build stages and otherwise ship their bundled packages.
const NODE_RUNNER_WITHOUT_NPM = `${NODE_RUNNER_PACKAGES} && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx`;

/**
 * How an image is built: every template prunes the build root to the app's
 * slice, installs it, builds it and copies the result into a runner.
 *
 * Every path is relative to the build root — the directory that holds the
 * lockfile, which is the gkm workspace's root in a project of its own and the
 * monorepo's root when the workspace is nested inside one.
 */
export interface ImageTemplateOptions {
	/** The image the Dockerfile builds; informational. */
	imageName?: string;
	baseImage: string;
	port: number;
	/** The app's directory, relative to the build root. */
	appPath: string;
	/** The app's package, which turbo prunes to. */
	turboPackage: string;
	/** Detected package manager */
	packageManager: PackageManager;
	/**
	 * The exact version the build root's `packageManager` field names. Absent,
	 * the image installs the package manager's latest.
	 */
	packageManagerVersion?: string;
	/** The turbo the build root resolves; `TURBO_VERSION` otherwise. */
	turboVersion?: string;
	/**
	 * Whether the build root is a workspace of packages, which turbo prunes. A
	 * single package is copied whole. Defaults to true.
	 */
	monorepo?: boolean;
	/**
	 * Other packages the slice keeps: a gkm workspace nested in a monorepo is a
	 * package of its own, holding the config and constructs the app is built
	 * from.
	 */
	prunePackages?: string[];
	/** The gkm workspace's root, relative to the build root. Defaults to `.` */
	gkmRoot?: string;
	/**
	 * What under the gkm root the build reads besides the app — its config and
	 * the directories its construct globs start in. `turbo prune` keeps
	 * packages; these are copied beside them.
	 */
	gkmPaths?: string[];
	/**
	 * A site's: the backends whose typed clients it imports, each generated
	 * in the builder — `gkm openapi --app <app>` from the backend's directory
	 * (relative to the build root) — before the site is built.
	 */
	clients?: {
		app: string;
		path: string;
		/**
		 * Whether this client propagates trace context by default — passed as
		 * `--telemetry [rate]`. Off when absent; the site's edge to a
		 * `Telemetry` construct is what sets it.
		 */
		telemetry?: ClientTelemetryDefault;
	}[];
	/**
	 * A backend's: its workspace name, when its directory holds another app.
	 * The build in the image is told which app it is (`gkm build --app`),
	 * since the directory alone names the first, and writes under
	 * `.gkm/server/<app>/`.
	 */
	sharedDirectoryApp?: string;
}

export interface FrontendDockerfileOptions extends ImageTemplateOptions {
	/**
	 * Public URL build args to include in the Dockerfile.
	 * These will be declared as ARG and converted to ENV for the build.
	 * Example: ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_AUTH_URL']
	 */
	publicUrlArgs?: string[];
	/**
	 * The site pre-renders against its stage (`prerender: 'stage'`): its
	 * build is not offline — it runs once the site's APIs are up, and reaches
	 * them — so `GKM_BUILD_OFFLINE` is not set, and the build trusts the root
	 * {@link LOCAL_CA_BUILD_SECRET} hands it, where it is handed one.
	 */
	prerender?: boolean;
}

/**
 * The build secret a site that pre-renders against its stage reads the root
 * certificate of the stage's edge from — gkm's local CA, on the local stage,
 * whose hosts no public root vouches for. A certificate, not a key; a secret
 * only because a build has no other way to be handed a file it should not
 * keep. Absent on a deployed stage, whose certificates are public ones.
 */
export const LOCAL_CA_BUILD_SECRET = 'gkm_local_ca';

/**
 * The build argument naming the deploy a site that pre-renders against its
 * stage is built for — new on every deploy, so the layer that fetches the
 * stage's data is never served from Docker's cache.
 */
export const PRERENDER_RUN_ARG = 'GKM_PRERENDER_RUN';

const LOCKFILES: [string, PackageManager][] = [
	['pnpm-lock.yaml', 'pnpm'],
	['bun.lockb', 'bun'],
	['yarn.lock', 'yarn'],
	['package-lock.json', 'npm'],
];

/**
 * Detect package manager from lockfiles
 * Walks up the directory tree to find lockfile (for monorepos)
 */
export function detectPackageManager(
	cwd: string = process.cwd(),
): PackageManager {
	const lockfile = findLockfilePath(cwd);
	if (!lockfile) return 'pnpm';
	const name = lockfile.slice(dirname(lockfile).length + 1);
	return LOCKFILES.find(([file]) => file === name)?.[1] ?? 'pnpm';
}

/**
 * Find the lockfile path by walking up the directory tree
 * Returns the full path to the lockfile, or null if not found
 */
export function findLockfilePath(cwd: string = process.cwd()): string | null {
	for (const dir of upFrom(cwd)) {
		for (const [lockfile] of LOCKFILES) {
			const lockfilePath = join(dir, lockfile);
			if (existsSync(lockfilePath)) {
				return lockfilePath;
			}
		}
	}
	return null;
}

/**
 * The directory every image is built from: the nearest at or above `cwd`
 * holding a lockfile or a `pnpm-workspace.yaml` — the package manager's root,
 * which is what an install resolves the workspace's dependencies against.
 *
 * In a project of its own that is the gkm workspace's root. A gkm workspace
 * nested inside a monorepo, whose dependencies are the monorepo's
 * `workspace:*` packages, is built from the monorepo's root. `cwd` itself
 * when neither is found.
 */
export function findBuildRoot(cwd: string = process.cwd()): string {
	for (const dir of upFrom(cwd)) {
		if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
		for (const [lockfile] of LOCKFILES) {
			if (existsSync(join(dir, lockfile))) return dir;
		}
	}
	return cwd;
}

/** `cwd` and every directory above it, the filesystem root last. */
function upFrom(cwd: string): string[] {
	const dirs: string[] = [];
	const root = parse(cwd).root;
	let dir = cwd;
	while (dir !== root) {
		dirs.push(dir);
		dir = dirname(dir);
	}
	dirs.push(root);
	return dirs;
}

/** What a build root builds its images with. */
export interface BuildTools {
	packageManager: PackageManager;
	/** From `packageManager` in the build root's package.json, if set. */
	packageManagerVersion?: string;
	/** The turbo the build root resolves, or `TURBO_VERSION`. */
	turboVersion: string;
	/** Whether the build root is a workspace of packages. */
	monorepo: boolean;
}

/** The package manager, its version, turbo's and the shape of a build root. */
export function resolveBuildTools(buildRoot: string): BuildTools {
	const pkg = readJson(join(buildRoot, 'package.json'));
	const packageManager = detectPackageManager(buildRoot);
	const field =
		typeof pkg?.packageManager === 'string' ? pkg.packageManager : '';
	// `pnpm@10.30.1+sha512.…` — the hash is corepack's, the version is ours.
	const match = /^([a-z]+)@(\d[^+\s]*)/.exec(field);
	const packageManagerVersion =
		match && match[1] === packageManager ? match[2] : undefined;

	return {
		packageManager,
		...(packageManagerVersion ? { packageManagerVersion } : {}),
		turboVersion: resolveTurboVersion(buildRoot) ?? TURBO_VERSION,
		monorepo:
			existsSync(join(buildRoot, 'pnpm-workspace.yaml')) ||
			pkg?.workspaces !== undefined,
	};
}

/**
 * The turbo version a build root resolves: what is installed, or what its
 * lockfile pins. Undefined when it has none.
 */
export function resolveTurboVersion(buildRoot: string): string | undefined {
	const installed = readJson(
		join(buildRoot, 'node_modules', 'turbo', 'package.json'),
	);
	if (typeof installed?.version === 'string') return installed.version;

	const read = (file: string) => {
		try {
			return readFileSync(join(buildRoot, file), 'utf-8');
		} catch {
			return undefined;
		}
	};

	const pnpm = read('pnpm-lock.yaml');
	const fromPnpm = pnpm && /^ {2}'?turbo@(\d[^:'(\s]*)'?:/m.exec(pnpm);
	if (fromPnpm) return fromPnpm[1];

	const npm = read('package-lock.json');
	if (npm) {
		const lock = safeParse(npm) as {
			packages?: Record<string, { version?: string }>;
		};
		const version = lock?.packages?.['node_modules/turbo']?.version;
		if (version) return version;
	}

	const yarn = read('yarn.lock');
	const fromYarn =
		yarn && /^"?turbo@[^\n]*:\n\s+version:? "?(\d[^"\s]*)"?/m.exec(yarn);
	if (fromYarn) return fromYarn[1];

	return undefined;
}

function readJson(path: string): Record<string, unknown> | undefined {
	try {
		return safeParse(readFileSync(path, 'utf-8'));
	} catch {
		return undefined;
	}
}

function safeParse(text: string): Record<string, unknown> | undefined {
	try {
		const value = JSON.parse(text);
		return value && typeof value === 'object' ? value : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Get the lockfile name for a package manager
 */
export function getLockfileName(pm: PackageManager): string {
	const lockfileMap: Record<PackageManager, string> = {
		pnpm: 'pnpm-lock.yaml',
		npm: 'package-lock.json',
		yarn: 'yarn.lock',
		bun: 'bun.lockb',
	};
	return lockfileMap[pm];
}

/**
 * Check if we're in a monorepo (lockfile is in a parent directory)
 */
export function isMonorepo(cwd: string = process.cwd()): boolean {
	const lockfilePath = findLockfilePath(cwd);
	if (!lockfilePath) {
		return false;
	}

	// Check if lockfile is in a parent directory (not in cwd)
	const lockfileDir = dirname(lockfilePath);
	return lockfileDir !== cwd;
}

/**
 * Check if turbo.json exists (walks up directory tree)
 */
export function hasTurboConfig(cwd: string = process.cwd()): boolean {
	return upFrom(cwd).some((dir) => existsSync(join(dir, 'turbo.json')));
}

// Node 25 and newer no longer ship Corepack. Keep custom images that
// already have it working and install a pinned release on the default image.
const ENABLE_COREPACK =
	'(command -v corepack > /dev/null || npm install --global --force corepack@0.36.0) && corepack enable';

/** Package manager commands, using the version declared by the project. */
function getPmConfig(pm: PackageManager, version?: string) {
	const configs = {
		pnpm: {
			install: `${ENABLE_COREPACK} && corepack prepare pnpm@${version ?? 'latest'} --activate`,
			lockfile: 'pnpm-lock.yaml',
			// turbo prune writes a lockfile for the slice, not the repository's,
			// so the install cannot be frozen to it.
			installCmd: 'pnpm install',
			cacheTarget: '/root/.local/share/pnpm/store',
			cacheId: 'pnpm',
			run: 'pnpm run',
			dlx: 'pnpm dlx',
		},
		npm: {
			install: version ? `npm install -g npm@${version}` : '',
			lockfile: 'package-lock.json',
			installCmd: 'npm install',
			cacheTarget: '/root/.npm',
			cacheId: 'npm',
			run: 'npm run',
			dlx: 'npx --yes',
		},
		yarn: {
			install: `${ENABLE_COREPACK} && corepack prepare yarn@${version ?? 'stable'} --activate`,
			lockfile: 'yarn.lock',
			installCmd: 'yarn install',
			cacheTarget: '/root/.yarn/cache',
			cacheId: 'yarn',
			run: 'yarn run',
			dlx: 'yarn dlx',
		},
		bun: {
			install: `npm install -g bun@${version ?? 'latest'}`,
			lockfile: 'bun.lockb',
			installCmd: 'bun install',
			cacheTarget: '/root/.bun/install/cache',
			cacheId: 'bun',
			run: 'bun run',
			dlx: 'bunx',
		},
	};
	return configs[pm];
}

/** What every template's first three stages need, resolved from options. */
function layout(options: ImageTemplateOptions) {
	const pm = getPmConfig(options.packageManager, options.packageManagerVersion);
	const turbo = `${pm.dlx} turbo@${options.turboVersion ?? TURBO_VERSION}`;
	const gkmRoot = options.gkmRoot ?? '.';
	return {
		pm,
		turbo,
		installPm: pm.install ? `RUN ${pm.install}` : '',
		monorepo: options.monorepo ?? true,
		gkmRoot,
		/** The app, absolute inside the image. */
		app: `/app/${options.appPath}`.replace(/\/\.$/, ''),
	};
}

/**
 * The pruner stage: the build context cut to the app's slice, in turbo's
 * `out/` layout — `out/json` for the install, `out/full` for the build.
 *
 * `turbo prune` keeps the packages the app depends on and nothing else at
 * the root, so the root's own files (a `tsconfig.base.json` the packages
 * extend, the config their build reads) and what the gkm workspace keeps
 * outside any package are copied in beside them. A single package is copied
 * whole.
 */
/**
 * The Node image every stage builds on, as a build argument: declared before
 * the first `FROM`, so each stage can read it, and defaulted to the configured
 * image. A compose file's `build.args`, or `docker build --build-arg`, picks
 * another version without regenerating the Dockerfile.
 */
function nodeImageArg(options: ImageTemplateOptions): string {
	return `# The Node image; override with --build-arg NODE_IMAGE=node:<version>-alpine
ARG NODE_IMAGE=${options.baseImage}`;
}

function prunerStage(options: ImageTemplateOptions): string {
	const { pm, turbo, installPm, monorepo, gkmRoot } = layout(options);
	const scopes = [options.turboPackage, ...(options.prunePackages ?? [])].join(
		' ',
	);

	if (!monorepo) {
		return `${nodeImageArg(options)}

# Stage 1: The build context, in the layout the stages below read
FROM \${NODE_IMAGE} AS pruner
WORKDIR /app
COPY . .
RUN mkdir -p /tmp/out/json /tmp/out/full && \\
    cp package.json /tmp/out/json/ && \\
    cp ${pm.lockfile} /tmp/out/ && \\
    cp -a . /tmp/out/full/ && \\
    mv /tmp/out ./out`;
	}

	const gkmPaths = options.gkmPaths ?? [];
	const nested = gkmRoot !== '.';
	const dest = nested ? `/app/out/full/${gkmRoot}` : '/app/out/full';
	const copyGkm = gkmPaths.length
		? `

# What the gkm workspace keeps outside any package — its config, the
# directories its constructs are declared in — beside the slice.
RUN ${nested ? `cd ${gkmRoot} && ` : ''}for path in ${gkmPaths.join(' ')}; do \\
      if [ -e "$path" ]; then \\
        mkdir -p "${dest}" && cp -rn "$path" "${dest}/"; \\
      fi; \\
    done`
		: '';

	return `${nodeImageArg(options)}

# Stage 1: Prune the monorepo to the app's slice
FROM \${NODE_IMAGE} AS pruner
WORKDIR /app
${installPm}
COPY . .
RUN ${turbo} prune ${scopes} --docker

# The root's own files — the tsconfig the packages extend, the config their
# build reads — which turbo prune leaves out. What the install itself reads
# (registry config, local tarballs) goes beside the manifests too.
RUN find . -maxdepth 1 -type f ! -name '${pm.lockfile}' ! -name package.json \\
      -exec cp -n {} out/full/ \\; && \\
    for file in .npmrc .yarnrc.yml .pnpmfile.cjs bunfig.toml *.tgz; do \\
      if [ -f "$file" ]; then cp "$file" out/json/; fi; \\
    done${copyGkm}`;
}

/** The deps stage: the slice's dependencies, installed from its lockfile. */
function depsStage(options: ImageTemplateOptions): string {
	const { pm, installPm } = layout(options);
	return `# Stage 2: Install dependencies
FROM \${NODE_IMAGE} AS deps
WORKDIR /app
${installPm}
COPY --from=pruner /app/out/${pm.lockfile} ./
COPY --from=pruner /app/out/json/ ./
RUN --mount=type=cache,id=${pm.cacheId},target=${pm.cacheTarget} \\
    ${pm.installCmd}`;
}

/**
 * The start of the builder stage: the slice's source over its dependencies,
 * and every workspace package the app depends on built from it.
 *
 * Nothing built on the host reaches the image — `.dockerignore` keeps every
 * `dist` out — so a workspace package (a CLI that is a sibling package) is
 * built here: turbo's build of the app's dependencies (`^build`) and nothing
 * else. The root's own `build` script is never run: the slice holds one app,
 * and a root `build` that is `gkm build` (what `gkm init` scaffolds) builds
 * every app the workspace declares, most of which are not in it. The app
 * itself is built after this, by `gkm build` or its framework.
 */
function builderStage(
	options: ImageTemplateOptions,
	extra: { args?: string[] } = {},
): string {
	const { turbo, monorepo } = layout(options);
	const args = extra.args ?? [];
	const argLines = args.length
		? `\n# Build-time args: public values the bundler inlines\n${args.map((a) => `ARG ${a}=""`).join('\n')}\n${args.map((a) => `ENV ${a}=$${a}`).join('\n')}\n`
		: '';
	const scopes = [options.turboPackage, ...(options.prunePackages ?? [])];
	const dependencies = monorepo
		? `\n# The workspace packages the app depends on, built from source.\nRUN ${turbo} run build ${scopes.map((s) => `--filter='${s}^...'`).join(' ')}`
		: '';

	return `# Stage 3: Build
FROM deps AS builder
WORKDIR /app
${argLines}
COPY --from=pruner /app/out/full/ ./${dependencies}`;
}

/**
 * The PATH a command in the app's directory runs with: the app's binaries,
 * then the gkm workspace's, then the root's — a nested workspace's apps
 * declare nothing, and its CLI is installed where its config is.
 */
function binPath(options: ImageTemplateOptions): string {
	const { app, gkmRoot } = layout(options);
	const dirs = [
		`${app}/node_modules/.bin`,
		gkmRoot === '.' ? '' : `/app/${gkmRoot}/node_modules/.bin`,
		'/app/node_modules/.bin',
	].filter(Boolean);
	return `PATH="${[...new Set(dirs)].join(':')}:$PATH"`;
}

/**
 * Run the gkm CLI the app resolves, from the app's directory: node on its
 * `bin/gkm.mjs`, found the way Node resolves a package — up from the app.
 *
 * Not through `node_modules/.bin`: a CLI that is a workspace package has no
 * bin linked, since its files were not there when the slice's dependencies
 * were installed.
 */
function gkmCommand(args: string): string {
	return `GKM_BIN="$(node -e '${FIND_GKM_BIN}')" && node "$GKM_BIN" ${args}`;
}

/** Prints the `bin/gkm.mjs` Node resolves from the cwd, or fails saying so. */
const FIND_GKM_BIN = `let d=process.cwd();const{existsSync:e}=require("fs"),{dirname:u,join:j}=require("path");for(;;){const p=j(d,"node_modules/@geekmidas/cli/bin/gkm.mjs");if(e(p)){console.log(p);break}if(u(d)===d){console.error("@geekmidas/cli is not installed where the app can resolve it");process.exit(1)}d=u(d)}`;

/**
 * What a site's builder does with the gkm workspace it carries, before its
 * framework builds it — all of it inside the image, nothing from the host:
 *
 * - `gkm` on the PATH: the CLI the workspace installs, so a build script that
 *   is `gkm exec -- next build` runs. Resolved from the gkm root rather than
 *   through `node_modules/.bin`, where a CLI that is a workspace package has
 *   no bin linked.
 * - `GKM_IMAGE_BUILD`, which has `gkm exec` inject the build args above — the
 *   stage's public URLs — and never load a secret or resolve a local address.
 * - `GKM_BUILD_OFFLINE`, which tells the site's own code that no stage is
 *   reachable from this build: its APIs are not up yet, so a page that
 *   fetches from them renders on request rather than at build.
 * - each backend's typed client, generated from its endpoints at the
 *   workspace root's `.gkm/client/`, where the site's tsconfig paths point.
 */
function siteWorkspaceSteps(options: FrontendDockerfileOptions): string {
	const { gkmRoot } = layout(options);
	const root = `/app/${gkmRoot}`.replace(/\/\.$/, '');
	const clients = options.clients ?? [];
	const generate = clients.length
		? `

# The typed client of each API this site calls, generated from its endpoints
# into ${gkmRoot === '.' ? '' : `${gkmRoot}/`}.gkm/client/ — offline, with no secret and no container.
RUN ${clients.map(({ app, path, telemetry }) => ['cd', `/app/${path}`, '&&', 'gkm', 'openapi', '--app', app, ...telemetryArgs(telemetry)].join(' ')).join(' && \\\n    ')}`
		: '';

	return `# The gkm CLI the workspace installs, as \`gkm\`
RUN cd ${root} && GKM_BIN="$(node -e '${FIND_GKM_BIN}')" && \\
    { echo '#!/bin/sh'; echo "exec node \\"$GKM_BIN\\" \\"\\$@\\""; } > /usr/local/bin/gkm && \\
    chmod +x /usr/local/bin/gkm

# \`gkm exec\` in this build injects the build args, never a stage's secrets
ENV ${IMAGE_BUILD_ENV}=1
${
	options.prerender
		? `# Built once the site's APIs are up on its stage: it pre-renders from them`
		: `# No stage is reachable from this build: the site's APIs are not up yet
ENV ${BUILD_OFFLINE_ENV}=1`
}${generate}`;
}

/**
 * Build the site with turbo. Loose env mode, so the task sees what the
 * Dockerfile set — the build args, `GKM_IMAGE_BUILD` and `GKM_BUILD_OFFLINE`
 * — whatever the project's turbo.json declares: the image's environment
 * holds nothing else.
 */
function siteBuild(options: FrontendDockerfileOptions): string {
	const { turbo } = layout(options);
	const build = `${turbo} run build --filter='${options.turboPackage}' --env-mode=loose`;
	if (!options.prerender) return `RUN ${build}`;
	// Its APIs answer at their public hosts, behind the stage's certificate:
	// on the local stage that chains to gkm's own root, handed in as a secret.
	// What they answer changes with no change to the source, so each deploy's
	// run is part of the cache key: a cached layer would ship the last data.
	const ca = `/run/secrets/${LOCAL_CA_BUILD_SECRET}`;
	return `ARG ${PRERENDER_RUN_ARG}=""
RUN --mount=type=secret,id=${LOCAL_CA_BUILD_SECRET},required=false \\
    echo "prerendered for: \${${PRERENDER_RUN_ARG}:-any run}" && \\
    if [ -s ${ca} ]; then export NODE_EXTRA_CA_CERTS=${ca}; fi && \\
    ${build}`;
}

/**
 * The encrypted credentials, from a build secret — never an ARG, which is
 * recorded in the image history — written where the build embeds them from.
 * Two lines, ciphertext then IV; absent when the app has no secrets.
 *
 * A BuildKit secret is not part of the cache key, so `GKM_CIPHERTEXT_HASH`
 * (a hash of the ciphertext, not a secret) is: credentials encrypted under a
 * new key rebuild the layer that embeds them.
 */
function credentialsStep(appDir: string, then: string): string {
	return `ARG GKM_CIPHERTEXT_HASH=""
RUN --mount=type=secret,id=gkm_credentials,required=false \\
    echo "credentials: \${GKM_CIPHERTEXT_HASH:-none}" && \\
    if [ -s /run/secrets/gkm_credentials ]; then \\
      mkdir -p ${appDir}/.gkm && \\
      sed -n 1p /run/secrets/gkm_credentials > ${appDir}/.gkm/credentials.enc && \\
      sed -n 2p /run/secrets/gkm_credentials > ${appDir}/.gkm/credentials.iv; \\
    fi && \\
    ${then} && \\
    rm -f ${appDir}/.gkm/credentials.enc ${appDir}/.gkm/credentials.iv`;
}

/**
 * The packages a bundle left out — its native ones, which load a binary built
 * for the platform they were installed on — installed for Linux beside it.
 * `gkm build` records them, at the versions it resolved, in a `package.json`
 * beside the bundle (`externalsManifestName`), so the image installs exactly
 * what the build left out: nothing, for most apps.
 */
function externalsStages(
	distDir: string,
	bundle: string,
): { stage: string; copy: string } {
	return {
		stage: `
# The packages the bundle leaves out, installed for Linux at the versions the
# build resolved — and nothing else.
FROM \${NODE_IMAGE} AS externals
WORKDIR /externals
COPY --from=builder ${distDir}/${externalsManifestName(bundle)} ./package.json
RUN --mount=type=cache,id=npm,target=/root/.npm \\
    npm install --omit=dev --no-package-lock --no-audit --no-fund && \\
    mkdir -p node_modules
`,
		copy: `\nCOPY --from=externals --chown=hono:nodejs /externals/node_modules ./node_modules`,
	};
}

/**
 * Generate .dockerignore file
 *
 * Written at the build root. Nothing built on the host may reach an image —
 * every image builds its packages from source — and nothing secret may reach
 * a build context.
 */
export function generateDockerignore(): string {
	return `# Dependencies: installed in the image, for Linux
**/node_modules
.pnpm-store

# Build output: every image builds from source, never from the host's
**/dist
**/.next
**/.turbo
**/.gkm

# The key gkm build --stage encrypted secrets with: runtime env only, never
# the build context
**/master.key

# gkm compose's stacks: each app's env file holds its stage's secrets
**/.gkm/compose

# IDE and editor
.idea
.vscode
*.swp
*.swo

# Git
.git

# Logs
*.log
npm-debug.log*
pnpm-debug.log*

# Test files
coverage

# Environment files (handle secrets separately)
**/.env
**/.env.*
!**/.env.example

# Docker files (don't copy recursively)
Dockerfile*
docker-compose*
.dockerignore
`;
}

/**
 * Generate docker-entrypoint.sh for custom startup logic
 */
export function generateDockerEntrypoint(): string {
	return `#!/bin/sh
set -e

# Run any custom startup scripts here
# Example: wait for database
# until nc -z $DB_HOST $DB_PORT; do
#   echo "Waiting for database..."
#   sleep 1
# done

# Execute the main command
exec "$@"
`;
}

/**
 * Resolve Docker configuration from GkmConfig with defaults
 */
export function resolveDockerConfig(config: GkmConfig): Required<DockerConfig> {
	const docker = config.docker ?? {};

	return {
		registry: docker.registry ?? '',
		// The project's name, from the config — what somebody types after
		// `docker pull` — never whatever the directory's package.json is called.
		imageName: docker.imageName ?? config.name ?? 'api',
		baseImage: docker.baseImage ?? DEFAULT_BASE_IMAGE,
		port: docker.port ?? 3000,
	};
}

/** A site's root answers its health check. */
function siteHealthcheck(port: number): string {
	return `# A site answers at its root; Docker, and Dokploy, read the container's
# health from it rather than from the process merely running. 127.0.0.1, not
# localhost: the server listens on IPv4, and localhost can resolve to ::1.
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \\
  CMD wget -qO- http://127.0.0.1:${port}/ > /dev/null 2>&1 || exit 1`;
}

/**
 * What every Next build is handed beside its public values: its release, as
 * its `deploymentId`, and the stage's server actions key (`nextBuildValues`).
 * Build args of the builder stage alone — the runner's history has neither,
 * though Next writes the key into the server's manifest it copies.
 */
const NEXT_RELEASE_ARGS = [NEXT_DEPLOYMENT_ID_KEY, NEXT_ACTIONS_KEY];

/**
 * Generate a Dockerfile for Next.js frontend apps using standalone output.
 *
 * Pruned at the build root, Next traces from there, so the standalone
 * server lands at `<appPath>/server.js` under `.next/standalone`.
 * @internal Exported for testing
 */
export function generateNextjsDockerfile(
	options: FrontendDockerfileOptions,
): string {
	const {
		port,
		appPath,
		publicUrlArgs = ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_AUTH_URL'],
	} = options;

	return `# syntax=docker/dockerfile:1
# Next.js standalone Dockerfile, built from a turbo-pruned slice

${prunerStage(options)}

${depsStage(options)}

${builderStage(options, { args: [...publicUrlArgs, ...NEXT_RELEASE_ARGS] })}

${siteWorkspaceSteps(options)}

# Ensure public directory exists (may be empty for scaffolded projects)
RUN mkdir -p ${appPath}/public

ENV NEXT_TELEMETRY_DISABLED=1

# Build the application
${siteBuild(options)}

# The runner needs the standalone server; without it there is nothing to run.
RUN if [ ! -d ${appPath}/.next/standalone ]; then \\
      echo "${appPath}/.next/standalone was not built: set output: 'standalone' in next.config so the image can run the app without node_modules." >&2; \\
      exit 1; \\
    fi

# Stage 4: Production
FROM \${NODE_IMAGE} AS runner

WORKDIR /app

# Install tini for proper signal handling
${securityUpdates(NODE_RUNNER_WITHOUT_NPM)}

# Create non-root user
RUN addgroup --system --gid 1001 nodejs && \\
    adduser --system --uid 1001 nextjs

# Set environment
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=${port}
ENV HOSTNAME="0.0.0.0"

# The standalone server, with its static files and public directory beside it
COPY --from=builder --chown=nextjs:nodejs /app/${appPath}/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/${appPath}/.next/static ./${appPath}/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/${appPath}/public ./${appPath}/public

USER nextjs

EXPOSE ${port}

${siteHealthcheck(port)}

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "${appPath}/server.js"]
`;
}

/**
 * Where Next's prerender manifest is in the image {@link
 * generateNextjsDockerfile} builds: the standalone output is copied to the
 * runner's `/app`, and the app's `.next/` — its manifests among them — sits
 * beside its `server.js`, at `appPath` under it.
 */
export function nextPrerenderManifest(appPath: string): string {
	return posix.join('/app', appPath, '.next', 'prerender-manifest.json');
}

/**
 * Generate a Dockerfile for a gkm backend: pruned, installed, and bundled by
 * `gkm build --provider server --production` inside the image. The runner is
 * `server.mjs` and its chunks — plus the packages the bundle leaves out, which
 * is none unless it uses one with native code.
 * @internal Exported for testing
 */
export function generateBackendDockerfile(
	options: ImageTemplateOptions & {
		healthCheckPath?: string;
		/** The cache backend the entry registers, where not the target's. */
		cache?: CacheBackend;
	},
): string {
	return gkmBundleDockerfile(options, {
		title: 'Backend Dockerfile',
		bundle: 'server.mjs',
		as: 'server.mjs',
		expose: true,
	});
}

/** The port a worker answers its health check on, inside its container. */
export const WORKER_PORT = 3000;

/** The port a processor unit answers on, inside its container. */
export const PROCESSOR_PORT = 3000;

/**
 * A Worker's image: the same build as its host app's backend — a pruned
 * slice, `gkm build --provider server --production` in the image, with the
 * encrypted credentials from the `gkm_credentials` secret — and a runner that
 * is the worker's bundle alone. It publishes nothing: its one route is the
 * health check the HEALTHCHECK asks.
 * @internal Exported for testing
 */
export function generateWorkerDockerfile(
	options: ImageTemplateOptions & {
		/** The worker's construct id, for the comment. */
		worker: string;
		/** Its bundle under the host app's `.gkm/server/dist`. */
		bundle: string;
		healthCheckPath?: string;
		/** The cache backend the entry registers, where not the target's. */
		cache?: CacheBackend;
	},
): string {
	return gkmBundleDockerfile(options, {
		title: `Worker Dockerfile (${options.worker})`,
		bundle: options.bundle,
		as: 'worker.mjs',
		expose: false,
	});
}

/**
 * A file server's processor unit: its host app's build, and the unit's bundle
 * as the runner. Its native packages — `sharp` — are installed for the image's
 * platform beside the bundle, at the versions the build resolved, as for
 * every bundle.
 */
export function generateProcessorDockerfile(
	options: ImageTemplateOptions & {
		/** The file server's surface id, for the comment. */
		fileServer: string;
		/** Its bundle under the host app's `.gkm/server/dist`. */
		bundle: string;
		healthCheckPath?: string;
		cache?: CacheBackend;
	},
): string {
	return gkmBundleDockerfile(options, {
		title: `Processors Dockerfile (${options.fileServer})`,
		bundle: options.bundle,
		as: 'processors.mjs',
		expose: true,
	});
}

function gkmBundleDockerfile(
	options: ImageTemplateOptions & {
		healthCheckPath?: string;
		cache?: CacheBackend;
	},
	runner: { title: string; bundle: string; as: string; expose: boolean },
): string {
	const { port, healthCheckPath = '/health' } = options;
	const { app } = layout(options);
	// Where `gkm build` leaves the bundles: its own tree, for an app sharing
	// its directory with another.
	const shared = options.sharedDirectoryApp;
	const dist = `${app}/.gkm/server${shared ? `/${shared}` : ''}/dist`;
	const externals = externalsStages(dist, runner.bundle);
	// Under its own name, not the runner's: the entry imports it by that.
	const chunks = bundleChunksDir(runner.bundle);

	return `# syntax=docker/dockerfile:1
# ${runner.title}: a turbo-pruned slice, bundled by gkm build in the image

${prunerStage(options)}

${depsStage(options)}

${builderStage(options)}

# Bundle the production server, with the encrypted credentials embedded
${credentialsStep(app, `cd ${app} && ${gkmCommand(`build --provider server --production${shared ? ` --app ${shared}` : ''}${options.cache ? ` --cache ${options.cache}` : ''}`)}`)}
${externals.stage}
# Production
FROM \${NODE_IMAGE} AS runner

WORKDIR /app

${securityUpdates(NODE_RUNNER_WITHOUT_NPM)}

RUN addgroup --system --gid 1001 nodejs && \\
    adduser --system --uid 1001 hono

# The bundled ${runner.as.replace(/\.mjs$/, '')}, and the chunks it loads as constructs need them
COPY --from=builder --chown=hono:nodejs ${dist}/${runner.bundle} ./${runner.as === runner.bundle ? '' : runner.as}
COPY --from=builder --chown=hono:nodejs ${dist}/${chunks} ./${chunks}${externals.copy}

ENV NODE_ENV=production
ENV PORT=${port}

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \\
  CMD wget -qO- http://localhost:${port}${healthCheckPath} > /dev/null 2>&1 || exit 1

USER hono
${runner.expose ? `\nEXPOSE ${port}\n` : ''}
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "${runner.as}"]
`;
}

/**
 * Options for entry-based Dockerfile generation.
 */
export interface EntryDockerfileOptions extends ImageTemplateOptions {
	/** Entry file path relative to app path (e.g., './src/index.ts') */
	entry: string;
	/** Health check path (default: '/health') */
	healthCheckPath?: string;
}

/**
 * Generate a Dockerfile for apps with a custom entry point.
 * Uses esbuild to bundle the entry point into dist/index.mjs with all dependencies.
 * This is used for apps that don't use gkm routes (e.g., Better Auth servers).
 * @internal Exported for testing
 */
export function generateEntryDockerfile(
	options: EntryDockerfileOptions,
): string {
	const { port, entry, healthCheckPath = '/health' } = options;
	const { app } = layout(options);

	const esbuild = (defines: string) =>
		`esbuild ${entry} --bundle --platform=node --target=node26 --format=esm \\
        --outfile=dist/index.mjs --packages=bundle \\
        --banner:js='${ESM_CJS_COMPAT_BANNER}'${defines}`;

	return `# syntax=docker/dockerfile:1
# Entry-based Dockerfile: a turbo-pruned slice, bundled by esbuild in the image

${prunerStage(options)}

${depsStage(options)}

${builderStage(options)}

# Bundle the entry point with every dependency (dist/index.mjs), embedding the
# encrypted credentials when there are any.
ARG GKM_CIPHERTEXT_HASH=""
RUN --mount=type=secret,id=gkm_credentials,required=false \\
    echo "credentials: \${GKM_CIPHERTEXT_HASH:-none}" && \\
    cd ${app} && export ${binPath(options)} && \\
    if [ -s /run/secrets/gkm_credentials ]; then \\
      CREDS=$(sed -n 1p /run/secrets/gkm_credentials) && \\
      IV=$(sed -n 2p /run/secrets/gkm_credentials) && \\
      ${esbuild(` \\
        --define:__GKM_ENCRYPTED_CREDENTIALS__="\\"$CREDS\\"" \\
        --define:__GKM_CREDENTIALS_IV__="\\"$IV\\""`)}; \\
    else \\
      ${esbuild('')}; \\
    fi

# Production
FROM \${NODE_IMAGE} AS runner

WORKDIR /app

${securityUpdates(NODE_RUNNER_WITHOUT_NPM)}

RUN addgroup --system --gid 1001 nodejs && \\
    adduser --system --uid 1001 app

# Copy bundled output only (no node_modules needed - fully bundled)
COPY --from=builder --chown=app:nodejs ${app}/dist/index.mjs ./

ENV NODE_ENV=production
ENV PORT=${port}

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \\
  CMD wget -qO- http://localhost:${port}${healthCheckPath} > /dev/null 2>&1 || exit 1

USER app

EXPOSE ${port}

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "index.mjs"]
`;
}

/**
 * Generate a Dockerfile for Node-based SSR web frameworks (TanStack Start,
 * Remix). Builds with turbo, then runs the framework's production start
 * script.
 *
 * Public URL build args are declared so framework bundlers (Vite, Vinxi)
 * can inline them at build time. Per-framework prefix is the caller's job.
 * @internal Exported for testing
 */
export function generateNodeWebDockerfile(
	options: FrontendDockerfileOptions,
): string {
	const { port, appPath } = options;

	return `# syntax=docker/dockerfile:1
# Node SSR web Dockerfile (TanStack Start / Remix), from a turbo-pruned slice

${prunerStage(options)}

${depsStage(options)}

${builderStage(options, { args: options.publicUrlArgs ?? [] })}

${siteWorkspaceSteps(options)}

${siteBuild(options)}

FROM \${NODE_IMAGE} AS runner
WORKDIR /app
${securityUpdates(NODE_RUNNER_PACKAGES)}
RUN addgroup --system --gid 1001 nodejs && \\
    adduser --system --uid 1001 app

# Copy the whole built workspace — frameworks differ on output paths
COPY --from=builder --chown=app:nodejs /app/ ./

ENV NODE_ENV=production
ENV PORT=${port}
ENV HOSTNAME="0.0.0.0"

USER app
EXPOSE ${port}

${siteHealthcheck(port)}

ENTRYPOINT ["/sbin/tini", "--"]
# npm ships with node, and runs the start script whichever package manager
# installed it: the runner needs no other.
CMD ["sh", "-c", "cd ${appPath} && npm start"]
`;
}

/**
 * Generate a Dockerfile for Vite SPA apps. Builds the static bundle with
 * turbo, then serves it with NGINX: Vite's hashed `/assets/*` cached for a
 * year, everything else — `index.html`, and every deep link that falls back
 * to it — revalidated on each request.
 * @internal Exported for testing
 */
export function generateViteStaticDockerfile(
	options: FrontendDockerfileOptions,
): string {
	const { port, appPath } = options;

	return `# syntax=docker/dockerfile:1
# Vite SPA Dockerfile — a turbo-pruned slice built to static files, served by NGINX

${prunerStage(options)}

${depsStage(options)}

${builderStage(options, { args: options.publicUrlArgs ?? [] })}

${siteWorkspaceSteps(options)}

${siteBuild(options)}

FROM ${STATIC_SITE_IMAGE} AS runner

${securityUpdates(`apk add --no-cache nginx nginx-mod-http-zstd && \\
    addgroup -S -g 1001 site && adduser -S -u 1001 -G site site && \\
    chown -R site:site /var/lib/nginx`)}

COPY <<'EOF' /etc/nginx/nginx.conf
include /etc/nginx/modules/10_http_zstd.conf;
worker_processes auto;
pid /tmp/nginx.pid;
error_log stderr;

events {}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    access_log /dev/stdout;

    gzip on;
    gzip_vary on;
    gzip_types text/css application/javascript application/json image/svg+xml application/wasm;
    zstd on;
    zstd_types text/css application/javascript application/json image/svg+xml application/wasm;

    server {
        listen ${port};
        listen [::]:${port};
        root /srv;

        # Vite hashes /assets/ filenames. A missing asset is a 404.
        location /assets/ {
            add_header Cache-Control "public, max-age=31536000, immutable";
            try_files $uri =404;
        }

        # Revalidate both the entry page and client-side routes.
        location / {
            add_header Cache-Control "no-cache";
            try_files $uri /index.html;
        }
    }
}
EOF

COPY --from=builder /app/${appPath}/dist /srv

USER site

EXPOSE ${port}

${siteHealthcheck(port)}

CMD ["nginx", "-e", "stderr", "-g", "daemon off;"]
`;
}

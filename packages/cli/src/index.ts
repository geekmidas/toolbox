#!/usr/bin/env -S npx tsx

import { resolve } from 'node:path';
import { Command, Option } from 'commander';
import pkg from '../package.json';
import { loginCommand, logoutCommand, whoamiCommand } from './auth';
import {
	backupListCommand,
	backupNowCommand,
	backupRestoreCommand,
} from './backups/commands';
import {
	buildCommand,
	isMainProvider,
	UnknownBuildProvider,
	UnknownCacheBackend,
} from './build/index';
import { cloudLoginCommand, isLoginService } from './clouds/login';
import { type ComposeOptions, composeCommand } from './compose/index';
import { findWorkspaceRoot } from './config';
import { enableDebug, exitWithError } from './debug';
import { assertDevServicesFlag } from './deploy/devServices';
import { deployInitCommand, deployListCommand } from './deploy/init';
import {
	stateDiffCommand,
	stateHistoryCommand,
	statePullCommand,
	statePushCommand,
	stateShowCommand,
	stateUnlockCommand,
} from './deploy/state-commands';
import { devCommand, execCommand } from './dev/index';
import {
	IMAGE_SCAN_SEVERITIES,
	type ImageScanOptions,
	imageScanOptions,
} from './docker/imageScan';
import { type DockerOptions, dockerCommand } from './docker/index';
import { type InitOptions, initCommand } from './init/index';
import { openapiCommand, parseTelemetryFlag } from './openapi';
import {
	type SecretsShowOptions,
	secretsImportCommand,
	secretsInitCommand,
	secretsRotateCommand,
	secretsSetCommand,
	secretsShowCommand,
	secretsUnsetCommand,
} from './secrets';
import type { SecretServiceName } from './secrets/types';
import { type SetupOptions, setupCommand } from './setup/index';
import { type TestOptions, testCommand } from './test/index';
import { trustCommand } from './trust/index';
import { isCacheBackend } from './types';
import { type UpgradeOptions, upgradeCommand } from './upgrade/index';

const program = new Command();

function imageBuildCommand(name: string): Command {
	return program
		.command(name)
		.option('--skip-image-scan', 'Skip vulnerability scans for built images')
		.option('--skip-scan-error', 'Warn and continue if the image scan fails')
		.option(
			'--notify-image-scan',
			'Warn and continue when vulnerabilities are found',
		)
		.addOption(
			new Option(
				'--image-scan-severity <severity>',
				'Minimum vulnerability severity (default: high)',
			).choices(IMAGE_SCAN_SEVERITIES),
		);
}

function requireStage(command: Command): void {
	if (command.opts().stage === undefined) {
		command.error("error: required option '--stage <stage>' not specified", {
			code: 'commander.missingMandatoryOptionValue',
		});
	}
}

program
	.name('gkm')
	.description('GeekMidas backend framework CLI')
	.version(pkg.version)
	.option('--cwd <path>', 'Change working directory')
	.option('--debug', 'Enable debug mode (verbose errors with stack traces)')
	.option('--profile <profile>', "AWS profile for the stage's account")
	.option(
		'--project <project>',
		"Google Cloud project for the stage's Google providers",
	)
	.option(
		'--stage <stage>',
		'Stage to use (required by deployment and other stage-specific commands)',
	)
	.configureHelp({ showGlobalOptions: true })
	.hook('preAction', (root, command) => {
		const { debug, profile, project, stage } = root.opts<{
			debug?: boolean;
			profile?: string;
			project?: string;
			stage?: string;
		}>();
		if (debug) enableDebug();
		// Commander keeps global options off the subcommand's action options.
		if (profile !== undefined) command.setOptionValue('profile', profile);
		if (project !== undefined) command.setOptionValue('project', project);
		if (stage !== undefined) command.setOptionValue('stage', stage);
	});

program
	.command('init')
	.description('Scaffold a new project')
	.argument('[name]', 'Project name')
	.option(
		'--template <template>',
		'Project template (minimal, api, fullstack, serverless, worker)',
	)
	.option('--skip-install', 'Skip dependency installation', false)
	.option('-y, --yes', 'Skip prompts, use defaults', false)
	.option('--monorepo', 'Setup as monorepo with packages/models', false)
	.option('--api-path <path>', 'API app path in monorepo (default: apps/api)')
	.option('--pm <manager>', 'Package manager (pnpm, npm, yarn, bun)')
	.option('--deploy <target>', 'Where it deploys (dokploy, compose, sst, none)')
	.option('--region <region>', 'AWS region for an SST deploy (e.g. eu-west-1)')
	.option(
		'--registry <registry>',
		'Container registry for a compose deploy (e.g. ghcr.io/acme)',
	)
	.option(
		'--stages <names>',
		'Deployed stages, comma-separated (e.g. staging,prod)',
	)
	.option('--protected-stage <name>', 'Which deployed stage is production')
	.option('--local-stage <name>', 'What gkm dev runs as (e.g. dev)')
	.option(
		'--web <framework>',
		'Fullstack: what the web site and admin panel use (nextjs, tanstack-start)',
	)
	.option(
		'--mobile-app',
		'Fullstack: include the Expo app and its store-reviewer site',
	)
	.option('--no-mobile-app', 'Fullstack: no mobile app')
	.option(
		'--admin-email <email>',
		'Fullstack: who the seeds make the first Super admin',
	)
	.action(async (name: string | undefined, options: InitOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await initCommand(name, options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('trust')
	.description(
		"Trust gkm's local certificate authority, so a browser accepts local https",
	)
	.option('--dry-run', 'Print the commands instead of running them')
	.action(async (options: { dryRun?: boolean }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await trustCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('setup')
	.description(
		"Set this machine up for the workspace, once: the local stage's secrets and containers. A deployed stage's resources are created by its deploy",
	)
	.option('--force', 'Regenerate secrets even if they exist')
	.option('--skip-docker', 'Skip starting Docker services')
	.option('-y, --yes', 'Skip prompts')
	.action(async (options: SetupOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await setupCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('build')
	.description('Build handlers and the manifest from declared constructs')
	.option(
		'--provider <provider>',
		'Build for aws or server (default: where gkm.config.ts deploys)',
	)
	.option(
		'--enable-openapi',
		'Enable OpenAPI documentation generation for server builds',
	)
	.option('--production', 'Build for production (no dev tools, bundled output)')
	.option('--skip-bundle', 'Skip bundling step in production build')
	.option(
		'--app <name>',
		'Build this workspace app, where its directory holds more than one',
	)
	// Written by the Dockerfiles `gkm compose` generates, whose stack runs its
	// own Redis: not a choice a project makes, so not in the help.
	.addOption(
		new Option(
			'--cache <backend>',
			'Register the drivers for this cache backend rather than the target default',
		).hideHelp(),
	)
	.action(
		async (options: {
			provider?: string;
			cache?: string;
			enableOpenapi?: boolean;
			production?: boolean;
			skipBundle?: boolean;
			stage?: string;
			profile?: string;
			app?: string;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}

				if (
					options.provider !== undefined &&
					!isMainProvider(options.provider)
				) {
					throw new UnknownBuildProvider(options.provider);
				}
				if (options.cache !== undefined && !isCacheBackend(options.cache)) {
					throw new UnknownCacheBackend(options.cache);
				}

				await buildCommand({
					...(options.provider ? { provider: options.provider } : {}),
					...(options.cache ? { cache: options.cache } : {}),
					...(options.app ? { app: options.app } : {}),
					enableOpenApi: options.enableOpenapi || false,
					production: options.production || false,
					skipBundle: options.skipBundle || false,
					stage: options.stage,
					...(options.profile ? { profile: options.profile } : {}),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('dev')
	.description(
		'Reconcile constructs and start the dev server with automatic reload',
	)
	.option('-p, --port <port>', 'Port to run the development server on')
	.option('--entry <file>', 'Entry file to run (bypasses gkm config)')
	.option('--watch', 'Watch for file changes (default: true with --entry)')
	.option('--no-watch', 'Disable file watching')
	.option(
		'--enable-openapi',
		'Enable OpenAPI documentation for development server',
		true,
	)
	.option('--migrate', 'Apply pending migrations before the apps start')
	.option('--seed', 'Migrate, then run the seeds, before the apps start')
	.option(
		'--fake',
		'Call each external API’s fake (test/fakes/<id>.ts) instead of the provider',
	)
	.option(
		'--no-subscribers',
		'Run no topic subscribers: nothing is subscribed, polled or pushed to',
	)
	.action(
		async (options: {
			port?: string;
			entry?: string;
			watch?: boolean;
			enableOpenapi?: boolean;
			migrate?: boolean;
			seed?: boolean;
			fake?: boolean;
			subscribers?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}

				await devCommand({
					// Unset without `--port`, so an app in a workspace gets the port the
					// workspace gave it. Defaulting to 3000 here meant every app asked
					// for 3000, and the first to start took it from the others.
					port: options.port ? Number.parseInt(options.port, 10) : undefined,
					portExplicit: !!options.port,
					enableOpenApi: options.enableOpenapi ?? true,
					entry: options.entry,
					watch: options.watch,
					migrate: options.migrate,
					seed: options.seed,
					fake: options.fake,
					subscribers: options.subscribers,
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('dev:credentials')
	.description(
		"Print each local service's address and login — Postgres, MinIO, Mailpit, Redis, … — without starting anything",
	)
	.option('--json', 'Print them as JSON, for a script')
	.action(async (options: { json?: boolean }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			const { devCredentialsCommand } = await import('./dev/credentials.js');
			await devCredentialsCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('exec')
	.description('Run a command with secrets injected into Credentials')
	.argument('<command...>', 'Command to run (use -- before command)')
	.option('-y, --yes', 'Run against a protected stage without asking')
	.option(
		'--ssh-user <user>',
		"SSH login for the stage's server (default: deploy.compose.server.<stage>.user)",
	)
	.action(
		async (
			commandArgs: string[],
			options: {
				stage?: string;
				profile?: string;
				yes?: boolean;
				sshUser?: string;
			},
		) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await execCommand(commandArgs, options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('db:tunnel')
	.description(
		"Open an SSH tunnel to a deployed compose stage's Postgres and print each database's owner login, until Ctrl-C",
	)
	.argument('[construct]', 'Only this database construct, by name')
	.hook('preAction', requireStage)
	.option('-y, --yes', 'Open it on a protected stage without asking')
	.option(
		'--ssh-user <user>',
		"SSH login for the stage's server (default: deploy.compose.server.<stage>.user)",
	)
	.action(
		async (
			construct: string | undefined,
			options: {
				stage: string;
				profile?: string;
				yes?: boolean;
				sshUser?: string;
			},
		) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				const { dbTunnel } = await import('./exec/dbTunnel.js');
				await dbTunnel({ ...options, ...(construct ? { construct } : {}) });
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('eas:sync')
	.description(
		"Set up a mobile app's EAS project for a deployed stage: its eas.json profiles, and its public values in the stage's EAS environment",
	)
	.hook('preAction', requireStage)
	.option(
		'--app <app>',
		'The mobile app (default: the one here, or the only one)',
	)
	.option('--dry-run', 'Say what would be written, and write nothing')
	.action(
		async (options: {
			stage: string;
			app?: string;
			profile?: string;
			dryRun?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				const { easSync } = await import('./mobile/eas.js');
				await easSync(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('publish')
	.description(
		'Ship a mobile app for a deployed stage: sync its EAS project, then an update when a store build has its native code, a store build submitted to the stores when none does',
	)
	.hook('preAction', requireStage)
	.option(
		'--app <app>',
		'The mobile app (default: the one here, or the only one)',
	)
	.option('--platform <platform>', 'ios, android or all', 'all')
	.option('--build', 'A store build, whatever the fingerprint says')
	.option('--update', 'An update, whatever the fingerprint says')
	.option('--wait', 'Wait for a build to finish, and submit, on EAS')
	.option(
		'--message <message>',
		"An update's message (default: the commit's subject)",
	)
	.option('--dry-run', 'Say what would be released, and release nothing')
	.action(
		async (options: {
			stage: string;
			app?: string;
			platform: 'ios' | 'android' | 'all';
			build?: boolean;
			update?: boolean;
			wait?: boolean;
			message?: string;
			profile?: string;
			dryRun?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				const { publish, PublishModeConflict } = await import(
					'./mobile/publish.js'
				);
				if (options.build && options.update) throw new PublishModeConflict();
				const { build, update, ...rest } = options;
				await publish({
					...rest,
					...(build ? { mode: 'build' as const } : {}),
					...(update ? { mode: 'update' as const } : {}),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('test')
	.description('Run tests with secrets loaded from environment')
	.option('--run', 'Run tests once without watch mode')
	.option('--shard <index/total>', 'Run one Vitest file shard')
	.option('--watch', 'Enable watch mode')
	.option('--coverage', 'Generate coverage report')
	.option('--ui', "Open the runner's UI")
	.option(
		'--e2e',
		'Start every app on a stage of its own and run the .e2e.ts files against them, in Chrome',
	)
	.option(
		'--auto-setup',
		'Generate a fresh stage (secrets + key) from the workspace config when none exists (for CI; also via GKM_AUTO_SETUP)',
	)
	.option(
		'--prepare',
		'Write the test manifest and #test harness, then stop — for a typecheck that runs before the suite',
	)
	.option(
		'--setup',
		'Reconcile, migrate and seed the test stage and write the harness, then stop — what @geekmidas/cli/vitest runs',
	)
	.option(
		'--teardown',
		"Drop the test stage's databases the last setup created, then stop — what @geekmidas/cli/vitest runs when the suite ends",
	)
	.argument('[pattern]', 'Pattern to filter tests')
	.action(async (pattern: string | undefined, options: TestOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await testCommand({ ...options, pattern });
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('migrate')
	.description(
		"Apply each database construct's migrations from db/<construct>/migrations/, as its owner",
	)
	.argument('[construct]', 'Only this construct, by name')
	.action(
		async (construct: string | undefined, options: { stage?: string }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { migrateCommand } = await import('./migrate/index.js');
				await migrateCommand({
					...options,
					...(construct ? { construct } : {}),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('seed')
	.description(
		"Migrate, then run each database construct's seeds from db/<construct>/seeds/, as its owner",
	)
	.argument('[construct]', 'Only this construct, by name')
	.action(
		async (construct: string | undefined, options: { stage?: string }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { seedCommand } = await import('./migrate/index.js');
				await seedCommand({
					...options,
					...(construct ? { construct } : {}),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('migration')
	.description(
		"Write a construct's next migration: an empty one for a database, the schema change for an auth server",
	)
	.argument('<construct>', 'The construct, by name')
	.argument('[name]', 'What the migration is called')
	.action(async (construct: string, name: string | undefined) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			const { migrationCommand } = await import('./migrate/index.js');
			await migrationCommand({ construct, ...(name ? { name } : {}) });
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('cron')
	.description('Manage cron jobs')
	.action(() => {
		const globalOptions = program.opts();
		if (globalOptions.cwd) {
			process.chdir(globalOptions.cwd);
		}
		process.stdout.write('Cron management - coming soon\n');
	});

program
	.command('function')
	.description('Manage serverless functions')
	.action(() => {
		const globalOptions = program.opts();
		if (globalOptions.cwd) {
			process.chdir(globalOptions.cwd);
		}
		process.stdout.write('Serverless function management - coming soon\n');
	});

program
	.command('api')
	.description('Manage REST API endpoints')
	.action(() => {
		const globalOptions = program.opts();
		if (globalOptions.cwd) {
			process.chdir(globalOptions.cwd);
		}
		process.stdout.write('REST API management - coming soon\n');
	});

program
	.command('openapi')
	.description('Generate OpenAPI specification from endpoints')
	.option(
		'--app <name>',
		'Workspace mode: generate for a single named backend app',
	)
	.option(
		'--telemetry [sampleRate]',
		"Generated clients send W3C trace context to their API by default, at the stage's sample rate (0-1, default 1)",
	)
	.action(
		async (options: {
			app?: string;
			telemetry?: boolean | string;
			stage?: string;
			profile?: string;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const telemetry = parseTelemetryFlag(options.telemetry);
				await openapiCommand({
					app: options.app,
					stage: options.stage,
					profile: options.profile,
					...(telemetry !== undefined ? { telemetry } : {}),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

imageBuildCommand('docker')
	.description('Generate Docker deployment files')
	.option('--build', 'Build Docker image after generating files')
	.option('--push', 'Push image to registry after building')
	.option('--tag <tag>', 'Image tag', 'latest')
	.option('--registry <registry>', 'Container registry URL')
	.action(async (options: DockerOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await dockerCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

imageBuildCommand('compose')
	.description(
		"Run the workspace's APIs and sites for a stage as one Docker Compose stack behind Caddy",
	)
	.hook('preAction', requireStage)
	.option(
		'--tag <tag>',
		'Run the images CI pushed at this tag (sites: <tag>-<stage>); nothing is built',
	)
	.option('--build', 'Build images from this checkout, tagged with the commit')
	.option('--pull', 'Pull images (at --tag, or latest) rather than build them')
	.option(
		'--push',
		'With --build: push every image to deploy.registry and start nothing (for CI)',
	)
	.option(
		'--check',
		"With --build: start every image here with the stage's secrets and backing services, and fail unless each turns healthy — before --push pushes anything. A deployed stage that is not protected",
	)
	.option(
		'--digests-file <path>',
		'With --push: write each image as <ref>@sha256:… (JSON). With --tag: run the images at those digests',
	)
	.option('--dry-run', 'Write the files and print the plan; start nothing')
	.option('--down', "Stop the stage's stack (its volumes are kept)")
	.option(
		'--destroy',
		"Delete everything the stage's deploys made: its stack and volumes, and the AWS resources and DNS records gkm made. Asks you to type the project's name; no flag skips it",
	)
	.option(
		'--secrets',
		"With --destroy: delete the stage's secrets too (kept otherwise)",
	)
	.option(
		'--allow-dev-services',
		"Deployed stage: run the dev service (MinIO, Mailpit) for every bucket and mail the stage doesn't account for. Not production-grade",
	)
	.option(
		'--skip-dns',
		"Deployed stage: neither write the public hosts' DNS records nor check they point at GKM_SERVER_IPV4 (a CDN or proxy in front, or records written elsewhere)",
	)
	.option(
		'--rotate-keys',
		'Deployed stage: each provider issues its runtime keys a successor (the old one is deleted by the next deploy)',
	)
	.option(
		'--retire-old-keys',
		'Deployed stage: delete a rotated-out key now instead of on the next deploy',
	)
	.action(async (options: ComposeOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await composeCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

imageBuildCommand('prepack')
	.description('Generate Docker files for production deployment')
	.option('--build', 'Build Docker image after generating files')
	.option('--push', 'Push image to registry after building')
	.option('--tag <tag>', 'Image tag', 'latest')
	.option('--registry <registry>', 'Container registry URL')
	.action(async (options: DockerOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}

			await dockerCommand({
				build: options.build,
				...imageScanOptions(options),
				push: options.push,
				tag: options.tag,
				registry: options.registry,
			});
		} catch (error) {
			exitWithError(error);
		}
	});

// Secrets management commands
program
	.command('secrets:init')
	.description('Initialize secrets for a deployment stage')
	.hook('preAction', requireStage)
	.option('--force', 'Overwrite existing secrets')
	.action(
		async (options: { stage: string; profile?: string; force?: boolean }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await secretsInitCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:set')
	.description('Set a custom secret for a stage')
	.argument('<key>', 'Secret key (e.g., API_KEY)')
	.argument('[value]', 'Secret value (reads from stdin if omitted)')
	.hook('preAction', requireStage)
	.action(
		async (
			key: string,
			value: string | undefined,
			options: { stage: string; profile?: string },
		) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await secretsSetCommand(key, value, options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:unset')
	.description('Remove a custom secret from a stage')
	.argument('<key>', 'Secret key (e.g., API_KEY)')
	.hook('preAction', requireStage)
	.action(async (key: string, options: { stage: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await secretsUnsetCommand(key, options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('secrets:add')
	.description(
		"Build the keys a stage must be given — buckets, mail, file servers, third parties' credentials — across every app",
	)
	.hook('preAction', requireStage)
	.option('-c, --construct <name>', 'Set credentials for one ExternalApi')
	.option('--missing', 'Only the keys the stage has not set')
	.option('--json', 'Print the keys as JSON and ask nothing')
	.action(
		async (options: {
			stage: string;
			profile?: string;
			construct?: string;
			missing?: boolean;
			json?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { secretsAddCommand } = await import('./secrets/add');
				await secretsAddCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:pull')
	.description('Copy credentials from a deployed stage to the local stage')
	.hook('preAction', requireStage)
	.option('--overwrite', 'Replace existing local credential values')
	.action(
		async (options: {
			stage: string;
			overwrite?: boolean;
			profile?: string;
		}) => {
			try {
				const { secretsPullCommand } = await import('./secrets/pull');
				await secretsPullCommand({
					...options,
					cwd: program.opts().cwd ?? process.cwd(),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('encryption:rotate')
	.description(
		"Add a new current key to an Encryption construct's keyring on a server stage",
	)
	.argument('<construct>', 'The Encryption construct (e.g. Pii)')
	.hook('preAction', requireStage)
	.action(
		async (construct: string, options: { stage: string; profile?: string }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { encryptionRotateCommand } = await import(
					'./encryption/index.js'
				);
				await encryptionRotateCommand(construct, options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('encryption:retire')
	.description(
		"Remove an old key from an Encryption construct's keyring, once nothing is under it",
	)
	.argument('<construct>', 'The Encryption construct (e.g. Pii)')
	.argument('<key>', 'The key to retire (e.g. k1)')
	.hook('preAction', requireStage)
	.action(
		async (
			construct: string,
			key: string,
			options: { stage: string; profile?: string },
		) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { encryptionRetireCommand } = await import(
					'./encryption/index.js'
				);
				await encryptionRetireCommand(construct, key, options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:show')
	.description('Show secrets for a stage')
	.hook('preAction', requireStage)
	.addOption(
		new Option(
			'-c, --construct <name>',
			'Show a construct’s stored values',
		).conflicts('id'),
	)
	.option('--id <key>', 'Show one secret by its stored key')
	.option('--reveal', 'Show actual secret values (not masked)')
	.action(async (options: SecretsShowOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await secretsShowCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('secrets:rotate')
	.description('Rotate service passwords')
	.hook('preAction', requireStage)
	.option(
		'--service <service>',
		'Specific service to rotate (postgres, redis, minio, …)',
	)
	.action(
		async (options: {
			stage: string;
			profile?: string;
			service?: SecretServiceName;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await secretsRotateCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:import')
	.description('Import secrets from a JSON file')
	.argument('<file>', 'JSON file path (e.g., secrets.json)')
	.hook('preAction', requireStage)
	.option('--no-merge', 'Replace all custom secrets instead of merging')
	.action(
		async (
			file: string,
			options: { stage: string; profile?: string; merge?: boolean },
		) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await secretsImportCommand(file, options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('secrets:reconcile')
	.description('Backfill missing custom secrets from workspace config')
	.action(async (options: { stage?: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}

			const { loadWorkspaceConfig } = await import('./config');
			const { reconcileMissingSecrets } = await import('./secrets/reconcile');
			const { secretsStoreFor } = await import('./secrets/store');

			const { workspace } = await loadWorkspaceConfig();
			const stage = options.stage ?? workspace.stages.local;
			const store = await secretsStoreFor(
				workspace,
				stage,
				options.profile ? { profile: options.profile } : {},
			);
			const secrets = await store.read(stage);

			if (!secrets) {
				console.error(
					`No secrets found for stage "${stage}". Run "gkm secrets:init --stage ${stage}" first.`,
				);
				process.exit(1);
			}

			const { derivedContainers } = await import('./reconcile/workspace');
			const result = reconcileMissingSecrets(
				secrets,
				workspace,
				await derivedContainers(workspace, stage),
			);

			if (!result) {
				console.log(`\n✓ Secrets for stage "${stage}" are up-to-date`);
				return;
			}

			await store.write(stage, result.secrets);
			console.log(
				`\n✓ Reconciled ${result.addedKeys.length} missing secret(s) for stage "${stage}":`,
			);
			for (const key of result.addedKeys) {
				console.log(`    + ${key}`);
			}
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('secrets:migrate')
	.description(
		"Copy a deployed stage's secrets from the configured store to another (s3, ssm, secrets-manager, file), verify the copy, and print how to delete the source",
	)
	.hook('preAction', requireStage)
	.requiredOption('--to <provider>', 's3, ssm, secrets-manager or file')
	.option(
		'--region <region>',
		"The target's AWS region (default: the S3 state's for s3, else the configured store's)",
	)
	.option('--force', 'Replace different secrets the target already holds')
	.action(
		async (options: {
			stage: string;
			to: string;
			region?: string;
			profile?: string;
			force?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				const { secretsMigrateCommand } = await import('./secrets/migrate');
				await secretsMigrateCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

// Deploy command — the terminal around `deploy()`: it prompts, prints and
// sets the exit code; the deploy itself does none of the three.
imageBuildCommand('deploy')
	.description('Deploy a stage through its target')
	.option(
		'--target <name>',
		'Deploy target: dokploy, compose, sst, or one named in deploy.targets (default: deploy.default)',
	)
	.option('--provider <provider>', '[DEPRECATED] Use --target instead')
	.hook('preAction', requireStage)
	.option(
		'--tag <tag>',
		'Release tag (default: a timestamp; compose: the commit). Each image is tagged <tag>-<stage>. Compose pulls a given tag',
	)
	.option('--skip-push', 'Skip pushing image to registry')
	.option('--skip-build', 'Skip build step (use existing build)')
	.option(
		'--json',
		'Write events as JSON lines instead of progress; never prompts',
	)
	.option(
		'--dry-run',
		'Show what would be created or reused; change, build and push nothing',
	)
	.option(
		'--atomic',
		'If the release fails, roll back every app it released, not only the failed ones',
	)
	.option(
		'--allow-dev-services',
		"Server targets: run the dev service (MinIO, Mailpit) for every bucket and mail the stage doesn't account for. Not production-grade",
	)
	.option(
		'--skip-dns',
		"Compose: neither write the public hosts' DNS records nor check they point at GKM_SERVER_IPV4 (a CDN or proxy in front, or records written elsewhere)",
	)
	.option(
		'--rotate-keys',
		'Deployed stage: each provider issues its runtime keys a successor (the old one is deleted by the next deploy)',
	)
	.option(
		'--retire-old-keys',
		'Deployed stage: delete a rotated-out key now instead of on the next deploy',
	)
	.action(
		async (
			options: ImageScanOptions & {
				target?: string;
				provider?: string;
				stage: string;
				tag?: string;
				json?: boolean;
				dryRun?: boolean;
				atomic?: boolean;
				allowDevServices?: boolean;
				skipDns?: boolean;
				rotateKeys?: boolean;
				retireOldKeys?: boolean;
				profile?: string;
				project?: string;
			},
		) => {
			const { deployCli } = await import('./deploy/cli');
			const globalOptions = program.opts();
			// Passed down, not `process.chdir`ed into: the deploy is told which
			// project it is deploying.
			const code = await deployCli({
				cwd: resolve(globalOptions.cwd ?? process.cwd()),
				...(options.target ? { target: options.target } : {}),
				...(options.provider ? { provider: options.provider } : {}),
				stage: options.stage,
				...(options.tag ? { tag: options.tag } : {}),
				...(options.json ? { json: true } : {}),
				...(options.dryRun ? { dryRun: true } : {}),
				...(options.atomic ? { atomic: true } : {}),
				...(options.allowDevServices ? { allowDevServices: true } : {}),
				...(options.skipDns ? { skipDns: true } : {}),
				...imageScanOptions(options),
				...(options.rotateKeys ? { rotateKeys: true } : {}),
				...(options.retireOldKeys ? { retireOldKeys: true } : {}),
				...(options.profile ? { profile: options.profile } : {}),
				...(options.project ? { project: options.project } : {}),
			});
			if (code !== 0) process.exit(code);
		},
	);

// Provision — a stage's providers, without a deploy. `deploy` runs the same
// step first.
program
	.command('provision')
	.description(
		"Create what a stage's providers back — buckets, mail, store access, Maps keys — and write their keys into its secrets, without building or releasing. The local stage provisions only what has no local stand-in",
	)
	.hook('preAction', requireStage)
	.option(
		'--json',
		'Write events as JSON lines instead of progress; never prompts',
	)
	.option('--dry-run', 'Show what would be created or changed; change nothing')
	.option(
		'--rotate-keys',
		'Each provider issues its runtime keys a successor (the old one is deleted by the next run)',
	)
	.option(
		'--retire-old-keys',
		'Delete a rotated-out key now instead of on the next run',
	)
	.option(
		'--id <id>',
		'Provision only this construct (repeatable): only its credentials are asked for, and nothing else is created, changed or retired',
		(id: string, ids: string[] = []) => [...ids, id],
	)
	.action(
		async (options: {
			stage: string;
			json?: boolean;
			dryRun?: boolean;
			rotateKeys?: boolean;
			retireOldKeys?: boolean;
			profile?: string;
			project?: string;
			id?: string[];
		}) => {
			const { provisionCli } = await import('./deploy/provisionCli');
			const globalOptions = program.opts();
			const code = await provisionCli({
				cwd: resolve(globalOptions.cwd ?? process.cwd()),
				stage: options.stage,
				...(options.json ? { json: true } : {}),
				...(options.dryRun ? { dryRun: true } : {}),
				...(options.rotateKeys ? { rotateKeys: true } : {}),
				...(options.retireOldKeys ? { retireOldKeys: true } : {}),
				...(options.profile ? { profile: options.profile } : {}),
				...(options.project ? { project: options.project } : {}),
				...(options.id?.length ? { ids: options.id } : {}),
			});
			if (code !== 0) process.exit(code);
		},
	);

// Rollback — a stage's apps back on the release before the one they run.
program
	.command('deploy:rollback')
	.description(
		"Put a stage's app back on its previous release (Dokploy): one app with --app, every app with --atomic",
	)
	.hook('preAction', requireStage)
	.option('--app <app>', 'The app to roll back')
	.option('--atomic', 'Roll back every app that has an earlier release')
	.action(
		async (options: {
			stage: string;
			app?: string;
			atomic?: boolean;
			profile?: string;
		}) => {
			try {
				const { rollbackStage } = await import('./target/dokploy/rollback');
				const { terminalCredentials } = await import('./deploy/terminal');
				const globalOptions = program.opts();
				await rollbackStage({
					cwd: resolve(globalOptions.cwd ?? process.cwd()),
					stage: options.stage,
					...(options.app ? { app: options.app } : {}),
					...(options.atomic ? { atomic: true } : {}),
					...(options.profile ? { profile: options.profile } : {}),
					credentials: terminalCredentials(),
					log: (line) => console.log(line),
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

// Deploy init command - Initialize Dokploy project and application
program
	.command('compose:server')
	.description(
		"Set up a stage's server for compose deploys: harden it (SSH keys only, no root login, firewall, security updates, fail2ban), install Docker, create the deploy user, and give its key to GitHub",
	)
	.hook('preAction', requireStage)
	.option(
		'--admin <user>',
		"The sudo user you log in to the server as — never root (default: ssh's own user for the host)",
	)
	.option(
		'--identity <path>',
		"The SSH key the admin logs in with (default: ssh's own choice)",
	)
	.option(
		'--key-file <path>',
		'The deploy key pair (default: ~/.ssh/gkm-<project>-<stage>)',
	)
	.option('--repo <owner/name>', 'GitHub repository (default: this one)')
	.option('--no-github', "Leave the GitHub environment's key and host alone")
	.option('--zsh', "Install zsh and make it the admin's login shell")
	.option(
		'--oh-my-zsh',
		'Install zsh with Oh My Zsh for the admin (implies --zsh)',
	)
	.option('--yes', 'Set the server up without asking first')
	.option('--dry-run', 'Print the plan and the script; connect to nothing')
	.action(async (options) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			const { composeServerCommand } = await import('./compose/serverSetup');
			await composeServerCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('deploy:init')
	.description('Initialize Dokploy deployment (create project and application)')
	.option(
		'--endpoint <url>',
		'Dokploy server URL (uses stored credentials if logged in)',
	)
	.requiredOption(
		'--dokploy-project <name>',
		'Dokploy project name (creates if not exists)',
	)
	.requiredOption('--app <name>', 'Application name')
	.option(
		'--dokploy-project-id <id>',
		'Use an existing Dokploy project ID instead of creating',
	)
	.option('--registry-id <id>', 'Configure registry for the application')
	.action(
		async (options: {
			endpoint?: string;
			dokployProject: string;
			app: string;
			dokployProjectId?: string;
			registryId?: string;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}

				await deployInitCommand({
					endpoint: options.endpoint,
					projectName: options.dokployProject,
					appName: options.app,
					projectId: options.dokployProjectId,
					registryId: options.registryId,
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

// Deploy list command - List Dokploy resources
program
	.command('deploy:github')
	.description(
		"Let GitHub Actions deploy a stage: an OIDC role in the stage's AWS account, Workload Identity in its Google Cloud project when it uses Google, and the GitHub environment the deploy workflow uses",
	)
	.hook('preAction', requireStage)
	.option('--repo <owner/name>', 'GitHub repository (default: this one)')
	.option(
		'--policy-arn <arn>',
		'Policy for the deploy role (default: AdministratorAccess)',
	)
	.option('--dry-run', 'Show the plan without changing AWS, Google or GitHub')
	.action(async (options) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			const { deployGithubCommand } = await import('./deploy/github.js');
			await deployGithubCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('stages')
	.description(
		"The workspace's stages from gkm.config.ts: local, deployed and protected",
	)
	.option('--json', 'Print them as JSON')
	.option(
		'--github-output',
		'Write the stages, and which this workflow run builds and deploys, to $GITHUB_OUTPUT',
	)
	.option(
		'--event <name>',
		'The event to plan for (default: $GITHUB_EVENT_NAME)',
	)
	.action(async (options) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			const { stagesCommand } = await import('./stages/index.js');
			await stagesCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('deploy:list')
	.description('List Dokploy resources (projects, registries)')
	.option(
		'--endpoint <url>',
		'Dokploy server URL (uses stored credentials if logged in)',
	)
	.option('--projects', 'List projects')
	.option('--registries', 'List registries')
	.action(
		async (options: {
			endpoint?: string;
			projects?: boolean;
			registries?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}

				if (options.projects) {
					await deployListCommand({
						endpoint: options.endpoint,
						resource: 'projects',
					});
				}
				if (options.registries) {
					await deployListCommand({
						endpoint: options.endpoint,
						resource: 'registries',
					});
				}
				if (!options.projects && !options.registries) {
					// Default to listing both
					await deployListCommand({
						endpoint: options.endpoint,
						resource: 'projects',
					});
					await deployListCommand({
						endpoint: options.endpoint,
						resource: 'registries',
					});
				}
			} catch (error) {
				exitWithError(error);
			}
		},
	);

// Login command
program
	.command('login')
	.description('Authenticate with a deployment or DNS provider')
	// `--provider`, the same word `gkm deploy` and the DNS config already use for
	// these same names. It was `--service`, which made `dokploy` a provider in
	// one command and a service in the next — and `service` is the most
	// overloaded word in this codebase already: the DI interface, the
	// `services:` backend block, and a Dokploy resource name.
	.option(
		'--provider <provider>',
		"Provider to log in to (dokploy, hostinger, godaddy, cloudflare, or a package's cloud)",
		'dokploy',
	)
	// Kept working rather than removed: it is what shipped, and a flag rename is
	// not worth breaking somebody's CI over.
	.option('--service <provider>', '[DEPRECATED] Use --provider instead')
	.option('--token <token>', 'API token (will prompt if not provided)')
	.option('--endpoint <url>', 'Service endpoint URL')
	.action(
		async (options: {
			provider: string;
			service?: string;
			token?: string;
			endpoint?: string;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}

				// The alias wins when given, because a default is not a choice.
				const provider = options.service ?? options.provider;

				if (!isLoginService(provider)) {
					await cloudLoginCommand(provider, findWorkspaceRoot(process.cwd()), {
						...(options.token ? { token: options.token } : {}),
						...(options.endpoint ? { endpoint: options.endpoint } : {}),
					});
					return;
				}

				await loginCommand({
					provider,
					token: options.token,
					endpoint: options.endpoint,
				});
			} catch (error) {
				exitWithError(error);
			}
		},
	);

// Logout command
program
	.command('logout')
	.description('Remove stored credentials')
	.option(
		'--provider <provider>',
		"Whose credentials to remove (dokploy, godaddy, cloudflare, a package's cloud, all)",
		'dokploy',
	)
	.option('--service <provider>', '[DEPRECATED] Use --provider instead')
	.action(async (options: { provider: string; service?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}

			await logoutCommand({
				provider: options.service ?? options.provider,
			});
		} catch (error) {
			exitWithError(error);
		}
	});

// Whoami command
program
	.command('whoami')
	.description('Show current authentication status')
	.action(async () => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}

			await whoamiCommand();
		} catch (error) {
			exitWithError(error);
		}
	});

// State management commands
program
	.command('state:pull')
	.description('Pull deployment state from remote to local')
	.hook('preAction', requireStage)
	.action(async (options: { stage: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await statePullCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('state:push')
	.description('Push deployment state from local to remote')
	.hook('preAction', requireStage)
	.action(async (options: { stage: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await statePushCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('state:show')
	.description('Show deployment state for a stage')
	.hook('preAction', requireStage)
	.option('--json', 'Output as JSON')
	.action(
		async (options: { stage: string; profile?: string; json?: boolean }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await stateShowCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('state:history')
	.description(
		"Show who wrote a stage's deploy state, newest first, and what each app runs",
	)
	.hook('preAction', requireStage)
	.option('--json', 'Output as JSON')
	.action(
		async (options: { stage: string; profile?: string; json?: boolean }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) {
					process.chdir(globalOptions.cwd);
				}
				await stateHistoryCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('state:unlock')
	.description('Release a stage deploy lock left behind by a run that crashed')
	.hook('preAction', requireStage)
	.action(async (options: { stage: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await stateUnlockCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('state:diff')
	.description('Compare local and remote deployment state')
	.hook('preAction', requireStage)
	.action(async (options: { stage: string; profile?: string }) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await stateDiffCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

program
	.command('backup:list')
	.description(
		"List a compose stage's backups, newest first: when, which databases, how big — and its point-in-time restore window",
	)
	.hook('preAction', requireStage)
	.option('--json', 'Output as JSON')
	.action(
		async (options: { stage: string; profile?: string; json?: boolean }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				await backupListCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('backup:now')
	.description(
		"Back up a compose stage now: runs its stack's backups container (docker exec)",
	)
	.hook('preAction', requireStage)
	.option(
		'--base',
		'A base backup for point-in-time recovery (wal-g backup-push), rather than the dumps',
	)
	.action(
		async (options: { stage: string; profile?: string; base?: boolean }) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				await backupNowCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('backup:restore')
	.description(
		"Restore a compose stage's databases from a backup, or to a moment (--to) — after taking a fresh one",
	)
	.hook('preAction', requireStage)
	.option(
		'--at <time>',
		'A run (2026-10-10/02-00-00Z), or a time: the newest run at or before it',
	)
	.option('--latest', 'The newest run')
	.option(
		'--from <file>',
		"A prepared data-only import in the stage's backups prefix (imports/app.sql.gz); needs --database",
	)
	.option(
		'--database <name>',
		'One database, by its file name (auth-database); every one by default',
	)
	.option(
		'--to <time>',
		'Point-in-time recovery: the whole cluster as it was at a moment (2026-11-16T09:41:00Z)',
	)
	.option(
		'--into <name>',
		'With --to: copy each database beside the live one, as <name>_<database>, instead of replacing it',
	)
	.option('-y, --yes', 'Restore without asking')
	.action(
		async (options: {
			stage: string;
			at?: string;
			latest?: boolean;
			from?: string;
			database?: string;
			to?: string;
			into?: string;
			profile?: string;
			yes?: boolean;
		}) => {
			try {
				const globalOptions = program.opts();
				if (globalOptions.cwd) process.chdir(globalOptions.cwd);
				await backupRestoreCommand(options);
			} catch (error) {
				exitWithError(error);
			}
		},
	);

program
	.command('upgrade')
	.description(
		'Upgrade @geekmidas/cli (with --all, every @geekmidas package) along the release line the project is on',
	)
	.option('--dry-run', 'Show what would be upgraded without making changes')
	.option(
		'--all',
		'Every @geekmidas package, and the third-party packages their peers require',
	)
	.option(
		'--tag <tag>',
		'npm dist-tag to follow (default: the line you are on)',
	)
	.action(async (options: UpgradeOptions) => {
		try {
			const globalOptions = program.opts();
			if (globalOptions.cwd) {
				process.chdir(globalOptions.cwd);
			}
			await upgradeCommand(options);
		} catch (error) {
			exitWithError(error);
		}
	});

// The flag took a list once; say so rather than "too many arguments".
try {
	assertDevServicesFlag(process.argv.slice(2));
} catch (error) {
	exitWithError(error);
}

program.parse();

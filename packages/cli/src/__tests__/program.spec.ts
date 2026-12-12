import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCALSTACK_URL } from '../../../testkit/test/ports';

const bin = join(import.meta.dirname, '..', '..', 'bin', 'gkm.mjs');

/**
 * Each test starts `gkm` as a process of its own, which reads and compiles
 * the whole CLI before it prints a line: under a second alone, and past the
 * default 5s when a full run has every core busy.
 */
const PROCESS_TIMEOUT = 30_000;

/**
 * The commander wiring is excluded from coverage — each action calls a function
 * tested on its own — so nothing else loads the program. A command that
 * registers an option twice makes commander throw while the program is being
 * built, which kills every `gkm` command, `--help` included: alpha.16 shipped
 * `init --region` twice and no scaffold could build.
 */
describe('the gkm program', { timeout: PROCESS_TIMEOUT }, () => {
	it('builds every command and prints its help', () => {
		const help = execFileSync(process.execPath, [bin, '--help'], {
			encoding: 'utf-8',
		});

		expect(help).toContain('Usage: gkm');
		expect(help).toContain('init');
	});

	it('lists each init option once', () => {
		const help = execFileSync(process.execPath, [bin, 'init', '--help'], {
			encoding: 'utf-8',
		});

		for (const flag of ['--region', '--deploy', '--stages']) {
			expect(help.split(flag).length - 1, flag).toBe(1);
		}
	});

	it('registers the construct and stored-key selectors for secrets commands', () => {
		const help = (command: string) =>
			execFileSync(process.execPath, [bin, command, '--help'], {
				encoding: 'utf-8',
			});
		expect(help('secrets:add')).toContain('-c, --construct <name>');
		const show = help('secrets:show');
		expect(show).toContain('-c, --construct <name>');
		expect(show).toContain('--id <key>');

		const conflicting = spawnSync(
			process.execPath,
			[
				bin,
				'secrets:show',
				'--stage=dev',
				'-c',
				'Shipping',
				'--id',
				'SHIPPING_CREDENTIALS',
			],
			{ encoding: 'utf-8' },
		);
		expect(conflicting.status).toBe(1);
		expect(conflicting.stderr).toMatch(/cannot be used with option '--id/);
	});
});

/**
 * What a command prints when it fails: an error gkm raised on purpose is its
 * name and message — the answer, with no stack pointing into gkm — and exits
 * 1. `GKM_DEBUG=1` brings the stack back.
 */
describe(
	'a command that fails on purpose',
	{ timeout: PROCESS_TIMEOUT },
	() => {
		let dir: string;

		beforeEach(() => {
			dir = realpathSync(mkdtempSync(join(tmpdir(), 'gkm-program-')));
			// A deployed stage kept in SSM, and no AWS credentials to reach it.
			writeFileSync(
				join(dir, 'gkm.config.ts'),
				`export default {
  name: 'shop',
  stages: { local: 'dev', deployed: ['prod'] },
  secrets: { store: { provider: 'ssm', region: 'us-east-1' } },
};
`,
			);
		});

		afterEach(() => rmSync(dir, { recursive: true, force: true }));

		const run = (env: Record<string, string> = {}) => {
			const clean = Object.fromEntries(
				Object.entries(process.env).filter(([key]) => !key.startsWith('AWS_')),
			);
			return spawnSync(
				process.execPath,
				[bin, 'secrets:add', '--stage', 'prod', '--json', '--missing'],
				{
					cwd: dir,
					encoding: 'utf-8',
					env: {
						...clean,
						GKM_HOME: join(dir, '.gkm-home'),
						GKM_DEBUG: '',
						AWS_CONFIG_FILE: '/dev/null',
						AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
						AWS_EC2_METADATA_DISABLED: 'true',
						AWS_ENDPOINT_URL: 'http://127.0.0.1:1',
						...env,
					},
				},
			);
		};

		it('prints its name and message, without a stack, and exits 1', () => {
			const result = run();

			expect(result.status).toBe(1);
			expect(result.stderr).toContain(
				"StageSecretsUnreadable: The 'prod' stage's secrets are kept in SSM Parameter Store",
			);
			expect(result.stderr).not.toMatch(/\n\s+at /);
			expect(result.stdout).toBe('');
		});

		it('prints the stack with GKM_DEBUG=1', () => {
			const result = run({ GKM_DEBUG: '1' });

			expect(result.status).toBe(1);
			expect(result.stderr).toContain('StageSecretsUnreadable');
			expect(result.stderr).toMatch(/\n\s+at /);
		});
	},
);

describe('global stage and cloud options', { timeout: PROCESS_TIMEOUT }, () => {
	it.for([
		[],
		['secrets:pull'],
		['stages'],
	])('shows the options in help for %j', (args) => {
		const help = execFileSync(process.execPath, [bin, ...args, '--help'], {
			encoding: 'utf-8',
		});
		expect(help).toContain('--profile <profile>');
		expect(help).toContain('--project <project>');
		expect(help).toContain('--stage <stage>');
	});

	/**
	 * Against the AWS emulator: the shell names a profile that does not
	 * exist and exports no keys, so only the flag's profile can reach the
	 * stage's SSM store.
	 */
	describe('on a secrets command', () => {
		let dir: string;

		beforeEach(() => {
			dir = realpathSync(mkdtempSync(join(tmpdir(), 'gkm-profile-')));
			const project = `profile-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
			writeFileSync(
				join(dir, 'gkm.config.ts'),
				`export default {
  name: '${project}',
  stages: { local: 'dev', deployed: ['prod'] },
  secrets: { store: { provider: 'ssm', region: 'us-east-1' } },
};
`,
			);
			writeFileSync(
				join(dir, 'credentials'),
				'[stage-account]\naws_access_key_id = test\naws_secret_access_key = test\n',
			);
			writeFileSync(join(dir, 'aws-config'), '');
		});

		afterEach(() => rmSync(dir, { recursive: true, force: true }));

		const gkm = (args: string[]) => {
			const clean = Object.fromEntries(
				Object.entries(process.env).filter(([key]) => !key.startsWith('AWS_')),
			);
			return spawnSync(process.execPath, [bin, ...args], {
				cwd: dir,
				encoding: 'utf-8',
				env: {
					...clean,
					GKM_HOME: join(dir, '.gkm-home'),
					GKM_DEBUG: '',
					AWS_CONFIG_FILE: join(dir, 'aws-config'),
					AWS_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
					AWS_EC2_METADATA_DISABLED: 'true',
					AWS_ENDPOINT_URL: LOCALSTACK_URL,
					AWS_PROFILE: 'not-this-account',
				},
			});
		};

		it('reads and writes the stage through the named profile', () => {
			const profile = ['--profile', 'stage-account'];
			const init = gkm([...profile, '--stage=prod', 'secrets:init']);
			const set = gkm([
				'secrets:set',
				'STRIPE_KEY',
				'sk_live_profile',
				'--stage',
				'prod',
				'--profile',
				'stage-account',
			]);
			const shown = gkm([
				'secrets:show',
				'--stage',
				'prod',
				'--reveal',
				'--profile',
				'stage-account',
			]);

			expect({
				init: init.status,
				set: set.status,
				shown: shown.status,
			}).toEqual({ init: 0, set: 0, shown: 0 });
			expect(shown.stdout).toContain('sk_live_profile');

			const pulled = gkm([
				'secrets:pull',
				'--profile=stage-account',
				'--stage=prod',
			]);
			expect(pulled.stderr).toBe('');
			expect(pulled.status).toBe(0);
			expect(pulled.stdout).toContain('has no stored credentials');
		});

		it('accepts cloud options on a command that does not use them', () => {
			const stages = gkm([
				'--project=example-project',
				'stages',
				'--profile=stage-account',
				'--json',
			]);
			expect(stages.stderr).toBe('');
			expect(stages.status).toBe(0);
			expect(JSON.parse(stages.stdout)).toMatchObject({ local: 'dev' });
		});

		it('still requires a stage for commands that need one', () => {
			const result = gkm(['secrets:pull']);

			expect(result.status).toBe(1);
			expect(result.stderr).toContain(
				"required option '--stage <stage>' not specified",
			);
		});

		it('fails without it, on the profile the shell named', () => {
			const shown = gkm(['secrets:show', '--stage', 'prod']);

			expect(shown.status).toBe(1);
			expect(shown.stderr).toContain('not-this-account');
		});
	});
});

/** Clouds a package registers: signing in, what is kept, and what CI has. */

import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import { cleanupDir, createTempDir } from '../../__tests__/test-helpers';
import { readCredentials } from '../../auth/credentials';
import { installAcme } from '../../extend/__tests__/__helpers__/acme';
import { CloudNameTaken, registeredClouds } from '../../extend/packages';
import { awsCloud } from '../builtins';
import {
	CloudInvalid,
	ciCredentials,
	defineCloud,
	isCloud,
	machineCredentials,
} from '../define';
import {
	CloudHasNoLogin,
	CloudLoginFailed,
	cloudLoginCommand,
	isLoginService,
	removeCloudLogin,
	signIn,
	UnknownLoginProvider,
} from '../login';
import { cloudCredential, IdTokenRefused } from '../lookup';

const network = setupServer();
beforeAll(() => network.listen({ onUnhandledRequest: 'error' }));
afterAll(() => network.close());

let root: string;
let home: string;
beforeEach(async () => {
	root = await createTempDir('gkm-clouds-');
	home = await createTempDir('gkm-clouds-home-');
	installAcme(root);
});
afterEach(async () => {
	network.resetHandlers();
	await cleanupDir(root);
	await cleanupDir(home);
});

const quiet = { log: () => {}, wait: async () => {} };
const START = 'https://auth.acme.test/device';
const TOKEN = 'https://auth.acme.test/token';
const device = defineCloud({
	name: 'acme',
	login: { device: { start: START, token: TOKEN, scope: 'lists' } },
	credentials: ({ stored }) => stored('acme')?.token,
});

const started = (extra: Record<string, unknown> = {}) =>
	http.post(START, () =>
		HttpResponse.json({
			device_code: 'dev-1',
			user_code: 'WXYZ',
			verification_uri: 'https://acme.test/confirm',
			interval: 1,
			...extra,
		}),
	);

describe('gkm login --provider <cloud>', () => {
	it("stores what is typed for a package's cloud, which its credentials read", async () => {
		const asked: unknown[] = [];
		await cloudLoginCommand(
			'acme',
			root,
			{ home },
			{
				...quiet,
				ask: async (question, options) => {
					asked.push([question, options]);
					return ' typed ';
				},
			},
		);
		const clouds = await registeredClouds(root);

		expect({
			asked,
			stored: (await readCredentials({ home })).clouds,
			credential: await cloudCredential(
				clouds.find((cloud) => cloud.name === 'acme')!,
				{ stage: 'production', env: {}, home },
			),
		}).toEqual({
			asked: [['Token: ', { hidden: true }]],
			stored: { acme: { token: 'typed' } },
			credential: 'typed',
		});
	});

	it('takes --token without asking', async () => {
		await cloudLoginCommand('acme', root, { home, token: 'given' }, quiet);

		expect((await readCredentials({ home })).clouds?.acme?.token).toBe('given');
	});

	it('polls until a code is confirmed in the browser, slowing when told to', async () => {
		const answers = [
			{ error: 'authorization_pending' },
			{ error: 'slow_down' },
			{ access_token: 'tok', refresh_token: 'ref', expires_in: 60 },
		];
		const forms: Record<string, string>[] = [];
		const waits: number[] = [];
		const lines: string[] = [];
		network.use(
			started(),
			http.post(TOKEN, async ({ request }) => {
				forms.push(
					Object.fromEntries(new URLSearchParams(await request.text())),
				);
				return HttpResponse.json(answers.shift());
			}),
		);
		const login = await signIn(
			device,
			{},
			{
				log: (line) => lines.push(line),
				wait: async (ms) => waits.push(ms),
			},
		);

		expect({ login, waits, form: forms[0], shown: lines.join('') }).toEqual({
			login: {
				token: 'tok',
				refreshToken: 'ref',
				expiresAt: expect.stringMatching(/^\d{4}-/),
			},
			waits: [1000, 1000, 6000],
			form: {
				client_id: 'gkm',
				device_code: 'dev-1',
				grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
			},
			shown: expect.stringMatching(/acme\.test\/confirm[\s\S]*WXYZ/),
		});
	});

	it.for([
		['denied', { error: 'access_denied' }, {}, 'access_denied'],
		[
			'never confirmed',
			{ error: 'authorization_pending' },
			{ expires_in: 2 },
			'not confirmed in time',
		],
		['refused at the start', {}, { user_code: undefined }, 'without a code'],
	] as const)('fails when it is %s', async ([, answer, start, reason]) => {
		network.use(
			started(start),
			http.post(TOKEN, () => HttpResponse.json(answer)),
		);

		await expect(signIn(device, {}, quiet)).rejects.toThrow(
			expect.objectContaining({
				constructor: CloudLoginFailed,
				message: expect.stringContaining(reason),
			}),
		);
	});

	it('fails on an answer that is not JSON', async () => {
		network.use(http.post(START, () => new HttpResponse('<html>')));

		await expect(signIn(device, {}, quiet)).rejects.toThrow('with no JSON');
	});

	it('fails when nothing is typed', async () => {
		await expect(
			cloudLoginCommand(
				'acme',
				root,
				{ home },
				{ ...quiet, ask: async () => '' },
			),
		).rejects.toThrow(CloudLoginFailed);
	});

	it("runs a cloud's own login with what the command was given", async () => {
		const cloud = defineCloud({
			name: 'own',
			login: async ({ token, endpoint }) => ({ token: `${token}@${endpoint}` }),
			credentials: () => undefined,
		});

		expect(
			await signIn(cloud, { token: 't', endpoint: 'https://own.test' }, quiet),
		).toEqual({ token: 't@https://own.test' });
	});

	it('says how a cloud with no login is signed in to', async () => {
		await expect(
			cloudLoginCommand('aws', root, { home }, quiet),
		).rejects.toThrow(
			expect.objectContaining({
				constructor: CloudHasNoLogin,
				message: expect.stringContaining('AWS_ACCESS_KEY_ID'),
			}),
		);
	});

	it('lists what there is to log in to for a name nobody has', async () => {
		await expect(
			cloudLoginCommand('nope', root, { home }, quiet),
		).rejects.toThrow(
			expect.objectContaining({
				constructor: UnknownLoginProvider,
				known: ['dokploy', 'hostinger', 'godaddy', 'cloudflare', 'acme'],
			}),
		);
	});

	it('is forgotten by name, once', async () => {
		await cloudLoginCommand('acme', root, { home, token: 't' }, quiet);

		expect([
			await removeCloudLogin('acme', { home }),
			await removeCloudLogin('acme', { home }),
			(await readCredentials({ home })).clouds,
		]).toEqual([true, false, {}]);
	});

	it("keeps gkm's own services apart", () => {
		expect(['cloudflare', 'acme'].map(isLoginService)).toEqual([true, false]);
	});
});

describe('registered clouds', () => {
	it("are gkm's own anywhere, with a package's where one is installed", async () => {
		const bare = await createTempDir('gkm-clouds-bare-');
		const names = async (at: string) =>
			(await registeredClouds(at)).map((cloud) => cloud.name);
		const found = [await names(bare), await names(root)];
		await cleanupDir(bare);

		expect(found).toEqual([
			['aws', 'google'],
			['aws', 'google', 'acme'],
		]);
	});

	it.for(['aws', 'cloudflare', 'all'])('refuse a second %s', async (name) => {
		const { readFileSync, writeFileSync } = await import('node:fs');
		const file = `${root}/node_modules/@acme/newsletter/cloud.mjs`;
		writeFileSync(
			file,
			readFileSync(file, 'utf8').replace("name: 'acme'", `name: '${name}'`),
		);

		await expect(registeredClouds(root)).rejects.toThrow(CloudNameTaken);
	});
});

describe('defineCloud', () => {
	it.for([
		['a name of two words', { name: 'Acme Cloud' }],
		[
			'a CI secret no variable is named',
			{ name: 'acme', ci: { secret: 'a-b' } },
		],
	] as const)('refuses %s', ([, definition]) => {
		expect(() =>
			defineCloud({ ...definition, credentials: () => undefined }),
		).toThrow(CloudInvalid);
	});

	it('marks what it returns, and says how each kind is supplied', () => {
		const secret = defineCloud({
			name: 'acme',
			ci: { secret: 'ACME_TOKEN' },
			credentials: () => undefined,
		});
		const oidc = defineCloud({
			name: 'acme',
			ci: { oidc: {} },
			credentials: () => undefined,
		});

		expect({
			marked: [isCloud(secret), isCloud({ ...secret }), isCloud(null)],
			machine: machineCredentials(secret),
			ci: [
				ciCredentials(secret, 'prod'),
				ciCredentials(oidc, 'prod'),
				ciCredentials(device, 'prod'),
				ciCredentials(awsCloud, 'prod'),
			],
		}).toEqual({
			marked: [true, false, false],
			machine: 'ACME_TOKEN',
			ci: [
				expect.stringContaining('gh secret set ACME_TOKEN --env prod'),
				expect.stringContaining('id-token: write'),
				expect.stringContaining('acme'),
				expect.stringContaining('AWS_ROLE_ARN'),
			],
		});
	});
});

describe("a CI job's OIDC token", () => {
	const REQUEST = 'https://actions.test/token';
	const oidc = defineCloud({
		name: 'acme',
		ci: { oidc: { audience: 'acme.test' } },
		credentials: ({ idToken }) => idToken(),
	});
	const env = {
		ACTIONS_ID_TOKEN_REQUEST_URL: REQUEST,
		ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'bearer',
	};

	it('is asked for with the audience the cloud names', async () => {
		const ask = vi.fn();
		network.use(
			http.get(REQUEST, ({ request }) => {
				ask(
					new URL(request.url).searchParams.get('audience'),
					request.headers.get('authorization'),
				);
				return HttpResponse.json({ value: 'jwt' });
			}),
		);
		const token = await cloudCredential(oidc, { stage: 'prod', env, home });

		expect([token, ask.mock.calls]).toEqual([
			'jwt',
			[['acme.test', 'Bearer bearer']],
		]);
	});

	it('is none on a machine, or for a cloud that uses a secret', async () => {
		const secret = defineCloud({
			name: 'acme',
			ci: { secret: 'ACME_TOKEN' },
			credentials: ({ idToken }) => idToken(),
		});

		expect([
			await cloudCredential(oidc, { stage: 'prod', env: {}, home }),
			await cloudCredential(secret, { stage: 'prod', env, home }),
		]).toEqual([undefined, undefined]);
	});

	it('is an error naming the permission when GitHub refuses it', async () => {
		network.use(
			http.get(REQUEST, () => new HttpResponse(null, { status: 403 })),
		);

		await expect(
			cloudCredential(oidc, { stage: 'prod', env, home }),
		).rejects.toThrow(
			expect.objectContaining({
				constructor: IdTokenRefused,
				message: expect.stringContaining('id-token: write'),
			}),
		);
	});
});

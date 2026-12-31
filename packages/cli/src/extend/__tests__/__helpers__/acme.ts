/**
 * `@acme/newsletter`, installed in a project: a package with a construct, the
 * provider that creates it and the cloud it is created in — and that cloud's
 * API, answering through MSW.
 *
 * Its files mark what they export by the registered symbols rather than by
 * importing gkm, which is what a package built against another copy of gkm
 * comes to.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpResponse, http, type RequestHandler } from 'msw';

export const ACME_KIND = '@acme/newsletter';
export const ACME = '@acme/newsletter#acme';
export const OTHER = '@acme/newsletter#other';
export const ACME_API = 'https://api.acme.test';

const PROVIDER = `
const mark = (value) =>
	Object.defineProperty(value, Symbol.for('gkm.provider'), { value: true });
const cloud = {
	name: 'acme',
	login: { token: { url: 'https://acme.test/tokens' } },
	credentials: ({ env, stored }) => env.ACME_TOKEN ?? stored('acme')?.token,
	ci: { secret: 'ACME_TOKEN' },
};
const call = async (method, path, token, body) => {
	const response = await fetch('${ACME_API}' + path, {
		method,
		headers: { authorization: 'Bearer ' + token },
		...(body ? { body: JSON.stringify(body) } : {}),
	});
	if (!response.ok) throw new Error('acme answered ' + response.status);
	return response.json();
};
const make = (name) => mark({
	kind: '${ACME_KIND}',
	name,
	cloud,
	options: {
		'~standard': {
			version: 1,
			vendor: 'acme',
			validate: (value) =>
				typeof value?.region === 'string'
					? { value: { region: value.region } }
					: { issues: [{ message: 'expected a string', path: ['region'] }] },
		},
	},
	check(options, { stage }) {
		if (options.region === 'moon') {
			throw new RangeError('no lists on the moon for ' + stage);
		}
	},
	async ensure({ construct, stage, options, credential, state, secrets, rotateKeys }) {
		let list = state.get('list');
		const created = !list;
		if (created) {
			list = await call('POST', '/lists', credential, {
				name: stage + '-' + construct.id,
				region: options.region,
				by: name,
			});
			state.set('list', { id: list.id, url: list.url });
		}
		if (options.region === 'crash') throw new Error('the lights went out');
		if (options.region === 'stray') secrets.set('OTHER_KEY', 'x');
		if (options.region === 'silent') return;
		secrets.set(construct.env + '_URL', list.url);
		if (created || rotateKeys || !secrets.get(construct.env + '_KEY')) {
			const { key } = await call('POST', '/lists/' + list.id + '/keys', credential);
			secrets.set(construct.env + '_KEY', key);
		}
	},
	async teardown({ credential, state }) {
		await call('DELETE', '/lists/' + state.get('list').id, credential);
	},
	async verify({ construct, secrets, log }) {
		log('verified ' + construct.id + ' at ' + secrets.get(construct.env + '_URL'));
	},
});
export const acme = make('acme');
export const other = make('other');
`;

/** What an app imports: the construct, and what names a provider for it. */
const INDEX = `
import { defineConstruct } from '@geekmidas/constructs';

export const acme = (options) => ({ provider: '${ACME}', options });
export const other = (options) => ({ provider: '${OTHER}', options });
export const Newsletter = defineConstruct({
	kind: '${ACME_KIND}',
	options: {
		'~standard': { version: 1, vendor: 'acme', validate: (value) => ({ value }) },
	},
	declare: ({ id, env }) => [
		{ kind: '${ACME_KIND}', id, provides: [env + '_URL', env + '_KEY'] },
	],
	client: ({ env }) => ({ list: env.url }),
});
`;

const CLOUD = `
export const acmeCloud = Object.defineProperty(
	{
		name: 'acme',
		login: { token: { url: 'https://acme.test/tokens' } },
		credentials: ({ env, stored }) => env.ACME_TOKEN ?? stored('acme')?.token,
		ci: { secret: 'ACME_TOKEN' },
	},
	Symbol.for('gkm.cloud'),
	{ value: true },
);
`;

/** Install the package in `root`, and name it in the root's dependencies. */
export function installAcme(root: string): void {
	const dir = join(root, 'node_modules', '@acme', 'newsletter');
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, 'package.json'),
		JSON.stringify({
			name: '@acme/newsletter',
			version: '1.0.0',
			type: 'module',
			exports: { '.': './index.mjs' },
			gkm: { providers: './provider.mjs', clouds: './cloud.mjs' },
		}),
	);
	writeFileSync(join(dir, 'index.mjs'), INDEX);
	writeFileSync(join(dir, 'provider.mjs'), PROVIDER);
	writeFileSync(join(dir, 'cloud.mjs'), CLOUD);
	writeFileSync(
		join(root, 'package.json'),
		JSON.stringify({
			name: 'shop',
			private: true,
			devDependencies: { '@acme/newsletter': '1.0.0' },
		}),
	);
}

/** Acme's lists, as its API holds them. */
export interface AcmeAccount {
	lists: Map<string, { name: string; region: string; by: string }>;
	/** Each token a request came with. */
	tokens: string[];
	handlers: RequestHandler[];
}

export function acmeAccount(): AcmeAccount {
	const lists: AcmeAccount['lists'] = new Map();
	const tokens: string[] = [];
	let made = 0;
	let keys = 0;
	const seen = (request: Request) =>
		tokens.push(request.headers.get('authorization')?.slice(7) ?? '');
	return {
		lists,
		tokens,
		handlers: [
			http.post(`${ACME_API}/lists`, async ({ request }) => {
				seen(request);
				made += 1;
				const id = `list-${made}`;
				lists.set(id, (await request.json()) as never);
				return HttpResponse.json({ id, url: `https://acme.test/${id}` });
			}),
			http.post(`${ACME_API}/lists/:id/keys`, ({ request }) => {
				seen(request);
				keys += 1;
				return HttpResponse.json({ key: `key-${keys}` });
			}),
			http.delete(`${ACME_API}/lists/:id`, ({ request, params }) => {
				seen(request);
				lists.delete(String(params.id));
				return HttpResponse.json({});
			}),
		],
	};
}

import { describe, expect, it } from 'vitest';
import {
	type ConstructManifest,
	DuplicateProblemDocumentation,
	dependenciesOf,
	InvalidProblemDocsSurface,
	problemDocsReferences,
	problemDocsValues,
} from '../index';

const api = {
	kind: 'rest-api',
	id: 'Api',
	path: 'apps/api',
	endpoints: [],
} as const;
const docs = {
	kind: 'site',
	id: 'Developers',
	variant: 'static',
	app: { path: 'apps/developers' },
	dependencies: [{ target: 'Api', kind: 'rest-api' }],
	documentsErrors: [{ surface: 'Api', path: '/docs/errors/' }],
} as const;
const manifest = { Api: api, Developers: docs } satisfies ConstructManifest;

describe('problem documentation references', () => {
	it('reads a site reference without adding an edge to the surface', () => {
		const reference = problemDocsReferences(manifest).get('Api');
		expect(reference).toEqual({ site: 'Developers', path: '/docs/errors/' });
		expect(dependenciesOf(api)).toEqual([]);
		expect(dependenciesOf(docs)).toEqual([{ target: 'Api', kind: 'rest-api' }]);
		expect(
			problemDocsValues('Api', reference!, 'https://dev.example.test/'),
		).toEqual({
			DEVELOPERS_URL: 'https://dev.example.test/',
			API_PROBLEM_TYPE_BASE: 'https://dev.example.test/docs/errors/',
		});
	});

	it('names a documented surface that was never exported', () => {
		expect(() => problemDocsReferences({ Developers: docs })).toThrow(
			InvalidProblemDocsSurface,
		);
	});

	it('rejects two documentation sites for the same surface', () => {
		expect(() =>
			problemDocsReferences({ ...manifest, Other: { ...docs, id: 'Other' } }),
		).toThrow(DuplicateProblemDocumentation);
	});
});

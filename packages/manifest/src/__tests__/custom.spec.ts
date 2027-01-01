import { describe, expect, it } from 'vitest';
import { isCustomDeclaration, isCustomKind } from '../declaration';

describe('a kind of a package’s own', () => {
	it('is told by its slash, whatever gkm ships', () => {
		expect(
			['@acme/newsletter', 'acme/news', 'email', 'file-server'].map(
				isCustomKind,
			),
		).toEqual([true, true, false, false]);
	});

	it('is a declaration’s kind, and nothing’s where there is none', () => {
		expect([
			isCustomDeclaration({ kind: '@acme/newsletter', id: 'News' }),
			isCustomDeclaration({ kind: 'topic', id: 'Users', events: [] } as never),
			isCustomDeclaration(undefined),
		]).toEqual([true, false, false]);
	});
});

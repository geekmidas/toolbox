import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UnknownParent } from '@geekmidas/manifest';
import { describe, expect, it, vi } from 'vitest';
import { DuplicateConstruct, discover, isDeclarable } from '../discover';

const fixtures = join(__dirname, '__fixtures__');

const found = () => discover({ patterns: 'constructs/**/*.ts', cwd: fixtures });

describe('isDeclarable', () => {
	it('accepts anything with an id that can declare', () => {
		// Structural, not instanceof: a construct from a second copy of the
		// package in a lockfile is still a construct.
		expect(isDeclarable({ id: 'Uploads', declare: () => [] })).toBe(true);
	});

	it('rejects a service', () => {
		// `{ serviceName, register }` simply does not match, which is how
		// `.dependsOn()` gets its enforcement with no instanceof anywhere.
		expect(isDeclarable({ serviceName: 'db', register: () => {} })).toBe(false);
	});

	it('rejects an object with an id but no declare', () => {
		expect(isDeclarable({ id: 'Uploads' })).toBe(false);
	});

	it('rejects an empty id', () => {
		expect(isDeclarable({ id: '', declare: () => [] })).toBe(false);
	});

	it('rejects null and primitives', () => {
		expect(isDeclarable(null)).toBe(false);
		expect(isDeclarable('Uploads')).toBe(false);
		expect(isDeclarable(undefined)).toBe(false);
	});
});

describe('discover', () => {
	it('finds every construct under one glob', async () => {
		// One glob, not one per kind — a resource has no kind to be listed under.
		expect(Object.keys(await found()).sort()).toEqual([
			'Auth',
			'Mail',
			'Orders',
			'Uploads',
		]);
	});

	it('finds constructs in nested directories', async () => {
		expect(await found()).toHaveProperty('Orders');
	});

	it('finds several constructs in one file', async () => {
		const manifest = await found();

		expect(manifest).toHaveProperty('Uploads');
		expect(manifest).toHaveProperty('Mail');
	});

	it('ignores exports that are not constructs', async () => {
		expect(await found()).not.toHaveProperty('Nope');
	});

	it('keys the manifest by id', async () => {
		expect((await found()).Uploads).toEqual({
			kind: 'objects',
			id: 'Uploads',
			environment: { server: {} },
			provides: ['UPLOADS_URL'],
		});
	});

	it('returns an empty manifest when nothing matches', async () => {
		expect(
			await discover({ patterns: 'nothing/**/*.ts', cwd: fixtures }),
		).toEqual({});
	});

	it('rejects a construct without an environment answer', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-'));
		try {
			await writeFile(
				join(cwd, 'uploads.ts'),
				"export const uploads = { id: 'Uploads', declare: () => [{ kind: 'objects', id: 'Uploads' }] };",
			);
			await expect(discover({ patterns: '*.ts', cwd })).rejects.toThrow(
				"Construct 'Uploads' must implement environment(reader).",
			);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('rejects two constructs claiming one id', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-'));
		try {
			const declare = (name: string) =>
				`export const ${name} = { id: 'Uploads', environment: () => ({}), declare: () => [{ kind: 'objects', id: 'Uploads' }] };\n`;
			await writeFile(join(cwd, 'a.ts'), declare('a'));
			await writeFile(join(cwd, 'b.ts'), declare('b'));

			await expect(discover({ patterns: '*.ts', cwd })).rejects.toThrow(
				DuplicateConstruct,
			);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('rejects a tenant whose parent was deleted', async () => {
		// Reference integrity here, where the error can name a file, rather than
		// at deploy.
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-'));
		try {
			await writeFile(
				join(cwd, 'orphan.ts'),
				`export const auth = { id: 'Auth', environment: () => ({}), declare: () => [{ kind: 'database-schema', id: 'Auth', of: 'Gone', schema: 'auth' }] };\n`,
			);

			await expect(discover({ patterns: '*.ts', cwd })).rejects.toThrow(
				UnknownParent,
			);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});
});

/**
 * A construct is one construct however many files re-export it.
 *
 * This matters for a shared `constructs/` folder, which is where infrastructure
 * belongs once more than one app declares against it: a database is a fact
 * about the project, not about the process that happens to import it. And the
 * first thing anyone writes in such a folder is `index.ts`.
 */
describe('a construct reached twice', () => {
	it('is not a duplicate when it is the same construct', async () => {
		// `export *` re-exports the *binding*, so the second file hands back the
		// same object. Deduping by file made every construct in a barrel appear
		// declared twice, which made a barrel impossible to write.
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-barrel-'));
		try {
			await writeFile(
				join(cwd, 'uploads.ts'),
				"export const uploads = { id: 'Uploads', environment: () => ({}), declare: () => [{ kind: 'objects', id: 'Uploads' }] };\n",
			);
			await writeFile(join(cwd, 'index.ts'), "export * from './uploads.js';\n");

			const manifest = await discover({ patterns: '*.ts', cwd });

			expect(Object.keys(manifest)).toEqual(['Uploads']);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('is still a duplicate when it is a different construct', async () => {
		// The rule that matters is unchanged: two *distinct* constructs may not
		// claim one id, whichever files they live in.
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-rogue-'));
		try {
			const declare = (name: string) =>
				`export const ${name} = { id: 'Uploads', environment: () => ({}), declare: () => [{ kind: 'objects', id: 'Uploads' }] };\n`;

			await writeFile(join(cwd, 'a.ts'), declare('first'));
			await writeFile(join(cwd, 'b.ts'), declare('second'));

			await expect(discover({ patterns: '*.ts', cwd })).rejects.toThrow(
				DuplicateConstruct,
			);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});
});

/**
 * A glob that finds nothing says so.
 *
 * The glob is how declarations are found, not a filter over ones already known,
 * so a file it misses is a declaration that does not exist — and every symptom
 * appears somewhere other than the cause: no container, no env key, and an app
 * failing against a resource it can see in its own source.
 */
describe('a glob that found nothing', () => {
	it('warns when it matched no files at all', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-empty-'));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		try {
			await discover({ patterns: 'constructs/**/*.ts', cwd });

			expect(warn).toHaveBeenCalledOnce();
			// The depth mistake is the common one, so the message names it.
			expect(warn.mock.calls[0]?.[0]).toContain('matched no files');
			expect(warn.mock.calls[0]?.[0]).toContain('**/*.ts');
		} finally {
			warn.mockRestore();
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('warns when it matched files that declared nothing', async () => {
		// A different mistake with the same symptom: the glob is right and the
		// construct was never exported.
		const cwd = await mkdtemp(join(tmpdir(), 'gkm-discover-silent-'));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		try {
			await writeFile(join(cwd, 'helpers.ts'), 'export const two = 2;\n');

			await discover({ patterns: '*.ts', cwd });

			expect(warn).toHaveBeenCalledOnce();
			expect(warn.mock.calls[0]?.[0]).toContain('none declared anything');
		} finally {
			warn.mockRestore();
			await rm(cwd, { recursive: true, force: true });
		}
	});

	it('says nothing when no glob was configured', async () => {
		// A project that has not adopted constructs has nothing to be missing.
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		try {
			await discover({ patterns: [], cwd: fixtures });

			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it('says nothing when it found something', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		try {
			await found();

			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});
});

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineProject } from 'vitest/config';

// Vitest 4 resolves fixture imports from the fixture directory. Give temporary
// projects workspace dependencies without making them children of this repo.
const scratch = mkdtempSync(join(tmpdir(), 'gkm-cli-tests-'));
const dependencies = join(import.meta.dirname, 'node_modules');
const fixtureDependencies = join(scratch, 'node_modules');
mkdirSync(fixtureDependencies);
process.once('exit', () => rmSync(scratch, { recursive: true, force: true }));

for (const entry of readdirSync(dependencies)) {
	const source = join(dependencies, entry);
	const target = join(fixtureDependencies, entry);
	if (entry.startsWith('@')) {
		mkdirSync(target);
		for (const name of readdirSync(source)) {
			symlinkSync(join(source, name), join(target, name), 'junction');
		}
	} else if (!entry.startsWith('.')) {
		symlinkSync(source, target, 'junction');
	}
}

const scope = join(fixtureDependencies, '@geekmidas');
mkdirSync(scope, { recursive: true });
symlinkSync(import.meta.dirname, join(scope, 'cli'), 'junction');

export default defineProject({
	test: {
		name: '@geekmidas/cli',
		env: {
			TMPDIR: scratch,
			TEMP: scratch,
			TMP: scratch,
		},
	},
});

import { extname } from 'node:path';

/** Whether a file in a `test/` folder is a module of its own, not a test of one. */
export function isModuleFile(file: string): boolean {
	if (file.endsWith('.d.ts')) return false;
	if (/\.(spec|test)\.[cm]?[jt]s$/.test(file)) return false;
	return ['.ts', '.mts', '.js', '.mjs'].includes(extname(file));
}

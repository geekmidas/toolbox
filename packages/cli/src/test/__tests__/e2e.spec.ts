import { E2E_RUN_ENV as KIT_READS } from '@geekmidas/constructs/testing';
import { describe, expect, it } from 'vitest';
import { assertLocalDatabases, E2E_RUN_ENV, E2eDatabaseNotLocal } from '../e2e';

describe('gkm test --e2e', () => {
	it('runs beside databases on this machine', () => {
		expect(() =>
			assertLocalDatabases({
				DATABASE_URL: 'postgres://app:pw@localhost:5432/app_e2e',
				AUTH_URL: 'https://auth.example.com',
			}),
		).not.toThrow();
	});

	it('refuses one anywhere else: what it saves, it drops with the database', () => {
		const run = () =>
			assertLocalDatabases({
				DATABASE_URL: 'postgres://app:pw@db.example.com:5432/app',
			});

		expect(run).toThrow(E2eDatabaseNotLocal);
		// The address names a person's server, and its password is beside it.
		expect(run).not.toThrow(/pw/);
	});

	it('marks the run with the variable the kit reads', () => {
		expect(E2E_RUN_ENV).toBe(KIT_READS);
	});
});

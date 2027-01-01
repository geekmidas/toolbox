import { screens } from '@geekmidas/testkit/screen';
import { defineConfig } from 'vitest/config';

/**
 * The kitchen-sink suite.
 *
 * Deliberately outside the root config's `projects: ['packages/*']`: these are
 * not unit tests over a package, they are the application driven end to end
 * against the containers the local target reconciled — a real Postgres with the
 * real role split, a real MinIO with the declared bucket policy, a real Mailpit,
 * and whichever broker the project selected.
 *
 * That means they only run through `gkm test`, which is what reconciles the
 * `test` stage and injects the URLs the app reads. Running `vitest` here
 * directly gets an app with no addresses and fails at the first import, which is
 * the correct failure — there is nothing to test without the stage.
 *
 * Single-threaded and serial on purpose. The suite drives one application
 * instance holding one set of pollers; two workers would each boot their own,
 * both would drain the same queue, and which one got a given message would
 * decide whether a test passed.
 */
export default defineConfig({
	// `@kitchen-sink/constructs/*` is a tsconfig path; Vite reads those itself.
	resolve: { tsconfigPaths: true },
	test: {
		// Two kinds of file, and what differs is whether there is a page: the
		// admin's screens are drawn on one, and everything else runs as a server
		// does.
		projects: [
			{
				extends: true,
				test: {
					name: 'kitchen-sink',
					include: ['**/__tests__/**/*.spec.ts'],
					exclude: ['**/node_modules/**', '**/.gkm/**'],
				},
			},
			{
				extends: true,
				// Next leaves JSX to its own compiler; here it is Vite's to do.
				oxc: { jsx: { runtime: 'automatic' } },
				test: {
					name: 'admin-screens',
					include: ['apps/admin/src/**/*.spec.tsx'],
					...screens(),
				},
			},
		],
		// The test stage, reconciled and every construct's `db/<construct>/`
		// migrated, however the suite is started — `gkm test`, plain `vitest`, an
		// editor. Nothing is torn down: the next run applies only what is new.
		globalSetup: ['@geekmidas/cli/vitest'],
		// Vitest 4 flattened these out of `poolOptions` and dropped `minWorkers`;
		// one worker is `maxWorkers: 1` alone.
		pool: 'threads',
		maxWorkers: 1,
		fileParallelism: false,
		// Containers, a broker poll interval, and mail delivery. The default 5s
		// fails on a cold Docker rather than on anything the app did — and the
		// *first* run against a fresh stage pays for pg-boss creating its own
		// schema before it will deliver anything, which is slower than every run
		// after it.
		testTimeout: 60_000,
		hookTimeout: 60_000,
	},
});

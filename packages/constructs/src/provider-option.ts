/**
 * The `provider` a custom construct takes, as part of its options schema.
 *
 * Its own module because it is the one place this package needs Zod at run
 * time.
 */

import type { CustomKind } from '@geekmidas/manifest';
import { z } from 'zod';
import { isProviderChoice, type ProviderOption } from './provider';

/**
 * `provider`, for an options schema: a provider's descriptor, `'fake'`,
 * `'external'`, or a function of `{ stage, env }` returning one.
 *
 * Optional: a construct that names none takes the stage's
 * `deploy['<kind>'].<stage>`, and a build says so when there is neither.
 *
 * ```ts
 * options: z.object({ provider: providerOption('@acme/newsletter') })
 * ```
 */
export function providerOption(kind: CustomKind) {
	return z
		.custom<ProviderOption>(
			(value) => typeof value === 'function' || isProviderChoice(value),
			`a ${kind} takes a provider ({ provider: '<package>#<name>', options }), ` +
				`'fake', 'external', or a function of { stage, env } returning one`,
		)
		.optional();
}

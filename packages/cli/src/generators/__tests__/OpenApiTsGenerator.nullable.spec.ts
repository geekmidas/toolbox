import { e } from '@geekmidas/constructs/endpoints';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { OpenApiTsGenerator } from '../OpenApiTsGenerator';

it('generates unions for nullable Zod response fields', async () => {
	const endpoint = e
		.get('/enrollment')
		.output(
			z.object({
				label: z.string().nullable(),
				tags: z.array(z.string()).nullable(),
			}),
		)
		.handle(async () => ({ label: null, tags: null }));

	const content = await new OpenApiTsGenerator().generate([endpoint]);

	expect(content).toContain('label: string | null;');
	expect(content).toContain('tags: Array<string> | null;');
});

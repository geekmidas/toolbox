import { RestApi } from '@geekmidas/constructs/rest-api';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { OpenApiTsGenerator } from '../OpenApiTsGenerator';

const problems = new RestApi('Problems', {
	path: '.',
	defaultAuthorizer: 'none',
	errors: 'problem',
});
const legacy = new RestApi('Legacy', { path: '.', defaultAuthorizer: 'none' });

function createUser(api: RestApi<string>) {
	return api
		.post('/users')
		.body(z.object({ email: z.email() }))
		.output(z.object({ id: z.string() }))
		.error(409, 'EMAIL_TAKEN', {
			message: 'That email is already registered.',
			details: z.object({ email: z.string() }),
		})
		.error(409, 'HANDLE_TAKEN', {
			message: 'That handle is already registered.',
			details: z.object({ handle: z.string() }),
		})
		.handle(async () => ({ id: '1' }));
}

describe('OpenApiTsGenerator — refusals', () => {
	it('types each declared status as its application/problem+json body', async () => {
		const content = await new OpenApiTsGenerator().generate([
			createUser(problems) as any,
		]);

		expect(content).toContain('200: {');
		expect(content).toContain('409: {');
		expect(content).toContain(
			"code: 'EMAIL_TAKEN'; details?: { email: string } } | {",
		);
		expect(content).toContain(
			"code: 'HANDLE_TAKEN'; details?: { handle: string } }",
		);
		expect(content).not.toContain('That email is already registered.');
		// The 422 its body schema answers with.
		expect(content).toContain(
			"code: 'VALIDATION_FAILED'; details?: Array<{ message: string; path?: Array<unknown> }>",
		);
	});

	it('lists the statuses, with no body, for a surface answering the default body', async () => {
		const content = await new OpenApiTsGenerator().generate([
			createUser(legacy) as any,
		]);

		expect(content).toContain('409: {\n          content?: never;\n        };');
		expect(content).not.toContain('application/problem+json');
		expect(content).not.toContain('422:');
	});

	it('leaves an endpoint that declares none as it was', async () => {
		const health = problems.get('/health').handle(async () => ({}));
		const content = await new OpenApiTsGenerator().generate([health as any]);

		expect(content).not.toContain('application/problem+json');
	});

	it('types the configured validation status, code, message and fields', async () => {
		const custom = new RestApi('Custom', {
			path: '.',
			defaultAuthorizer: 'none',
			problems: {
				typeBase: 'https://developers.example.com/errors/',
				fields: { message: 'message' },
				validation: { status: 400, code: 'invalid_body', fields: true },
			},
		});
		const content = await new OpenApiTsGenerator().generate([
			createUser(custom),
		]);

		expect(content).toContain(
			"400: {\n          content: {\n            'application/problem+json': { type: string; status: number; instance?: string; code: 'invalid_body'; message: string; fields: Array<{ message: string; path: Array<string | number> }> };",
		);
		expect(content).not.toContain("'VALIDATION_FAILED'");
		expect(content).not.toContain('detail: string');
	});
});

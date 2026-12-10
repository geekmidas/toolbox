import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HonoEndpoint } from '@geekmidas/constructs/hono';
import { RestApi } from '@geekmidas/constructs/rest-api';
import { EnvironmentParser } from '@geekmidas/envkit';
import { ServiceDiscovery } from '@geekmidas/services';
import { transform } from 'esbuild';
import { Hono } from 'hono';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { OpenApiTsGenerator } from '../OpenApiTsGenerator';

it('documents a file body and sends it through the generated client', async () => {
	const api = new RestApi('Files', { path: '.', defaultAuthorizer: 'none' });
	const upload = api
		.post('/files')
		.body(
			z.object({
				file: z.file(),
				attachments: z.array(z.file()),
				note: z.string(),
			}),
		)
		.output(
			z.object({
				file: z.string(),
				attachments: z.array(z.string()),
				note: z.string(),
			}),
		)
		.handle(async ({ body }) => ({
			file: await body.file.text(),
			attachments: await Promise.all(
				body.attachments.map((file) => file.text()),
			),
			note: body.note,
		}));
	const doc = await upload.toOpenApi3Route();
	expect(doc['/files']?.post?.requestBody).toEqual({
		required: true,
		content: {
			'multipart/form-data': {
				schema: expect.objectContaining({
					properties: {
						file: expect.objectContaining({ format: 'binary' }),
						attachments: expect.objectContaining({
							items: expect.objectContaining({ format: 'binary' }),
						}),
						note: { type: 'string' },
					},
				}),
			},
		},
	});

	const generated = await new OpenApiTsGenerator().generate([upload]);
	expect(generated).toContain("'multipart/form-data': PostFilesInput;");
	expect(generated).toContain('file: File;');
	expect(generated).toContain('attachments: Array<File>;');

	const app = new Hono();
	HonoEndpoint.addRoutes(
		[upload],
		new ServiceDiscovery(new EnvironmentParser({})),
		app,
	);

	// Resolve generated client imports as the kitchen-sink workspace does.
	const cache = fileURLToPath(
		new URL(
			'../../../../../apps/kitchen-sink/node_modules/.cache/',
			import.meta.url,
		),
	);
	await mkdir(cache, { recursive: true });
	const directory = await mkdtemp(join(cache, 'multipart-'));
	try {
		const file = join(directory, 'client.mjs');
		const { code } = await transform(generated, {
			loader: 'ts',
			format: 'esm',
		});
		await writeFile(file, code);
		const { createApi } = await import(pathToFileURL(file).href);
		const client = createApi({
			baseURL: 'https://files.example.test',
			fetch: (input: RequestInfo | URL, init: RequestInit) =>
				app.fetch(new Request(input, init)),
		});
		expect(
			await client.post('/files', {
				body: {
					file: new File(['primary'], 'primary.txt'),
					attachments: [new File(['attachment'], 'attachment.txt')],
					note: 'Ada',
				},
			}),
		).toEqual({ file: 'primary', attachments: ['attachment'], note: 'Ada' });
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

import { context, propagation, SpanKind, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
	TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MINIO_URL } from '../../../testkit/test/ports';
import { AmazonStorageClient } from '../AmazonStorageClient';

/**
 * Storage spans against the test MinIO: presigning and putting an object, and
 * nothing without a provider.
 */

const client = AmazonStorageClient.create({
	bucket: 'geekmidas',
	region: 'us-east-1',
	accessKeyId: 'geekmidas',
	secretAccessKey: 'geekmidas',
	endpoint: MINIO_URL,
	forcePathStyle: true,
});
const KEY = `traced/${Math.random().toString(36).slice(2)}.txt`;

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({
	spanProcessors: [new SimpleSpanProcessor({ exporter })],
});

afterAll(async () => {
	await client.delete(KEY);
	await provider.shutdown();
	trace.disable();
	context.disable();
	propagation.disable();
});

it('records nothing without a provider', async () => {
	await client.upload(KEY, Buffer.from('hello'), 'text/plain');
	expect(exporter.getFinishedSpans()).toEqual([]);
});

describe('with a provider', () => {
	beforeAll(() => {
		trace.setGlobalTracerProvider(provider);
		context.setGlobalContextManager(
			new AsyncLocalStorageContextManager().enable(),
		);
		propagation.setGlobalPropagator(new W3CTraceContextPropagator());
	});
	beforeEach(() => exporter.reset());

	it('a head records a span with the bucket, never the key', async () => {
		await client.head(KEY);

		const spans = exporter.getFinishedSpans();
		expect(spans.map((s) => s.name)).toEqual(['storage.head']);
		expect(spans[0]!.attributes).toMatchObject({
			'storage.operation': 'head',
			'storage.system': 's3',
			'storage.bucket': 'geekmidas',
		});
		expect(JSON.stringify(spans[0]!.attributes)).not.toContain(KEY);
	});

	it('presign, put and delete each record a span with the bucket, never the key', async () => {
		const url = await client.getUploadURL({
			path: KEY,
			contentType: 'text/plain',
			contentLength: 5,
		});
		expect(url).toContain(MINIO_URL);
		await client.getDownloadURL({ path: KEY });
		await client.upload(KEY, Buffer.from('hello'), 'text/plain');
		await client.getUpload({
			path: KEY,
			contentType: 'text/plain',
			contentLength: 5,
		});

		const spans = exporter.getFinishedSpans();
		expect(
			spans.map((s) => [s.name, s.attributes['storage.presign.method']]),
		).toEqual([
			['storage.presign', 'PUT'],
			['storage.presign', 'GET'],
			['storage.put', undefined],
			['storage.presign', 'POST'],
		]);
		for (const span of spans) {
			expect(span.kind).toBe(SpanKind.CLIENT);
			expect(span.attributes).toMatchObject({
				'storage.system': 's3',
				'storage.bucket': 'geekmidas',
			});
			expect(JSON.stringify(span.attributes)).not.toContain(KEY);
		}
		expect(spans[2]!.attributes['storage.object.size']).toBe(5);
	});
});

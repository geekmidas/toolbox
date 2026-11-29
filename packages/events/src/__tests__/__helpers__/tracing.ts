import { context, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import {
	InMemorySpanExporter,
	type ReadableSpan,
	SimpleSpanProcessor,
	TracerProvider,
} from '@opentelemetry/sdk-trace';

/**
 * A real tracer provider, registered globally the way a process's telemetry
 * setup registers one — W3C propagation and an async-local context included —
 * exporting into memory.
 */
export function startTracing() {
	const exporter = new InMemorySpanExporter();
	const provider = new TracerProvider({
		spanProcessors: [new SimpleSpanProcessor({ exporter })],
	});
	trace.setGlobalTracerProvider(provider);
	context.setGlobalContextManager(
		new AsyncLocalStorageContextManager().enable(),
	);
	propagation.setGlobalPropagator(new W3CTraceContextPropagator());

	return {
		exporter,
		spans: (): ReadableSpan[] => exporter.getFinishedSpans(),
		async stop() {
			await provider.shutdown();
			trace.disable();
			context.disable();
			propagation.disable();
		},
	};
}

import qs from 'qs';
import { methodCalls } from './methods';
import { type TraceContextInjector, traceContextInjector } from './telemetry';
import type {
	EndpointString,
	ErrorTransformer,
	ExtractEndpointResponse,
	FetcherOptions,
	FilteredRequestConfig,
	ParseEndpoint,
	TypedApiFunction,
	TypedEndpoint,
	WrappedResult,
} from './types';

export type { FetcherOptions, WrappedResult } from './types';

export class TypedFetcher<Paths> {
	private baseURL: string;
	private defaultHeaders: Record<string, string>;
	private options: FetcherOptions;
	private fetchFn: FetchFn;
	private injectTraceContext: TraceContextInjector | undefined;

	static getFetchFn(fn?: FetchFn): FetchFn {
		if (fn) {
			return fn;
		}

		if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
			return window.fetch.bind(window);
		}

		if (
			typeof globalThis !== 'undefined' &&
			typeof globalThis.fetch === 'function'
		) {
			return globalThis.fetch.bind(globalThis);
		}

		throw new Error('No fetch implementation found');
	}

	constructor(options: FetcherOptions = {}) {
		this.baseURL = options.baseURL || '';
		this.defaultHeaders = options.headers || {};
		this.options = options;
		this.fetchFn = TypedFetcher.getFetchFn(options.fetch);
		this.injectTraceContext = traceContextInjector(
			this.baseURL,
			options.telemetry,
		);
	}

	async request<T extends TypedEndpoint<Paths>>(
		endpoint: T,
		config?: FilteredRequestConfig<Paths, T>,
	): Promise<ExtractEndpointResponse<Paths, T>> {
		const { method, route } = this.parseEndpoint(endpoint);

		// Replace path parameters
		let url = route;
		if (config && 'params' in config && config.params) {
			Object.entries(config.params as Record<string, unknown>).forEach(
				([key, value]) => {
					url = url.replace(`{${key}}`, encodeURIComponent(String(value)));
				},
			);
		}

		// Add query parameters
		if (config && 'query' in config && config.query) {
			const queryString = qs.stringify(config.query, {
				encode: true,
				arrayFormat: 'brackets',
				skipNulls: true,
			});
			if (queryString) {
				url += `?${queryString}`;
			}
		}

		// Build request configuration
		let requestConfig: RequestInit = {
			method: method.toUpperCase(),
			headers: {
				...this.defaultHeaders,
				...((config && 'headers' in config && config.headers) || {}),
			},
		};

		// Add body if present
		if (config && 'body' in config && config.body) {
			const body = config.body;
			if (
				body instanceof FormData ||
				this.options.multipart?.includes(endpoint)
			) {
				requestConfig.body =
					body instanceof FormData ? body : multipartBody(body);
				// Fetch sets the Content-Type and the boundary together.
				const headers = requestConfig.headers as Record<string, string>;
				for (const name of Object.keys(headers)) {
					if (name.toLowerCase() === 'content-type') delete headers[name];
				}
			} else {
				requestConfig.body = JSON.stringify(body);
				requestConfig.headers = {
					...requestConfig.headers,
					'Content-Type': 'application/json',
				};
			}
		}

		// Trace context, before the interceptor so it sees the final headers
		this.injectTraceContext?.(
			`${this.baseURL}${url}`,
			requestConfig.headers as Record<string, string>,
		);

		// Apply request interceptor
		if (this.options.onRequest) {
			requestConfig = await this.options.onRequest(requestConfig);
		}

		try {
			// Make the request
			let response = await this.fetchFn(`${this.baseURL}${url}`, requestConfig);

			// Apply response interceptor
			if (this.options.onResponse) {
				response = await this.options.onResponse(response);
			}

			// Handle errors
			if (!response.ok) {
				throw response;
			}

			// Handle empty responses (204 No Content, etc.)
			if (
				response.status === 204 ||
				response.headers.get('content-length') === '0'
			) {
				return undefined as ExtractEndpointResponse<Paths, T>;
			}

			// Parse JSON response
			const data = await response.json();
			return data as ExtractEndpointResponse<Paths, T>;
		} catch (error) {
			// Apply error handler
			if (this.options.onError) {
				// @ts-expect-error
				await this.options.onError(error);
			}
			throw error;
		}
	}

	wrap<E = unknown>(onError?: ErrorTransformer<E>) {
		return <T extends TypedEndpoint<Paths>>(
			endpoint: T,
			config?: FilteredRequestConfig<Paths, T>,
		): Promise<WrappedResult<ExtractEndpointResponse<Paths, T>, E>> =>
			this.request(endpoint, config).then(
				(data) => ({ ok: true as const, data }),
				async (error) => ({
					ok: false as const,
					error: onError ? await onError(error) : (error as E),
				}),
			);
	}

	private parseEndpoint<T extends EndpointString>(
		endpoint: T,
	): ParseEndpoint<T> {
		const [method, ...routeParts] = endpoint.split(' ');
		const route = routeParts.join(' ');
		return { method: method?.toLowerCase() ?? '', route } as ParseEndpoint<T>;
	}
}

function multipartBody(body: unknown): FormData {
	const form = new FormData();
	for (const [name, value] of Object.entries(body as Record<string, unknown>)) {
		for (const part of Array.isArray(value) ? value : [value]) {
			if (part !== undefined)
				form.append(name, part instanceof Blob ? part : String(part));
		}
	}
	return form;
}

export function createTypedFetcher<Paths>(options?: FetcherOptions) {
	const fetcher = new TypedFetcher<Paths>(options);
	const fn = <T extends TypedEndpoint<Paths>>(
		endpoint: T,
		config?: FilteredRequestConfig<Paths, T>,
	) => fetcher.request(endpoint, config);

	return Object.assign(fn, methodCalls<Paths>(fn as TypedApiFunction<Paths>), {
		wrap: <E = unknown>(onError?: ErrorTransformer<E>) =>
			Object.assign(fetcher.wrap(onError), fn, {
				wrap: undefined,
			}),
	});
}

export type FetchFn = typeof fetch;

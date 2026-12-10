import {
	documentResponseHeaders,
	type Endpoint,
	MULTIPART_FORM_DATA,
	requestBodyFormat,
} from '@geekmidas/constructs/endpoints';
import {
	getRegisteredZodJsonSchemas,
	getSchemaMetadata,
	hasJsonSchema,
	toJsonSchema,
} from '@geekmidas/schema/conversion';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import {
	type ClientTelemetryDefault,
	printTelemetryDefault,
} from './clientTelemetry.js';
import {
	type ResponseHeaderInfo,
	requestHeadersInterface,
	responseHeadersType,
} from './openApiHeaders.js';
import {
	declaredResponseSchemas,
	printResponses,
	type ResponsesInfo,
} from './openApiResponses.js';
import { withProblemResponses } from './problemResponses.js';
import { generateWebhookTypes } from './webhookTypes.js';

export type { ClientTelemetryDefault } from './clientTelemetry.js';

export interface OpenApiTsOptions {
	title?: string;
	version?: string;
	description?: string;
	summary?: string;
	contact?: { name?: string; url?: string; email?: string };
	license?: { name: string; identifier?: string; url?: string };
	/** Where the API is reached, stage by stage. */
	servers?: { url: string; description?: string }[];
	/**
	 * Trace propagation in the generated `createApi`, off by default. The
	 * site's edge to a `Telemetry` construct is what turns it on.
	 */
	telemetry?: ClientTelemetryDefault;
}

// JSON Schema type definition
interface JsonSchema {
	// An array since Zod 4.6, which writes a union of primitives — a nullable
	// string among them — as `type: ['string', 'null']` rather than `anyOf`.
	type?: string | string[];
	/** A literal — `z.literal('open')` is `{ type: 'string', const: 'open' }`. */
	const?: unknown;
	properties?: Record<string, JsonSchema>;
	items?: JsonSchema;
	required?: string[];
	enum?: string[];
	$ref?: string;
	anyOf?: JsonSchema[];
	oneOf?: JsonSchema[];
	allOf?: JsonSchema[];
	additionalProperties?: boolean | JsonSchema;
	[key: string]: unknown;
}

// Security scheme type (OpenAPI 3.1)
interface SecuritySchemeObject {
	type: 'apiKey' | 'http' | 'mutualTLS' | 'oauth2' | 'openIdConnect';
	description?: string;
	name?: string;
	in?: 'query' | 'header' | 'cookie';
	scheme?: string;
	bearerFormat?: string;
	flows?: Record<string, unknown>;
	openIdConnectUrl?: string;
	[key: string]: unknown;
}

interface EndpointInfo extends ResponsesInfo {
	endpoint: string;
	route: string;
	method: string;
	authorizerName: string | null;
	/** @deprecated Use securityScheme instead */
	authorizerType: string | null;
	/** The OpenAPI security scheme definition for this endpoint's authorizer */
	securityScheme: SecuritySchemeObject | null;
	/**
	 * Every authorizer the endpoint accepts, in order — the first is
	 * `authorizerName`. Any one of them is enough.
	 */
	alternatives: { name: string; scheme: SecuritySchemeObject | null }[];
	input?: {
		body?: StandardSchemaV1;
		query?: StandardSchemaV1;
		params?: StandardSchemaV1;
		headers?: StandardSchemaV1;
	};
	output?: StandardSchemaV1;
	description?: string;
	tags?: string[];
	operationId?: string;
	responseType: string;
	/** Whether the request may leave its body out. */
	bodyOptional: boolean;
	summary?: string;
	deprecated?: boolean;
	/** The refusals it documents, beside its success. */
	endpointDefinition: Endpoint<any, any, any, any, any, any>;
	requestBodyType: ReturnType<typeof requestBodyFormat>['contentType'];
	/** The headers its successful response carries — `.responseHeaders()`. */
	responseHeaders?: Record<string, ResponseHeaderInfo>;
}

/**
 * What `endpointAuth` says of one endpoint: its scheme, every scheme it
 * accepts when there is more than one, or `null` when it is public.
 */
type EndpointAuthEntry = string | string[] | null;

/**
 * Each authorizer an endpoint accepts with its scheme, in order. An endpoint
 * from a constructs version without `security` has only its `authorizer`.
 */
function endpointAlternatives(
	ep: Endpoint<any, any, any, any, any, any>,
): EndpointInfo['alternatives'] {
	const authorizers = ep.security?.length
		? ep.security.map((s) => s.authorizer)
		: ep.authorizer
			? [ep.authorizer]
			: [];
	return authorizers.map((a) => ({
		name: a.name,
		scheme: (a.securityScheme as SecuritySchemeObject | undefined) ?? null,
	}));
}

interface SecuritySchemeInfo {
	name: string;
	type: string;
	scheme: SecuritySchemeObject;
}

/**
 * Generates TypeScript OpenAPI module from endpoints.
 * Outputs:
 * - securitySchemes: typed security scheme definitions
 * - endpointAuth: runtime map of endpoints to auth requirements
 * - paths: TypeScript interface for type-safe fetcher
 * - schema interfaces: reusable TypeScript types from Zod/Valibot schemas
 */
export class OpenApiTsGenerator {
	async generate(
		endpoints: Endpoint<any, any, any, any, any, any>[],
		options: OpenApiTsOptions = {},
	): Promise<string> {
		const {
			title = 'API',
			version = '1.0.0',
			description,
			telemetry = false,
		} = options;
		const info = {
			title,
			...(options.summary ? { summary: options.summary } : {}),
			version,
			...(description ? { description } : {}),
			...(options.contact ? { contact: options.contact } : {}),
			...(options.license ? { license: options.license } : {}),
			...(options.servers?.length ? { servers: options.servers } : {}),
		};
		const telemetryDefault = printTelemetryDefault(telemetry);

		// Extract endpoint info
		const endpointInfos = await this.extractEndpointInfos(endpoints);

		// Collect unique security schemes
		const securitySchemes = this.collectSecuritySchemes(endpointInfos);

		// Build endpoint auth map
		const endpointAuth = this.buildEndpointAuthMap(endpointInfos);

		// Generate schema interfaces
		const schemaInterfaces = await this.generateSchemaInterfaces(endpointInfos);

		// Generate paths interface
		const pathsInterface = await this.generatePathsInterface(endpointInfos);

		// What the API sends its users, for a receiver to type its handler by.
		const webhookTypes = generateWebhookTypes(endpoints, (schema) =>
			this.jsonSchemaTypeToTs(schema),
		);

		// Build the final TypeScript module
		const module = this.buildModule({
			info,
			securitySchemes,
			endpointAuth,
			schemaInterfaces,
			pathsInterface,
			telemetryDefault,
			multipart: endpointInfos
				.filter((info) => info.requestBodyType === MULTIPART_FORM_DATA)
				.map((info) => info.endpoint),
		});
		return module + webhookTypes;
	}

	private async extractEndpointInfos(
		endpoints: Endpoint<any, any, any, any, any, any>[],
	): Promise<EndpointInfo[]> {
		return Promise.all(
			endpoints.map(async (ep) => {
				const route = ep.route.replace(/:(\w+)/g, '{$1}');
				const method = ep.method.toUpperCase();

				// Get security scheme from authorizer (if available)
				// This is the preferred way - the scheme is stored directly on the authorizer
				const securityScheme = ep.authorizer?.securityScheme as
					| SecuritySchemeObject
					| undefined;

				return {
					endpoint: `${method} ${route}`,
					route,
					method,
					authorizerName: ep.authorizer?.name ?? null,
					authorizerType: ep.authorizer?.type ?? null,
					securityScheme: securityScheme ?? null,
					alternatives: endpointAlternatives(ep),
					input: ep.input,
					output: ep.outputSchema,
					description: ep.description,
					tags: ep.tags,
					operationId: ep.operationId,
					responseType: ep.responseType ?? 'application/json',
					summary: ep.summary,
					endpointDefinition: ep,
					requestBodyType: requestBodyFormat(ep.input?.body).contentType,
					deprecated: ep.deprecated,
					bodyOptional:
						typeof ep.isBodyOptional === 'function'
							? await ep.isBodyOptional()
							: false,
					status: ep.status ?? 200,
					responses: ep.declaredResponses ?? [],
					responseHeaders: (await documentResponseHeaders(
						ep.responseHeaders,
					)) as Record<string, ResponseHeaderInfo> | undefined,
				};
			}),
		);
	}

	private collectSecuritySchemes(
		endpointInfos: EndpointInfo[],
	): SecuritySchemeInfo[] {
		const schemes = new Map<string, SecuritySchemeInfo>();

		for (const info of endpointInfos) {
			if (info.authorizerName && !schemes.has(info.authorizerName)) {
				// Prefer the stored security scheme (from .securitySchemes() or built-ins)
				// Fall back to inference from authorizerType for backward compatibility
				const scheme =
					info.securityScheme ??
					(info.authorizerType
						? this.mapAuthorizerToSecurityScheme(
								info.authorizerType,
								info.authorizerName,
							)
						: null);

				if (scheme) {
					schemes.set(info.authorizerName, {
						name: info.authorizerName,
						type: scheme.type,
						scheme,
					});
				}
			}
		}

		// Every alternative's scheme, not just the first: a client calls an
		// endpoint that accepts several with whichever it has a strategy for.
		for (const info of endpointInfos) {
			for (const { name, scheme } of info.alternatives.slice(1)) {
				if (scheme && !schemes.has(name)) {
					schemes.set(name, { name, type: scheme.type, scheme });
				}
			}
		}

		return Array.from(schemes.values());
	}

	private mapAuthorizerToSecurityScheme(
		type: string,
		_name: string,
	): SecuritySchemeObject {
		switch (type.toLowerCase()) {
			case 'jwt':
			case 'bearer':
				return {
					type: 'http',
					scheme: 'bearer',
					bearerFormat: 'JWT',
				};
			case 'iam':
			case 'aws-sigv4':
			case 'sigv4':
				return {
					type: 'apiKey',
					in: 'header',
					name: 'Authorization',
					'x-amazon-apigateway-authtype': 'awsSigv4',
				};
			case 'apikey':
			case 'api-key':
				return {
					type: 'apiKey',
					in: 'header',
					name: 'X-API-Key',
				};
			case 'oauth2':
				return {
					type: 'oauth2',
					flows: {},
				};
			case 'oidc':
			case 'openidconnect':
				return {
					type: 'openIdConnect',
					openIdConnectUrl: '',
				};
			default:
				return {
					type: 'http',
					scheme: 'bearer',
				};
		}
	}

	private buildEndpointAuthMap(
		endpointInfos: EndpointInfo[],
	): Record<string, EndpointAuthEntry> {
		const authMap: Record<string, EndpointAuthEntry> = {};

		for (const info of endpointInfos) {
			// One scheme stays a string, as it always was; an endpoint that
			// accepts several lists them in order, for the fetcher to pick from.
			const alternatives = info.alternatives
				.filter(({ scheme }) => scheme)
				.map(({ name }) => name);
			authMap[info.endpoint] =
				alternatives.length > 1 ? alternatives : info.authorizerName;
		}

		return authMap;
	}

	private async generateSchemaInterfaces(
		endpointInfos: EndpointInfo[],
	): Promise<string> {
		const interfaces: string[] = [];
		const generatedNames = new Set<string>();
		// Collect nested schemas with $defs (from .meta({ id: 'X' }))
		const collectedDefs = new Map<string, JsonSchema>();

		for (const info of endpointInfos) {
			const baseName = this.getSchemaBaseName(info);

			// Input body schema
			if (info.input?.body) {
				const name = await this.getSchemaName(
					info.input.body,
					`${baseName}Input`,
				);
				if (!generatedNames.has(name)) {
					const schema = await this.schemaToInterfaceWithDefs(
						info.input.body,
						name,
						collectedDefs,
					);
					if (schema) {
						interfaces.push(schema);
						generatedNames.add(name);
					}
				}
			}

			// Input params schema
			if (info.input?.params) {
				const name = await this.getSchemaName(
					info.input.params,
					`${baseName}Params`,
				);
				if (!generatedNames.has(name)) {
					const schema = await this.schemaToInterfaceWithDefs(
						info.input.params,
						name,
						collectedDefs,
					);
					if (schema) {
						interfaces.push(schema);
						generatedNames.add(name);
					}
				}
			}

			// Input query schema
			if (info.input?.query) {
				const name = await this.getSchemaName(
					info.input.query,
					`${baseName}Query`,
				);
				if (!generatedNames.has(name)) {
					const schema = await this.schemaToInterfaceWithDefs(
						info.input.query,
						name,
						collectedDefs,
					);
					if (schema) {
						interfaces.push(schema);
						generatedNames.add(name);
					}
				}
			}

			// Request headers — keyed by header name, which needs quoting
			if (info.input?.headers && !generatedNames.has(`${baseName}Headers`)) {
				interfaces.push(
					requestHeadersInterface(
						info.input.headers,
						`${baseName}Headers`,
						(schema) => this.jsonSchemaTypeToTs(schema),
					),
				);
				generatedNames.add(`${baseName}Headers`);
			}

			// Output schema
			if (info.output) {
				const name = await this.getSchemaName(info.output, `${baseName}Output`);
				if (!generatedNames.has(name)) {
					const schema = await this.schemaToInterfaceWithDefs(
						info.output,
						name,
						collectedDefs,
					);
					if (schema) {
						interfaces.push(schema);
						generatedNames.add(name);
					}
				}
			}

			// Each response `.response()` declared
			for (const declared of declaredResponseSchemas(info, baseName)) {
				const name = await this.getSchemaName(
					declared.schema,
					declared.defaultName,
				);
				if (!generatedNames.has(name)) {
					const schema = await this.schemaToInterfaceWithDefs(
						declared.schema,
						name,
						collectedDefs,
					);
					if (schema) {
						interfaces.push(schema);
						generatedNames.add(name);
					}
				}
			}
		}

		// Pull in every schema registered via `.meta({ id })` in zod's global
		// registry, even when no endpoint references it directly. This makes
		// derived schemas like `UserSchema.pick(...)` discoverable through the
		// named parent type without requiring the parent to be wired into an
		// endpoint.
		const registrySchemas = await getRegisteredZodJsonSchemas();
		for (const [rawName, rawSchema] of Object.entries(registrySchemas)) {
			const defName = this.pascalCase(rawName);
			if (collectedDefs.has(defName) || generatedNames.has(defName)) {
				continue;
			}
			const {
				id: _id,
				$defs: _defs,
				...rest
			} = rawSchema as JsonSchema & {
				id?: string;
			};
			collectedDefs.set(defName, rest as JsonSchema);
		}

		// Generate interfaces for collected $defs (nested schemas with .meta({ id: 'X' }))
		for (const [defName, defSchema] of collectedDefs) {
			if (!generatedNames.has(defName)) {
				const interfaceStr = this.jsonSchemaToInterface(defSchema, defName);
				interfaces.push(interfaceStr);
				generatedNames.add(defName);
			}
		}

		return interfaces.join('\n\n');
	}

	/**
	 * Get the name for a schema, using metadata `id` if available,
	 * otherwise falling back to the provided default name.
	 */
	private async getSchemaName(
		schema: StandardSchemaV1,
		defaultName: string,
	): Promise<string> {
		try {
			const metadata = await getSchemaMetadata(schema);
			if (metadata?.id) {
				return this.pascalCase(metadata.id);
			}
		} catch {
			// Ignore metadata extraction errors
		}
		return defaultName;
	}

	private getSchemaBaseName(info: EndpointInfo): string {
		if (info.operationId) {
			return this.pascalCase(info.operationId);
		}

		// Generate name from method + route
		const routeParts = info.route
			.replace(/[{}]/g, '')
			.split('/')
			.filter(Boolean)
			.map((part) => this.pascalCase(part));

		return `${this.pascalCase(info.method.toLowerCase())}${routeParts.join('')}`;
	}

	private pascalCase(str: string): string {
		return str
			.replace(/[-_](.)/g, (_, c) => c.toUpperCase())
			.replace(/^./, (c) => c.toUpperCase());
	}

	/**
	 * Convert schema to interface while collecting $defs for nested schemas
	 * with .meta({ id: 'X' }).
	 */
	private async schemaToInterfaceWithDefs(
		schema: StandardSchemaV1,
		name: string,
		collectedDefs: Map<string, JsonSchema>,
	): Promise<string | null> {
		try {
			// The raw JSON Schema, $defs intact (convertStandardSchemaToJsonSchema
			// strips them). A schema with no Standard JSON Schema is typed as
			// unknown rather than failing the whole client.
			if (!hasJsonSchema(schema)) return unknownType(name);
			const jsonSchema = toJsonSchema(schema);
			if (!jsonSchema) return unknownType(name);

			// Extract $defs from the JSON schema (these come from .meta({ id: 'X' }))
			if (jsonSchema.$defs && typeof jsonSchema.$defs === 'object') {
				for (const [defName, defSchema] of Object.entries(jsonSchema.$defs)) {
					if (!collectedDefs.has(defName)) {
						// Remove the 'id' field from the schema as it's just metadata
						const { id, ...schemaWithoutId } = defSchema as JsonSchema & {
							id?: string;
						};
						collectedDefs.set(defName, schemaWithoutId as JsonSchema);
					}
				}
			}

			// Remove $defs from the schema before converting to interface
			const { $defs, ...schemaWithoutDefs } = jsonSchema;

			// A schema that *is* a registered schema converts to nothing but a
			// `$ref` at it, and the def it points at has already been collected
			// above — so emitting a declaration here as well produces
			// `export type User = User`, a circular alias that is not a type.
			//
			// Zod used to inline this case and only started emitting the `$ref` in
			// 4.6, which is how the bug arrived without the generator changing.
			const ref = (schemaWithoutDefs as { $ref?: string }).$ref;
			if (
				ref &&
				Object.keys(schemaWithoutDefs).every(
					(k) => k === '$ref' || k === '$schema',
				)
			) {
				const target = ref.split('/').pop();
				// The def's own interface is the declaration. Only alias it when the
				// names actually differ, which is when the alias says something.
				return target === name ? null : `export type ${name} = ${target};`;
			}

			return this.jsonSchemaToInterface(schemaWithoutDefs, name);
		} catch {
			return unknownType(name);
		}
	}

	private jsonSchemaToInterface(schema: JsonSchema, name: string): string {
		if (schema.type !== 'object' || !schema.properties) {
			// For non-object types, create a type alias
			const typeStr = this.jsonSchemaTypeToTs(schema);
			return `export type ${name} = ${typeStr};`;
		}

		const props: string[] = [];
		const required = new Set(schema.required || []);

		for (const [propName, propSchema] of Object.entries(schema.properties)) {
			const isRequired = required.has(propName);
			const typeStr = this.jsonSchemaTypeToTs(propSchema as JsonSchema);
			const optionalMark = isRequired ? '' : '?';
			props.push(`  ${propName}${optionalMark}: ${typeStr};`);
		}

		return `export interface ${name} {\n${props.join('\n')}\n}`;
	}

	private jsonSchemaTypeToTs(schema: JsonSchema): string {
		if (!schema) return 'unknown';

		if (schema.$ref) {
			// Extract name from $ref
			const refName = schema.$ref.split('/').pop() || 'unknown';
			return refName;
		}

		// Before the type: a literal is narrower than the type it belongs to, and
		// reading only the type turned `'open' | 'closed'` into `string | string`.
		if (schema.const !== undefined) {
			return typeof schema.const === 'string'
				? `'${schema.const}'`
				: String(schema.const);
		}

		if (schema.anyOf) {
			return schema.anyOf
				.map((s: JsonSchema) => this.jsonSchemaTypeToTs(s))
				.join(' | ');
		}

		if (schema.oneOf) {
			return schema.oneOf
				.map((s: JsonSchema) => this.jsonSchemaTypeToTs(s))
				.join(' | ');
		}

		if (schema.allOf) {
			return schema.allOf
				.map((s: JsonSchema) => this.jsonSchemaTypeToTs(s))
				.join(' & ');
		}

		if (Array.isArray(schema.type)) {
			return schema.type
				.map((type) => this.jsonSchemaTypeToTs({ ...schema, type }))
				.join(' | ');
		}

		switch (schema.type) {
			case 'string':
				if (schema.format === 'binary') return 'File';
				if (schema.enum) {
					return schema.enum
						.map(
							(value) =>
								`'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`,
						)
						.join(' | ');
				}
				return 'string';
			case 'number':
			case 'integer':
				return 'number';
			case 'boolean':
				return 'boolean';
			case 'null':
				return 'null';
			case 'array':
				if (schema.items) {
					return `Array<${this.jsonSchemaTypeToTs(schema.items as JsonSchema)}>`;
				}
				return 'Array<unknown>';
			case 'object':
				if (schema.properties) {
					const props: string[] = [];
					const required = new Set(schema.required || []);
					for (const [propName, propSchema] of Object.entries(
						schema.properties,
					)) {
						const isRequired = required.has(propName);
						const typeStr = this.jsonSchemaTypeToTs(propSchema as JsonSchema);
						const optionalMark = isRequired ? '' : '?';
						props.push(`${propName}${optionalMark}: ${typeStr}`);
					}
					return `{ ${props.join('; ')} }`;
				}
				if (schema.additionalProperties) {
					const valueType = this.jsonSchemaTypeToTs(
						schema.additionalProperties as JsonSchema,
					);
					return `Record<string, ${valueType}>`;
				}
				return 'Record<string, unknown>';
			default:
				return 'unknown';
		}
	}

	private async generatePathsInterface(
		endpointInfos: EndpointInfo[],
	): Promise<string> {
		const pathGroups = new Map<string, EndpointInfo[]>();

		// Group endpoints by route
		for (const info of endpointInfos) {
			const existing = pathGroups.get(info.route) || [];
			existing.push(info);
			pathGroups.set(info.route, existing);
		}

		const pathEntries: string[] = [];

		for (const [route, infos] of pathGroups) {
			const methodEntries: string[] = [];

			for (const info of infos) {
				const methodDef = await this.generateMethodDefinition(info);
				methodEntries.push(
					`${operationDoc(info)}    ${info.method.toLowerCase()}: ${methodDef};`,
				);
			}

			// Add path parameters if present
			const firstWithParams = infos.find((i) => i.input?.params);
			let paramsEntry = '';
			if (firstWithParams?.input?.params) {
				const paramsName = await this.getSchemaName(
					firstWithParams.input.params,
					`${this.getSchemaBaseName(firstWithParams)}Params`,
				);
				paramsEntry = `\n    parameters: {\n      path: ${paramsName};\n    };`;
			}

			pathEntries.push(
				`  '${route}': {${paramsEntry}\n${methodEntries.join('\n')}\n  };`,
			);
		}

		return `export interface paths {\n${pathEntries.join('\n')}\n}`;
	}

	private async generateMethodDefinition(info: EndpointInfo): Promise<string> {
		const parts: string[] = [];
		const baseName = this.getSchemaBaseName(info);

		// Request body
		if (info.input?.body) {
			const bodyName = await this.getSchemaName(
				info.input.body,
				`${baseName}Input`,
			);
			// An optional body is an optional key, as openapi-typescript writes
			// `required: false` — which is what lets the client leave it out.
			const key = info.bodyOptional ? 'requestBody?' : 'requestBody';
			parts.push(`${key}: {
        content: {
          '${info.requestBodyType}': ${bodyName};
        };
      }`);
		}

		// Query parameters
		if (info.input?.query) {
			const queryName = await this.getSchemaName(
				info.input.query,
				`${baseName}Query`,
			);
			parts.push(`parameters: {
        query: ${queryName};${info.input.headers ? `\n        header: ${baseName}Headers;` : ''}
      }`);
		} else if (info.input?.headers) {
			parts.push(`parameters: {
        header: ${baseName}Headers;
      }`);
		}

		// Responses
		const outputName = info.output
			? await this.getSchemaName(info.output, `${baseName}Output`)
			: 'unknown';
		parts.push(
			await printResponses(
				info,
				outputName,
				declaredResponseSchemas(info, baseName),
				(d) => this.getSchemaName(d.schema, d.defaultName),
			),
		);
		if (info.responseHeaders) {
			// The declared response headers go on the response the handler
			// answers by default.
			const headers = responseHeadersType(info.responseHeaders, (s) =>
				this.jsonSchemaTypeToTs(s),
			);
			// Under its own status, or 200 where the default is typed there (a
			// redirect's).
			const responses = parts.pop()!;
			const entry = [info.status, 200]
				.map((status) => `        ${status}: {\n`)
				.find((candidate) => responses.includes(candidate));
			parts.push(
				entry
					? responses.replace(entry, `${entry}          headers: ${headers};\n`)
					: responses,
			);
		}
		parts.push(
			await withProblemResponses(parts.pop()!, info.endpointDefinition, (s) =>
				this.jsonSchemaTypeToTs(s),
			),
		);

		return `{\n      ${parts.join(';\n      ')};\n    }`;
	}

	private buildModule(params: {
		info: Record<string, unknown>;
		securitySchemes: SecuritySchemeInfo[];
		endpointAuth: Record<string, EndpointAuthEntry>;
		schemaInterfaces: string;
		pathsInterface: string;
		telemetryDefault: string;
		multipart: string[];
	}): string {
		const {
			info,
			securitySchemes,
			endpointAuth,
			schemaInterfaces,
			pathsInterface,
			telemetryDefault,
			multipart,
		} = params;
		const multipartOption = multipart.length
			? `\n    multipart: ${JSON.stringify(multipart)},`
			: '';

		const telemetrySection = `
// ============================================================
// Trace Propagation
// ============================================================

/**
 * Whether \`createApi\` sends W3C trace context (\`traceparent\`,
 * \`tracestate\`) to this API when its caller does not say. Set by gkm from
 * the site's edge to a \`Telemetry\` construct; \`false\` sends none.
 */
export const telemetryDefault: boolean | ClientTelemetryOptions = ${telemetryDefault};
`;

		const securitySchemesObj = securitySchemes.reduce(
			(acc, s) => {
				acc[s.name] = s.scheme;
				return acc;
			},
			{} as Record<string, SecuritySchemeObject>,
		);

		const schemeNames = securitySchemes.map((s) => `'${s.name}'`).join(' | ');

		// Generate createApi only if there are security schemes
		const hasSecuritySchemes = schemeNames.length > 0;

		const createApiSection = hasSecuritySchemes
			? `
// ============================================================
// API Client Factory
// ============================================================

import {
  createAuthAwareFetcher,
  type AuthFetcherOptions,
} from '@geekmidas/client/auth-fetcher';
import { createEndpointHooks } from '@geekmidas/client/endpoint-hooks';
import type { ClientTelemetryOptions } from '@geekmidas/client/telemetry';
import type { QueryClient } from '@tanstack/react-query';
${telemetrySection}
/**
 * Options for creating the API client.
 */
export interface CreateApiOptions {
  /** Base URL for all API requests (required) */
  baseURL: string;
  /**
   * Auth strategies for the security schemes used in this API. A scheme an
   * endpoint accepts only as one of several alternatives may be left out.
   */
  authStrategies: AuthFetcherOptions<typeof endpointAuth, typeof securitySchemes>['authStrategies'];
  /** Optional React Query client instance */
  queryClient?: QueryClient;
  /** Optional request interceptor */
  onRequest?: (config: RequestInit) => RequestInit | Promise<RequestInit>;
  /** The \`fetch\` requests go out on — a test browser's, for one */
  fetch?: typeof fetch;
  /**
   * Trace context on every request to \`baseURL\` (never another origin):
   * the active OpenTelemetry span's when there is one, otherwise a trace per
   * page view sampled at \`sampleRate\`. Defaults to \`telemetryDefault\`.
   */
  telemetry?: boolean | ClientTelemetryOptions;
}

/**
 * Create a type-safe API client with authentication and React Query hooks.
 *
 * @example
 * \`\`\`typescript
 * const api = createApi({
 *   baseURL: 'https://api.example.com',
 *   authStrategies: {
 *     jwt: { type: 'bearer', tokenProvider },
 *   },
 * });
 *
 * // Imperative fetch
 * const user = await api('GET /users/{id}', { params: { id: '123' } });
 *
 * // React Query hooks
 * const { data } = api.useQuery('GET /users/{id}', { params: { id: '123' } });
 * const mutation = api.useMutation('POST /users');
 * \`\`\`
 */
export function createApi(options: CreateApiOptions) {
  const fetcher = createAuthAwareFetcher<paths, typeof endpointAuth, typeof securitySchemes>({
    baseURL: options.baseURL,
    endpointAuth,
    securitySchemes,
    authStrategies: options.authStrategies,
    onRequest: options.onRequest,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    telemetry: options.telemetry ?? telemetryDefault,${multipartOption}
  });

  const hooks = createEndpointHooks<paths>(fetcher, { queryClient: options.queryClient });

  return Object.assign(fetcher, hooks);
}
`
			: `
// ============================================================
// API Client Factory
// ============================================================

import { createTypedFetcher, type FetcherOptions } from '@geekmidas/client/fetcher';
import { createEndpointHooks } from '@geekmidas/client/endpoint-hooks';
import type { ClientTelemetryOptions } from '@geekmidas/client/telemetry';
import type { QueryClient } from '@tanstack/react-query';
${telemetrySection}
/**
 * Options for creating the API client.
 */
export interface CreateApiOptions extends Omit<FetcherOptions, 'baseURL'> {
  /** Base URL for all API requests (required) */
  baseURL: string;
  /** Optional React Query client instance */
  queryClient?: QueryClient;
}

/**
 * Create a type-safe API client with React Query hooks.
 *
 * @example
 * \`\`\`typescript
 * const api = createApi({
 *   baseURL: 'https://api.example.com',
 * });
 *
 * // Imperative fetch
 * const data = await api('GET /health');
 *
 * // React Query hooks
 * const { data } = api.useQuery('GET /health');
 * \`\`\`
 */
export function createApi(options: CreateApiOptions) {
  const { queryClient, ...fetcherOptions } = options;
  const request = createTypedFetcher<paths>({
    ...fetcherOptions,
    telemetry: options.telemetry ?? telemetryDefault,${multipartOption}
  });

  const hooks = createEndpointHooks<paths>(request, { queryClient });

  return Object.assign(request, hooks);
}
`;

		return `// Auto-generated by @geekmidas/cli - DO NOT EDIT

// ============================================================
// Security Scheme Type
// ============================================================

interface SecuritySchemeObject {
  type: 'apiKey' | 'http' | 'mutualTLS' | 'oauth2' | 'openIdConnect';
  description?: string;
  name?: string;
  in?: 'query' | 'header' | 'cookie';
  scheme?: string;
  bearerFormat?: string;
  flows?: Record<string, unknown>;
  openIdConnectUrl?: string;
  [key: string]: unknown;
}

// ============================================================
// API Info
// ============================================================

/**
 * What the API says about itself — its title and version, who to contact,
 * its licence, and \`servers\`: where it is reached, one per stage.
 */
export const apiInfo = ${JSON.stringify(info, null, 2)} as const;

// ============================================================
// Security Schemes
// ============================================================

/**
 * Available security schemes for this API.
 * Maps authorizer names to OpenAPI security scheme definitions.
 */
export const securitySchemes = ${JSON.stringify(securitySchemesObj, null, 2).replace(/"([a-zA-Z_$][a-zA-Z0-9_$]*)":/g, '$1:')} as const satisfies Record<string, SecuritySchemeObject>;

export type SecuritySchemeId = ${schemeNames || 'never'};

// ============================================================
// Endpoint Authentication Map
// ============================================================

/**
 * Runtime map of endpoints to their required authentication scheme.
 * \`null\` indicates a public endpoint (no auth required); a list is every
 * scheme an endpoint accepts, any one of which will do.
 */
export const endpointAuth = ${JSON.stringify(endpointAuth, null, 2).replace(/"([^"]+)":/g, "'$1':")} as const satisfies Record<string, SecuritySchemeId | readonly SecuritySchemeId[] | null>;

export type EndpointString = keyof typeof endpointAuth;

export type AuthenticatedEndpoint = {
  [K in EndpointString]: typeof endpointAuth[K] extends null ? never : K;
}[EndpointString];

export type PublicEndpoint = {
  [K in EndpointString]: typeof endpointAuth[K] extends null ? K : never;
}[EndpointString];

// ============================================================
// Schema Definitions
// ============================================================

${schemaInterfaces}

// ============================================================
// OpenAPI Paths
// ============================================================

${pathsInterface}
${createApiSection}
`;
	}
}

/**
 * The declaration for a schema that cannot be converted — a vendor with no
 * converter, or one that fails. The paths interface names it either way, so
 * leaving it undeclared made the generated client fail to compile.
 */
function unknownType(name: string): string {
	return `export type ${name} = unknown;`;
}

/**
 * The JSDoc an operation's entry in `paths` carries: its summary and
 * description, and `@deprecated` — which an editor strikes through.
 */
function operationDoc(info: EndpointInfo): string {
	const lines = [info.summary, info.description]
		.filter((line): line is string => Boolean(line))
		.flatMap((text) => text.split('\n'))
		.map((line) => line.replace(/\*\//g, '*\\/'));
	if (info.deprecated) lines.push('@deprecated');
	if (lines.length === 0) return '';
	return `    /**\n${lines.map((line) => `     * ${line}`).join('\n')}\n     */\n`;
}

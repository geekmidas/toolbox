import { hasJsonSchema, toJsonSchema } from '@geekmidas/schema/conversion';
import type { StandardSchemaV1 } from '@standard-schema/spec';

export const MULTIPART_FORM_DATA = 'multipart/form-data';

interface BodyFormat {
	contentType: 'application/json' | typeof MULTIPART_FORM_DATA;
	arrayFields?: ReadonlySet<string>;
}

interface BodySchema {
	type?: string;
	format?: string;
	$ref?: string;
	$defs?: Record<string, BodySchema>;
	properties?: Record<string, BodySchema>;
	items?: BodySchema;
	anyOf?: BodySchema[];
	oneOf?: BodySchema[];
	allOf?: BodySchema[];
}

const json: BodyFormat = { contentType: 'application/json' };
const formats = new WeakMap<StandardSchemaV1, BodyFormat>();

/** The wire format for a schema with top-level file parts. */
export function requestBodyFormat(schema?: StandardSchemaV1): BodyFormat {
	if (!schema || !hasJsonSchema(schema)) return json;
	const cached = formats.get(schema);
	if (cached) return cached;

	let format = json;
	try {
		const root: BodySchema = toJsonSchema(schema);
		const arrayFields = new Set<string>();
		let files = false;
		for (const object of variants(root, root.$defs)) {
			for (const [name, property] of Object.entries(object.properties ?? {})) {
				for (const field of variants(property, root.$defs)) {
					if (field.format === 'binary') files = true;
					if (field.type !== 'array') continue;
					arrayFields.add(name);
					if (
						field.items &&
						variants(field.items, root.$defs).some(
							(item) => item.format === 'binary',
						)
					) {
						files = true;
					}
				}
			}
		}
		if (files) format = { contentType: MULTIPART_FORM_DATA, arrayFields };
	} catch {
		// A schema can validate successfully without being representable in JSON Schema.
	}
	formats.set(schema, format);
	return format;
}

function variants(
	schema: BodySchema,
	defs: Record<string, BodySchema> = {},
	seen = new Set<BodySchema>(),
): BodySchema[] {
	if (seen.has(schema)) return [];
	seen.add(schema);
	const ref = schema.$ref?.match(/^#\/\$defs\/(.+)$/)?.[1];
	const target = ref && Object.hasOwn(defs, ref) ? defs[ref] : undefined;
	const members = [
		...(target ? [target] : []),
		...(schema.anyOf ?? []),
		...(schema.oneOf ?? []),
		...(schema.allOf ?? []),
	];
	return [schema, ...members.flatMap((member) => variants(member, defs, seen))];
}

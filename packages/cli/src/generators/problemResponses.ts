import {
	answersProblems,
	documentedErrors,
	errorsByStatus,
	PROBLEM_CONTENT_TYPE,
	problemResponseSchema,
	problemSchema,
} from '@geekmidas/constructs/endpoints';

/** Add refusals in the same shape as the OpenAPI responses. */
export async function withProblemResponses(
	responses: string,
	endpoint: Parameters<typeof documentedErrors>[0],
	toTs: (jsonSchema: any) => string,
): Promise<string> {
	const groups = errorsByStatus(documentedErrors(endpoint));
	const close = responses.lastIndexOf('}');
	if (groups.length === 0 || close === -1) return responses;

	const entries: string[] = [];
	const options = endpoint.surface?.problems;
	for (const [status, group] of groups) {
		if (!answersProblems(endpoint)) {
			entries.push(
				`        ${status}: {\n          content?: never;\n        };`,
			);
			continue;
		}
		const base = problemSchema(options);
		const narrowed = await problemResponseSchema(group, options);
		const {
			details: _details,
			fields: _fields,
			...properties
		} = base.properties ?? {};
		const messageKey =
			options?.fields?.message === 'message' ? 'message' : 'detail';
		const body = (narrowed.oneOf ?? [narrowed])
			.map((variant) => {
				if ('$ref' in variant) return toTs(variant);
				// The code is stable across changes to the words the caller sees.
				const { [messageKey]: _message, ...declared } =
					variant.properties ?? {};
				return toTs({
					type: 'object',
					properties: { ...properties, ...declared },
					required: [...(base.required ?? []), ...(variant.required ?? [])],
				});
			})
			.join(' | ');
		entries.push(
			`        ${status}: {\n          content: {\n            '${PROBLEM_CONTENT_TYPE}': ${body};\n          };\n        };`,
		);
	}
	return `${responses.slice(0, close).trimEnd()}\n${entries.join('\n')}\n      ${responses.slice(close)}`;
}

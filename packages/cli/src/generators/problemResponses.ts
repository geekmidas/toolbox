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
		const body = toTs({
			type: 'object',
			properties: { ...properties, ...narrowed.properties },
			required: [...(base.required ?? []), ...(narrowed.required ?? [])],
		});
		entries.push(
			`        ${status}: {\n          content: {\n            '${PROBLEM_CONTENT_TYPE}': ${body};\n          };\n        };`,
		);
	}
	return `${responses.slice(0, close).trimEnd()}\n${entries.join('\n')}\n      ${responses.slice(close)}`;
}

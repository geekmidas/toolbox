import type { HttpError } from '@geekmidas/errors';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
	PROBLEM_CONTENT_TYPE,
	type ProblemRenderOptions,
	problemOf,
} from './problems';

/**
 * The problem details response Hono answers `error` with, carrying the
 * headers the error says its response has (a 429's `Retry-After`).
 */
export function honoProblem(
	c: Context,
	error: HttpError,
	options: ProblemRenderOptions,
): Response {
	for (const [key, value] of Object.entries(error.headers ?? {})) {
		c.header(key, value);
	}
	const problem = problemOf(error, options);
	return c.json(problem, problem.status as ContentfulStatusCode, {
		'Content-Type': PROBLEM_CONTENT_TYPE,
	});
}

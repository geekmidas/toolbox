import { z } from 'zod';

/** The API and its documentation site share these problem definitions. */
export const apiRefusals = {
	validationFailed: {
		status: 422,
		code: 'VALIDATION_FAILED',
		message: 'Validation failed',
	},
	signInRequired: {
		status: 401,
		code: 'sign_in_required',
		message: 'Not signed in.',
	},
	profileRequired: {
		status: 403,
		code: 'profile_required',
		message: 'Create a user profile with POST /users first.',
	},
	permissionMissing: {
		status: 403,
		code: 'permission_missing',
		message: 'You do not have permission to access this resource.',
	},
	userNotFound: {
		status: 404,
		code: 'user_not_found',
		message: 'The user profile was not found.',
		details: z.object({ userId: z.uuid() }),
	},
} as const;

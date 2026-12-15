/** The API and its documentation site share these problem definitions. */
export const apiRefusals = {
	validationFailed: {
		status: 422,
		code: 'VALIDATION_FAILED',
		message: 'Validation failed',
	},
} as const;

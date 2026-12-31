/** A database and a tenant derived from it, found by the same single glob. */
export const orders = {
	[Symbol.for('gkm.construct')]: true,
	id: 'Orders',
	environment: () => ({}),
	declare: () => [{ kind: 'database', id: 'Orders', provides: ['ORDERS_URL'] }],
};

export const auth = {
	[Symbol.for('gkm.construct')]: true,
	id: 'Auth',
	environment: () => ({}),
	declare: () => [
		{
			kind: 'database-schema',
			id: 'Auth',
			of: 'Orders',
			schema: 'auth',
			provides: ['AUTH_URL'],
		},
	],
};

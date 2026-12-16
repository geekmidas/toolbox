import { expectTypeOf, it } from 'vitest';
import { z } from 'zod/v4';
import { RestApi } from '../../rest-api';
import { type AccessGrant, anyOf } from '../access';

it('types sessions and required access names across branches', () => {
	const api = new RestApi('Api', { path: '.', defaultAuthorizer: 'none' });
	const session = api.session(
		(): { userId: string } | undefined => ({ userId: 'user' }),
		{ required: true },
	);
	const permissions = ['tenants.read', 'support'] as const;

	session.get('/').handle(async ({ session }) => {
		expectTypeOf(session).toEqualTypeOf<{ userId: string }>();
		return {};
	});

	const router = session.access(permissions, ({ session }) => {
		expectTypeOf(session).toEqualTypeOf<{ userId: string }>();
		return ['tenants.read'];
	});
	router
		.tag('Tenants')
		.get('/tenants/:id')
		.params(z.object({ id: z.string() }))
		.authorize('tenants.read', {
			on: ({ params }) => ({ type: 'tenant', id: params.id }),
		})
		.handle(async ({ access }) => {
			expectTypeOf(access).toEqualTypeOf<AccessGrant | undefined>();
			return {};
		});

	router.authorize('support');
	router.get('/support').authorize(anyOf('support', 'tenants.read'));
	// @ts-expect-error Access declarations need a session branch.
	api.route('/').access(permissions, () => []);
	// @ts-expect-error Named requirements need a catalogue.
	session.get('/tenants').authorize('tenants.read');
	// @ts-expect-error The factory cannot require a name outside its catalogue.
	router.authorize('unknown');
	// @ts-expect-error Alternates also have to be in the catalogue.
	router.get('/tenants').authorize(anyOf('unknown', 'support'));
	const otherSession = router.session(() => ({})).get('/tenants');
	// @ts-expect-error Changing the session drops the previous access policy.
	otherSession.authorize('tenants.read');

	api
		.session(() => 'user' as string | null)
		.get('/optional')
		.handle(async ({ session }) => {
			expectTypeOf(session).toEqualTypeOf<string | null>();
			return {};
		});
});

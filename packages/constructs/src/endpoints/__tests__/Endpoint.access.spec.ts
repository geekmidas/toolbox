import { EnvironmentParser } from '@geekmidas/envkit';
import { ForbiddenError, UnauthorizedError } from '@geekmidas/errors';
import { ServiceDiscovery } from '@geekmidas/services';
import { createMockContext, createMockV2Event } from '@geekmidas/testkit/aws';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';
import { RestApi } from '../../rest-api';
import { AmazonApiGatewayV2Endpoint } from '../AmazonApiGatewayV2EndpointAdaptor';
import { type AccessResource, anyOf } from '../access';
import { Endpoint } from '../Endpoint';
import { HonoEndpoint } from '../HonoEndpointAdaptor';
import { TestEndpointAdaptor } from '../TestEndpointAdaptor';

const api = new RestApi('AccessApi', {
	path: '.',
	authorizers: ['userSession'] as const,
	defaultAuthorizer: 'userSession',
	securitySchemes: { userSession: { type: 'http', scheme: 'bearer' } },
}).problems({
	fields: { message: 'message' },
	authentication: [
		{ code: 'token_invalid', message: 'Sign in to continue.' },
		{ code: 'token_expired', message: 'Sign in again.' },
	],
	authorization: {
		code: 'permission_missing',
		message: 'Ask for access to this resource.',
	},
});

const session = api.session(
	({ header }) => {
		const token = header('authorization');
		if (token === 'expired') {
			throw new UnauthorizedError({ code: 'token_expired' });
		}
		return token ? { userId: token } : undefined;
	},
	{ required: true },
);

const permissions = [
	'items.read',
	'items.write',
	'support',
	'tenants.view',
] as const;

function mount(...endpoints: Endpoint<any, any, any, any, any, any>[]) {
	const app = new Hono();
	const services = ServiceDiscovery.getInstance(new EnvironmentParser({}));
	HonoEndpoint.addRoutes(endpoints, services, app);
	return app;
}

function lambda(
	endpoint: Endpoint<any, any, any, any, any, any>,
	rawPath: string,
	headers: Record<string, string> = {},
	pathParameters?: Record<string, string>,
) {
	return new AmazonApiGatewayV2Endpoint(endpoint).handler(
		createMockV2Event({
			rawPath,
			routeKey: `GET ${rawPath}`,
			headers,
			pathParameters,
		}),
		createMockContext(),
	);
}

describe('surface sessions and access', () => {
	it('refuses a missing required session before a handler or grant check runs', async () => {
		const handler = vi.fn(async () => ({ ok: true }));
		const grants = vi.fn(() => permissions);
		const endpoint = session
			.access(permissions, grants)
			.get('/items')
			.authorize('items.read')
			.handle(handler);
		const response = await mount(endpoint).request('/items');
		const aws = await lambda(endpoint, '/items');
		const expected = {
			type: 'about:blank',
			status: 401,
			code: 'token_invalid',
			message: 'Sign in to continue.',
		};
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual(expected);
		expect(aws.statusCode).toBe(401);
		expect(JSON.parse(aws.body!)).toEqual(expected);
		await expect(
			new TestEndpointAdaptor(endpoint).request({ headers: {}, services: {} }),
		).rejects.toMatchObject({ statusCode: 401, code: 'token_invalid' });
		expect(handler).not.toHaveBeenCalled();
		expect(grants).not.toHaveBeenCalled();
	});

	it('keeps an optional session and answers a declared named 401', async () => {
		const optional = api
			.session(() => undefined)
			.get('/optional')
			.output(z.unknown())
			.handle(async ({ session }) => ({ anonymous: session === undefined }));
		expect(await (await mount(optional).request('/optional')).json()).toEqual({
			anonymous: true,
		});

		const endpoint = session.get('/private').handle(async () => ({}));
		const response = await mount(endpoint).request('/private', {
			headers: { authorization: 'expired' },
		});
		expect(response.status).toBe(401);
		expect(await response.json()).toMatchObject({
			code: 'token_expired',
			message: 'Sign in again.',
		});
	});

	it('checks each required name, and passes the matched grants to the handler', async () => {
		const grants = vi.fn(({ session }: { session: { userId: string } }) =>
			session.userId === 'editor'
				? (['items.read', 'items.write'] as const)
				: (['items.read'] as const),
		);
		const branch = session.access(permissions, grants);
		const unguarded = branch
			.get('/read')
			.output(z.unknown())
			.handle(async ({ access }) => ({ access: access ?? null }));
		const items = branch
			.authorize('items.read', 'items.write')
			.get('/items')
			.output(z.unknown())
			.handle(async ({ access }) => ({ access }));
		const support = branch
			.get('/support')
			.output(z.unknown())
			.authorize(anyOf('support', 'items.read'))
			.handle(async ({ access }) => ({ access }));
		const app = mount(unguarded, items, support);

		expect(
			await (
				await app.request('/read', { headers: { authorization: 'reader' } })
			).json(),
		).toEqual({ access: null });
		expect(grants).not.toHaveBeenCalled();

		const denied = await app.request('/items', {
			headers: { authorization: 'reader' },
		});
		expect(denied.status).toBe(403);
		expect(await denied.json()).toMatchObject({
			code: 'permission_missing',
			message: 'Ask for access to this resource.',
			details: { missing: ['items.write'] },
		});
		expect(grants).toHaveBeenCalledTimes(1);
		expect(
			await (
				await app.request('/items', { headers: { authorization: 'editor' } })
			).json(),
		).toEqual({ access: { granted: ['items.read', 'items.write'] } });
		const alternative = await app.request('/support', {
			headers: { authorization: 'reader' },
		});
		expect(await alternative.json()).toEqual({
			access: { granted: ['items.read'] },
		});
		expect(grants).toHaveBeenCalledTimes(3);
	});

	it('checks the requested tenant once and prevents a grant from carrying over to another tenant', async () => {
		const may = vi.fn(
			(
				{ session }: { session: { userId: string } },
				name: string,
				on?: AccessResource,
			) =>
				session.userId === 'staff' &&
				name === 'tenants.view' &&
				on?.id === 'tenant-a',
		);
		const on = vi.fn(({ params }: { params: { id: string } }) => ({
			type: 'tenant',
			id: params.id,
		}));
		const endpoint = session
			.access(permissions, { may })
			.get('/tenants/:id')
			.params(z.object({ id: z.string() }))
			.authorize('tenants.view', { on })
			.output(z.unknown())
			.handle(async ({ access }) => access);
		const app = mount(endpoint);
		const headers = { authorization: 'staff' };
		expect(
			await (await app.request('/tenants/tenant-a', { headers })).json(),
		).toEqual({
			granted: ['tenants.view'],
			on: { type: 'tenant', id: 'tenant-a' },
		});
		const denied = await app.request('/tenants/tenant-b', { headers });
		const expected = {
			code: 'permission_missing',
			details: {
				missing: ['tenants.view'],
				on: { type: 'tenant', id: 'tenant-b' },
			},
		};
		expect(denied.status).toBe(403);
		expect(await denied.json()).toMatchObject(expected);
		expect(on).toHaveBeenCalledTimes(2);
		expect(may).toHaveBeenCalledTimes(2);

		const aws = await lambda(endpoint, '/tenants/tenant-b', headers, {
			id: 'tenant-b',
		});
		expect(aws.statusCode).toBe(403);
		expect(JSON.parse(aws.body!)).toMatchObject(expected);
		await expect(
			new TestEndpointAdaptor(endpoint).request({
				params: { id: 'tenant-b' },
				headers,
				services: {},
			}),
		).rejects.toMatchObject({ code: expected.code, details: expected.details });
	});

	it.each([
		[() => false, undefined],
		[
			() => {
				throw new ForbiddenError({ details: { limit: 5 } });
			},
			{ limit: 5 },
		],
		[
			() => {
				throw new ForbiddenError({
					code: 'approval_limit_exceeded',
					details: { limit: 5 },
				});
			},
			{ limit: 5 },
		],
	])('uses the surface refusal for legacy rules and honours explicit codes', async (rule, details) => {
		const endpoint = session
			.get('/approval')
			.error(403, 'approval_limit_exceeded', {
				message: 'Your limit is too low.',
			})
			.authorize(rule)
			.handle(async () => ({}));
		const response = await mount(endpoint).request('/approval', {
			headers: { authorization: 'staff' },
		});

		expect(response.status).toBe(403);
		const payload = await response.json();
		expect(['permission_missing', 'approval_limit_exceeded']).toContain(
			payload.code,
		);
		expect(payload.details).toEqual(details);
		expect(payload.message).toBe(
			payload.code === 'permission_missing'
				? 'Ask for access to this resource.'
				: 'Your limit is too low.',
		);
	});

	it('answers and documents the default 403 when the surface opts into problems', async () => {
		const surface = new RestApi('DefaultAccessApi', {
			path: '.',
			defaultAuthorizer: 'none',
		}).problems({});
		const endpoint = surface
			.get('/secret')
			.authorize(() => false)
			.handle(async () => ({}));
		const response = await mount(endpoint).request('/secret');
		expect(response.status).toBe(403);
		expect(await response.json()).toMatchObject({
			code: 'FORBIDDEN',
			detail: 'You do not have permission to access this resource.',
		});
		const doc = await Endpoint.buildOpenApiSchema([endpoint]);
		expect(
			JSON.stringify(doc.paths['/secret']?.get?.responses['403']),
		).toContain('FORBIDDEN');
	});

	it('documents both authentication codes and authorization details, and exposes alternatives as security requirements', async () => {
		const branch = session.access(permissions, () => []);
		const all = branch
			.get('/all')
			.authorize('items.read', 'items.write')
			.handle(async () => ({}));
		const some = branch
			.get('/some')
			.authorize(anyOf('items.read', 'support'))
			.handle(async () => ({}));
		const publicEndpoint = api.get('/unrestricted').handle(async () => ({}));
		const doc = await Endpoint.buildOpenApiSchema([all, some, publicEndpoint]);

		expect(doc.paths['/all']?.get?.security).toEqual([
			{ userSession: ['items.read', 'items.write'] },
		]);
		expect(doc.paths['/some']?.get?.security).toEqual([
			{ userSession: ['items.read'] },
			{ userSession: ['support'] },
		]);
		const responses = doc.paths['/all']?.get?.responses;
		expect(JSON.stringify(responses?.['401'])).toContain('token_invalid');
		expect(JSON.stringify(responses?.['401'])).toContain('token_expired');
		expect(JSON.stringify(responses?.['403'])).toContain('permission_missing');
		expect(JSON.stringify(responses?.['403'])).toContain('missing');
		expect(doc.paths['/unrestricted']?.get?.responses).not.toHaveProperty(
			'401',
		);
		expect(doc.paths['/unrestricted']?.get?.responses).not.toHaveProperty(
			'403',
		);
	});
});

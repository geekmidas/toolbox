import { EnvironmentParser } from '@geekmidas/envkit';
import { ConflictError, HttpError } from '@geekmidas/errors';
import { ServiceDiscovery } from '@geekmidas/services';
import { createMockContext, createMockV2Event } from '@geekmidas/testkit/aws';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { RestApi } from '../../rest-api';
import { AmazonApiGatewayV2Endpoint } from '../AmazonApiGatewayV2EndpointAdaptor';
import { Endpoint } from '../Endpoint';
import { HonoEndpoint } from '../HonoEndpointAdaptor';
import { UndeclaredEndpointError } from '../problems';
import { TestEndpointAdaptor } from '../TestEndpointAdaptor';

const api = new RestApi('Billing', {
	path: '.',
	defaultAuthorizer: 'none',
}).problems({
	typeBase: 'https://docs.example.com/errors/',
	fields: { message: 'message' },
});

const conflict = {
	message: 'That period is closed.',
	details: z.object({ periodId: z.uuid() }),
};
const periodId = '0194a9d7-b66f-79ac-b132-4d32e2ea0f8e';
const endpoint = api
	.error(409, 'period_closed', {
		...conflict,
		message: 'This period is closed.',
	})
	.post('/charges')
	.error(409, 'period_closed', conflict)
	.error(409, 'duplicate_charge', {
		message: 'This charge already exists.',
		details: z.object({ chargeId: z.uuid() }),
	})
	.handle(async () => {
		throw new ConflictError({ code: 'period_closed', details: { periodId } });
	});

function mount(endpoint: Endpoint<any, any, any, any, any, any>) {
	const app = new Hono();
	HonoEndpoint.addRoutes(
		[endpoint],
		new ServiceDiscovery(new EnvironmentParser({})),
		app,
	);
	return app;
}

function lambda(endpoint: Endpoint<'/charges', 'POST', any, any, any, any>) {
	return new AmazonApiGatewayV2Endpoint(endpoint).handler(
		createMockV2Event({ routeKey: 'POST /charges', rawPath: '/charges' }),
		createMockContext(),
	);
}

function badRefusal(code: string) {
	return api
		.error(409, 'billing_conflict', {
			message: 'The charge could not be saved.',
			fallback: true,
		})
		.post('/charges')
		.error(422, 'invalid_period', { message: 'Choose a valid period.' })
		.handle(async () => {
			throw new ConflictError({ code, details: { periodId } });
		});
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe('refusals thrown by their declared code', () => {
	it('uses the endpoint message and details consistently in Hono and Lambda', async () => {
		const hono = await mount(endpoint).request('/charges', { method: 'POST' });
		const aws = await lambda(endpoint);
		const expected = {
			status: 409,
			type: 'https://docs.example.com/errors/period_closed',
			code: 'period_closed',
			message: 'That period is closed.',
			details: { periodId },
		};

		expect(hono.status).toBe(409);
		expect(aws.statusCode).toBe(409);
		expect(await hono.json()).toEqual(expected);
		expect(JSON.parse(aws.body!)).toEqual(expected);
	});

	it('documents the message and details separately for each code at a status', async () => {
		const doc = await Endpoint.buildOpenApiSchema([endpoint]);
		const responses = (doc.paths['/charges'] as any).post.responses;
		expect(
			responses[409].content['application/problem+json'].schema.allOf[1],
		).toMatchObject({
			oneOf: [
				{
					properties: {
						code: { enum: ['period_closed'] },
						message: { const: 'That period is closed.' },
						details: { properties: { periodId: { format: 'uuid' } } },
					},
				},
				{
					properties: {
						code: { enum: ['duplicate_charge'] },
						message: { const: 'This charge already exists.' },
						details: { properties: { chargeId: { format: 'uuid' } } },
					},
				},
			],
		});
	});

	it.each([
		['development', 'absent', []],
		['test', 'invalid_period', [422]],
	] as const)('diagnoses %s requests throwing %s in both adaptors and direct endpoint tests', async (mode, code, declaredStatuses) => {
		vi.stubEnv('NODE_ENV', mode);
		const endpoint = badRefusal(code);
		const app = mount(endpoint);
		app.onError((error) => {
			throw error;
		});

		const requests = [
			app.request('/charges', { method: 'POST' }),
			lambda(endpoint),
			new TestEndpointAdaptor(endpoint).fullRequest({
				headers: {},
				services: {},
			}),
		];
		for (const result of await Promise.allSettled(requests)) {
			expect(result.status).toBe('rejected');
			if (result.status !== 'rejected') continue;
			expect(result.reason).toBeInstanceOf(UndeclaredEndpointError);
			expect(result.reason).toMatchObject({
				method: 'POST',
				route: '/charges',
				status: 409,
				code,
				declaredStatuses,
			});
		}
	});

	it('also diagnoses an undeclared code on a base HttpError', async () => {
		const endpoint = api.post('/charges').handle(async () => {
			throw new HttpError(409, 'Could not save the charge.', {
				code: 'billing_conflict',
			});
		});
		await expect(lambda(endpoint)).rejects.toMatchObject({
			name: 'UndeclaredEndpointError',
			method: 'POST',
			route: '/charges',
			status: 409,
			code: 'billing_conflict',
		});
	});

	it('uses the declared fallback in production without exposing the original code or details', async () => {
		vi.stubEnv('NODE_ENV', 'production');
		const endpoint = badRefusal('invalid_period');
		const hono = await mount(endpoint).request('/charges', { method: 'POST' });
		const aws = await lambda(endpoint);
		const expected = {
			status: 409,
			type: 'https://docs.example.com/errors/billing_conflict',
			code: 'billing_conflict',
			message: 'The charge could not be saved.',
		};

		expect(hono.status).toBe(409);
		expect(aws.statusCode).toBe(409);
		expect(await hono.json()).toEqual(expected);
		expect(JSON.parse(aws.body!)).toEqual(expected);
	});

	it('uses the status reason when the endpoint has no production fallback', async () => {
		vi.stubEnv('NODE_ENV', 'production');
		const endpoint = api.post('/charges').handle(async () => {
			throw new ConflictError({ code: 'unspecified', details: { periodId } });
		});
		const response = await mount(endpoint).request('/charges', {
			method: 'POST',
		});

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			status: 409,
			type: 'https://docs.example.com/errors/409',
			code: '409',
			message: 'Conflict',
		});
	});

	it('keeps the message-first constructor working and warns in development', async () => {
		vi.stubEnv('NODE_ENV', 'development');
		const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
		const endpoint = api.post('/charges').handle(async () => {
			throw new ConflictError('Email already exists', {
				email: 'ada@example.com',
			});
		});
		const response = await mount(endpoint).request('/charges', {
			method: 'POST',
		});

		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			message: 'Email already exists',
			details: { email: 'ada@example.com' },
		});
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining(
				'POST /charges threw ConflictError with a message.',
			),
			'UndeclaredEndpointMessage',
		);
	});
});

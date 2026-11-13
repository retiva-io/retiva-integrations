import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import {
	idempotencyHeaders,
	isAuthenticDelivery,
	localised,
	retivaApiRequest,
	retivaApiRequestAllItems,
	toMinorUnits,
} from '../nodes/Retiva/GenericFunctions';
import { apiError, BASE_URL, fakeContext, sign } from './helpers';

const call = <T>(fn: (...args: never[]) => T, context: unknown, ...args: unknown[]): T =>
	(fn as unknown as (...a: unknown[]) => T).call(context, ...args);

describe('requests', () => {
	it('sends the request to the credential host, whatever trailing slash it carries', async () => {
		const context = fakeContext({ respond: () => ({ data: { uuid: 'u1' } }) });

		const response = await call(retivaApiRequest, context, 'GET', '/orders/ORD-1');

		expect(response).toEqual({ data: { uuid: 'u1' } });
		expect(context.requests[0]).toMatchObject({
			credential: 'retivaApi',
			method: 'GET',
			url: `${BASE_URL}/orders/ORD-1`,
		});
		expect(context.requests[0]).not.toHaveProperty('qs');
		expect(context.requests[0]).not.toHaveProperty('body');
	});

	it.each([
		[401, undefined, 'Retiva refused the API key'],
		[
			403,
			{ code: 'insufficient_scope', message: 'This key lacks orders:read.' },
			'lacks a permission',
		],
		[404, { code: 'not_found', message: 'Order not found.' }, 'Order not found.'],
	])('explains a %i', async (status, error, message) => {
		const context = fakeContext({
			respond: () => {
				throw apiError(status, error);
			},
		});

		const failure = await call(retivaApiRequest, context, 'GET', '/orders/x').catch((e) => e);

		expect(failure).toBeInstanceOf(NodeApiError);
		expect(failure.message).toContain(message);
		expect(failure.httpCode).toBe(String(status));
	});

	it('carries the validation details of a 422', async () => {
		const context = fakeContext({
			respond: () => {
				throw apiError(422, {
					code: 'validation_failed',
					message: 'The request is invalid.',
					details: { quantity: ['The quantity must be at least 1.'] },
				});
			},
		});

		const failure = await call(retivaApiRequest, context, 'POST', '/entitlements/issue', {}).catch(
			(e) => e,
		);

		expect(failure.message).toBe('The request is invalid. The quantity must be at least 1.');
	});

	it('answers a tolerated status with nothing instead of failing', async () => {
		const context = fakeContext({
			respond: () => {
				throw apiError(404);
			},
		});

		await expect(
			call(retivaApiRequest, context, 'DELETE', '/hooks/x', undefined, undefined, undefined, [404]),
		).resolves.toEqual({});
	});
});

describe('lists', () => {
	const pages: Record<string, { data: Array<{ uuid: string }>; next_cursor: string | null }> = {
		first: { data: [{ uuid: 'a' }, { uuid: 'b' }], next_cursor: 'c2' },
		c2: { data: [{ uuid: 'c' }, { uuid: 'd' }], next_cursor: 'c3' },
		c3: { data: [{ uuid: 'e' }], next_cursor: null },
	};
	const respond = (request: { qs?: { cursor?: string } }) => pages[request.qs?.cursor ?? 'first'];

	it('walks every page when no limit is given', async () => {
		const context = fakeContext({ respond: respond as never });

		const items = await call(retivaApiRequestAllItems, context, '/orders', { status: 'paid' });

		expect(items.map((item) => item.uuid)).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(context.requests.map((request) => request.qs)).toEqual([
			{ status: 'paid', per_page: 100 },
			{ status: 'paid', per_page: 100, cursor: 'c2' },
			{ status: 'paid', per_page: 100, cursor: 'c3' },
		]);
	});

	it('stops at the limit and asks for no more than it needs', async () => {
		const context = fakeContext({ respond: respond as never });

		const items = await call(retivaApiRequestAllItems, context, '/orders', {}, 3);

		expect(items.map((item) => item.uuid)).toEqual(['a', 'b', 'c']);
		expect(context.requests).toHaveLength(2);
		expect(context.requests[0].qs).toEqual({ per_page: 3 });
		expect(context.requests[1].qs).toEqual({ per_page: 1, cursor: 'c2' });
	});
});

describe('delivery signatures', () => {
	const body = '{"event":"order.paid","data":{"uuid":"o1"}}';

	it('accepts a delivery signed with the secret', () => {
		expect(isAuthenticDelivery(Buffer.from(body), sign(body, 'secret'), 'secret')).toBe(true);
	});

	it.each([
		['another secret', Buffer.from(body), sign(body, 'other'), 'secret'],
		['an altered body', Buffer.from(body + ' '), sign(body, 'secret'), 'secret'],
		['no signature', Buffer.from(body), undefined, 'secret'],
		['no body', undefined, sign(body, 'secret'), 'secret'],
		['no secret', Buffer.from(body), sign(body, 'secret'), undefined],
		['a signature of another length', Buffer.from(body), 'abc', 'secret'],
	])('refuses %s', (_case, rawBody, signature, secret) => {
		expect(isAuthenticDelivery(rawBody, signature, secret)).toBe(false);
	});
});

describe('idempotency keys', () => {
	const key = (context: unknown, itemIndex = 0, ownKey = '') =>
		idempotencyHeaders.call(context as IExecuteFunctions, 'issue', itemIndex, ownKey)[
			'Idempotency-Key'
		];

	it('names the execution, node, run and item', () => {
		expect(key(fakeContext({ executionId: '77', runIndex: 2 }), 3)).toBe('n8n:77:node-1:2:3');
	});

	it('is the same for a retry of the step and differs for the next pass of a loop', () => {
		const first = key(fakeContext({ executionId: '77', runIndex: 0 }));

		expect(key(fakeContext({ executionId: '77', runIndex: 0 }))).toBe(first);
		expect(key(fakeContext({ executionId: '77', runIndex: 1 }))).not.toBe(first);
		expect(key(fakeContext({ executionId: '78', runIndex: 0 }))).not.toBe(first);
	});

	it("prefers the workflow owner's own key", () => {
		expect(key(fakeContext({ executionId: '77' }), 0, ' row-12 ')).toBe('n8n:issue:row-12');
	});

	it('sends no key when the execution cannot be told apart', () => {
		expect(key(fakeContext({ executionId: undefined }))).toBeUndefined();
	});
});

describe('amounts and names', () => {
	it.each([
		['30', '3000'],
		['30.5', '3050'],
		['30,50', '3050'],
		[' 1 000.05 ', '100005'],
		['0.01', '1'],
	])('reads %s as %s minor units', (amount, expected) => {
		expect(toMinorUnits(amount)).toBe(expected);
	});

	it.each(['', 'abc', '-5', '30.505', '1e3'])('refuses "%s" as an amount', (amount) => {
		expect(toMinorUnits(amount)).toBeNull();
	});

	it('reads a name from a locale map', () => {
		expect(localised({ pl: 'Masaż', en: 'Massage' })).toBe('Massage');
		expect(localised({ pl: 'Masaż' })).toBe('Masaż');
		expect(localised('Plain')).toBe('Plain');
		expect(localised(null)).toBe('');
	});
});

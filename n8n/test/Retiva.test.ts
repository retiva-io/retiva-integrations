import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';

import { Retiva } from '../nodes/Retiva/Retiva.node';
import { apiError, fakeContext, path } from './helpers';

const node = new Retiva();

type Options = Parameters<typeof fakeContext>[0];

async function run(options: Options) {
	const context = fakeContext(options);
	const [output] = await node.execute.call(context as unknown as IExecuteFunctions);

	return { context, output, json: output.map((item) => item.json) };
}

const voucher = (overrides: IDataObject = {}): IDataObject => ({
	uuid: 'ent-1',
	code: 'ABC-123',
	type: 'monetary_voucher',
	price: { amount: '10000', currency: 'PLN' },
	...overrides,
});

/**
 * An API that knows one voucher by its code and echoes writes back.
 */
const withVoucher = (found: IDataObject | null) => (request: IDataObject) => {
	if (path(request) === '/entitlements/lookup') {
		return { data: found ? [found] : [] };
	}

	return { data: { ...found, redeemed: true } };
};

describe('reading', () => {
	it.each([
		['order', 'orderId', ' ORD-RMTYHPY6 ', '/orders/ORD-RMTYHPY6'],
		['voucher', 'voucherId', 'ent-1', '/entitlements/ent-1'],
		['couponOffer', 'couponOfferId', 'summer', '/coupon-offers/summer'],
		['customer', 'customerId', 'cus-1', '/customers/cus-1'],
		['loyaltyMember', 'loyaltyMemberId', 'mem-1', '/loyalty-members/mem-1'],
		['loyaltyCard', 'loyaltyCardId', 'card-1', '/loyalty-cards/card-1'],
		['product', 'productId', 'prod-1', '/products/prod-1'],
		['store', 'storeId', 'the-cartel', '/stores/the-cartel'],
	])('gets one %s', async (resource, parameter, id, expectedPath) => {
		const { context, json } = await run({
			parameters: { resource, operation: 'get', [parameter]: id },
			respond: () => ({ data: { uuid: 'x' } }),
		});

		expect(path(context.requests[0])).toBe(expectedPath);
		expect(json).toEqual([{ uuid: 'x' }]);
	});

	it('gets many with the filters the API takes', async () => {
		const { context, json, output } = await run({
			parameters: {
				resource: 'customer',
				operation: 'getAll',
				returnAll: false,
				limit: 2,
				filters: {
					marketingEmailConsent: true,
					email: '',
					store: 'store-1',
					since: '2026-11-01T00:00:00Z',
				},
			},
			respond: () => ({ data: [{ uuid: 'a' }, { uuid: 'b' }], next_cursor: 'more' }),
		});

		expect(path(context.requests[0])).toBe('/customers');
		expect(context.requests[0].qs).toEqual({
			marketing_email_consent: 1,
			store: 'store-1',
			since: '2026-11-01T00:00:00Z',
			per_page: 2,
		});
		expect(context.requests).toHaveLength(1);
		expect(json).toEqual([{ uuid: 'a' }, { uuid: 'b' }]);
		expect(output[0].pairedItem).toEqual({ item: 0 });
	});

	it('leaves a switched-off consent filter out instead of asking for the opposite', async () => {
		const { context } = await run({
			parameters: {
				resource: 'loyaltyMember',
				operation: 'getAll',
				returnAll: true,
				filters: { verified: false, program: 'coffee' },
			},
			respond: () => ({ data: [], next_cursor: null }),
		});

		expect(context.requests[0].qs).toEqual({ program: 'coffee', per_page: 100 });
	});

	it('finds a voucher by its code', async () => {
		const { context, json } = await run({
			parameters: { resource: 'voucher', operation: 'lookup', code: ' ABC-123 ' },
			respond: withVoucher(voucher()),
		});

		expect(context.requests[0].qs).toEqual({ code: 'ABC-123' });
		expect(json).toEqual([voucher()]);
	});

	it('returns no item for a code nobody holds', async () => {
		const { output } = await run({
			parameters: { resource: 'voucher', operation: 'lookup', code: 'NOPE' },
			respond: withVoucher(null),
		});

		expect(output).toEqual([]);
	});

	it('gets the redemptions of a voucher', async () => {
		const { context, json } = await run({
			parameters: { resource: 'voucher', operation: 'getRedemptions', voucherId: 'ent-1' },
			respond: () => ({ data: [{ uuid: 'r1' }], next_cursor: null }),
		});

		expect(path(context.requests[0])).toBe('/entitlements/ent-1/redemptions');
		expect(json).toEqual([{ uuid: 'r1' }]);
	});
});

describe('issuing', () => {
	const parameters = {
		resource: 'voucher',
		operation: 'issue',
		product: 'prod-1',
		quantity: 2,
		additionalFields: { holderEmail: 'ada@example.com', reason: 'contest', note: '' },
	};

	it('issues the product and returns one item per voucher', async () => {
		const { context, json } = await run({
			parameters,
			executionId: '77',
			respond: () => ({ data: [{ uuid: 'e1' }, { uuid: 'e2' }] }),
		});

		expect(context.requests[0]).toMatchObject({
			method: 'POST',
			body: {
				store_product_uuid: 'prod-1',
				quantity: 2,
				holder_email: 'ada@example.com',
				reason: 'contest',
			},
		});
		expect(path(context.requests[0])).toBe('/entitlements/issue');
		expect((context.requests[0].headers as IDataObject)['Idempotency-Key']).toBe(
			'n8n:77:node-1:0:0',
		);
		expect(json).toEqual([{ uuid: 'e1' }, { uuid: 'e2' }]);
	});

	it('gives every input item its own key', async () => {
		const { context } = await run({
			parameters,
			items: [{}, {}],
			executionId: '77',
			respond: () => ({ data: [{ uuid: 'e1' }] }),
		});

		expect(
			context.requests.map((request) => (request.headers as IDataObject)['Idempotency-Key']),
		).toEqual(['n8n:77:node-1:0:0', 'n8n:77:node-1:0:1']);
	});
});

describe('redeeming', () => {
	const redeem = (extra: IDataObject = {}) => ({
		resource: 'voucher',
		operation: 'redeem',
		code: 'ABC-123',
		amount: '',
		uses: 1,
		redemptionFields: {},
		...extra,
	});

	it('takes an amount from a monetary voucher in its own currency', async () => {
		const { context, json } = await run({
			parameters: redeem({
				amount: '30,50',
				redemptionFields: { location: 'loc-1', receiptNumber: 'R/12' },
				idempotencyKey: 'row-9',
			}),
			respond: withVoucher(voucher()),
		});

		expect(context.requests.map((request) => [request.method, path(request)])).toEqual([
			['GET', '/entitlements/lookup'],
			['POST', '/entitlements/ent-1/redeem'],
		]);
		expect(context.requests[1].body).toEqual({
			amount: { amount: '3050', currency: 'PLN' },
			location: 'loc-1',
			receipt_number: 'R/12',
		});
		expect((context.requests[1].headers as IDataObject)['Idempotency-Key']).toBe(
			'n8n:redeem:row-9',
		);
		expect(json[0]).toMatchObject({ uuid: 'ent-1', redeemed: true });
	});

	it('refuses a monetary voucher without an amount before calling the API', async () => {
		const context = fakeContext({ parameters: redeem(), respond: withVoucher(voucher()) });

		await expect(node.execute.call(context as unknown as IExecuteFunctions)).rejects.toThrow(
			'say how much to take in Amount',
		);
		expect(context.requests).toHaveLength(1);
	});

	it('refuses an amount that is not a number', async () => {
		const context = fakeContext({
			parameters: redeem({ amount: 'thirty' }),
			respond: withVoucher(voucher()),
		});

		await expect(node.execute.call(context as unknown as IExecuteFunctions)).rejects.toThrow(
			'is not an amount',
		);
	});

	it('marks uses on an experience voucher', async () => {
		const { context } = await run({
			parameters: redeem({ uses: 3 }),
			respond: withVoucher(voucher({ type: 'experience_voucher' })),
		});

		expect(context.requests[1].body).toEqual({ redeems: 3 });
	});

	it('checks a ticket in with an empty body, whatever amount was mapped', async () => {
		const { context } = await run({
			parameters: redeem({ amount: '30', uses: 2 }),
			respond: withVoucher(voucher({ type: 'event_ticket' })),
		});

		expect(context.requests[1].body).toEqual({});
	});

	it('fails on a code nobody holds', async () => {
		const context = fakeContext({ parameters: redeem(), respond: withVoucher(null) });

		await expect(node.execute.call(context as unknown as IExecuteFunctions)).rejects.toThrow(
			'No voucher, ticket or coupon has the code "ABC-123"',
		);
	});

	it('cancels a redemption on the cancel endpoint, without a receipt number', async () => {
		const { context } = await run({
			parameters: redeem({
				operation: 'cancelRedemption',
				amount: '10',
				redemptionFields: { receiptNumber: 'R/12' },
			}),
			respond: withVoucher(voucher()),
		});

		expect(path(context.requests[1])).toBe('/entitlements/ent-1/cancel-redemption');
		expect(context.requests[1].body).toEqual({ amount: { amount: '1000', currency: 'PLN' } });
	});
});

describe('claiming a coupon', () => {
	it('passes the consents exactly as mapped', async () => {
		const { context, json } = await run({
			parameters: {
				resource: 'couponOffer',
				operation: 'claim',
				offer: 'offer-1',
				email: 'ada@example.com',
				termsAccepted: true,
				marketingEmailConsent: false,
				additionalFields: { firstName: 'Ada' },
			},
			respond: () => ({ data: { uuid: 'coupon-1' } }),
		});

		expect(path(context.requests[0])).toBe('/coupon-offers/offer-1/claims');
		expect(context.requests[0].body).toEqual({
			email: 'ada@example.com',
			terms_accepted: true,
			marketing_email_consent: false,
			first_name: 'Ada',
		});
		expect(context.requests[0].headers).not.toHaveProperty('Idempotency-Key');
		expect(json).toEqual([{ uuid: 'coupon-1' }]);
	});
});

describe('failures', () => {
	const parameters = { resource: 'order', operation: 'get', orderId: 'ORD-1' };
	const respond = () => {
		throw apiError(404, { code: 'not_found', message: 'Order not found.' });
	};

	it('stops the workflow with the API message and the item it happened on', async () => {
		const context = fakeContext({ parameters, respond });

		const failure = await node.execute
			.call(context as unknown as IExecuteFunctions)
			.catch((error) => error);

		expect(failure.message).toContain('Order not found.');
		expect(failure.context.itemIndex).toBe(0);
	});

	it('carries the failure as an item when the step continues on fail', async () => {
		const { output } = await run({ parameters, respond, continueOnFail: true });

		expect(output).toEqual([
			{ json: { error: expect.stringContaining('Order not found.') }, pairedItem: { item: 0 } },
		]);
	});
});

describe('dropdowns', () => {
	const { loadOptions } = node.methods;
	const asLoader = (context: unknown) => context as ILoadOptionsFunctions;

	it('lists products of the chosen store by their names', async () => {
		const context = fakeContext({
			parameters: { store: 'store-1' },
			respond: () => ({
				data: [
					{ uuid: 'p1', name: { pl: 'Masaż', en: 'Massage' } },
					{ uuid: 'p2', name: { pl: 'Kolacja' } },
				],
				next_cursor: null,
			}),
		});

		await expect(loadOptions.getProducts.call(asLoader(context))).resolves.toEqual([
			{ name: 'Massage', value: 'p1' },
			{ name: 'Kolacja', value: 'p2' },
		]);
		expect(context.requests[0].qs).toEqual({ store: 'store-1', per_page: 100 });
	});

	it('lists stores and the offers that can be claimed', async () => {
		const context = fakeContext({
			respond: () => ({ data: [{ uuid: 's1', name: 'The Cartel' }], next_cursor: null }),
		});

		await expect(loadOptions.getStores.call(asLoader(context))).resolves.toEqual([
			{ name: 'The Cartel', value: 's1' },
		]);
		await loadOptions.getCouponOffers.call(asLoader(context));

		expect(path(context.requests[1])).toBe('/coupon-offers');
		expect(context.requests[1].qs).toEqual({ status: 'active', per_page: 100 });
	});
});

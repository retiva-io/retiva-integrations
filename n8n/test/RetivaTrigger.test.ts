import type { IDataObject, IHookFunctions, IWebhookFunctions } from 'n8n-workflow';

import { RetivaTrigger } from '../nodes/Retiva/RetivaTrigger.node';
import { apiError, fakeContext, path, sign } from './helpers';

const trigger = new RetivaTrigger();
const hooks = trigger.webhookMethods.default;
const WEBHOOK_URL = 'https://n8n.test/webhook/abc/webhook';

const asHook = (context: unknown) => context as IHookFunctions;

function subscribing(counter = { next: 1 }) {
	return (request: IDataObject) => {
		if (request.method !== 'POST') {
			return {};
		}

		const body = request.body as IDataObject;
		const id = counter.next++;

		return { data: { uuid: `sub-${id}`, event: body.event, secret: `secret-${id}` } };
	};
}

describe('activating a workflow', () => {
	it('subscribes to every chosen event and keeps each secret', async () => {
		const context = fakeContext({
			parameters: { events: ['order.paid', 'coupon.claimed'] },
			respond: subscribing(),
		});

		await expect(hooks.create.call(asHook(context))).resolves.toBe(true);

		expect(
			context.requests.map((request) => [request.method, path(request), request.body]),
		).toEqual([
			['POST', '/hooks', { event: 'order.paid', target_url: WEBHOOK_URL }],
			['POST', '/hooks', { event: 'coupon.claimed', target_url: WEBHOOK_URL }],
		]);
		expect(context.staticData).toEqual({
			targetUrl: WEBHOOK_URL,
			subscriptions: [
				{ uuid: 'sub-1', event: 'order.paid', secret: 'secret-1' },
				{ uuid: 'sub-2', event: 'coupon.claimed', secret: 'secret-2' },
			],
		});
	});

	it('takes back what it registered when one subscription is refused', async () => {
		const respond = subscribing();
		const context = fakeContext({
			parameters: { events: ['order.paid', 'coupon.claimed'] },
			respond: (request) => {
				if (request.method === 'POST' && (request.body as IDataObject).event === 'coupon.claimed') {
					throw apiError(403, {
						code: 'insufficient_scope',
						message: 'This key lacks hooks:write.',
					});
				}

				return respond(request);
			},
		});

		await expect(hooks.create.call(asHook(context))).rejects.toThrow('lacks a permission');

		expect(context.requests.map((request) => [request.method, path(request)])).toEqual([
			['POST', '/hooks'],
			['POST', '/hooks'],
			['DELETE', '/hooks/sub-1'],
		]);
		expect(context.staticData).toEqual({});
	});

	it('replaces the subscriptions of an earlier set of events', async () => {
		const context = fakeContext({
			parameters: { events: ['ticket.checked_in'] },
			staticData: {
				targetUrl: WEBHOOK_URL,
				subscriptions: [{ uuid: 'old-1', event: 'order.paid', secret: 's' }],
			},
			respond: subscribing(),
		});

		await hooks.create.call(asHook(context));

		expect(context.requests.map((request) => [request.method, path(request)])).toEqual([
			['DELETE', '/hooks/old-1'],
			['POST', '/hooks'],
		]);
		expect(context.staticData.subscriptions).toEqual([
			{ uuid: 'sub-1', event: 'ticket.checked_in', secret: 'secret-1' },
		]);
	});
});

describe('checking for an existing registration', () => {
	const staticData = () => ({
		targetUrl: WEBHOOK_URL,
		subscriptions: [{ uuid: 'sub-1', event: 'order.paid', secret: 's' }],
	});

	it('recognises its own registration', async () => {
		const context = fakeContext({
			parameters: { events: ['order.paid'] },
			staticData: staticData(),
		});

		await expect(hooks.checkExists.call(asHook(context))).resolves.toBe(true);
	});

	it.each([
		['nothing was registered', { events: ['order.paid'] }, {}, WEBHOOK_URL],
		['the events changed', { events: ['order.paid', 'order.failed'] }, staticData(), WEBHOOK_URL],
		['another event was chosen', { events: ['order.failed'] }, staticData(), WEBHOOK_URL],
		[
			'the address changed',
			{ events: ['order.paid'] },
			staticData(),
			'https://n8n.test/webhook-test/abc/webhook',
		],
	])('registers again when %s', async (_case, parameters, data, webhookUrl) => {
		const context = fakeContext({ parameters, staticData: data, webhookUrl });

		await expect(hooks.checkExists.call(asHook(context))).resolves.toBe(false);
	});
});

describe('deactivating a workflow', () => {
	it('removes every subscription and forgets them', async () => {
		const context = fakeContext({
			staticData: {
				targetUrl: WEBHOOK_URL,
				subscriptions: [
					{ uuid: 'sub-1', event: 'order.paid', secret: 'a' },
					{ uuid: 'sub-2', event: 'coupon.claimed', secret: 'b' },
				],
			},
		});

		await expect(hooks.delete.call(asHook(context))).resolves.toBe(true);

		expect(context.requests.map((request) => [request.method, path(request)])).toEqual([
			['DELETE', '/hooks/sub-1'],
			['DELETE', '/hooks/sub-2'],
		]);
		expect(context.staticData).toEqual({});
	});

	it('treats a subscription that is already gone as removed', async () => {
		const context = fakeContext({
			staticData: { subscriptions: [{ uuid: 'gone', event: 'order.paid', secret: 'a' }] },
			respond: () => {
				throw apiError(404, { code: 'not_found', message: 'Not found.' });
			},
		});

		await expect(hooks.delete.call(asHook(context))).resolves.toBe(true);
		expect(context.staticData).toEqual({});
	});

	it('keeps the registration when Retiva cannot be reached', async () => {
		const context = fakeContext({
			staticData: { subscriptions: [{ uuid: 'sub-1', event: 'order.paid', secret: 'a' }] },
			respond: () => {
				throw apiError(500);
			},
		});

		await expect(hooks.delete.call(asHook(context))).rejects.toThrow();
		expect(context.staticData.subscriptions).toHaveLength(1);
	});
});

describe('receiving a delivery', () => {
	const body = JSON.stringify({ event: 'order.paid', data: { uuid: 'o1', number: 'ORD-1' } });
	const staticData = () => ({
		subscriptions: [
			{ uuid: 'sub-1', event: 'order.paid', secret: 'paid-secret' },
			{ uuid: 'sub-2', event: 'coupon.claimed', secret: 'coupon-secret' },
		],
	});

	function delivery(options: { raw?: string; headers?: IDataObject; data?: IDataObject }) {
		const raw = options.raw ?? body;
		const response = { statusCode: 200, body: undefined as unknown };
		const context = {
			...fakeContext({ staticData: options.data ?? staticData() }),
			getRequestObject: () => ({ rawBody: Buffer.from(raw) }),
			getHeaderData: () => options.headers ?? {},
			getBodyData: () => JSON.parse(raw),
			getResponseObject: () => ({
				status(code: number) {
					response.statusCode = code;

					return this;
				},
				json(payload: unknown) {
					response.body = payload;
				},
			}),
		};

		return { context: context as unknown as IWebhookFunctions, response };
	}

	it('starts the workflow with the event, the delivery id and the data', async () => {
		const { context } = delivery({
			headers: {
				'x-retiva-signature': sign(body, 'paid-secret'),
				'x-retiva-delivery': 'delivery-1',
			},
		});

		const result = await trigger.webhook.call(context);

		expect(result.workflowData).toEqual([
			[
				{
					json: {
						event: 'order.paid',
						delivery_id: 'delivery-1',
						data: { uuid: 'o1', number: 'ORD-1' },
					},
				},
			],
		]);
	});

	it.each([
		['is unsigned', {}],
		[
			'is signed with the secret of another subscription',
			{ 'x-retiva-signature': sign(body, 'coupon-secret') },
		],
		['is signed for another body', { 'x-retiva-signature': sign('{}', 'paid-secret') }],
	])('answers 401 and starts nothing when the delivery %s', async (_case, headers) => {
		const { context, response } = delivery({ headers });

		const result = await trigger.webhook.call(context);

		expect(result).toEqual({ noWebhookResponse: true });
		expect(response.statusCode).toBe(401);
	});

	it('refuses an event the workflow never subscribed to', async () => {
		const raw = JSON.stringify({ event: 'order.failed', data: {} });
		const { context, response } = delivery({
			raw,
			headers: { 'x-retiva-signature': sign(raw, 'paid-secret') },
		});

		await expect(trigger.webhook.call(context)).resolves.toEqual({ noWebhookResponse: true });
		expect(response.statusCode).toBe(401);
	});
});

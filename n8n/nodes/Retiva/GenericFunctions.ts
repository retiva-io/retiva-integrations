import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

type RetivaContext = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

const PAGE_SIZE = 100;

/**
 * The API's error envelope (`{ error: { code, message, details } }`),
 * wherever the HTTP helper left the response body on the error it threw.
 */
function errorEnvelope(error: IDataObject): IDataObject {
	const response = (error.response ?? {}) as IDataObject;
	const context = (error.context ?? {}) as IDataObject;

	for (const body of [response.data, response.body, context.data, error.error]) {
		if (body && typeof body === 'object' && (body as IDataObject).error) {
			return (body as IDataObject).error as IDataObject;
		}
	}

	return {};
}

function statusOf(error: IDataObject): number | undefined {
	const response = (error.response ?? {}) as IDataObject;
	const status = Number(error.httpCode ?? response.status ?? error.statusCode);

	return Number.isFinite(status) && status > 0 ? status : undefined;
}

/**
 * The message a workflow owner reads on a failed step.
 */
function describe(error: IDataObject): { message?: string; description?: string } {
	const status = statusOf(error);
	const envelope = errorEnvelope(error);

	if (status === 401) {
		return {
			message: 'Retiva refused the API key',
			description: 'It may have been revoked, or the account is switched off.',
		};
	}

	if (status === 403) {
		return {
			message: 'The API key lacks a permission this operation needs',
			description:
				(envelope.message as string | undefined) ??
				'Create a key with the permission in Retiva under Settings → API keys.',
		};
	}

	if (!envelope.message) {
		return {};
	}

	// n8n fills the description from the response itself, so the field-level
	// details of a validation failure have to travel in the message.
	const details = envelope.details
		? Object.values(envelope.details as IDataObject)
				.flat()
				.join(' ')
		: '';

	return { message: `${envelope.message as string} ${details}`.trim() };
}

export async function retivaApiRequest(
	this: RetivaContext,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	headers?: IDataObject,
	toleratedStatuses: number[] = [],
): Promise<IDataObject> {
	const credentials = await this.getCredentials('retivaApi');
	const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${path}`,
		headers: { Accept: 'application/json', ...headers },
		json: true,
	};

	if (qs && Object.keys(qs).length > 0) {
		options.qs = qs;
	}

	if (body !== undefined) {
		options.body = body;
	}

	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'retivaApi',
			options,
		)) as IDataObject;
	} catch (error) {
		const status = statusOf(error as IDataObject);

		if (status !== undefined && toleratedStatuses.includes(status)) {
			return {};
		}

		throw new NodeApiError(this.getNode(), error as JsonObject, {
			...describe(error as IDataObject),
			...(status ? { httpCode: String(status) } : {}),
		});
	}
}

/**
 * Walk a cursor-paginated list, newest first, up to `limit` items (all of
 * them when no limit is given).
 */
export async function retivaApiRequestAllItems(
	this: RetivaContext,
	path: string,
	qs: IDataObject = {},
	limit?: number,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;

	do {
		const perPage = limit === undefined ? PAGE_SIZE : Math.min(PAGE_SIZE, limit - items.length);
		const page = await retivaApiRequest.call(this, 'GET', path, undefined, {
			...qs,
			per_page: perPage,
			...(cursor ? { cursor } : {}),
		});

		items.push(...((page.data as IDataObject[] | undefined) ?? []));
		cursor = (page.next_cursor as string | null | undefined) ?? undefined;
	} while (cursor && (limit === undefined || items.length < limit));

	return limit === undefined ? items : items.slice(0, limit);
}

/**
 * Whether a delivery was signed with the subscription's secret: Retiva sends
 * an HMAC-SHA256 of the raw body as `X-Retiva-Signature`.
 */
export function isAuthenticDelivery(
	rawBody: Buffer | string | undefined,
	signature: string | undefined,
	secret: string | undefined,
): boolean {
	if (!rawBody || !signature || !secret) {
		return false;
	}

	const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
	const given = Buffer.from(signature);

	return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The key Retiva deduplicates a write on. By default it names this execution,
 * node, run and item, so n8n retrying the step ("Retry on fail") replays the
 * first answer instead of issuing or redeeming twice, while each pass of a
 * loop and each item still does its own work. A workflow owner may map a key
 * of their own to cover re-runs of the whole workflow too.
 */
export function idempotencyHeaders(
	this: IExecuteFunctions,
	operation: string,
	itemIndex: number,
	ownKey: string,
): IDataObject {
	if (ownKey.trim() !== '') {
		return { 'Idempotency-Key': `n8n:${operation}:${ownKey.trim()}` };
	}

	const executionId = this.getExecutionId();
	let runIndex: unknown;

	try {
		runIndex = this.evaluateExpression('{{$runIndex}}', itemIndex);
	} catch {
		runIndex = undefined;
	}

	// Without both there is nothing that tells this run from the next one;
	// an unkeyed write is safer than a key two runs would share.
	if (!executionId || typeof runIndex !== 'number') {
		return {};
	}

	return {
		'Idempotency-Key': `n8n:${executionId}:${this.getNode().id}:${runIndex}:${itemIndex}`,
	};
}

/**
 * Find the one voucher, ticket or coupon a code belongs to. Codes are what
 * people have in hand; the API addresses entitlements by uuid.
 */
export async function findEntitlementByCode(
	this: IExecuteFunctions,
	code: string,
): Promise<IDataObject | null> {
	const response = await retivaApiRequest.call(this, 'GET', '/entitlements/lookup', undefined, {
		code: code.trim(),
	});

	return ((response.data as IDataObject[] | undefined) ?? [])[0] ?? null;
}

export async function requireEntitlementByCode(
	this: IExecuteFunctions,
	code: string,
	itemIndex: number,
): Promise<IDataObject> {
	const entitlement = await findEntitlementByCode.call(this, code);

	if (!entitlement) {
		throw new NodeOperationError(
			this.getNode(),
			`No voucher, ticket or coupon has the code "${code}"`,
			{ itemIndex },
		);
	}

	return entitlement;
}

/**
 * A decimal amount as the customer would say it ("30" or "30.50") in the
 * minor units the API takes. Zero-decimal currencies are not sold on Retiva
 * yet; when they are, this is the place that learns of them.
 */
export function toMinorUnits(amount: string): string | null {
	const text = amount.trim().replace(/\s/g, '').replace(',', '.');

	if (!/^\d+(\.\d{1,2})?$/.test(text)) {
		return null;
	}

	const [whole, fraction = ''] = text.split('.');

	return String(BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0')));
}

/**
 * The body of a redeem or cancel-redemption call for this entitlement: a
 * monetary voucher needs an amount in its own currency, an experience
 * voucher may take a number of uses, the other types take nothing.
 */
export function redemptionBody(
	this: IExecuteFunctions,
	entitlement: IDataObject,
	input: { amount?: string; uses?: number; location?: string; receiptNumber?: string },
	itemIndex: number,
): IDataObject {
	const body: IDataObject = {};

	if (entitlement.type === 'monetary_voucher') {
		const amount = String(input.amount ?? '').trim();

		if (amount === '') {
			throw new NodeOperationError(
				this.getNode(),
				'This is a monetary voucher: say how much to take in Amount',
				{ itemIndex },
			);
		}

		const minorUnits = toMinorUnits(amount);

		if (minorUnits === null) {
			throw new NodeOperationError(
				this.getNode(),
				`"${amount}" is not an amount. Use a number such as 30 or 30.50`,
				{ itemIndex },
			);
		}

		body.amount = {
			amount: minorUnits,
			currency: (entitlement.price as IDataObject).currency,
		};
	}

	if (entitlement.type === 'experience_voucher' && input.uses) {
		body.redeems = input.uses;
	}

	if (input.location) {
		body.location = input.location;
	}

	if (input.receiptNumber) {
		body.receipt_number = input.receiptNumber;
	}

	return body;
}

/**
 * A text in the language the merchant wrote it in: Retiva returns its own
 * copy (product and offer names) as a `{ pl, en }` map.
 */
export function localised(text: unknown): string {
	if (text === null || text === undefined) {
		return '';
	}

	if (typeof text === 'string') {
		return text;
	}

	const map = text as Record<string, string>;

	return map.en || map.pl || Object.values(map)[0] || '';
}

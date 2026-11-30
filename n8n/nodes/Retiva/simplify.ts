import type { IDataObject } from 'n8n-workflow';

import { localised } from './GenericFunctions';

type Money = { amount: string; currency: string };

function isMoney(value: unknown): value is Money {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as IDataObject).amount === 'string' &&
		typeof (value as IDataObject).currency === 'string'
	);
}

/**
 * An amount in minor units ("10050") as people write it ("100.50"). The
 * mirror of `toMinorUnits`, with the same two-decimal assumption.
 */
export function toDecimal(minorUnits: string): string {
	const negative = minorUnits.startsWith('-');
	const digits = (negative ? minorUnits.slice(1) : minorUnits).padStart(3, '0');

	return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function decimal(value: unknown): string | null {
	return isMoney(value) ? toDecimal(value.amount) : null;
}

/**
 * The currency of the first amount the record carries.
 */
function currencyOf(...values: unknown[]): string | null {
	const money = values.find(isMoney);

	return money ? money.currency : null;
}

function nested(value: unknown, field: string): string | null {
	const found = typeof value === 'object' && value !== null ? (value as IDataObject)[field] : null;

	return typeof found === 'string' ? found : null;
}

/**
 * The short form of each record: at most ten fields, the ones a workflow
 * reaches for first, with amounts in the main unit and nested records
 * reduced to their identifier.
 */
const SIMPLIFIED: Record<string, (record: IDataObject) => IDataObject> = {
	voucher: (record) => ({
		uuid: record.uuid,
		code: record.code,
		type: record.type,
		status: record.status,
		name: record.name,
		initial_value: decimal(record.initial_value),
		remaining_value: decimal(record.remaining_value),
		currency: currencyOf(record.remaining_value, record.initial_value, record.price),
		remaining_redeems: record.remaining_redeems,
		expires_at: record.expires_at,
	}),
	order: (record) => ({
		uuid: record.uuid,
		order_number: record.order_number,
		status: record.status,
		customer_name: record.customer_name,
		customer_email: record.customer_email,
		total: decimal(record.total),
		currency: currencyOf(record.total),
		payment_channel: record.payment_channel,
		paid_at: record.paid_at,
		created_at: record.created_at,
	}),
	product: (record) => ({
		uuid: record.uuid,
		slug: record.slug,
		type: record.type,
		name: localised(record.name),
		status: record.status,
		price: decimal(record.price),
		value: decimal(record.value),
		currency: currencyOf(record.price, record.value),
		store_uuid: nested(record.store, 'uuid'),
	}),
	store: (record) => ({
		uuid: record.uuid,
		name: record.name,
		slug: record.slug,
		hostname: record.hostname,
		country: record.country,
		currency: record.currency,
		primary_locale: record.primary_locale,
		is_active: record.is_active,
		created_at: record.created_at,
	}),
	customer: (record) => ({
		uuid: record.uuid,
		email: record.email,
		name: record.name,
		phone: record.phone,
		marketing_email_consent: record.marketing_email_consent,
		marketing_sms_consent: record.marketing_sms_consent,
		orders_count: record.orders_count,
		total_spent: decimal(record.total_spent),
		currency: currencyOf(record.total_spent),
		created_at: record.created_at,
	}),
	couponOffer: (record) => ({
		uuid: record.uuid,
		slug: record.slug,
		status: record.status,
		name: localised(record.name),
		benefit_text: localised(record.benefit_text),
		claim_starts_at: record.claim_starts_at,
		claim_ends_at: record.claim_ends_at,
		valid_until: record.valid_until,
		max_redeems: record.max_redeems,
		store_uuid: nested(record.store, 'uuid'),
	}),
	loyaltyMember: (record) => ({
		uuid: record.uuid,
		email: record.email,
		email_verified_at: record.email_verified_at,
		name: record.name,
		phone: record.phone,
		locale: record.locale,
		program_uuid: nested(record.program, 'uuid'),
		created_at: record.created_at,
	}),
	loyaltyCard: (record) => ({
		uuid: record.uuid,
		status: record.status,
		stamps_count: record.stamps_count,
		stamps_required: record.stamps_required,
		last_stamped_at: record.last_stamped_at,
		completed_at: record.completed_at,
		expires_at: record.expires_at,
		member_uuid: nested(record.member, 'uuid'),
		program_uuid: nested(record.program, 'uuid'),
		created_at: record.created_at,
	}),
};

/**
 * The records of a resource in their short form. A field the API left out
 * of a record reads as null, so every item has the same columns.
 */
export function simplify(
	resource: string,
	records: IDataObject | IDataObject[],
): IDataObject | IDataObject[] {
	const shape = SIMPLIFIED[resource];

	if (!shape) {
		return records;
	}

	const short = (record: IDataObject): IDataObject =>
		Object.fromEntries(Object.entries(shape(record)).map(([key, value]) => [key, value ?? null]));

	return Array.isArray(records) ? records.map(short) : short(records);
}

'use strict';

const { url } = require('./api');

const IDEMPOTENCY_FIELD = {
    key: 'idempotency_key',
    label: 'Idempotency Key',
    type: 'string',
    required: false,
    helpText:
        'Recommended. Map a value that is unique to this run, such as the id of the record that triggered the Zap. If Zapier retries or replays the step with the same key, Retiva answers with the first result instead of doing the work twice. Keys are remembered for 24 hours.',
};

/**
 * The header Retiva deduplicates writes on, when the Zap owner mapped a key.
 * The step's own key is prefixed so one mapped value can serve two steps of
 * the same Zap without the second replaying the first.
 */
const idempotencyHeaders = (bundle, step) => {
    const key = (bundle.inputData.idempotency_key || '').trim();

    return key ? { 'Idempotency-Key': `zapier:${step}:${key}` } : {};
};

/**
 * Find the one voucher, ticket or coupon a code belongs to. Codes are what
 * people have in hand; the API addresses entitlements by uuid.
 */
const findByCode = async (z, code) => {
    const response = await z.request({
        url: url('/entitlements/lookup'),
        params: { code: String(code).trim() },
    });

    return response.json.data[0] || null;
};

const requireByCode = async (z, code) => {
    const entitlement = await findByCode(z, code);

    if (!entitlement) {
        throw new z.errors.Error(
            `No voucher, ticket or coupon has the code "${code}".`,
            'not_found',
            404,
        );
    }

    return entitlement;
};

/**
 * A decimal amount as the customer would say it ("30" or "30.50") in the
 * minor units the API takes. Zero-decimal currencies are not sold on Retiva
 * yet; when they are, this is the place that learns of them.
 */
const toMinorUnits = (z, amount) => {
    const text = String(amount).trim().replace(/\s/g, '').replace(',', '.');

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        throw new z.errors.Error(
            `"${amount}" is not an amount. Use a number such as 30 or 30.50.`,
            'invalid_amount',
            422,
        );
    }

    const [whole, fraction = ''] = text.split('.');

    return String(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
};

/**
 * The body of a redeem or cancel-redemption call for this entitlement: a
 * monetary voucher needs an amount in its own currency, an experience
 * voucher may take a number of uses, the other types take nothing.
 */
const redemptionBody = (z, entitlement, inputData) => {
    const body = {};

    if (entitlement.type === 'monetary_voucher') {
        if (inputData.amount === undefined || inputData.amount === '') {
            throw new z.errors.Error(
                'This is a monetary voucher: say how much to take in Amount.',
                'amount_required',
                422,
            );
        }

        body.amount = {
            amount: toMinorUnits(z, inputData.amount),
            currency: entitlement.price.currency,
        };
    }

    if (entitlement.type === 'experience_voucher' && inputData.redeems) {
        body.redeems = Number(inputData.redeems);
    }

    if (inputData.location) {
        body.location = inputData.location;
    }

    if (inputData.receipt_number) {
        body.receipt_number = inputData.receipt_number;
    }

    return body;
};

module.exports = {
    IDEMPOTENCY_FIELD,
    idempotencyHeaders,
    findByCode,
    requireByCode,
    toMinorUnits,
    redemptionBody,
};

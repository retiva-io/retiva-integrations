'use strict';

const { url } = require('../lib/api');
const { withId } = require('../lib/hookTrigger');
const {
    IDEMPOTENCY_FIELD,
    idempotencyHeaders,
    requireByCode,
    redemptionBody,
} = require('../lib/entitlements');

const entitlement = require('../samples/issuedEntitlement.json');
const coupon = require('../samples/coupon.json');

// What the issue action answers with: the same voucher, issued through the API.
const issued = withId({ ...entitlement, source: 'api' });

const CODE_FIELD = {
    key: 'code',
    label: 'Code',
    type: 'string',
    required: true,
    helpText: 'The code printed on the voucher, ticket or coupon.',
};

const REDEMPTION_FIELDS = [
    CODE_FIELD,
    {
        key: 'amount',
        label: 'Amount',
        type: 'string',
        required: false,
        helpText:
            "Monetary vouchers only: the amount in the voucher's currency, such as `30` or `30.50`.",
    },
    {
        key: 'redeems',
        label: 'Uses',
        type: 'integer',
        required: false,
        helpText:
            'Experience vouchers only: how many uses. One when left empty.',
    },
    {
        key: 'location',
        label: 'Location ID',
        type: 'string',
        required: false,
        helpText:
            'The id of the place the voucher is redeemed at. Needed only when the store has more than one location.',
    },
];

const issueVoucher = {
    key: 'issue_voucher',
    noun: 'Voucher',
    display: {
        label: 'Issue Voucher or Ticket',
        description:
            'Issues a voucher or ticket of one of your products without a purchase, for example as a prize or an apology.',
    },
    operation: {
        inputFields: [
            {
                key: 'store',
                label: 'Store',
                type: 'string',
                required: false,
                dynamic: 'store_list.id.name',
                altersDynamicFields: true,
                helpText: 'Narrows the product list to one store.',
            },
            {
                key: 'store_product_uuid',
                label: 'Product',
                type: 'string',
                required: true,
                dynamic: 'product_list.id.name',
                altersDynamicFields: true,
            },
            {
                key: 'price_option_uuid',
                label: 'Price Option',
                type: 'string',
                required: false,
                dynamic: 'price_option_list.id.name',
                helpText:
                    'Needed only when the product is sold in more than one value or variant. Pick the product first.',
            },
            {
                key: 'quantity',
                label: 'Quantity',
                type: 'integer',
                required: true,
                default: '1',
            },
            {
                key: 'holder_name',
                label: 'Holder Name',
                type: 'string',
                required: false,
            },
            {
                key: 'holder_email',
                label: 'Holder E-mail',
                type: 'string',
                required: false,
                helpText: 'Retiva sends the voucher to this address.',
            },
            {
                key: 'reason',
                label: 'Reason',
                type: 'string',
                required: false,
                choices: {
                    gift: 'Gift',
                    complaint: 'Complaint',
                    sponsor: 'Sponsor',
                    partnership: 'Partnership',
                    contest: 'Contest',
                    offline_sale: 'Offline sale',
                    other: 'Other',
                },
            },
            { key: 'note', label: 'Note', type: 'string', required: false },
            IDEMPOTENCY_FIELD,
        ],
        perform: async (z, bundle) => {
            const { inputData } = bundle;
            const body = {
                store_product_uuid: inputData.store_product_uuid,
                quantity: Number(inputData.quantity || 1),
            };

            for (const field of [
                'price_option_uuid',
                'holder_name',
                'holder_email',
                'reason',
                'note',
            ]) {
                if (inputData[field]) {
                    body[field] = inputData[field];
                }
            }

            const response = await z.request({
                url: url('/entitlements/issue'),
                method: 'POST',
                headers: idempotencyHeaders(bundle, 'issue_voucher'),
                body,
            });

            const issued = response.json.data.map(withId);

            // An action returns one object: the first voucher, with the
            // whole set beside it for a quantity above one.
            return { ...issued[0], issued };
        },
        sample: { ...issued, issued: [issued] },
    },
};

const redeemVoucher = {
    key: 'redeem_voucher',
    noun: 'Voucher',
    display: {
        label: 'Redeem Voucher or Check in Ticket',
        description:
            'Redeems a voucher, checks a ticket in or records a coupon use, found by its code.',
    },
    operation: {
        inputFields: [
            ...REDEMPTION_FIELDS,
            {
                key: 'receipt_number',
                label: 'Receipt Number',
                type: 'string',
                required: false,
                helpText:
                    'The fiscal receipt issued for what the guest consumed, when you record one.',
            },
            IDEMPOTENCY_FIELD,
        ],
        perform: async (z, bundle) => {
            const found = await requireByCode(z, bundle.inputData.code);

            const response = await z.request({
                url: url(`/entitlements/${found.uuid}/redeem`),
                method: 'POST',
                headers: idempotencyHeaders(bundle, 'redeem_voucher'),
                body: redemptionBody(z, found, bundle.inputData),
            });

            return withId(response.json.data);
        },
        sample: withId(entitlement),
    },
};

const cancelRedemption = {
    key: 'cancel_redemption',
    noun: 'Voucher',
    display: {
        label: 'Cancel Redemption',
        description:
            'Undoes a redemption: gives value or uses back to a voucher, or undoes a ticket check-in or a coupon use.',
    },
    operation: {
        inputFields: [...REDEMPTION_FIELDS, IDEMPOTENCY_FIELD],
        perform: async (z, bundle) => {
            const found = await requireByCode(z, bundle.inputData.code);

            const response = await z.request({
                url: url(`/entitlements/${found.uuid}/cancel-redemption`),
                method: 'POST',
                headers: idempotencyHeaders(bundle, 'cancel_redemption'),
                body: redemptionBody(z, found, bundle.inputData),
            });

            return withId(response.json.data);
        },
        sample: withId(entitlement),
    },
};

const claimCoupon = {
    key: 'claim_coupon',
    noun: 'Coupon',
    display: {
        label: 'Claim Coupon for Customer',
        description:
            'Hands a coupon of one of your offers to a customer whose e-mail address you have already verified. Retiva sends no confirmation e-mail.',
    },
    operation: {
        inputFields: [
            {
                key: 'offer',
                label: 'Coupon Offer',
                type: 'string',
                required: true,
                dynamic: 'coupon_offer_list.id.name',
            },
            {
                key: 'email',
                label: 'Customer E-mail',
                type: 'string',
                required: true,
            },
            {
                key: 'first_name',
                label: 'First Name',
                type: 'string',
                required: false,
            },
            {
                key: 'terms_accepted',
                label: 'Customer Accepted the Terms',
                type: 'boolean',
                required: true,
                helpText:
                    "Must be true: the customer accepted the offer's terms where you collected the claim.",
            },
            {
                key: 'marketing_email_consent',
                label: 'Customer Opted In to Marketing E-mails',
                type: 'boolean',
                required: true,
                helpText:
                    'Pass what the customer chose. Never set it to true on their behalf.',
            },
            {
                key: 'locale',
                label: 'Language',
                type: 'string',
                required: false,
                choices: { pl: 'Polish', en: 'English' },
                helpText: "The store's main language when left empty.",
            },
        ],
        perform: async (z, bundle) => {
            const { inputData } = bundle;
            const body = {
                email: inputData.email,
                terms_accepted: Boolean(inputData.terms_accepted),
                marketing_email_consent: Boolean(
                    inputData.marketing_email_consent,
                ),
            };

            for (const field of ['first_name', 'locale']) {
                if (inputData[field]) {
                    body[field] = inputData[field];
                }
            }

            // The API is idempotent on the address by itself: a repeat
            // returns the coupon the customer already holds.
            const response = await z.request({
                url: url(`/coupon-offers/${inputData.offer}/claims`),
                method: 'POST',
                body,
            });

            return withId(response.json.data);
        },
        sample: withId(coupon),
    },
};

module.exports = Object.fromEntries(
    [issueVoucher, redeemVoucher, cancelRedemption, claimCoupon].map(
        (create) => [create.key, create],
    ),
);

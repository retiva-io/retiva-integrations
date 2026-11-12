'use strict';

const { url } = require('../lib/api');
const { withId } = require('../lib/hookTrigger');
const { findByCode } = require('../lib/entitlements');

const entitlement = require('../samples/entitlement.json');
const order = require('../samples/order.json');

const findVoucher = {
    key: 'find_voucher',
    noun: 'Voucher',
    display: {
        label: 'Find Voucher, Ticket or Coupon by Code',
        description:
            'Finds a voucher, ticket or coupon by the code printed on it, with its balance and status.',
    },
    operation: {
        inputFields: [
            { key: 'code', label: 'Code', type: 'string', required: true },
        ],
        perform: async (z, bundle) => {
            const found = await findByCode(z, bundle.inputData.code);

            return found ? [withId(found)] : [];
        },
        sample: withId(entitlement),
    },
};

const findOrder = {
    key: 'find_order',
    noun: 'Order',
    display: {
        label: 'Find Order',
        description:
            'Finds an order by its number (such as ORD-RMTYHPY6) or id.',
    },
    operation: {
        inputFields: [
            {
                key: 'order',
                label: 'Order Number or ID',
                type: 'string',
                required: true,
            },
        ],
        perform: async (z, bundle) => {
            const response = await z.request({
                url: url(
                    `/orders/${encodeURIComponent(String(bundle.inputData.order).trim())}`,
                ),
                skipThrowForStatus: true,
            });

            if (response.status === 404) {
                return [];
            }

            response.throwForStatus();

            return [withId(response.json.data)];
        },
        sample: withId(order),
    },
};

module.exports = Object.fromEntries(
    [findVoucher, findOrder].map((search) => [search.key, search]),
);

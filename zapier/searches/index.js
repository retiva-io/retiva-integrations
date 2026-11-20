'use strict';

const { url } = require('../lib/api');
const { withId } = require('../lib/hookTrigger');
const { findByCode } = require('../lib/entitlements');

const entitlement = require('../samples/entitlement.json');
const order = require('../samples/order.json');
const customer = require('../samples/customer.json');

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

const findCustomer = {
    key: 'find_customer',
    noun: 'Customer',
    display: {
        label: 'Find Customer by Email',
        description:
            'Finds a customer by their e-mail address, with their marketing consents, number of orders and what they spent.',
    },
    operation: {
        inputFields: [
            {
                key: 'email',
                label: 'Email',
                type: 'string',
                required: true,
                helpText:
                    'The exact address. Check `marketing_email_consent` on the result before sending the customer any marketing.',
            },
        ],
        perform: async (z, bundle) => {
            const response = await z.request({
                url: url('/customers'),
                params: {
                    email: String(bundle.inputData.email).trim(),
                    per_page: 1,
                },
            });

            return response.json.data.map(withId);
        },
        sample: withId(customer),
    },
};

module.exports = Object.fromEntries(
    [findVoucher, findOrder, findCustomer].map((search) => [
        search.key,
        search,
    ]),
);

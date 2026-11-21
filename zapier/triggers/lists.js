'use strict';

const { url, localised } = require('../lib/api');
const { toDecimal } = require('../lib/money');

const MAX_PAGES = 10;

/**
 * A hidden polling trigger that only feeds a dropdown: the Zap owner picks a
 * store, product or coupon offer by name instead of pasting a uuid.
 */
const listTrigger = ({ key, noun, path, query, name }) => ({
    key,
    noun,
    display: {
        label: `List ${noun}s`,
        description: `Lists the ${noun.toLowerCase()}s of your Retiva account.`,
        hidden: true,
    },
    operation: {
        perform: async (z, bundle) => {
            const items = [];
            let cursor = null;

            // Retiva pages by cursor; a dropdown wants the whole list, so
            // the pages are walked here, up to a bound no account nears.
            for (let page = 0; page < MAX_PAGES; page += 1) {
                const response = await z.request({
                    url: url(path),
                    params: {
                        per_page: 100,
                        ...(query ? query(bundle) : {}),
                        ...(cursor ? { cursor } : {}),
                    },
                });

                items.push(...response.json.data);
                cursor = response.json.next_cursor;

                if (!cursor) {
                    break;
                }
            }

            return items.map((item) => ({ id: item.uuid, name: name(item) }));
        },
        sample: { id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', name: 'Sample' },
    },
});

/**
 * The values or variants one product is sold in, for the issue action: the
 * list follows the product picked above it and is empty until one is.
 */
const priceOptionList = {
    key: 'price_option_list',
    noun: 'Price Option',
    display: {
        label: 'List Price Options',
        description: 'Lists the price options of one of your products.',
        hidden: true,
    },
    operation: {
        perform: async (z, bundle) => {
            const product = bundle.inputData.store_product_uuid;

            if (!product) {
                return [];
            }

            const response = await z.request({
                url: url(`/products/${encodeURIComponent(product)}`),
            });

            return (response.json.data.price_options || []).map((option) => ({
                id: option.uuid,
                name:
                    localised(option.label) ||
                    `${toDecimal(option.value || option.price)} ${(option.value || option.price).currency}`,
            }));
        },
        sample: { id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', name: 'Sample' },
    },
};

module.exports = [
    priceOptionList,
    listTrigger({
        key: 'store_list',
        noun: 'Store',
        path: '/stores',
        name: (store) => store.name,
    }),
    listTrigger({
        key: 'product_list',
        noun: 'Product',
        path: '/products',
        query: (bundle) =>
            bundle.inputData.store ? { store: bundle.inputData.store } : {},
        name: (product) => localised(product.name),
    }),
    listTrigger({
        key: 'coupon_offer_list',
        noun: 'Coupon Offer',
        path: '/coupon-offers',
        query: () => ({ status: 'active' }),
        name: (offer) => localised(offer.name),
    }),
];

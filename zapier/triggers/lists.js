'use strict';

const { url, localised } = require('../lib/api');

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

module.exports = [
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

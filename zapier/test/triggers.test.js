'use strict';

const nock = require('nock');

const {
    App,
    BASE,
    API,
    appTester,
    authData,
    deliveryBundle,
} = require('./helpers');
const order = require('../samples/order.json');
const loyaltyCard = require('../samples/loyaltyCard.json');

beforeAll(() => nock.disableNetConnect());
afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
});

const EVENTS = {
    order_paid: 'order.paid',
    voucher_issued: 'entitlement.issued',
    voucher_redeemed: 'entitlement.redeemed',
    voucher_fully_redeemed: 'entitlement.fully_redeemed',
    redemption_cancelled: 'entitlement.redemption_cancelled',
    ticket_checked_in: 'ticket.checked_in',
    loyalty_member_enrolled: 'loyalty.member_enrolled',
    loyalty_stamp_added: 'loyalty.stamp_added',
    loyalty_card_completed: 'loyalty.card_completed',
    loyalty_reward_issued: 'loyalty.reward_issued',
    coupon_claimed: 'coupon.claimed',
};

describe.each(Object.entries(EVENTS))('%s', (key, event) => {
    const { operation } = App.triggers[key];

    it(`subscribes to ${event} and keeps the uuid and secret`, async () => {
        nock(BASE)
            .post(`${API}/hooks`, {
                event,
                target_url: 'https://hooks.zapier.com/hooks/standard/1/abc',
            })
            .reply(201, {
                data: {
                    uuid: 'sub-uuid',
                    event,
                    target_url: 'https://hooks.zapier.com/hooks/standard/1/abc',
                    secret: 'whsec',
                },
            });

        const result = await appTester(operation.performSubscribe, {
            authData,
            targetUrl: 'https://hooks.zapier.com/hooks/standard/1/abc',
        });

        expect(result).toMatchObject({ uuid: 'sub-uuid', secret: 'whsec' });
    });

    it('reads recent items from the sample endpoint', async () => {
        nock(BASE)
            .get(`${API}/hooks/${event}/sample`)
            .reply(200, { data: [{ uuid: 'u-1' }, { uuid: 'u-2' }] });

        const result = await appTester(operation.performList, { authData });

        expect(result.map((item) => item.id)).toEqual(['u-1', 'u-2']);
    });
});

describe('a hook trigger', () => {
    const { operation } = App.triggers.order_paid;

    it('unsubscribes with the uuid it kept', async () => {
        nock(BASE).delete(`${API}/hooks/sub-uuid`).reply(204);

        await expect(
            appTester(operation.performUnsubscribe, {
                authData,
                subscribeData: { uuid: 'sub-uuid' },
            }),
        ).resolves.toEqual({});
    });

    it('treats a subscription that is already gone as unsubscribed', async () => {
        nock(BASE)
            .delete(`${API}/hooks/sub-uuid`)
            .reply(404, {
                error: { code: 'not_found', message: 'Not found.' },
            });

        await expect(
            appTester(operation.performUnsubscribe, {
                authData,
                subscribeData: { uuid: 'sub-uuid' },
            }),
        ).resolves.toEqual({});
    });

    it('fails the unsubscribe on any other error, so Zapier retries it', async () => {
        nock(BASE).delete(`${API}/hooks/sub-uuid`).reply(500, {});

        await expect(
            appTester(operation.performUnsubscribe, {
                authData,
                subscribeData: { uuid: 'sub-uuid' },
            }),
        ).rejects.toThrow();
    });

    it('hands a signed delivery to the Zap', async () => {
        const result = await appTester(
            operation.perform,
            deliveryBundle({ event: 'order.paid', data: order }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
            id: order.uuid,
            order_number: order.order_number,
            marketing_email_consent: true,
        });
    });

    it('ignores a delivery signed with another secret', async () => {
        await expect(
            appTester(
                operation.perform,
                deliveryBundle(
                    { event: 'order.paid', data: order },
                    { signature: 'f'.repeat(64) },
                ),
            ),
        ).rejects.toThrow(/not signed by Retiva/);
    });

    it('ignores an unsigned delivery', async () => {
        const bundle = deliveryBundle({ event: 'order.paid', data: order });
        bundle.rawRequest.headers = {};

        await expect(appTester(operation.perform, bundle)).rejects.toThrow(
            /not signed by Retiva/,
        );
    });

    it('finds the signature whatever the header is called', async () => {
        const bundle = deliveryBundle({ event: 'order.paid', data: order });
        bundle.rawRequest.headers = {
            'x-retiva-signature':
                bundle.rawRequest.headers['Http-X-Retiva-Signature'],
        };

        await expect(
            appTester(operation.perform, bundle),
        ).resolves.toHaveLength(1);
    });

    it('drops a delivery of another event', async () => {
        const result = await appTester(
            operation.perform,
            deliveryBundle({ event: 'loyalty.stamp_added', data: loyaltyCard }),
        );

        expect(result).toEqual([]);
    });
});

describe('dropdown lists', () => {
    it('lists stores by name', async () => {
        nock(BASE)
            .get(`${API}/stores`)
            .query({ per_page: 100 })
            .reply(200, {
                data: [{ uuid: 's-1', name: 'The Cartel' }],
                next_cursor: null,
            });

        const result = await appTester(
            App.triggers.store_list.operation.perform,
            { authData, inputData: {} },
        );

        expect(result).toEqual([{ id: 's-1', name: 'The Cartel' }]);
    });

    it('lists the products of the chosen store under their own name', async () => {
        nock(BASE)
            .get(`${API}/products`)
            .query({ per_page: 100, store: 's-1' })
            .reply(200, {
                data: [
                    {
                        uuid: 'p-1',
                        name: { pl: 'Voucher prezentowy', en: 'Gift voucher' },
                    },
                    { uuid: 'p-2', name: { pl: 'Masaż' } },
                ],
                next_cursor: null,
            });

        const result = await appTester(
            App.triggers.product_list.operation.perform,
            { authData, inputData: { store: 's-1' } },
        );

        expect(result).toEqual([
            { id: 'p-1', name: 'Gift voucher' },
            { id: 'p-2', name: 'Masaż' },
        ]);
    });

    it('walks every page of a long list', async () => {
        nock(BASE)
            .get(`${API}/stores`)
            .query({ per_page: 100 })
            .reply(200, {
                data: [{ uuid: 's-1', name: 'One' }],
                next_cursor: 'abc',
            });
        nock(BASE)
            .get(`${API}/stores`)
            .query({ per_page: 100, cursor: 'abc' })
            .reply(200, {
                data: [{ uuid: 's-2', name: 'Two' }],
                next_cursor: null,
            });

        const result = await appTester(
            App.triggers.store_list.operation.perform,
            { authData, inputData: {} },
        );

        expect(result.map((item) => item.id)).toEqual(['s-1', 's-2']);
    });

    it('lists only the coupon offers taking claims', async () => {
        nock(BASE)
            .get(`${API}/coupon-offers`)
            .query({ per_page: 100, status: 'active' })
            .reply(200, {
                data: [{ uuid: 'o-1', name: { en: 'Student discount' } }],
                next_cursor: null,
            });

        const result = await appTester(
            App.triggers.coupon_offer_list.operation.perform,
            { authData, inputData: {} },
        );

        expect(result).toEqual([{ id: 'o-1', name: 'Student discount' }]);
    });

    it('lists the price options of the chosen product by variant or value', async () => {
        nock(BASE)
            .get(`${API}/products/p-1`)
            .reply(200, {
                data: {
                    uuid: 'p-1',
                    price_options: [
                        {
                            uuid: 'po-1',
                            label: { pl: '60 minut', en: '60 minutes' },
                            value: null,
                            price: { amount: '25000', currency: 'PLN' },
                        },
                        {
                            uuid: 'po-2',
                            label: null,
                            value: { amount: '10000', currency: 'PLN' },
                            price: { amount: '9000', currency: 'PLN' },
                        },
                    ],
                },
            });

        const result = await appTester(
            App.triggers.price_option_list.operation.perform,
            { authData, inputData: { store_product_uuid: 'p-1' } },
        );

        expect(result).toEqual([
            { id: 'po-1', name: '60 minutes' },
            { id: 'po-2', name: '100.00 PLN' },
        ]);
    });

    it('lists no price options until a product is picked', async () => {
        const result = await appTester(
            App.triggers.price_option_list.operation.perform,
            { authData, inputData: { store_product_uuid: '' } },
        );

        expect(result).toEqual([]);
    });
});

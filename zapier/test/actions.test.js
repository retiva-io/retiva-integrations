'use strict';

const nock = require('nock');

const { App, BASE, API, appTester, authData } = require('./helpers');
const { toMinorUnits } = require('../lib/entitlements');

beforeAll(() => nock.disableNetConnect());
afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
});

const lookup = (code, entitlement) =>
    nock(BASE)
        .get(`${API}/entitlements/lookup`)
        .query({ code })
        .reply(200, { data: entitlement ? [entitlement] : [] });

const monetary = {
    uuid: 'e-1',
    type: 'monetary_voucher',
    code: 'ABCD',
    price: { amount: '10000', currency: 'PLN' },
};

describe('issue_voucher', () => {
    const { perform } = App.creates.issue_voucher.operation;

    it('issues with the fields that were filled and returns the first voucher with the set', async () => {
        nock(BASE)
            .post(`${API}/entitlements/issue`, {
                store_product_uuid: 'p-1',
                quantity: 2,
                holder_email: 'ola@example.com',
                reason: 'contest',
            })
            .reply(201, {
                data: [
                    { uuid: 'e-1', code: 'AAAA' },
                    { uuid: 'e-2', code: 'BBBB' },
                ],
            });

        const result = await appTester(perform, {
            authData,
            inputData: {
                store: 's-1',
                store_product_uuid: 'p-1',
                quantity: '2',
                holder_email: 'ola@example.com',
                reason: 'contest',
                note: '',
            },
        });

        expect(result).toMatchObject({ id: 'e-1', code: 'AAAA' });
        expect(result.issued.map((item) => item.id)).toEqual(['e-1', 'e-2']);
    });

    it('sends the mapped idempotency key, scoped to the step', async () => {
        nock(BASE, {
            reqheaders: { 'idempotency-key': 'zapier:issue_voucher:order-77' },
        })
            .post(`${API}/entitlements/issue`)
            .reply(201, { data: [{ uuid: 'e-1' }] });

        await appTester(perform, {
            authData,
            inputData: {
                store_product_uuid: 'p-1',
                quantity: 1,
                idempotency_key: ' order-77 ',
            },
        });
    });

    it('sends no idempotency header when none was mapped', async () => {
        nock(BASE, { badheaders: ['idempotency-key'] })
            .post(`${API}/entitlements/issue`)
            .reply(201, { data: [{ uuid: 'e-1' }] });

        await appTester(perform, {
            authData,
            inputData: { store_product_uuid: 'p-1', quantity: 1 },
        });
    });
});

describe('redeem_voucher', () => {
    const { perform } = App.creates.redeem_voucher.operation;

    it("spends an amount from a monetary voucher in the voucher's currency", async () => {
        lookup('ABCD', monetary);
        nock(BASE, {
            reqheaders: { 'idempotency-key': 'zapier:redeem_voucher:visit-9' },
        })
            .post(`${API}/entitlements/e-1/redeem`, {
                amount: { amount: '3050', currency: 'PLN' },
                receipt_number: '12/11/2026',
            })
            .reply(200, {
                data: {
                    ...monetary,
                    remaining_value: { amount: '6950', currency: 'PLN' },
                },
            });

        const result = await appTester(perform, {
            authData,
            inputData: {
                code: ' ABCD ',
                amount: '30,50',
                receipt_number: '12/11/2026',
                idempotency_key: 'visit-9',
            },
        });

        expect(result).toMatchObject({
            id: 'e-1',
            remaining_value: { amount: '6950' },
        });
    });

    it('asks for the amount a monetary voucher needs, before calling the API', async () => {
        lookup('ABCD', monetary);

        await expect(
            appTester(perform, { authData, inputData: { code: 'ABCD' } }),
        ).rejects.toThrow(/how much to take/);
    });

    it('checks a ticket in with an empty body', async () => {
        lookup('TICK', {
            uuid: 't-1',
            type: 'event_ticket',
            price: { amount: '5000', currency: 'PLN' },
        });
        nock(BASE)
            .post(`${API}/entitlements/t-1/redeem`, {})
            .reply(200, { data: { uuid: 't-1', status: 'redeemed' } });

        const result = await appTester(perform, {
            authData,
            inputData: { code: 'TICK', amount: '10' },
        });

        expect(result.status).toBe('redeemed');
    });

    it('marks several uses of an experience voucher at a location', async () => {
        lookup('EXP1', {
            uuid: 'x-1',
            type: 'experience_voucher',
            price: { amount: '5000', currency: 'PLN' },
        });
        nock(BASE)
            .post(`${API}/entitlements/x-1/redeem`, {
                redeems: 3,
                location: 'loc-1',
            })
            .reply(200, { data: { uuid: 'x-1' } });

        await appTester(perform, {
            authData,
            inputData: { code: 'EXP1', redeems: '3', location: 'loc-1' },
        });
    });

    it('says so when no voucher has the code', async () => {
        lookup('NOPE', null);

        await expect(
            appTester(perform, { authData, inputData: { code: 'NOPE' } }),
        ).rejects.toThrow(/No voucher, ticket or coupon has the code/);
    });

    it("passes Retiva's refusal on", async () => {
        lookup('ABCD', monetary);
        nock(BASE)
            .post(`${API}/entitlements/e-1/redeem`)
            .reply(422, {
                error: {
                    code: 'insufficient_entitlement_value',
                    message: 'The voucher does not hold that much.',
                },
            });

        await expect(
            appTester(perform, {
                authData,
                inputData: { code: 'ABCD', amount: '500' },
            }),
        ).rejects.toThrow(/does not hold that much/);
    });
});

describe('cancel_redemption', () => {
    it('gives value back to a monetary voucher', async () => {
        lookup('ABCD', monetary);
        nock(BASE)
            .post(`${API}/entitlements/e-1/cancel-redemption`, {
                amount: { amount: '3000', currency: 'PLN' },
            })
            .reply(200, { data: monetary });

        const result = await appTester(
            App.creates.cancel_redemption.operation.perform,
            { authData, inputData: { code: 'ABCD', amount: 30 } },
        );

        expect(result.id).toBe('e-1');
    });
});

describe('claim_coupon', () => {
    it('claims with both consents as the customer gave them', async () => {
        nock(BASE)
            .post(`${API}/coupon-offers/o-1/claims`, {
                email: 'fan@example.com',
                terms_accepted: true,
                marketing_email_consent: false,
                first_name: 'Kasia',
            })
            .reply(201, { data: { uuid: 'c-1', type: 'coupon' } });

        const result = await appTester(
            App.creates.claim_coupon.operation.perform,
            {
                authData,
                inputData: {
                    offer: 'o-1',
                    email: 'fan@example.com',
                    first_name: 'Kasia',
                    terms_accepted: true,
                    marketing_email_consent: false,
                },
            },
        );

        expect(result).toMatchObject({ id: 'c-1', type: 'coupon' });
    });
});

describe('searches', () => {
    it('finds a voucher by code, or nothing', async () => {
        lookup('ABCD', monetary);
        lookup('NOPE', null);
        const { perform } = App.searches.find_voucher.operation;

        expect(
            await appTester(perform, { authData, inputData: { code: 'ABCD' } }),
        ).toEqual([
            {
                ...monetary,
                price: { ...monetary.price, decimal: '100.00' },
                id: 'e-1',
            },
        ]);
        expect(
            await appTester(perform, { authData, inputData: { code: 'NOPE' } }),
        ).toEqual([]);
    });

    it('finds an order by its number, or nothing', async () => {
        nock(BASE)
            .get(`${API}/orders/ORD-RMTYHPY6`)
            .reply(200, {
                data: { uuid: 'ord-1', order_number: 'ORD-RMTYHPY6' },
            });
        nock(BASE)
            .get(`${API}/orders/ORD-MISSING`)
            .reply(404, {
                error: { code: 'not_found', message: 'Not found.' },
            });
        const { perform } = App.searches.find_order.operation;

        expect(
            await appTester(perform, {
                authData,
                inputData: { order: ' ORD-RMTYHPY6 ' },
            }),
        ).toEqual([
            { uuid: 'ord-1', order_number: 'ORD-RMTYHPY6', id: 'ord-1' },
        ]);
        expect(
            await appTester(perform, {
                authData,
                inputData: { order: 'ORD-MISSING' },
            }),
        ).toEqual([]);
    });
});

describe('find_customer', () => {
    const { perform } = App.searches.find_customer.operation;

    it('finds the customer with exactly this address, consents included', async () => {
        nock(BASE)
            .get(`${API}/customers`)
            .query({ email: 'ada@example.com', per_page: 1 })
            .reply(200, {
                data: [
                    {
                        uuid: 'cus-1',
                        email: 'ada@example.com',
                        marketing_email_consent: false,
                    },
                ],
                next_cursor: null,
            });

        expect(
            await appTester(perform, {
                authData,
                inputData: { email: ' ada@example.com ' },
            }),
        ).toEqual([
            {
                uuid: 'cus-1',
                email: 'ada@example.com',
                marketing_email_consent: false,
                id: 'cus-1',
            },
        ]);
    });

    it('finds nothing for an address Retiva has not seen', async () => {
        nock(BASE)
            .get(`${API}/customers`)
            .query({ email: 'nobody@example.com', per_page: 1 })
            .reply(200, { data: [], next_cursor: null });

        expect(
            await appTester(perform, {
                authData,
                inputData: { email: 'nobody@example.com' },
            }),
        ).toEqual([]);
    });

    it('says which permission is missing when the key cannot read customers', async () => {
        nock(BASE)
            .get(`${API}/customers`)
            .query(true)
            .reply(403, {
                error: {
                    code: 'forbidden',
                    message: 'This action is unauthorized.',
                },
            });

        await expect(
            appTester(perform, {
                authData,
                inputData: { email: 'ada@example.com' },
            }),
        ).rejects.toThrow(/lacks a permission/);
    });
});

describe('toMinorUnits', () => {
    const z = { errors: { Error } };

    it.each([
        ['30', '3000'],
        ['30.5', '3050'],
        ['30,50', '3050'],
        ['1 000', '100000'],
        ['0.07', '7'],
        [12, '1200'],
        ['99999999999999999999', '9999999999999999999900'],
    ])('reads %p as %p', (input, minor) => {
        expect(toMinorUnits(z, input)).toBe(minor);
    });

    it.each(['', 'abc', '-5', '1.234', '1e3', '0x10'])(
        'refuses %p',
        (input) => {
            expect(() => toMinorUnits(z, input)).toThrow(/is not an amount/);
        },
    );
});

'use strict';

const nock = require('nock');
const zapier = require('zapier-platform-core');

const { App, BASE, API, appTester, authData } = require('./helpers');

zapier.tools.env.inject();

beforeAll(() => nock.disableNetConnect());
afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
});

describe('authentication', () => {
    it('tests the key on /me and labels the connection with the team', async () => {
        nock(BASE, { reqheaders: { authorization: 'Bearer rk_live_test' } })
            .get(`${API}/me`)
            .reply(200, {
                user: { name: 'Ola' },
                team: { slug: 'the-cartel', name: 'The Cartel' },
                scopes: [],
            });

        const result = await appTester(App.authentication.test, { authData });

        expect(result.team.name).toBe('The Cartel');
        expect(App.authentication.connectionLabel).toBe('{{team.name}}');
    });

    it('explains a refused key', async () => {
        nock(BASE)
            .get(`${API}/me`)
            .reply(401, {
                error: { code: 'unauthenticated', message: 'Unauthenticated.' },
            });

        await expect(
            appTester(App.authentication.test, { authData }),
        ).rejects.toThrow(/refused the API key/);
    });
});

describe('API errors', () => {
    it('names the missing permission on a 403', async () => {
        nock(BASE)
            .get(`${API}/entitlements/lookup`)
            .query(true)
            .reply(403, {
                error: {
                    code: 'forbidden',
                    message: 'This action is unauthorized.',
                },
            });

        await expect(
            appTester(App.searches.find_voucher.operation.perform, {
                authData,
                inputData: { code: 'ABC' },
            }),
        ).rejects.toThrow(/lacks a permission/);
    });

    it('passes the validation details on', async () => {
        nock(BASE)
            .post(`${API}/entitlements/issue`)
            .reply(422, {
                error: {
                    code: 'validation_failed',
                    message: 'The request is invalid.',
                    details: {
                        quantity: ['The quantity may not be greater than 100.'],
                    },
                },
            });

        await expect(
            appTester(App.creates.issue_voucher.operation.perform, {
                authData,
                inputData: { store_product_uuid: 'p-1', quantity: 500 },
            }),
        ).rejects.toThrow(/may not be greater than 100/);
    });

    it('asks Zapier to come back later when rate limited', async () => {
        nock(BASE)
            .get(`${API}/entitlements/lookup`)
            .query(true)
            .reply(
                429,
                {
                    error: {
                        code: 'rate_limited',
                        message: 'Too many requests.',
                    },
                },
                { 'Retry-After': '17' },
            );

        await expect(
            appTester(App.searches.find_voucher.operation.perform, {
                authData,
                inputData: { code: 'ABC' },
            }),
        ).rejects.toMatchObject({
            name: 'ThrottledError',
            message: expect.stringContaining('"delay":17'),
        });
    });
});

describe('the app definition', () => {
    it('offers one trigger per event a merchant builds on', () => {
        const visible = Object.values(App.triggers).filter(
            (trigger) => !trigger.display.hidden,
        );

        expect(visible.map((trigger) => trigger.key).sort()).toEqual([
            'coupon_claimed',
            'loyalty_card_completed',
            'loyalty_member_enrolled',
            'loyalty_reward_issued',
            'loyalty_stamp_added',
            'order_paid',
            'redemption_cancelled',
            'ticket_checked_in',
            'voucher_fully_redeemed',
            'voucher_issued',
            'voucher_redeemed',
        ]);
    });

    it('gives every sample the id Zapier needs', () => {
        for (const item of [
            ...Object.values(App.triggers),
            ...Object.values(App.creates),
            ...Object.values(App.searches),
        ]) {
            expect(item.operation.sample.id).toBeTruthy();
        }
    });
});

'use strict';

const { toDecimal, withDecimalAmounts } = require('../lib/money');
const { App } = require('./helpers');

describe('toDecimal', () => {
    it.each([
        ['4000', 'PLN', '40.00'],
        ['5', 'PLN', '0.05'],
        ['0', 'GBP', '0.00'],
        ['123456789', 'USD', '1234567.89'],
        ['-250', 'PLN', '-2.50'],
        ['4000', 'JPY', '4000'],
        ['1500', 'KWD', '1.500'],
    ])('reads %s %s as %s', (amount, currency, expected) => {
        expect(toDecimal({ amount, currency })).toBe(expected);
    });
});

describe('withDecimalAmounts', () => {
    it('adds the main unit beside every money object, however deep', () => {
        const order = {
            uuid: 'o-1',
            total: { amount: '9000', currency: 'PLN' },
            discount: null,
            products: [
                {
                    price: { amount: '4000', currency: 'PLN' },
                    entitlements: [
                        { remaining_value: { amount: '5000', currency: 'PLN' } },
                    ],
                },
            ],
        };

        expect(withDecimalAmounts(order)).toEqual({
            uuid: 'o-1',
            total: { amount: '9000', currency: 'PLN', decimal: '90.00' },
            discount: null,
            products: [
                {
                    price: { amount: '4000', currency: 'PLN', decimal: '40.00' },
                    entitlements: [
                        {
                            remaining_value: {
                                amount: '5000',
                                currency: 'PLN',
                                decimal: '50.00',
                            },
                        },
                    ],
                },
            ],
        });
    });

    it('leaves alone what only looks like money', () => {
        const item = {
            amount: '12',
            stamps: { amount: 3, currency: 'PLN' },
            note: { amount: 'ten', currency: 'PLN' },
        };

        expect(withDecimalAmounts(item)).toEqual(item);
    });

    it('shows the main unit in every sample a Zap owner maps from', () => {
        expect(App.triggers.order_paid.operation.sample.total.decimal).toBe(
            '40.00',
        );
        expect(
            App.triggers.voucher_issued.operation.sample.initial_value.decimal,
        ).toBe('200.00');
    });
});

describe('the staff-issued trigger', () => {
    it('shows a voucher issued by hand as its example', () => {
        const { sample } = App.triggers.voucher_issued.operation;

        expect(sample.source).toBe('manual');
        expect(sample.issuance.reason).toBe('complaint');
    });
});

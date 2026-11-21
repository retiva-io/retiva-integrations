'use strict';

/**
 * How many decimal places a currency's minor unit stands for (ISO 4217),
 * where it is not two.
 */
const MINOR_UNIT_DIGITS = {
    BIF: 0,
    CLP: 0,
    DJF: 0,
    GNF: 0,
    ISK: 0,
    JPY: 0,
    KMF: 0,
    KRW: 0,
    PYG: 0,
    RWF: 0,
    UGX: 0,
    VND: 0,
    VUV: 0,
    XAF: 0,
    XOF: 0,
    XPF: 0,
    BHD: 3,
    JOD: 3,
    KWD: 3,
    OMR: 3,
    TND: 3,
};

const isMoney = (value) =>
    value !== null &&
    typeof value === 'object' &&
    typeof value.currency === 'string' &&
    typeof value.amount === 'string' &&
    /^-?\d+$/.test(value.amount);

/**
 * Minor units as the number a person reads: `4000` PLN is `40.00`, `4000`
 * JPY is `4000`. Always a plain decimal string with a point, so a
 * spreadsheet or a formatter step takes it as a number.
 */
const toDecimal = ({ amount, currency }) => {
    const digits = MINOR_UNIT_DIGITS[currency] ?? 2;
    const negative = amount.startsWith('-');
    const units = negative ? amount.slice(1) : amount;

    if (digits === 0) {
        return amount;
    }

    const padded = units.padStart(digits + 1, '0');
    const whole = padded.slice(0, -digits);
    const fraction = padded.slice(-digits);

    return `${negative ? '-' : ''}${whole}.${fraction}`;
};

/**
 * Retiva's API speaks money as `{ amount, currency }` with the amount in
 * minor units (grosze, pence). A Zap owner mapping a price into a sheet or a
 * message wants the main unit, so every money object in what a step returns
 * gains a `decimal` beside the amount: `{ amount: "4000", currency: "PLN",
 * decimal: "40.00" }`. Nothing else is touched.
 */
const withDecimalAmounts = (value) => {
    if (Array.isArray(value)) {
        return value.map(withDecimalAmounts);
    }

    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (isMoney(value)) {
        return { ...value, decimal: toDecimal(value) };
    }

    return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
            key,
            withDecimalAmounts(item),
        ]),
    );
};

module.exports = { toDecimal, withDecimalAmounts };

function withDecimals(value) {
    // Make accepts only a file that starts with the function itself, so the
    // explanation lives inside it.
    //
    // Retiva's API speaks money as `{ amount, currency }` with the amount in
    // minor units (grosze, pence). A scenario builder mapping a price into a
    // sheet or a message wants the main unit, so every money object in what a
    // module returns gains a `decimal` beside the amount: `{ amount: "4000",
    // currency: "PLN", decimal: "40.00" }`. Nothing else is touched.
    //
    // `decimal` is a plain string with a point (`4000` JPY stays `4000`), the
    // same value the Zapier integration returns.

    // ISO 4217 currencies whose minor unit is not two decimal places.
    const digitsByCurrency = {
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

    const isMoney = (item) =>
        typeof item.currency === 'string' &&
        typeof item.amount === 'string' &&
        /^-?\d+$/.test(item.amount);

    const toDecimal = (item) => {
        const digits =
            digitsByCurrency[item.currency] === undefined
                ? 2
                : digitsByCurrency[item.currency];

        if (digits === 0) {
            return item.amount;
        }

        const negative = item.amount.startsWith('-');
        const units = negative ? item.amount.slice(1) : item.amount;
        const padded = units.padStart(digits + 1, '0');

        return (
            (negative ? '-' : '') +
            padded.slice(0, -digits) +
            '.' +
            padded.slice(-digits)
        );
    };

    const walk = (item) => {
        if (Array.isArray(item)) {
            return item.map(walk);
        }

        if (item === null || typeof item !== 'object' || item instanceof Date) {
            return item;
        }

        const copy = {};

        Object.keys(item).forEach((key) => {
            copy[key] = walk(item[key]);
        });

        if (isMoney(item)) {
            copy.decimal = toDecimal(item);
        }

        return copy;
    };

    return walk(value);
}

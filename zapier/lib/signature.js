'use strict';

const crypto = require('crypto');

/**
 * Read a header from a hook's raw request whatever shape the platform hands
 * it over in: case differs, and Zapier prefixes incoming headers with `Http-`.
 */
const header = (headers, name) => {
    const wanted = name.toLowerCase();

    for (const [key, value] of Object.entries(headers || {})) {
        const normalised = key.toLowerCase().replace(/_/g, '-');

        if (normalised === wanted || normalised === `http-${wanted}`) {
            return Array.isArray(value) ? value[0] : value;
        }
    }

    return undefined;
};

/**
 * Whether a delivery was signed with the subscription's secret: Retiva sends
 * an HMAC-SHA256 of the raw body as `X-Retiva-Signature`.
 */
const isAuthentic = (rawBody, signature, secret) => {
    if (!rawBody || !signature || !secret) {
        return false;
    }

    const expected = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');

    const given = Buffer.from(String(signature));
    const wanted = Buffer.from(expected);

    return (
        given.length === wanted.length && crypto.timingSafeEqual(given, wanted)
    );
};

module.exports = { header, isAuthentic };

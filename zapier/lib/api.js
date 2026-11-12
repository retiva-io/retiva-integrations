'use strict';

/**
 * The API the integration talks to. Production unless the Zapier environment
 * names another host (`zapier env:set 1.0.0 RETIVA_BASE_URL=…`), which is how
 * a test version is pointed at staging: API keys are live-only, so staging is
 * the sandbox.
 */
const DEFAULT_BASE_URL = 'https://app.retiva.io/api/v1';

const baseUrl = () =>
    (process.env.RETIVA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');

const url = (path) => `${baseUrl()}${path}`;

/**
 * Every request carries the API key and asks for JSON.
 */
const addAuthorisation = (request, z, bundle) => {
    request.headers = request.headers || {};
    request.headers.Accept = 'application/json';

    if (bundle.authData && bundle.authData.api_key) {
        request.headers.Authorization = `Bearer ${bundle.authData.api_key}`;
    }

    return request;
};

/**
 * Turn the API's error envelope (`{ error: { code, message, details } }`)
 * into the message a Zap owner reads in the task history. A request that set
 * `skipThrowForStatus` handles its own statuses.
 */
const raiseApiErrors = (response, z) => {
    if (response.status < 400 || response.skipThrowForStatus) {
        return response;
    }

    const error = (response.json && response.json.error) || {};
    const message = error.message || `Retiva answered ${response.status}.`;
    const code = error.code || `http_${response.status}`;

    if (response.status === 401) {
        throw new z.errors.Error(
            'Retiva refused the API key. It may have been revoked, or the account is switched off.',
            'AuthenticationError',
            401,
        );
    }

    if (response.status === 403) {
        throw new z.errors.Error(
            'The API key lacks a permission this step needs. Create a key with the scope in Retiva under Settings → API keys.',
            code,
            403,
        );
    }

    if (response.status === 429) {
        throw new z.errors.ThrottledError(
            'Retiva is rate limiting this key.',
            Number(response.headers.get('retry-after')) || 60,
        );
    }

    const details = error.details
        ? ` ${Object.values(error.details).flat().join(' ')}`
        : '';

    throw new z.errors.Error(`${message}${details}`, code, response.status);
};

/**
 * A text in the language the merchant wrote it in: Retiva returns its own
 * copy (product and offer names) as a `{ pl, en }` map.
 */
const localised = (text) => {
    if (text === null || text === undefined) {
        return '';
    }

    if (typeof text === 'string') {
        return text;
    }

    return text.en || text.pl || Object.values(text)[0] || '';
};

module.exports = { url, baseUrl, addAuthorisation, raiseApiErrors, localised };

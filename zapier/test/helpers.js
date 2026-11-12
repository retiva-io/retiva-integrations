'use strict';

const crypto = require('crypto');
const zapier = require('zapier-platform-core');

const App = require('../index');

const BASE = 'https://app.retiva.io';
const API = '/api/v1';

const appTester = zapier.createAppTester(App);

const authData = { api_key: 'rk_live_test' };

const sign = (body, secret) =>
    crypto.createHmac('sha256', secret).update(body).digest('hex');

/**
 * The bundle Zapier hands a hook trigger when Retiva delivers an event.
 */
const deliveryBundle = (delivery, { secret = 'whsec', signature } = {}) => {
    const content = JSON.stringify(delivery);

    return {
        authData,
        subscribeData: { uuid: 'sub-uuid', secret },
        cleanedRequest: delivery,
        rawRequest: {
            content,
            headers: {
                'Http-X-Retiva-Signature': signature ?? sign(content, secret),
                'Http-X-Retiva-Event': delivery.event,
            },
        },
    };
};

module.exports = { App, BASE, API, appTester, authData, sign, deliveryBundle };

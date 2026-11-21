'use strict';

const { url } = require('./api');
const { header, isAuthentic } = require('./signature');
const { withDecimalAmounts } = require('./money');

/**
 * A Retiva object as a Zap step hands it on: Zapier wants an `id` on every
 * item (Retiva's objects carry a `uuid`), and a Zap owner wants amounts in
 * the main unit beside the API's minor units.
 */
const withId = (item) => ({ ...withDecimalAmounts(item), id: item.uuid });

/**
 * A trigger backed by one Retiva webhook event (REST hooks): Zapier
 * subscribes when the Zap is switched on, unsubscribes when it is switched
 * off, and reads recent items from the sample endpoint while the Zap is set
 * up.
 */
const hookTrigger = ({ key, noun, label, description, event, sample }) => {
    const subscribe = async (z, bundle) => {
        const response = await z.request({
            url: url('/hooks'),
            method: 'POST',
            body: { event, target_url: bundle.targetUrl },
        });

        // Kept by Zapier as `bundle.subscribeData`: the uuid to unsubscribe
        // with and the secret every delivery is signed with.
        return response.json.data;
    };

    const unsubscribe = async (z, bundle) => {
        const response = await z.request({
            url: url(`/hooks/${bundle.subscribeData.uuid}`),
            method: 'DELETE',
            skipThrowForStatus: true,
        });

        // Already gone (removed in Retiva, or the key's team changed) is
        // the state the Zap owner asked for.
        if (response.status >= 400 && response.status !== 404) {
            response.throwForStatus();
        }

        return {};
    };

    const perform = async (z, bundle) => {
        const raw = bundle.rawRequest || {};
        const secret = (bundle.subscribeData || {}).secret;

        if (
            !isAuthentic(
                raw.content,
                header(raw.headers, 'X-Retiva-Signature'),
                secret,
            )
        ) {
            throw new z.errors.HaltedError(
                'The delivery was not signed by Retiva and was ignored.',
            );
        }

        const delivery = bundle.cleanedRequest || {};

        // One subscription hears one event; anything else is not ours.
        if (delivery.event !== event || !delivery.data) {
            return [];
        }

        return [withId(delivery.data)];
    };

    const performList = async (z) => {
        const response = await z.request({
            url: url(`/hooks/${event}/sample`),
        });

        return response.json.data.map(withId);
    };

    return {
        key,
        noun,
        display: { label, description },
        operation: {
            type: 'hook',
            performSubscribe: subscribe,
            performUnsubscribe: unsubscribe,
            perform,
            performList,
            sample: withId(sample),
        },
    };
};

module.exports = { hookTrigger, withId };

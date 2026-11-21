'use strict';

const { url } = require('./lib/api');

/**
 * `GET /me` answers for any valid key, whatever its scopes, with the team the
 * key belongs to: the connection test and the connection's label in one.
 */
const test = async (z) => {
    const response = await z.request({ url: url('/me') });

    return response.json;
};

module.exports = {
    type: 'custom',
    fields: [
        {
            key: 'api_key',
            label: 'API key',
            type: 'password',
            required: true,
            helpText:
                '[Create a key in Retiva](https://app.retiva.io/admin/settings/api-keys?for=zapier) (Settings → API keys) and paste it here. It starts with `rk_live_` and is shown only once. Tick the permissions your Zaps need; triggers also need **Manage webhooks**.',
        },
    ],
    test,
    connectionLabel: '{{team.name}}',
};

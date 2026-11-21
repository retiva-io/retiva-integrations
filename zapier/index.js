'use strict';

const { version: platformVersion } = require('zapier-platform-core');

const { version } = require('./package.json');
const authentication = require('./authentication');
const { addAuthorisation, raiseApiErrors } = require('./lib/api');
const triggers = require('./triggers');
const creates = require('./creates');
const searches = require('./searches');

module.exports = {
    version,
    platformVersion,
    authentication,
    // Empty optional fields reach the code as they are; every step already
    // treats an empty value as "not given".
    flags: { cleanInputData: false },
    beforeRequest: [addAuthorisation],
    afterResponse: [raiseApiErrors],
    triggers,
    creates,
    searches,
};

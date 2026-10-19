'use strict';

const { loadKey } = require('../security/secret-box');

// Fails fast so a production container never starts with weak or missing secrets.
function assertProductionConfig(environment = process.env) {
  if (environment.V2_DEMO_MODE === 'true') {
    if (environment.NODE_ENV === 'production') throw new Error('V2_DEMO_MODE must not be enabled when NODE_ENV=production.');
    return;
  }
  if ((environment.V2_JWT_SECRET ?? '').length < 32) throw new Error('V2_JWT_SECRET must be at least 32 characters.');
  loadKey(environment);
}

module.exports = { assertProductionConfig };

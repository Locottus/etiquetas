'use strict';

const { createProviderRegistry } = require('@esl-v2/provider-sdk');
const { createZkongAdapter } = require('./zkong/zkong-adapter');

// Real adapters only. Kept apart from the demo registry, which installs simulators under the same keys.
function createProductionProviderRegistry({ secretStore, fetcher } = {}) {
  if (!secretStore) throw new TypeError('createProductionProviderRegistry requires a secretStore.');
  const registry = createProviderRegistry();
  registry.register(createZkongAdapter({
    fetcher,
    loadCredentials: (connection) => secretStore.load({ connectionId: connection.id, companyId: connection.companyId }),
  }));
  return registry;
}

module.exports = { createProductionProviderRegistry };

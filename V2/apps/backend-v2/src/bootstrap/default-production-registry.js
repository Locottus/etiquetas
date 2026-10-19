'use strict';

const { createSecretStore } = require('../adapters/connection-secrets');
const { createProductionProviderRegistry } = require('../adapters/production-registry');
const { getPrisma } = require('../db/prisma');

// Wires real adapters over the ORM-backed secret store. Returns null for demo mode or without a database.
function createDefaultProductionRegistry({ database, demoMode, environment = process.env }) {
  if (demoMode || !database || !environment.V2_SECRET_ENCRYPTION_KEY) return null;
  return createProductionProviderRegistry({ secretStore: createSecretStore({ prisma: getPrisma(), environment }) });
}

module.exports = { createDefaultProductionRegistry };

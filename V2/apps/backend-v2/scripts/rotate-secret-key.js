'use strict';

const { createSecretStore } = require('../src/adapters/connection-secrets');
const { getPrisma } = require('../src/db/prisma');
const { pool } = require('../src/db/pool');
const { createEmailService } = require('../src/email/email.service');
const { createAsyncImportService } = require('../src/production/async-import.service');
const { createAiAdminService } = require('../src/ai/ai-admin.service');

// Usage: set V2_SECRET_ENCRYPTION_KEY to the NEW key and V2_SECRET_ENCRYPTION_KEY_PREVIOUS to the old one.
async function main() {
  if (!process.env.V2_SECRET_ENCRYPTION_KEY_PREVIOUS) {
    throw new Error('Set V2_SECRET_ENCRYPTION_KEY_PREVIOUS to the key being retired.');
  }
  const result = await createSecretStore({ prisma: getPrisma() }).reencryptAll();
  console.log(`Secrets re-encrypted: ${result.rotated}, already current: ${result.current}.`);
  const emails = await createEmailService({ database: pool }).rotatePayloads();
  console.log(`Email payloads re-encrypted: ${emails.rotated}.`);
  const imports = await createAsyncImportService({ database: pool }).rotatePayloads();
  console.log(`Import files re-encrypted: ${imports.rotated}.`);
  const aiService = createAiAdminService({ database: pool });
  const ai = await aiService.rotateSecrets();
  console.log(`AI provider secrets re-encrypted: ${ai.rotated}.`);
  const messages = await aiService.rotateMessages();
  console.log(`AI messages re-encrypted: ${messages.rotated}.`);
  console.log('Now remove V2_SECRET_ENCRYPTION_KEY_PREVIOUS from the environment.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => pool?.end());

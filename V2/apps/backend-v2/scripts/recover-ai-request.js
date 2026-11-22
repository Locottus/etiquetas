'use strict';

const { randomUUID } = require('node:crypto');
const { pool } = require('../src/db/pool');
const { createAiQuotaService } = require('../src/ai/ai-quota.service');

async function main() {
  const [requestId, actorId, reason, confirmation, ...extra] = process.argv.slice(2);
  if (!pool) throw new Error('Database configuration is required.');
  if (confirmation !== '--confirm-all-ai-writers-stopped' || extra.length) {
    throw new Error('Usage: recover-ai-request.js <request-uuid> <active-admin-uuid> "<evidence>" --confirm-all-ai-writers-stopped');
  }
  const result = await createAiQuotaService({ database: pool }).recoverReserved({
    requestId, actorId, reason, quiescentConfirmed: true, correlationId: randomUUID(),
  });
  console.log('Request marked unknown; reservation retained for evidence-based reconciliation:', result.requestId);
}

main().catch((error) => {
  console.error('AI recovery failed:', error.code ?? error.name, error.message);
  process.exitCode = 1;
}).finally(async () => { if (pool) await pool.end(); });

'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { DomainError } = require('./errors');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function createPricingIdempotency({ database }) {
  async function execute({ companyId, request, operation, payload = request.body ?? {}, action }) {
    const key = request.get('idempotency-key');
    if (!key) return action();
    if (!/^[A-Za-z0-9._:-]{8,120}$/.test(key)) {
      throw new DomainError(400, 'INVALID_IDEMPOTENCY_KEY', 'Invalid idempotency key', 'Idempotency-Key must contain 8 to 120 safe characters.');
    }
    const requestHash = createHash('sha256').update(JSON.stringify(canonical(payload))).digest('hex');
    const token = randomUUID();
    await database.query(`
      DELETE FROM pricing_request_receipts
      WHERE company_id = $1::uuid AND status = 'processing'
        AND updated_at < NOW() - INTERVAL '24 hours'
    `, [companyId]);
    const inserted = await database.query(`
      INSERT INTO pricing_request_receipts (
        company_id, idempotency_key, operation, request_hash, request_token
      ) VALUES ($1::uuid, $2, $3, $4, $5::uuid)
      ON CONFLICT (company_id, idempotency_key) DO NOTHING
      RETURNING request_token::text AS token
    `, [companyId, key, operation, requestHash, token]);
    if (!inserted.rows[0]) {
      const existing = (await database.query(`
        SELECT operation, request_hash AS "requestHash", status,
               response_status AS "responseStatus", response_body AS "responseBody"
        FROM pricing_request_receipts
        WHERE company_id = $1::uuid AND idempotency_key = $2
      `, [companyId, key])).rows[0];
      if (!existing || existing.operation !== operation || existing.requestHash !== requestHash) {
        throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency conflict', 'The key was already used for different input.');
      }
      if (existing.status === 'completed') {
        return { status: existing.responseStatus, body: existing.responseBody, replayed: true };
      }
      throw new DomainError(409, 'IDEMPOTENT_REQUEST_IN_PROGRESS', 'Request is still processing', 'Wait for the original request to finish.');
    }
    try {
      const result = await action();
      await database.query(`
        UPDATE pricing_request_receipts
        SET status = 'completed', response_status = $3::smallint,
            response_body = $4::jsonb, updated_at = NOW()
        WHERE company_id = $1::uuid AND idempotency_key = $2 AND request_token = $5::uuid
      `, [companyId, key, result.status, JSON.stringify(result.body), token]);
      return result;
    } catch (error) {
      await database.query(`
        DELETE FROM pricing_request_receipts
        WHERE company_id = $1::uuid AND idempotency_key = $2
          AND request_token = $3::uuid AND status = 'processing'
      `, [companyId, key, token]);
      throw error;
    }
  }

  return { execute };
}

module.exports = { createPricingIdempotency };

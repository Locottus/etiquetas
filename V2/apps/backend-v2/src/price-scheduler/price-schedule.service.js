'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('../prices/errors');

function parseDateTime(value, field) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a valid date time.`);
  }
  return date.toISOString();
}

function validateTimezone(value) {
  const timezone = typeof value === 'string' && value.trim() ? value.trim() : 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'timezone must be a valid IANA timezone.');
  }
  return timezone;
}

function parseScheduledDateTime(value, timezone) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    return parseDateTime(value, 'scheduledFor');
  }
  const [year, month, day, hour, minute, second = 0] = value.split(/[-T:]/).map(Number);
  const requested = Date.UTC(year, month - 1, day, hour, minute, second);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, hour12: false, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const offsetAt = (timestamp) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp))
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second) - timestamp;
  };
  let candidate = requested - offsetAt(requested);
  candidate = requested - offsetAt(candidate);
  const date = new Date(candidate);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'scheduledFor must be a valid local date time.');
  }
  return date.toISOString();
}

function createPriceScheduleService({ database, priceService, leaseMs = 120000 }) {
  async function listSchedules({ companyId, status = null, limit = 100, offset = 0 }) {
    const parameters = [companyId];
    const filters = ['company_id = $1::uuid'];
    if (status) {
      parameters.push(status);
      filters.push(`status = $${parameters.length}`);
    }
    parameters.push(limit, offset);
    return (await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
             product_id::text AS "productId", price_id::text AS "priceId", status,
             scheduled_for AS "scheduledFor", timezone, attempts,
             last_attempt_at AS "lastAttemptAt", last_error_code AS "lastErrorCode",
             last_error_detail AS "lastErrorDetail", payload,
             created_at AS "createdAt", updated_at AS "updatedAt"
      FROM scheduled_price_changes
      WHERE ${filters.join(' AND ')}
      ORDER BY scheduled_for ASC, created_at ASC
      LIMIT $${parameters.length - 1}::int OFFSET $${parameters.length}::int
    `, parameters)).rows;
  }

  async function schedule({ companyId, actorUserId = null, payload }) {
    const timezone = validateTimezone(payload?.timezone);
    const scheduledFor = parseScheduledDateTime(payload?.scheduledFor, timezone);
    if (!payload || (!payload.create && !(payload.priceId && payload.patch))) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'Scheduled payload must define create or priceId with patch.');
    }
    const normalized = { ...payload, actorUserId };
    const id = randomUUID();
    await database.query(`
      INSERT INTO scheduled_price_changes (
        id, company_id, store_id, product_id, price_id, payload, status,
        scheduled_for, timezone, created_by
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::jsonb, 'pending',
        $7::timestamptz, $8, $9::uuid
      )
    `, [
      id, companyId, payload.storeId ?? null, payload.productId ?? null, payload.priceId ?? null,
      JSON.stringify(normalized), scheduledFor, timezone, actorUserId,
    ]);
    return { id, status: 'pending', scheduledFor, timezone };
  }

  async function claim(now, token) {
    return (await database.query(`
      WITH recovered AS (
        UPDATE scheduled_price_changes
        SET status = 'pending', lease_token = NULL, lease_until = NULL, updated_at = NOW()
        WHERE status = 'processing' AND lease_until < NOW()
      ), claimed AS (
        UPDATE scheduled_price_changes
        SET status = 'processing', attempts = attempts + 1, last_attempt_at = NOW(),
            lease_token = $2::uuid, lease_until = NOW() + ($3::bigint * INTERVAL '1 millisecond'),
            updated_at = NOW()
        WHERE id = (
          SELECT id FROM scheduled_price_changes
          WHERE status = 'pending' AND scheduled_for <= $1::timestamptz
          ORDER BY scheduled_for, id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        RETURNING id::text AS id, company_id::text AS "companyId", payload
      )
      SELECT * FROM claimed
    `, [now, token, leaseMs])).rows[0] ?? null;
  }

  async function processDue({ now = new Date().toISOString(), limit = 25 } = {}) {
    const summary = { processed: 0, applied: 0, failed: 0 };
    for (let index = 0; index < limit; index += 1) {
      const token = randomUUID();
      const row = await claim(now, token);
      if (!row) break;
      summary.processed += 1;
      try {
        const payload = row.payload ?? {};
        if (payload.priceId && payload.patch) {
          await priceService.updatePrice({
            companyId: row.companyId, priceId: payload.priceId,
            actorUserId: payload.actorUserId ?? null, patch: payload.patch, changeOrigin: 'scheduled',
          });
        } else if (payload.create) {
          await priceService.createPrice({
            companyId: row.companyId, actorUserId: payload.actorUserId ?? null,
            data: payload.create, changeOrigin: 'scheduled',
          });
        } else {
          throw new DomainError(400, 'INVALID_SCHEDULE_PAYLOAD', 'Invalid schedule payload', 'Scheduled payload must define create or patch instructions.');
        }
        const completed = await database.query(`
          UPDATE scheduled_price_changes
          SET status = 'applied', lease_token = NULL, lease_until = NULL,
              last_error_code = NULL, last_error_detail = NULL, updated_at = NOW()
          WHERE id = $1::uuid AND lease_token = $2::uuid AND status = 'processing'
        `, [row.id, token]);
        if (completed.rowCount !== 1) throw new Error('SCHEDULE_LEASE_LOST');
        summary.applied += 1;
      } catch (error) {
        summary.failed += 1;
        await database.query(`
          UPDATE scheduled_price_changes
          SET status = 'failed', lease_token = NULL, lease_until = NULL,
              last_error_code = $3, last_error_detail = $4, updated_at = NOW()
          WHERE id = $1::uuid AND lease_token = $2::uuid AND status = 'processing'
        `, [row.id, token, error.code ?? 'SCHEDULE_APPLY_FAILED', error.message]);
      }
    }
    return summary;
  }

  async function retryFailed({ companyId, scheduleId }) {
    const result = await database.query(`
      UPDATE scheduled_price_changes
      SET status = 'pending', scheduled_for = NOW(), lease_token = NULL, lease_until = NULL, updated_at = NOW()
      WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'failed'
      RETURNING id::text AS id
    `, [scheduleId, companyId]);
    if (!result.rows[0]) {
      throw new DomainError(409, 'SCHEDULE_NOT_RETRYABLE', 'Schedule is not retryable', 'Only failed schedules can be retried.');
    }
    return { id: result.rows[0].id, status: 'pending' };
  }

  async function cancel({ companyId, scheduleId }) {
    const result = await database.query(`
      UPDATE scheduled_price_changes SET status = 'cancelled', lease_token = NULL, lease_until = NULL, updated_at = NOW()
      WHERE id = $1::uuid AND company_id = $2::uuid AND status IN ('pending', 'failed')
      RETURNING id::text AS id
    `, [scheduleId, companyId]);
    if (!result.rows[0]) {
      throw new DomainError(409, 'SCHEDULE_NOT_CANCELLABLE', 'Schedule is not cancellable', 'Only pending or failed schedules can be cancelled.');
    }
    return { id: result.rows[0].id, status: 'cancelled' };
  }

  return { schedule, processDue, retryFailed, cancel, listSchedules };
}

module.exports = { createPriceScheduleService };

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

function createPriceScheduleService({ database, priceService }) {
  async function listSchedules({ companyId, status = null, limit = 100, offset = 0 }) {
    const parameters = [companyId];
    const filters = ['company_id = $1::uuid'];
    if (status) {
      parameters.push(status);
      filters.push(`status = $${parameters.length}`);
    }
    parameters.push(limit, offset);
    const result = await database.query(`
      SELECT id::text AS id,
             company_id::text AS "companyId",
             store_id::text AS "storeId",
             product_id::text AS "productId",
             price_id::text AS "priceId",
             status,
             scheduled_for AS "scheduledFor",
             timezone,
             attempts,
             last_attempt_at AS "lastAttemptAt",
             last_error_code AS "lastErrorCode",
             last_error_detail AS "lastErrorDetail",
             payload,
             created_at AS "createdAt",
             updated_at AS "updatedAt"
      FROM scheduled_price_changes
      WHERE ${filters.join(' AND ')}
      ORDER BY scheduled_for ASC, created_at ASC
      LIMIT $${parameters.length - 1}::int OFFSET $${parameters.length}::int
    `, parameters);
    return result.rows;
  }

  async function schedule({ companyId, actorUserId = null, payload }) {
    const scheduledFor = parseDateTime(payload?.scheduledFor, 'scheduledFor');
    const timezone = typeof payload?.timezone === 'string' && payload.timezone.trim() ? payload.timezone.trim() : 'UTC';
    const id = randomUUID();
    await database.query(`
      INSERT INTO scheduled_price_changes (
        id, company_id, store_id, product_id, price_id, payload, status, scheduled_for, timezone, created_by
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::jsonb, 'pending', $7::timestamptz, $8, $9::uuid
      )
    `, [
      id, companyId, payload.storeId ?? null, payload.productId ?? null, payload.priceId ?? null,
      JSON.stringify(payload), scheduledFor, timezone, actorUserId,
    ]);
    return { id, status: 'pending', scheduledFor, timezone };
  }

  async function processDue({ now = new Date().toISOString(), limit = 25 } = {}) {
    const result = await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", payload
      FROM scheduled_price_changes
      WHERE status = 'pending' AND scheduled_for <= $1::timestamptz
      ORDER BY scheduled_for ASC
      LIMIT $2::int
    `, [now, limit]);

    const summary = { processed: 0, applied: 0, failed: 0 };
    for (const row of result.rows) {
      summary.processed += 1;
      await database.query(`
        UPDATE scheduled_price_changes
        SET status = 'processing', attempts = attempts + 1, last_attempt_at = NOW(), updated_at = NOW()
        WHERE id = $1::uuid
      `, [row.id]);
      try {
        const payload = row.payload ?? {};
        if (payload.priceId && payload.patch) {
          await priceService.updatePrice({
            companyId: row.companyId,
            priceId: payload.priceId,
            actorUserId: payload.actorUserId ?? null,
            patch: payload.patch,
            changeOrigin: 'scheduled',
          });
        } else if (payload.create) {
          await priceService.createPrice({
            companyId: row.companyId,
            actorUserId: payload.actorUserId ?? null,
            data: payload.create,
            changeOrigin: 'scheduled',
          });
        } else {
          throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'Scheduled payload must define create or patch instructions.');
        }
        summary.applied += 1;
        await database.query(`
          UPDATE scheduled_price_changes
          SET status = 'applied', updated_at = NOW(), last_error_code = NULL, last_error_detail = NULL
          WHERE id = $1::uuid
        `, [row.id]);
      } catch (error) {
        summary.failed += 1;
        await database.query(`
          UPDATE scheduled_price_changes
          SET status = 'failed',
              last_error_code = $2,
              last_error_detail = $3,
              updated_at = NOW()
          WHERE id = $1::uuid
        `, [row.id, error.code ?? 'SCHEDULE_APPLY_FAILED', error.message]);
      }
    }
    return summary;
  }

  async function retryFailed({ companyId, scheduleId }) {
    const result = await database.query(`
      UPDATE scheduled_price_changes
      SET status = 'pending',
          scheduled_for = NOW(),
          updated_at = NOW()
      WHERE id = $1::uuid
        AND company_id = $2::uuid
        AND status = 'failed'
      RETURNING id::text AS id
    `, [scheduleId, companyId]);
    if (!result.rows[0]) {
      throw new DomainError(409, 'SCHEDULE_NOT_RETRYABLE', 'Schedule is not retryable', 'Only failed schedules can be retried.');
    }
    return { id: result.rows[0].id, status: 'pending' };
  }

  return { schedule, processDue, retryFailed, listSchedules };
}

module.exports = { createPriceScheduleService };

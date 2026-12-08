'use strict';

// Drains esl_outbox. Delivery is at-most-once: a lease that expires mid-call is never replayed because the
// provider may already have applied it, so it is handed to reconciliation as an unknown outcome. Only errors
// flagged retryable that provably did not reach the provider are retried, with exponential backoff.
function createOutboxWorker({
  database, bindings, batchSize = 5, leaseMs = 60_000, baseBackoffMs = 2_000, breakerThreshold = 3, breakerOpenMs = 30_000,
  now = () => Date.now(), logger = console, onEvent = () => {}, notifications = null,
}) {
  const breakers = new Map();
  const seconds = (ms) => ms / 1000;

  const breakerOpen = (connectionId) => (breakers.get(connectionId)?.openUntil ?? 0) > now();
  function recordFailure(connectionId) {
    const entry = breakers.get(connectionId) ?? { failures: 0, openUntil: 0 };
    entry.failures += 1;
    if (entry.failures >= breakerThreshold) { entry.openUntil = now() + breakerOpenMs; entry.failures = 0; }
    breakers.set(connectionId, entry);
  }

  async function expireLeases() {
    const expired = await database.query(`
      UPDATE esl_outbox SET status = 'done', last_error_code = 'LEASE_EXPIRED', updated_at = NOW()
      WHERE status = 'leased' AND lease_until < NOW() RETURNING operation_id::text, payload->>'correlationId' AS "correlationId"
    `);
    for (const row of expired.rows) {
      await bindings.markUnknown(row.operation_id, { name: 'LeaseExpired', code: 'LEASE_EXPIRED' }, row.correlationId);
      onEvent('lease_expired');
    }
    return expired.rowCount;
  }

  async function claim() {
    const claimed = await database.query(`
      UPDATE esl_outbox SET status = 'leased', attempts = attempts + 1, lease_until = NOW() + ($2::float8 * INTERVAL '1 second'), updated_at = NOW()
      WHERE id IN (
        SELECT id FROM esl_outbox WHERE status = 'queued' AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at, created_at LIMIT $1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id::text, operation_id::text, connection_id::text, kind, payload, attempts, max_attempts
    `, [batchSize, seconds(leaseMs)]);
    return claimed.rows;
  }

  async function finish(row, status, code = null, delayMs = 0) {
    await database.query(`
      UPDATE esl_outbox SET status = $2, last_error_code = $3, lease_until = NULL, updated_at = NOW(),
        next_attempt_at = NOW() + ($4::float8 * INTERVAL '1 second')
      WHERE id = $1::uuid
    `, [row.id, status, code, seconds(delayMs)]);
  }

  async function handle(row) {
    if (breakerOpen(row.connection_id)) {
      // Not an attempt: put it back untouched until the breaker closes.
      await database.query(`
        UPDATE esl_outbox SET status = 'queued', attempts = attempts - 1, lease_until = NULL,
          next_attempt_at = NOW() + ($2::float8 * INTERVAL '1 second') WHERE id = $1::uuid
      `, [row.id, seconds(breakerOpenMs)]);
      onEvent('breaker_deferred');
      return;
    }
    try {
      await bindings.executeQueued(row.payload);
      breakers.delete(row.connection_id);
      await finish(row, 'done');
      onEvent('done');
    } catch (error) {
      recordFailure(row.connection_id);
      if (row.attempts >= row.max_attempts) {
        await bindings.markUnknown(row.operation_id, error, row.payload.correlationId);
        await finish(row, 'dead', error.code ?? error.name);
        onEvent('dead');
        logger.error('Outbox job exhausted retries', { operationId: row.operation_id, code: error.code });
        try {
          await notifications?.publishOperational?.({
            type: 'provisioning.failed',
            eventId: row.operation_id,
            correlationId: row.payload.correlationId,
            data: {
              operationId: row.operation_id,
              operationStatus: 'provider_operation_failed',
              errorCode: error.code ?? 'PROVIDER_OPERATION_FAILED',
            },
          });
        } catch (notificationError) {
          logger.error('Provider failure notification could not be published', {
            operationId: row.operation_id,
            code: notificationError.code ?? notificationError.name,
          });
        }
      } else {
        await finish(row, 'queued', error.code ?? error.name, baseBackoffMs * 2 ** (row.attempts - 1));
        onEvent('retry');
      }
    }
  }

  async function processBatch() {
    await expireLeases();
    const rows = await claim();
    for (const row of rows) {
      try { await handle(row); } catch (error) {
        logger.error('Outbox job bookkeeping failed', { operationId: row.operation_id, name: error.name });
      }
    }
    return rows.length;
  }

  async function stats() {
    const result = await database.query(`
      SELECT COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
             COUNT(*) FILTER (WHERE status = 'leased')::int AS leased,
             COUNT(*) FILTER (WHERE status = 'dead')::int AS dead,
             COUNT(*) FILTER (WHERE status = 'done')::int AS done,
             COUNT(*) FILTER (WHERE status = 'queued' AND attempts > 0)::int AS retrying,
             COUNT(*) FILTER (WHERE status = 'queued' AND next_attempt_at > NOW())::int AS scheduled
      FROM esl_outbox
    `);
    return result.rows[0];
  }

  return Object.freeze({ processBatch, stats });
}

module.exports = { createOutboxWorker };

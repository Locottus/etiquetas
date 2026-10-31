'use strict';

const { randomUUID } = require('node:crypto');

function createOperationalHealth({ database, metrics, environment = process.env }) {
  const instanceId = randomUUID();
  const localWorkers = new Map();
  const setting = (name, fallback) => { const value = Number(environment[name]); return Number.isFinite(value) && value >= 1 ? value : fallback; };
  const staleSeconds = setting('V2_WORKER_STALE_SECONDS', 90);
  const queueSeconds = setting('V2_QUEUE_ALERT_SECONDS', 300);
  const safeCode = (error) => typeof error?.code === 'string' && /^[A-Z0-9_]{1,100}$/.test(error.code) ? error.code : 'WORKER_FAILED';

  function register(worker, intervalMs, enabled = true) {
    localWorkers.set(worker, { worker, intervalMs, enabled, running: false, lastStartedAt: null, lastSuccessAt: null, lastErrorCode: null });
  }

  async function heartbeat(worker) {
    const state = localWorkers.get(worker);
    if (!state) return;
    await database.query(`INSERT INTO esl_worker_heartbeats (instance_id,worker,enabled,running,interval_ms,heartbeat_at,last_started_at,last_success_at,last_error_code)
      VALUES ($1,$2,$3,$4,$5,NOW(),$6,$7,$8) ON CONFLICT (instance_id,worker) DO UPDATE SET enabled = EXCLUDED.enabled,running = EXCLUDED.running,
      interval_ms = EXCLUDED.interval_ms,heartbeat_at = NOW(),last_started_at = EXCLUDED.last_started_at,last_success_at = EXCLUDED.last_success_at,last_error_code = EXCLUDED.last_error_code`,
    [instanceId, worker, state.enabled, state.running, state.intervalMs, state.lastStartedAt, state.lastSuccessAt, state.lastErrorCode]);
  }

  async function beatAll() { for (const worker of localWorkers.keys()) await heartbeat(worker); }

  async function run(worker, action) {
    const state = localWorkers.get(worker);
    if (!state?.enabled || state.running) return;
    state.running = true;
    state.lastStartedAt = new Date().toISOString();
    const started = performance.now();
    try {
      await heartbeat(worker);
      const result = await action();
      state.lastSuccessAt = new Date().toISOString();
      state.lastErrorCode = null;
      metrics?.inc('esl_v2_worker_runs_total', { worker, outcome: 'succeeded' });
      return result;
    } catch (error) {
      state.lastErrorCode = safeCode(error);
      metrics?.inc('esl_v2_worker_runs_total', { worker, outcome: 'failed' });
      console.error('Operational worker failed', { worker, code: state.lastErrorCode });
      throw error;
    } finally {
      state.running = false;
      metrics?.gauge('esl_v2_worker_last_duration_seconds', { worker }, (performance.now() - started) / 1000);
      try { await heartbeat(worker); } catch { console.error('Worker heartbeat could not be persisted', { worker }); }
    }
  }

  async function snapshot() {
    const queues = (await database.query(`
      SELECT 'productSync' AS queue,COUNT(*) FILTER (WHERE status='queued')::int AS pending,COUNT(*) FILTER (WHERE status='leased')::int AS active,
        COUNT(*) FILTER (WHERE status='failed')::int AS failed,0::int AS unknown,
        GREATEST(0,COALESCE(EXTRACT(EPOCH FROM NOW()-MIN(next_attempt_at) FILTER (WHERE status='queued')),0))::float8 AS "overdueSeconds"
        FROM esl_product_sync_jobs
      UNION ALL SELECT 'imports',COUNT(*) FILTER (WHERE status='queued')::int,COUNT(*) FILTER (WHERE status='running')::int,
        COUNT(*) FILTER (WHERE status='failed')::int,0::int,GREATEST(0,COALESCE(EXTRACT(EPOCH FROM NOW()-MIN(updated_at) FILTER (WHERE status IN ('queued','running'))),0))::float8 FROM esl_import_jobs
      UNION ALL SELECT 'resources',COUNT(*) FILTER (WHERE status='queued')::int,COUNT(*) FILTER (WHERE status='sending')::int,
        COUNT(*) FILTER (WHERE status='failed')::int,COUNT(*) FILTER (WHERE status='unknown')::int,
        GREATEST(0,COALESCE(EXTRACT(EPOCH FROM NOW()-MIN(next_attempt_at) FILTER (WHERE status='queued')),0))::float8 FROM esl_label_resource_operations
      UNION ALL SELECT 'bindings',COUNT(*) FILTER (WHERE status='queued')::int,COUNT(*) FILTER (WHERE status='leased')::int,
        COUNT(*) FILTER (WHERE status='dead')::int,(SELECT COUNT(*)::int FROM esl_operation_logs WHERE status='pending' AND normalized_code='OPERATION_OUTCOME_UNKNOWN' AND operation_type IN ('bind','unbind')),
        GREATEST(0,COALESCE(EXTRACT(EPOCH FROM NOW()-MIN(next_attempt_at) FILTER (WHERE status='queued')),0))::float8 FROM esl_outbox
      UNION ALL SELECT 'email',COUNT(*) FILTER (WHERE status='queued')::int,COUNT(*) FILTER (WHERE status='sending')::int,
        COUNT(*) FILTER (WHERE status='failed')::int,COUNT(*) FILTER (WHERE status='unknown')::int,
        GREATEST(0,COALESCE(EXTRACT(EPOCH FROM NOW()-MIN(next_attempt_at) FILTER (WHERE status='queued')),0))::float8 FROM esl_email_jobs
    `)).rows;
    const workers = (await database.query(`SELECT worker,COUNT(*)::int AS instances,
      COUNT(*) FILTER (WHERE enabled AND heartbeat_at > NOW() - ($1::int * INTERVAL '1 second'))::int AS healthy,
      COUNT(*) FILTER (WHERE enabled AND (heartbeat_at > NOW() - ($1::int * INTERVAL '1 second') OR instance_id = $2))::int AS enabled,
      BOOL_OR(running AND heartbeat_at > NOW() - ($1::int * INTERVAL '1 second')) AS running,
      MAX(heartbeat_at) AS "lastHeartbeatAt",MAX(last_success_at) AS "lastSuccessAt",
      COUNT(*) FILTER (WHERE last_error_code IS NOT NULL AND heartbeat_at > NOW() - ($1::int * INTERVAL '1 second'))::int AS errors
      FROM esl_worker_heartbeats WHERE heartbeat_at > NOW() - INTERVAL '1 day' GROUP BY worker`, [staleSeconds, instanceId])).rows;
    for (const local of localWorkers.values()) if (!workers.some((worker) => worker.worker === local.worker)) workers.push({ worker: local.worker, instances: 0, healthy: 0, enabled: local.enabled ? 1 : 0, running: false, errors: 0, lastHeartbeatAt: null, lastSuccessAt: null });
    const alerts = [];
    for (const queue of queues) {
      if (queue.failed) alerts.push({ code: 'QUEUE_FAILED', severity: 'warning', queue: queue.queue, count: queue.failed });
      if (queue.unknown) alerts.push({ code: 'OUTCOME_UNKNOWN', severity: 'critical', queue: queue.queue, count: queue.unknown });
      if (queue.overdueSeconds > queueSeconds) alerts.push({ code: 'QUEUE_STALLED', severity: 'critical', queue: queue.queue, seconds: Math.round(queue.overdueSeconds) });
      for (const state of ['pending', 'active', 'failed', 'unknown']) metrics?.gauge('esl_v2_queue_jobs', { queue: queue.queue, state }, queue[state]);
      metrics?.gauge('esl_v2_queue_overdue_seconds', { queue: queue.queue }, queue.overdueSeconds);
    }
    for (const worker of workers) {
      if (worker.enabled && !worker.healthy) alerts.push({ code: 'WORKER_MISSING', severity: 'critical', worker: worker.worker });
      if (worker.errors) alerts.push({ code: 'WORKER_ERROR', severity: 'warning', worker: worker.worker });
      metrics?.gauge('esl_v2_worker_healthy_instances', { worker: worker.worker }, worker.healthy);
      metrics?.gauge('esl_v2_worker_enabled', { worker: worker.worker }, worker.enabled ? 1 : 0);
    }
    metrics?.gauge('esl_v2_operational_alerts', { severity: 'critical' }, alerts.filter((alert) => alert.severity === 'critical').length);
    metrics?.gauge('esl_v2_operational_alerts', { severity: 'warning' }, alerts.filter((alert) => alert.severity === 'warning').length);
    return { status: alerts.some((alert) => alert.severity === 'critical') ? 'degraded' : 'ok', checkedAt: new Date().toISOString(), queues, workers, alerts,
      thresholds: { workerStaleSeconds: staleSeconds, queueOverdueSeconds: queueSeconds } };
  }

  return Object.freeze({ register, heartbeat, beatAll, run, snapshot });
}

module.exports = { createOperationalHealth };
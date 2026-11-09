'use strict';

const { app } = require('./app');
const { pool } = require('./db/pool');
const { initializeLocalDemoData } = require('./bootstrap/demo-data');
const { assertProductionConfig } = require('./bootstrap/production-config');
const { assertRuntimeSchema } = require('./db/schema-health');

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

let server;
let reconcileTimer;
let outboxTimer;
let productSyncTimer;
let emailTimer;
let resourceTimer;
let importTimer;
let heartbeatTimer;
let priceScheduleTimer;
const executeWorker = (name, action) => app.locals.operational ? app.locals.operational.run(name, action) : action();

async function start() {
  if (!pool || !app.locals.authService) {
    throw new Error('Database configuration (V2_DB_HOST or DATABASE_URL) and V2_JWT_SECRET are required to start backend-v2.');
  }

  assertProductionConfig();
  if (app.locals.productSync) await assertRuntimeSchema(pool);
  if (process.env.V2_DEMO_MODE === 'true') {
    await initializeLocalDemoData(pool);
  }
  await app.locals.authService.bootstrapUsers();
  if (app.locals.operational) {
    const monitor = app.locals.operational;
    monitor.register('imports', 2000, Boolean(app.locals.imports));
    monitor.register('resources', 2000, Boolean(app.locals.resourceAssignments));
    monitor.register('productSync', 2000, Boolean(app.locals.productSync));
    monitor.register('priceScheduler', Number(process.env.V2_PRICE_SCHEDULER_INTERVAL_MS ?? 5000), Boolean(app.locals.priceScheduleService) && Number(process.env.V2_PRICE_SCHEDULER_INTERVAL_MS ?? 5000) > 0);
    monitor.register('email', 2000, app.locals.email?.health().enabled === true);
    monitor.register('bindings', Number(process.env.V2_OUTBOX_INTERVAL_MS ?? 2000), Boolean(app.locals.outbox) && Number(process.env.V2_OUTBOX_INTERVAL_MS ?? 2000) > 0);
    monitor.register('reconciliation', Number(process.env.V2_RECONCILE_INTERVAL_MS ?? 300000), Boolean(app.locals.reconciliation) && Number(process.env.V2_RECONCILE_INTERVAL_MS ?? 300000) > 0);
    await monitor.beatAll();
    heartbeatTimer = setInterval(() => { void monitor.beatAll().catch(() => console.error('Operational heartbeat persistence failed')); }, 20000);
    heartbeatTimer.unref();
  }
  if (app.locals.imports) {
    let running = false;
    importTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try { await executeWorker('imports', () => app.locals.imports.processBatch()); }
      catch (error) { console.error('Import worker failed', { code: error.code ?? error.name }); }
      finally { running = false; }
    }, 2000);
    importTimer.unref();
  }
  if (app.locals.resourceAssignments) {
    let running = false;
    resourceTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try { await executeWorker('resources', async () => { for (let count = 0; count < 10 && await app.locals.resourceAssignments.processBatch(); count++); }); }
      catch (error) { console.error('Resource assignment worker failed', { code: error.code ?? error.name }); }
      finally { running = false; }
    }, 2000);
    resourceTimer.unref();
  }
  if (app.locals.email?.health().enabled) {
    if (!app.locals.email.health().configured) throw new Error('Email is enabled but SendGrid configuration is incomplete.');
    await pool.query('SELECT 1 FROM esl_email_jobs LIMIT 0');
    let running = false;
    emailTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try { await executeWorker('email', async () => { for (let count = 0; count < 10 && await app.locals.email.processBatch(); count++); }); }
      catch (error) { console.error('Email worker failed', { code: error.code ?? error.name }); }
      finally { running = false; }
    }, 2000);
    emailTimer.unref();
  }
  if (app.locals.productSync) {
    await pool.query('SELECT 1 FROM esl_product_sync_jobs LIMIT 0');
    let running = false;
    productSyncTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await executeWorker('productSync', async () => { for (let count = 0; count < 20 && await app.locals.productSync.processBatch(); count++); });
      } catch (error) {
        console.error('Product synchronization worker failed', { code: error.code ?? error.name });
      } finally { running = false; }
    }, 2000);
    productSyncTimer.unref();
  }

  const priceSchedulerInterval = Number.parseInt(process.env.V2_PRICE_SCHEDULER_INTERVAL_MS ?? '5000', 10);
  if (app.locals.priceScheduleService && priceSchedulerInterval > 0) {
    let running = false;
    priceScheduleTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        const summary = await executeWorker('priceScheduler', () => app.locals.priceScheduleService.processDue());
        if (summary.failed > 0) {
          console.warn('Price scheduler processed with failures', summary);
        }
      } catch (error) {
        console.error('Price scheduler worker failed', { code: error.code ?? error.name });
      } finally { running = false; }
    }, priceSchedulerInterval);
    priceScheduleTimer.unref();
  }

  // Durable outbox worker (only when V2_ASYNC_OPERATIONS=true); drains queued bind/unbind jobs.
  const outboxInterval = Number.parseInt(process.env.V2_OUTBOX_INTERVAL_MS ?? '2000', 10);
  if (app.locals.outbox && outboxInterval > 0) {
    app.locals.outboxHealth.workerRunning = true;
    app.locals.outboxHealth.intervalMs = outboxInterval;
    let draining = false;
    outboxTimer = setInterval(async () => {
      if (draining) return;
      draining = true;
      app.locals.outboxHealth.lastRunAt = new Date().toISOString();
      try {
        await executeWorker('bindings', async () => { while (await app.locals.outbox.processBatch() > 0); });
        app.locals.outboxHealth.lastSuccessAt = new Date().toISOString();
        app.locals.outboxHealth.lastErrorCode = null;
      } catch (error) {
        app.locals.outboxHealth.lastErrorCode = error.code ?? error.name;
        console.error('Outbox drain failed', { name: error.name, code: error.code });
      } finally { draining = false; }
    }, outboxInterval);
    outboxTimer.unref();
  }

  // Background reconciliation of unknown outcomes; disabled with V2_RECONCILE_INTERVAL_MS=0.
  const interval = Number.parseInt(process.env.V2_RECONCILE_INTERVAL_MS ?? '300000', 10);
  if (app.locals.reconciliation && interval > 0) {
    let running = false;
    reconcileTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        const totals = await executeWorker('reconciliation', () => app.locals.reconciliation.reconcileAll());
        for (const [outcome, count] of Object.entries(totals)) {
          if (count) app.locals.metrics.inc('esl_v2_reconciliation_total', { outcome }, count);
        }
        if (totals.unresolved) console.warn('Reconciliation left unresolved operations', totals);
      } catch (error) {
        console.error('Reconciliation run failed', { name: error.name, code: error.code });
      } finally {
        running = false;
      }
    }, interval);
    reconcileTimer.unref();
  }

  server = app.listen(port, process.env.V2_LISTEN_HOST ?? '0.0.0.0', () => {
    console.log(`ESL CRM V2 API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('V2 backend startup failed', { name: error.name, message: error.message });
  process.exitCode = 1;
});

async function shutdown() {
  clearInterval(reconcileTimer);
  clearInterval(outboxTimer);
  clearInterval(productSyncTimer);
  clearInterval(emailTimer);
  clearInterval(resourceTimer);
  clearInterval(importTimer);
  clearInterval(heartbeatTimer);
  clearInterval(priceScheduleTimer);
  if (app.locals.outboxHealth) app.locals.outboxHealth.workerRunning = false;
  if (!server) {
    if (pool) await pool.end();
    process.exit(0);
  }

  server.close(async () => {
    if (pool) await pool.end();
    process.exit(0);
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
const express = require('express');
const { randomUUID } = require('crypto');
const { authenticateJwt } = require('../../middlewares/auth.middleware');
const { requireAdmin } = require('../../middlewares/authorization.middleware');
const { authenticateZkongProvider, buildZkongSyncPayload, resolveZkongTenant, buildZkongSyncDiagnostics, listZkongStores, syncLabelToZkong } = require('./provider.service');
const { getLabelsByIds } = require('../labels/label.service');

const providerRouter = express.Router();
const PROVIDER_ROUTE_TIMEOUT_MS = Number(process.env.PROVIDER_ROUTE_TIMEOUT_MS || 80000);
const PROVIDER_SYNC_CONCURRENCY = Number(process.env.PROVIDER_SYNC_CONCURRENCY || 2);
const PROVIDER_SYNC_MAX_QUEUE = Number(process.env.PROVIDER_SYNC_MAX_QUEUE || 200);
const PROVIDER_BULK_SYNC_CONCURRENCY = Number(process.env.PROVIDER_BULK_SYNC_CONCURRENCY || 3);
const PROVIDER_BULK_SYNC_MAX_ITEMS = Number(process.env.PROVIDER_BULK_SYNC_MAX_ITEMS || 500);
const PROVIDER_BULK_JOB_TTL_MS = Number(process.env.PROVIDER_BULK_JOB_TTL_MS || 30 * 60 * 1000);
let activeSyncJobs = 0;
const syncQueue = [];
const bulkSyncJobs = new Map();

function normalizeTimeoutMs(value, fallbackMs) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackMs;
  }

  return Math.floor(parsed);
}

function normalizePositiveInteger(value, fallbackValue) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackValue;
  }

  return Math.floor(parsed);
}

function createBulkJob(totalItems, requestedIds = []) {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const job = {
    id,
    status: 'queued',
    createdAt,
    startedAt: null,
    finishedAt: null,
    total: totalItems,
    processed: 0,
    successCount: 0,
    failCount: 0,
    requestedIds,
    results: []
  };

  bulkSyncJobs.set(id, job);
  setTimeout(() => {
    bulkSyncJobs.delete(id);
  }, normalizePositiveInteger(process.env.PROVIDER_BULK_JOB_TTL_MS, PROVIDER_BULK_JOB_TTL_MS));

  return job;
}

function updateBulkJobProgress(job, result) {
  job.processed += 1;
  if (result.success) {
    job.successCount += 1;
  } else {
    job.failCount += 1;
  }

  job.results.push(result);
}

async function runBulkSyncJob(job, labels, credentials) {
  job.status = 'running';
  job.startedAt = new Date().toISOString();

  const workerCount = Math.min(
    labels.length,
    normalizePositiveInteger(process.env.PROVIDER_BULK_SYNC_CONCURRENCY, PROVIDER_BULK_SYNC_CONCURRENCY)
  );

  let index = 0;

  const workers = Array.from({ length: workerCount }, () => (async () => {
    while (true) {
      const currentIndex = index;
      index += 1;

      if (currentIndex >= labels.length) {
        break;
      }

      const label = labels[currentIndex];

      try {
        const payload = await withRouteTimeout(
          () => runQueuedSyncTask(() => syncLabelToZkong(label, credentials, null, async (innerCredentials) => authenticateZkongProvider(innerCredentials))),
          `ZKONG sync operation for label ${label.id}`
        );

        updateBulkJobProgress(job, {
          labelId: label.id,
          success: true,
          warnings: payload?.warnings ?? [],
          batchCode: payload?.batchImport?.code ?? null
        });
      } catch (error) {
        updateBulkJobProgress(job, {
          labelId: label.id,
          success: false,
          errorCode: error?.code || 'PROVIDER_SYNC_FAILED',
          message: error?.message || 'Unable to sync label',
          details: error?.details || null
        });
      }
    }
  })());

  await Promise.all(workers);

  job.status = job.failCount > 0 ? 'completed_with_errors' : 'completed';
  job.finishedAt = new Date().toISOString();
}

function runQueuedSyncTask(task) {
  const maxConcurrency = normalizePositiveInteger(process.env.PROVIDER_SYNC_CONCURRENCY, PROVIDER_SYNC_CONCURRENCY);
  const maxQueue = normalizePositiveInteger(process.env.PROVIDER_SYNC_MAX_QUEUE, PROVIDER_SYNC_MAX_QUEUE);

  if (syncQueue.length >= maxQueue) {
    const queueError = new Error(`Provider sync queue is full (${maxQueue}). Try again shortly.`);
    queueError.code = 'PROVIDER_QUEUE_FULL';
    return Promise.reject(queueError);
  }

  return new Promise((resolve, reject) => {
    syncQueue.push({ task, resolve, reject });

    const drainQueue = () => {
      while (activeSyncJobs < maxConcurrency && syncQueue.length > 0) {
        const queuedTask = syncQueue.shift();
        activeSyncJobs += 1;

        Promise.resolve()
          .then(() => queuedTask.task())
          .then((result) => queuedTask.resolve(result))
          .catch((error) => queuedTask.reject(error))
          .finally(() => {
            activeSyncJobs -= 1;
            drainQueue();
          });
      }
    };

    drainQueue();
  });
}

async function withRouteTimeout(task, operationName) {
  const timeoutMs = normalizeTimeoutMs(process.env.PROVIDER_ROUTE_TIMEOUT_MS, PROVIDER_ROUTE_TIMEOUT_MS);
  let timeoutHandle = null;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      const timeoutError = new Error(`${operationName} timed out after ${timeoutMs}ms`);
      timeoutError.code = 'PROVIDER_TIMEOUT';
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(), timeoutPromise]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
}

providerRouter.post('/zkong/auth', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const payload = await withRouteTimeout(
      () => authenticateZkongProvider(req.body || {}),
      'ZKONG auth operation'
    );
    const tenant = resolveZkongTenant(payload, req.body || {});

    // Keep auth endpoint resilient: sync payload is optional and should not block login.
    let syncPayload = null;
    let syncPayloadWarning = null;
    const hasLabel = Boolean(req.body?.label && typeof req.body.label === 'object');

    if (hasLabel) {
      try {
        syncPayload = buildZkongSyncPayload(req.body.label, tenant);
      } catch (error) {
        syncPayloadWarning = error?.message || 'Unable to build sync payload';
      }
    }

    return res.json({
      success: true,
      data: {
        ...payload,
        syncPayload,
        syncPayloadWarning
      },
      requestId: req.requestId
    });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_AUTH_FAILED',
        message: error.message || 'Unable to authenticate with ZKONG'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/sync-label', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const result = await withRouteTimeout(
      () => runQueuedSyncTask(() => syncLabelToZkong(req.body?.label || {}, req.body?.credentials || {}, null, async (credentials) => authenticateZkongProvider(credentials))),
      'ZKONG sync operation'
    );
    return res.json({ success: true, data: result, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : error?.code === 'PROVIDER_QUEUE_FULL' ? 429 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : error?.code === 'PROVIDER_QUEUE_FULL' ? 'PROVIDER_QUEUE_FULL' : 'PROVIDER_SYNC_FAILED',
        message: error.message || 'Unable to sync label with ZKONG',
        details: error?.details || null
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/sync-labels-batch', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const requestedIds = Array.isArray(req.body?.labelIds)
      ? req.body.labelIds.filter((value) => typeof value === 'string' && value.length > 0)
      : [];

    if (requestedIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'labelIds is required and must include at least one label id'
        },
        requestId: req.requestId
      });
    }

    const maxItems = normalizePositiveInteger(process.env.PROVIDER_BULK_SYNC_MAX_ITEMS, PROVIDER_BULK_SYNC_MAX_ITEMS);
    if (requestedIds.length > maxItems) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'BULK_LIMIT_EXCEEDED',
          message: `Maximum labels per bulk request is ${maxItems}`
        },
        requestId: req.requestId
      });
    }

    const labels = await getLabelsByIds(requestedIds);
    if (labels.length === 0) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'LABELS_NOT_FOUND',
          message: 'No labels found for provided ids'
        },
        requestId: req.requestId
      });
    }

    const job = createBulkJob(labels.length, requestedIds);
    const credentials = req.body?.credentials || {};

    runBulkSyncJob(job, labels, credentials).catch((error) => {
      job.status = 'failed';
      job.finishedAt = new Date().toISOString();
      updateBulkJobProgress(job, {
        labelId: null,
        success: false,
        errorCode: error?.code || 'PROVIDER_BULK_FAILED',
        message: error?.message || 'Bulk sync process failed'
      });
    });

    return res.status(202).json({
      success: true,
      data: {
        jobId: job.id,
        status: job.status,
        total: job.total,
        createdAt: job.createdAt
      },
      requestId: req.requestId
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_BULK_START_FAILED',
        message: error.message || 'Unable to start bulk sync process'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.get('/zkong/sync-labels-batch/:jobId', authenticateJwt, requireAdmin, async (req, res, next) => {
  const job = bulkSyncJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      success: false,
      error: {
        code: 'BULK_JOB_NOT_FOUND',
        message: 'Bulk sync job not found or expired'
      },
      requestId: req.requestId
    });
  }

  return res.json({
    success: true,
    data: {
      id: job.id,
      status: job.status,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      total: job.total,
      processed: job.processed,
      successCount: job.successCount,
      failCount: job.failCount,
      results: job.results
    },
    requestId: req.requestId
  });
});

providerRouter.post('/zkong/diagnostics', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const diagnostics = await withRouteTimeout(
      () => buildZkongSyncDiagnostics(req.body?.label || {}, req.body?.credentials || {}, async (credentials) => authenticateZkongProvider(credentials)),
      'ZKONG diagnostics operation'
    );
    return res.json({ success: true, data: diagnostics, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_DIAGNOSTICS_FAILED',
        message: error.message || 'Unable to build ZKONG diagnostics'
      },
      requestId: req.requestId
    });
  }
});

providerRouter.post('/zkong/stores', authenticateJwt, requireAdmin, async (req, res, next) => {
  try {
    const stores = await withRouteTimeout(
      () => listZkongStores(req.body?.credentials || {}, null, async (credentials) => authenticateZkongProvider(credentials)),
      'ZKONG stores operation'
    );
    return res.json({ success: true, data: stores, requestId: req.requestId });
  } catch (error) {
    const statusCode = error?.code === 'PROVIDER_TIMEOUT' ? 504 : 502;
    return res.status(statusCode).json({
      success: false,
      error: {
        code: error?.code === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_STORES_FAILED',
        message: error.message || 'Unable to query ZKONG stores'
      },
      requestId: req.requestId
    });
  }
});

module.exports = { providerRouter };
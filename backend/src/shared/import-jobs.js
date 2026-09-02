const { randomUUID } = require('crypto');

const IMPORT_JOB_TTL_MS = Number(process.env.IMPORT_JOB_TTL_MS || 30 * 60 * 1000);
const IMPORT_JOB_MAX_ACTIVE = Number(process.env.IMPORT_JOB_MAX_ACTIVE || 3);

const importJobs = new Map();

function countActiveJobs() {
  let active = 0;
  for (const job of importJobs.values()) {
    if (job.status === 'queued' || job.status === 'running') {
      active += 1;
    }
  }

  return active;
}

function createImportJob({ module, empresaId, fileName, totalRows, syncToZkong }) {
  if (countActiveJobs() >= IMPORT_JOB_MAX_ACTIVE) {
    const error = new Error(`There are already ${IMPORT_JOB_MAX_ACTIVE} imports running. Wait for one to finish.`);
    error.code = 'IMPORT_JOB_LIMIT_REACHED';
    throw error;
  }

  const job = {
    id: randomUUID(),
    module,
    empresaId,
    fileName,
    status: 'queued',
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    totalRows,
    syncEnabled: Boolean(syncToZkong),
    processed: 0,
    imported: 0,
    created: 0,
    updated: 0,
    synced: 0,
    failed: 0,
    skipped: 0,
    credentialsError: null,
    error: null,
    details: []
  };

  importJobs.set(job.id, job);
  setTimeout(() => importJobs.delete(job.id), IMPORT_JOB_TTL_MS).unref?.();

  return job;
}

function getImportJob(id) {
  return importJobs.get(id) || null;
}

function serializeImportJob(job) {
  return {
    id: job.id,
    module: job.module,
    empresaId: job.empresaId,
    fileName: job.fileName,
    status: job.status,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    totalRows: job.totalRows,
    syncEnabled: job.syncEnabled,
    processed: job.processed,
    imported: job.imported,
    created: job.created,
    updated: job.updated,
    synced: job.synced,
    failed: job.failed,
    skipped: job.skipped,
    credentialsError: job.credentialsError,
    error: job.error,
    details: job.details
  };
}

function applyProgress(job, progress = {}) {
  for (const key of ['processed', 'imported', 'created', 'updated', 'synced', 'failed', 'skipped']) {
    if (typeof progress[key] === 'number') {
      job[key] = progress[key];
    }
  }

  if (Array.isArray(progress.details)) {
    job.details = progress.details.slice(0, 1000);
  }
}

/**
 * Runs the import in the background so the HTTP request can return immediately.
 * `task` receives a progress reporter and resolves with the final counters.
 */
function startImportJob(job, task) {
  job.status = 'running';
  job.startedAt = new Date().toISOString();

  Promise.resolve()
    .then(() => task((progress) => applyProgress(job, progress)))
    .then((summary = {}) => {
      applyProgress(job, summary);
      job.credentialsError = summary.credentialsError ?? job.credentialsError;
      job.status = job.failed > 0 ? 'completed_with_errors' : 'completed';
    })
    .catch((error) => {
      job.status = 'failed';
      job.error = {
        code: error?.code || 'IMPORT_JOB_FAILED',
        message: error?.message || 'Import job failed'
      };
    })
    .finally(() => {
      job.finishedAt = new Date().toISOString();
    });

  return job;
}

module.exports = {
  createImportJob,
  getImportJob,
  serializeImportJob,
  startImportJob,
  IMPORT_JOB_MAX_ACTIVE
};

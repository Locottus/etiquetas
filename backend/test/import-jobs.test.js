const test = require('node:test');
const assert = require('node:assert/strict');

const { createImportJob, getImportJob, serializeImportJob, startImportJob } = require('../src/shared/import-jobs');

function baseJobInput(overrides = {}) {
  return {
    module: 'labels',
    empresaId: '11111111-1111-1111-1111-111111111111',
    fileName: 'file.xlsx',
    totalRows: 3,
    syncToZkong: true,
    ...overrides
  };
}

function waitForJob(job, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      if (job.finishedAt) {
        return resolve(job);
      }

      if (Date.now() - startedAt > timeoutMs) {
        return reject(new Error(`Job did not finish, status=${job.status}`));
      }

      return setTimeout(check, 10);
    };

    check();
  });
}

test('createImportJob registers a queued job that can be retrieved and serialized', async () => {
  const job = createImportJob(baseJobInput());

  assert.equal(job.status, 'queued');
  assert.equal(getImportJob(job.id), job);

  const serialized = serializeImportJob(job);
  assert.equal(serialized.id, job.id);
  assert.equal(serialized.module, 'labels');
  assert.equal(serialized.totalRows, 3);
  assert.equal(serialized.syncEnabled, true);
  assert.equal(serialized.processed, 0);

  // Leave no active job behind: the module caps concurrent imports.
  startImportJob(job, async () => ({ processed: 0 }));
  await waitForJob(job);
});

test('startImportJob reports progress and completes', async () => {
  const job = createImportJob(baseJobInput());

  startImportJob(job, async (reportProgress) => {
    reportProgress({ processed: 1, imported: 1, synced: 1 });
    reportProgress({ processed: 3, imported: 3, synced: 3 });
    return { processed: 3, imported: 3, synced: 3, failed: 0, skipped: 0 };
  });

  assert.equal(job.status, 'running');
  await waitForJob(job);

  assert.equal(job.status, 'completed');
  assert.equal(job.processed, 3);
  assert.equal(job.synced, 3);
  assert.ok(job.finishedAt);
});

test('startImportJob marks completed_with_errors when rows failed', async () => {
  const job = createImportJob(baseJobInput());

  startImportJob(job, async () => ({ processed: 3, imported: 2, synced: 1, failed: 1, skipped: 1 }));
  await waitForJob(job);

  assert.equal(job.status, 'completed_with_errors');
  assert.equal(job.failed, 1);
  assert.equal(job.skipped, 1);
});

test('startImportJob captures thrown errors instead of crashing', async () => {
  const job = createImportJob(baseJobInput());

  startImportJob(job, async () => {
    const error = new Error('boom');
    error.code = 'SOMETHING_BROKE';
    throw error;
  });

  await waitForJob(job);

  assert.equal(job.status, 'failed');
  assert.equal(job.error.code, 'SOMETHING_BROKE');
  assert.equal(job.error.message, 'boom');
});

test('createImportJob rejects new jobs once the active limit is reached', async () => {
  const running = [];

  for (let index = 0; index < 3; index += 1) {
    const job = createImportJob(baseJobInput({ fileName: `busy-${index}.xlsx` }));
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });

    startImportJob(job, async () => {
      await gate;
      return { processed: 0 };
    });

    running.push({ job, release });
  }

  assert.throws(
    () => createImportJob(baseJobInput({ fileName: 'one-too-many.xlsx' })),
    (error) => error.code === 'IMPORT_JOB_LIMIT_REACHED'
  );

  running.forEach(({ release }) => release());
  await Promise.all(running.map(({ job }) => waitForJob(job)));
});

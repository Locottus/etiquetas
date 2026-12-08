'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const { transaction } = require('../demo/simulator-bindings');
const { encryptSecret, decryptSecret, needsRotation } = require('../security/secret-box');

const problem = (code, status = 409) => Object.assign(new Error(code), { code, status });
const publicFields = `id,company_id AS "companyId",store_id AS "storeId",filename,status,commit_requested AS "commitRequested",
  sync_requested AS "syncRequested",total_rows AS "totalRows",processed_rows AS "processedRows",summary,error_code AS "errorCode",
  correlation_id AS "correlationId",created_at AS "createdAt",updated_at AS "updatedAt"`;

function parseFile(buffer, maxRows) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'import-parse.worker.js'), { workerData: { buffer, maxRows }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    const timeout = setTimeout(() => { reject(problem('IMPORT_PARSE_TIMEOUT', 422)); void worker.terminate(); }, 60000);
    worker.once('message', (message) => { clearTimeout(timeout); if (message.error) reject(problem(message.error, 400)); else resolve(message.parsed); });
    worker.once('error', () => { clearTimeout(timeout); reject(problem('IMPORT_PARSE_FAILED', 422)); });
    worker.once('exit', (code) => { clearTimeout(timeout); if (code !== 0) reject(problem('IMPORT_PARSE_FAILED', 422)); });
  });
}

function createAsyncImportService({ database, productSync, notifications = null, environment = process.env, batchSize = 250, logger = console }) {
  const maxRows = Math.min(100000, Math.max(1000, Number(environment.V2_ASYNC_IMPORT_MAX_ROWS) || 50000));

  async function enqueue({ companyId, storeId, requestedBy, filename, buffer, commit, sync, idempotencyKey, correlationId }) {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 10 * 1024 * 1024) throw problem('IMPORT_FILE_LIMIT', 400);
    if (typeof filename !== 'string' || filename.length > 260 || !/\.(xlsx|xls|csv)$/i.test(filename) || /[\\/\x00-\x1f]/.test(filename)) throw problem('IMPORT_FILENAME_INVALID', 400);
    if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) throw problem('IMPORT_IDEMPOTENCY_REQUIRED', 400);
    const hash = createHash('sha256').update(JSON.stringify([companyId, storeId, commit, sync, filename])).update(buffer).digest('hex');
    const id = randomUUID();
    const ciphertext = encryptSecret({ content: buffer.toString('base64') }, `import:${id}`, environment);
    try {
      return await transaction(database, async (client) => {
        const previous = (await client.query('SELECT id,request_hash FROM esl_import_jobs WHERE requested_by = $1 AND idempotency_key = $2', [requestedBy, idempotencyKey])).rows[0];
        if (previous) { if (previous.request_hash !== hash) throw problem('IDEMPOTENCY_CONFLICT'); return get(companyId, previous.id, client); }
        const store = await client.query(`SELECT 1 FROM stores JOIN companies ON companies.id = stores.company_id AND companies.status = 'active'
          WHERE stores.id = $1 AND stores.company_id = $2 AND stores.status = 'active'`, [storeId, companyId]);
        if (!store.rowCount) throw problem('STORE_NOT_FOUND', 404);
        await client.query(`INSERT INTO esl_import_jobs (id,company_id,store_id,requested_by,idempotency_key,request_hash,filename,file_ciphertext,
          commit_requested,sync_requested,correlation_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, companyId, storeId, requestedBy, idempotencyKey, hash, filename, ciphertext, commit, sync, correlationId]);
        return get(companyId, id, client);
      });
    } catch (error) {
      if (error.code === '23505') {
        const previous = (await database.query('SELECT id,request_hash FROM esl_import_jobs WHERE requested_by = $1 AND idempotency_key = $2', [requestedBy, idempotencyKey])).rows[0];
        if (previous) { if (previous.request_hash !== hash) throw problem('IDEMPOTENCY_CONFLICT'); return get(companyId, previous.id); }
        throw problem('IMPORT_ALREADY_RUNNING');
      }
      throw error;
    }
  }

  async function get(companyId, id, client = database) {
    const row = (await client.query(`SELECT ${publicFields} FROM esl_import_jobs WHERE id = $1 AND company_id = $2`, [id, companyId])).rows[0];
    if (!row) throw problem('IMPORT_NOT_FOUND', 404);
    return row;
  }

  async function list(companyId, storeId) {
    return (await database.query(`SELECT ${publicFields} FROM esl_import_jobs WHERE company_id = $1 AND store_id = $2 ORDER BY created_at DESC,id LIMIT 20`, [companyId, storeId])).rows;
  }

  async function commitPreview({ companyId, id, requestedBy, idempotencyKey, sync, correlationId }) {
    const row = (await database.query("SELECT * FROM esl_import_jobs WHERE company_id = $1 AND id = $2 AND status = 'completed' AND NOT commit_requested", [companyId, id])).rows[0];
    if (!row?.file_ciphertext) throw problem('IMPORT_PREVIEW_EXPIRED');
    const content = decryptSecret(row.file_ciphertext, `import:${row.id}`, environment).content;
    return enqueue({ companyId, storeId: row.store_id, requestedBy, idempotencyKey, filename: row.filename,
      buffer: Buffer.from(content, 'base64'), commit: true, sync, correlationId });
  }

  async function cancel(companyId, id) {
    await database.query("UPDATE esl_import_jobs SET status = 'cancelled',file_ciphertext = NULL,lease_token = NULL,lease_until = NULL,updated_at = NOW() WHERE company_id = $1 AND id = $2 AND status IN ('queued','running')", [companyId, id]);
    return get(companyId, id);
  }

  async function retry(companyId, id) {
    try {
      const updated = await database.query(`UPDATE esl_import_jobs SET status = 'queued',error_code = NULL,lease_token = NULL,lease_until = NULL,updated_at = NOW()
        WHERE company_id = $1 AND id = $2 AND status = 'failed' AND file_ciphertext IS NOT NULL RETURNING id`, [companyId, id]);
      if (!updated.rowCount) throw problem('IMPORT_NOT_RETRYABLE');
      return get(companyId, id);
    } catch (error) { if (error.code === '23505') throw problem('IMPORT_ALREADY_RUNNING'); throw error; }
  }

  async function rotatePayloads() {
    return transaction(database, async (client) => {
      if (!(await client.query("SELECT to_regclass('esl_import_jobs') IS NOT NULL AS present")).rows[0].present) return { rotated: 0 };
      const rows = (await client.query('SELECT id,file_ciphertext FROM esl_import_jobs WHERE file_ciphertext IS NOT NULL FOR UPDATE')).rows;
      let rotated = 0;
      for (const row of rows) if (needsRotation(row.file_ciphertext, `import:${row.id}`, environment)) {
        await client.query('UPDATE esl_import_jobs SET file_ciphertext = $2 WHERE id = $1', [row.id, encryptSecret(decryptSecret(row.file_ciphertext, `import:${row.id}`, environment), `import:${row.id}`, environment)]);
        rotated++;
      }
      return { rotated };
    });
  }

  async function processBatch() {
    await database.query(`UPDATE esl_import_jobs SET file_ciphertext = NULL,status = CASE WHEN status = 'queued' THEN 'failed' ELSE status END,
      error_code = 'IMPORT_FILE_EXPIRED',updated_at = NOW() WHERE file_ciphertext IS NOT NULL AND status <> 'running' AND created_at < NOW() - INTERVAL '7 days'`);
    const token = randomUUID();
    const job = (await database.query(`UPDATE esl_import_jobs SET status = 'running',lease_token = $1,lease_until = NOW() + INTERVAL '2 minutes',
      attempts = attempts + 1,updated_at = NOW() WHERE id = (SELECT id FROM esl_import_jobs WHERE status = 'queued'
        OR (status = 'running' AND lease_until < NOW()) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`, [token])).rows[0];
    if (!job) return 0;
    let notification = null;
    try {
      const actor = (await database.query(`SELECT id,role FROM app_users WHERE id = $1 AND role = 'platform_admin' AND active
        AND valid_from <= NOW() AND (valid_until IS NULL OR valid_until >= NOW())`, [job.requested_by])).rows[0];
      if (!actor) throw problem('IMPORT_REQUESTOR_INACTIVE');
      const content = decryptSecret(job.file_ciphertext, `import:${job.id}`, environment).content;
      const parsed = await parseFile(Buffer.from(content, 'base64'), maxRows);
      const summary = job.summary ?? { mode: job.commit_requested ? 'commit' : 'preview', totalRows: parsed.totalRows, valid: parsed.products.length,
        created: 0, updated: 0, unchanged: 0, inactive: 0, errors: parsed.errors.length, errorDetails: parsed.errors.slice(0, 200), sample: [],
        providerSync: { requested: job.commit_requested && job.sync_requested, published: 0, failed: 0, queued: 0, errorCodes: [] } };
      await database.query('UPDATE esl_import_jobs SET total_rows = $3,summary = $4 WHERE id = $1 AND lease_token = $2 AND status = \'running\'', [job.id, token, parsed.products.length, JSON.stringify(summary)]);
      for (let offset = job.processed_rows; offset < parsed.products.length; offset += batchSize) {
        const rows = parsed.products.slice(offset, offset + batchSize);
        const applied = await transaction(database, async (client) => {
          const current = (await client.query("SELECT status,lease_token FROM esl_import_jobs WHERE id = $1 FOR UPDATE", [job.id])).rows[0];
          if (current.status !== 'running' || current.lease_token !== token) return false;
          if (!(await client.query("SELECT 1 FROM app_users WHERE id = $1 AND active AND role = 'platform_admin' AND valid_from <= NOW() AND (valid_until IS NULL OR valid_until >= NOW())", [job.requested_by])).rowCount) throw problem('IMPORT_REQUESTOR_INACTIVE');
          const part = await productSync.importProductRows({ companyId: job.company_id, storeId: job.store_id, commit: job.commit_requested,
            sync: job.sync_requested, actor, correlationId: job.correlation_id, parsed: { totalRows: rows.length, products: rows, errors: [] }, client });
          for (const field of ['created', 'updated', 'unchanged', 'inactive', 'errors']) summary[field] = (summary[field] ?? 0) + (part[field] ?? 0);
          summary.errorDetails.push(...part.errorDetails.slice(0, 200 - summary.errorDetails.length));
          summary.sample.push(...part.sample.slice(0, 10 - summary.sample.length));
          for (const field of ['published', 'failed', 'queued']) summary.providerSync[field] += part.providerSync[field];
          summary.providerSync.errorCodes = [...new Set([...summary.providerSync.errorCodes, ...part.providerSync.errorCodes])];
          await client.query('UPDATE esl_import_jobs SET processed_rows = $3,summary = $4,lease_until = NOW() + INTERVAL \'2 minutes\',updated_at = NOW() WHERE id = $1 AND lease_token = $2',
            [job.id, token, offset + rows.length, JSON.stringify(summary)]);
          return true;
        });
        if (!applied) return 1;
      }
      await database.query(`UPDATE esl_import_jobs SET status = 'completed',summary = $3,lease_token = NULL,lease_until = NULL,
        file_ciphertext = CASE WHEN commit_requested THEN NULL ELSE file_ciphertext END,updated_at = NOW() WHERE id = $1 AND lease_token = $2 AND status = 'running'`, [job.id, token, JSON.stringify(summary)]);
      const failedItems = (summary.errors ?? 0) + (summary.providerSync?.failed ?? 0);
      notification = {
        type: failedItems ? 'provisioning.failed' : 'provisioning.completed',
        data: {
          operationId: job.id,
          operationStatus: failedItems ? 'completed_with_errors' : 'completed',
          totalItems: summary.totalRows,
          successfulItems: (summary.created ?? 0) + (summary.updated ?? 0) + (summary.unchanged ?? 0) + (summary.inactive ?? 0),
          failedItems,
        },
      };
    } catch (error) {
      const code = typeof error.code === 'string' && /^[A-Z0-9_]{1,100}$/.test(error.code) ? error.code : 'IMPORT_FAILED';
      await database.query("UPDATE esl_import_jobs SET status = 'failed',error_code = $3,lease_token = NULL,lease_until = NULL,updated_at = NOW() WHERE id = $1 AND lease_token = $2 AND status = 'running'", [job.id, token, code]);
      logger.error('Product import failed', { jobId: job.id, correlationId: job.correlation_id, code });
      notification = {
        type: 'provisioning.failed',
        data: {
          operationId: job.id,
          operationStatus: 'failed',
          totalItems: job.total_rows ?? 0,
          successfulItems: job.processed_rows ?? 0,
          failedItems: Math.max(1, (job.total_rows ?? 0) - (job.processed_rows ?? 0)),
        },
      };
    }
    if (notification && notifications) {
      try {
        await notifications.notify({
          ...notification,
          companyId: job.company_id,
          requestedBy: job.requested_by,
          eventId: `${job.id}:terminal`,
          correlationId: job.correlation_id,
        });
      } catch (error) {
        logger.error('Provisioning completion notification could not be queued', { jobId: job.id, code: error.code ?? error.name });
      }
    }
    return 1;
  }

  return Object.freeze({ enqueue, get, list, commitPreview, cancel, retry, rotatePayloads, processBatch });
}

module.exports = { createAsyncImportService };
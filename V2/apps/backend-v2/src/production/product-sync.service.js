'use strict';

const { randomUUID } = require('node:crypto');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');
const { transaction } = require('../demo/simulator-bindings');
const { productFingerprint, fromRow } = require('./product-fingerprint');
const { parseProductRows, SpreadsheetError } = require('./spreadsheet-import');
const { reserveProductIdentity, validateProductReceipt } = require('./product-identity');

function syncError(code, status = 409) {
  return Object.assign(new Error(code), { code, status });
}

function createProductSyncService({ database, registry, logger = console }) {
  async function schedule(client, { companyId, productIds = null, storeId = null, boundOnly = false, correlationId = 'product-sync' }) {
    const result = await client.query(`
      INSERT INTO esl_product_sync_jobs (id, company_id, product_id, connection_id, store_id, external_store_id, correlation_id)
      SELECT gen_random_uuid(), product.company_id, product.id, mapping.connection_id, mapping.store_id, mapping.external_id, $4
      FROM products AS product
      JOIN companies AS company ON company.id = product.company_id AND company.status = 'active'
      JOIN esl_store_mappings AS mapping ON mapping.company_id = product.company_id
        AND (product.store_id IS NULL OR product.store_id = mapping.store_id) AND mapping.status = 'active'
      JOIN stores AS store ON store.id = mapping.store_id AND store.company_id = product.company_id AND store.status = 'active'
      WHERE product.company_id = $1::uuid AND product.status = 'active'
        AND ($2::uuid[] IS NULL OR product.id = ANY($2::uuid[])) AND ($3::uuid IS NULL OR mapping.store_id = $3::uuid)
        AND (NOT $5::boolean OR EXISTS (
          SELECT 1 FROM product_label_bindings AS binding
          JOIN labels AS label ON label.id = binding.label_id AND label.company_id = binding.company_id AND label.connection_id = binding.connection_id
          WHERE binding.company_id = product.company_id AND binding.product_id = product.id AND binding.connection_id = mapping.connection_id
            AND binding.status IN ('pending', 'active') AND label.store_id = mapping.store_id
            AND COALESCE(binding.metadata->>'externalStoreId', mapping.external_id) = mapping.external_id
        ))
      ON CONFLICT (company_id, product_id, connection_id, external_store_id) DO UPDATE SET
        revision = esl_product_sync_jobs.revision + 1,
        status = CASE WHEN esl_product_sync_jobs.status = 'leased' THEN 'leased' ELSE 'queued' END,
        attempts = 0, error_code = NULL, next_attempt_at = NOW(), correlation_id = EXCLUDED.correlation_id, updated_at = NOW()
      RETURNING id
    `, [companyId, productIds, storeId, correlationId, boundOnly]);
    return result.rowCount;
  }

  async function updatePrice({ companyId, productId, price, correlationId, actor }) {
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 9999999) throw syncError('INVALID_PRICE', 400);
    return transaction(database, async (client) => {
      const current = (await client.query(`SELECT product.price FROM products AS product JOIN companies AS company ON company.id = product.company_id AND company.status = 'active'
        WHERE product.id = $1::uuid AND product.company_id = $2::uuid AND product.status = 'active' FOR UPDATE OF product`, [productId, companyId])).rows[0];
      if (!current) throw syncError('PRODUCT_NOT_FOUND', 404);
      await client.query('UPDATE products SET price = $3, updated_at = NOW() WHERE id = $1::uuid AND company_id = $2::uuid', [productId, companyId, price]);
      const queued = await schedule(client, { companyId, productIds: [productId], correlationId });
      await audit(client, { companyId, correlationId, actor, eventType: 'product_price_queued', productIds: [productId] });
      return { productId, previousPrice: current.price === null ? null : Number(current.price), price, providerSync: queued ? 'queued' : 'not_configured', queued, refreshedLabels: 0, errorCode: null };
    });
  }

  async function enqueue(args) {
    return transaction(database, async (client) => {
      const queued = await schedule(client, args);
      await audit(client, { ...args, eventType: 'product_sync_requested' });
      return { status: queued ? 'queued' : 'not_configured', queued };
    });
  }

  async function audit(client, { companyId, productIds = null, eventType, actor, correlationId = 'product-sync' }) {
    await client.query(`INSERT INTO esl_connection_audit_logs (id, connection_id, company_id, event_type, correlation_id, after_snapshot, actor_user_id, actor_role)
      SELECT gen_random_uuid(), connection_id, company_id, $3, $4, jsonb_build_object('productIds', $2::uuid[], 'delivery', 'queued'), $5::uuid, $6
      FROM esl_product_sync_jobs WHERE company_id = $1::uuid AND ($2::uuid[] IS NULL OR product_id = ANY($2::uuid[]))
      GROUP BY company_id, connection_id`, [companyId, productIds, eventType, correlationId, actor?.id ?? null, actor?.role ?? null]);
  }

  async function importProductsFile({ companyId, storeId, buffer, commit = false, sync = true, correlationId, actor }) {
    let parsed;
    try { parsed = parseProductRows(buffer, { maxRows: Number(process.env.V2_IMPORT_MAX_ROWS) || 5000 }); }
    catch (error) { if (error instanceof SpreadsheetError) throw syncError(error.code, 400); throw error; }
    return importProductRows({ companyId, storeId, parsed, commit, sync, correlationId, actor });
  }

  async function importProductRows({ companyId, storeId, parsed, commit = false, sync = true, correlationId, actor, client: providedClient = null }) {
    const execute = async (client) => {
      const store = await client.query(`SELECT 1 FROM stores JOIN companies ON companies.id = stores.company_id
        WHERE stores.id = $1::uuid AND stores.company_id = $2::uuid AND stores.status = 'active' AND companies.status = 'active'`, [storeId, companyId]);
      if (!store.rowCount) throw syncError('STORE_NOT_FOUND', 404);
      if (commit) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${companyId}:${storeId}:product-import`]);
      const summary = {
        mode: commit ? 'commit' : 'preview', totalRows: parsed.totalRows, valid: parsed.products.length,
        created: 0, updated: 0, unchanged: 0, inactive: 0, errors: parsed.errors.length, errorDetails: parsed.errors.slice(0, 200), sample: [],
        providerSync: { requested: Boolean(commit && sync), published: 0, failed: 0, queued: 0, errorCodes: [] },
      };
      const ids = [];
      for (const item of parsed.products) {
        const existing = (await client.query(`SELECT * FROM products WHERE company_id = $1::uuid AND store_id = $2::uuid
          AND (gtin = $3 OR sku = $3) ORDER BY id FOR UPDATE`, [companyId, storeId, item.code])).rows;
        if (existing.length > 1) {
          summary.errors++;
          if (summary.errorDetails.length < 200) summary.errorDetails.push({ row: item.row, code: 'PRODUCT_CODE_AMBIGUOUS' });
          continue;
        }
        const found = existing[0];
        const product = { id: found?.id ?? randomUUID(), sku: item.sku, gtin: item.gtin, title: item.title, price: item.price,
          originalPrice: item.originalPrice, promotionText: item.promotionText, unitName: item.unitName,
          attrCategory: item.attrCategory, attrName: item.attrName, custFeatures: item.custFeatures };
        const unchanged = found?.status === 'active' && productFingerprint(fromRow(found), '') === productFingerprint(product, '');
        // An admin-deactivated product keeps its status: data is refreshed but it is not republished.
        const inactive = Boolean(found) && found.status !== 'active';
        const action = !found ? 'created' : inactive ? 'inactive' : unchanged ? 'unchanged' : 'updated';
        summary[action]++;
        if (summary.sample.length < 10) summary.sample.push({ row: item.row, code: item.code, title: item.title, price: item.price, action });
        if (!commit) continue;
        if (!inactive) ids.push(product.id);
        if (unchanged) continue;
        await client.query(`
          INSERT INTO products (id, company_id, store_id, sku, gtin, title, price, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features)
          VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
          ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, price = EXCLUDED.price, original_price = EXCLUDED.original_price,
            promotion_text = EXCLUDED.promotion_text, unit_name = EXCLUDED.unit_name, attr_category = EXCLUDED.attr_category,
            attr_name = EXCLUDED.attr_name, cust_features = EXCLUDED.cust_features, updated_at = NOW()
        `, [product.id, companyId, storeId, product.sku, product.gtin, product.title, product.price, product.originalPrice,
          product.promotionText, product.unitName, product.attrCategory, product.attrName, JSON.stringify(product.custFeatures)]);
        const priceChanged = !found || Number(found.price) !== Number(item.price);
        if (priceChanged && Number.isFinite(Number(item.price))) {
          const effectiveAt = new Date().toISOString();
          await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${companyId}:${product.id}:${storeId}:regular`]);
          const previous = (await client.query(`
            SELECT id::text AS id, amount::text AS amount
            FROM product_prices
            WHERE company_id = $1::uuid AND product_id = $2::uuid
              AND store_id IS NOT DISTINCT FROM $3::uuid AND price_type = 'regular'
              AND is_active = TRUE AND effective_from <= $4::timestamptz
              AND (effective_to IS NULL OR effective_to > $4::timestamptz)
            ORDER BY effective_from DESC, created_at DESC LIMIT 1 FOR UPDATE
          `, [companyId, product.id, storeId, effectiveAt])).rows[0];
          if (previous) {
            await client.query('UPDATE product_prices SET effective_to = $2::timestamptz, updated_at = NOW() WHERE id = $1::uuid', [previous.id, effectiveAt]);
          }
          const priceId = randomUUID();
          await client.query(`
            INSERT INTO product_prices (
              id, company_id, store_id, product_id, price_type, amount, currency,
              is_active, effective_from, source, metadata, created_by
            ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'regular', $5::numeric,
              $6, TRUE, $7::timestamptz, 'spreadsheet_import', $8::jsonb, $9::uuid)
          `, [priceId, companyId, storeId, product.id, item.price, found?.currency ?? 'USD',
            effectiveAt, JSON.stringify({ row: item.row }), actor?.id ?? null]);
          await client.query(`
            INSERT INTO price_history (
              id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
              change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
            ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::numeric, $7::numeric,
              $8, $9, $10::uuid, 'spreadsheet_import', $11::timestamptz, 'price_active',
              'publication_pending', $12::jsonb)
          `, [
            randomUUID(), companyId, storeId, product.id, priceId, previous?.amount ?? null,
            item.price, found?.currency ?? 'USD', previous ? 'updated' : 'created',
            actor?.id ?? null, effectiveAt, JSON.stringify({ row: item.row }),
          ]);
        }
      }
      if (commit && sync && ids.length) {
        summary.providerSync.queued = await schedule(client, { companyId, productIds: ids, storeId, correlationId });
        await audit(client, { companyId, productIds: ids, actor, eventType: 'products_import_queued', correlationId });
        if (!summary.providerSync.queued) {
          summary.providerSync.failed = ids.length;
          summary.providerSync.errorCodes.push('STORE_MAPPING_MISSING');
        }
      }
      return summary;
    };
    return providedClient ? execute(providedClient) : transaction(database, execute);
  }

  async function status({ companyId, storeId = null, details = false }) {
    const summary = (await database.query(`
      SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status IN ('queued', 'leased'))::int AS pending,
        COUNT(*) FILTER (WHERE status = 'synced')::int AS synced, COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        MAX(synced_at) AS "lastSyncedAt"
      FROM esl_product_sync_jobs WHERE company_id = $1::uuid AND ($2::uuid IS NULL OR store_id = $2::uuid)
    `, [companyId, storeId])).rows[0];
    if (details) summary.targets = (await database.query(`
      SELECT job.id, job.product_id AS "productId", product.title AS "productTitle", job.connection_id AS "connectionId",
        connection.name AS "connectionName", provider.display_name AS "providerName", store.name AS "storeName",
        job.status, job.attempts, job.error_code AS "errorCode", job.updated_at AS "updatedAt"
      FROM esl_product_sync_jobs AS job
      JOIN products AS product ON product.id = job.product_id AND product.company_id = job.company_id
      JOIN esl_connections AS connection ON connection.id = job.connection_id AND connection.company_id = job.company_id
      JOIN esl_providers AS provider ON provider.id = connection.provider_id
      JOIN stores AS store ON store.id = job.store_id AND store.company_id = job.company_id
      WHERE job.company_id = $1::uuid AND ($2::uuid IS NULL OR job.store_id = $2::uuid)
      ORDER BY (job.status = 'failed') DESC, job.updated_at DESC LIMIT 200
    `, [companyId, storeId])).rows;
    return summary;
  }

  async function retry({ companyId }) {
    const result = await database.query(`
      UPDATE esl_product_sync_jobs SET status = 'queued', attempts = 0, error_code = NULL, next_attempt_at = NOW(), updated_at = NOW()
      WHERE company_id = $1::uuid AND status = 'failed'
    `, [companyId]);
    return { queued: result.rowCount };
  }

  async function finish(client, job, error = null, defer = false) {
    const finished = await client.query(`
      UPDATE esl_product_sync_jobs SET
        status = CASE WHEN revision <> $3::bigint OR $5 THEN 'queued' WHEN $4::text IS NULL THEN 'synced' WHEN $6 OR attempts >= 8 THEN 'failed' ELSE 'queued' END,
        error_code = CASE WHEN revision <> $3::bigint THEN NULL ELSE $4 END,
        next_attempt_at = NOW() + (CASE WHEN revision <> $3::bigint THEN 0 WHEN $5 THEN 5 ELSE LEAST(300, POWER(2, LEAST(attempts, 8))) END * INTERVAL '1 second'),
        synced_at = CASE WHEN $4::text IS NULL AND NOT $5 AND revision = $3::bigint THEN NOW() ELSE synced_at END,
        attempts = CASE WHEN $5 THEN GREATEST(0, attempts - 1) ELSE attempts END,
        lease_token = NULL, lease_until = NULL, updated_at = NOW()
      WHERE id = $1::uuid AND lease_token = $2::uuid
      RETURNING status
    `, [job.id, job.lease_token, job.revision, error?.code ?? (error ? 'PROVIDER_SYNC_FAILED' : null), defer, error?.retryable === false]);
    const finalStatus = finished.rows[0]?.status;
    if (finalStatus === 'synced') {
      await client.query(`
        UPDATE price_publication_events
        SET status = 'publication_requires_verification', provider_status = 'accepted',
            error_code = NULL, error_detail = NULL, processed_at = NOW(),
            attempt = GREATEST(attempt, $6::int), updated_at = NOW()
        WHERE company_id = $1::uuid AND product_id = $2::uuid AND connection_id = $3::uuid
          AND correlation_id = $4 AND ($5::uuid IS NULL OR store_id = $5::uuid)
          AND status = 'publication_processing'
      `, [job.company_id, job.product_id, job.connection_id, job.correlation_id, job.store_id, job.attempts]);
    } else if (finalStatus === 'failed') {
      await client.query(`
        UPDATE price_publication_events
        SET status = 'publication_failed', provider_status = 'failed',
            error_code = $6, error_detail = $7, processed_at = NOW(),
            attempt = GREATEST(attempt, $8::int), updated_at = NOW()
        WHERE company_id = $1::uuid AND product_id = $2::uuid AND connection_id = $3::uuid
          AND correlation_id = $4 AND ($5::uuid IS NULL OR store_id = $5::uuid)
          AND status = 'publication_processing'
      `, [job.company_id, job.product_id, job.connection_id, job.correlation_id, job.store_id,
        error?.code ?? 'PROVIDER_SYNC_FAILED', error?.message ?? 'Provider synchronization failed', job.attempts]);
    }
    return finalStatus;
  }

  async function processBatch() {
    const client = await database.connect();
    let job;
    let locked = false;
    try {
      const claimed = await client.query(`WITH recovered AS (
        UPDATE esl_product_sync_jobs SET status = 'queued',lease_token = NULL,lease_until = NULL,updated_at = NOW()
        WHERE status = 'leased' AND lease_until < NOW() RETURNING id
      ), claimed AS (
        UPDATE esl_product_sync_jobs SET status = 'leased', attempts = attempts + 1, lease_token = $1::uuid,
          lease_until = NOW() + INTERVAL '5 minutes', updated_at = NOW()
        WHERE id = (SELECT id FROM esl_product_sync_jobs
          WHERE status = 'queued' AND next_attempt_at <= NOW()
          ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING *
      ) SELECT (SELECT to_jsonb(claimed) || jsonb_build_object('revision',claimed.revision::text) FROM claimed) AS job,
        (SELECT COUNT(*)::int FROM recovered) AS recovered
      `, [randomUUID()]);
      job = claimed.rows[0]?.job;
      if (!job) return claimed.rows[0]?.recovered ? 1 : 0;
      locked = (await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [job.id])).rows[0].locked;
      if (!locked) { await finish(client, job, null, true); return 1; }
      const target = (await client.query(`
        SELECT product.*, connection.config AS "connectionConfig", connection.secret_version AS "secretVersion",
          provider.adapter_key AS "adapterKey", provider.capabilities AS "providerCapabilities", connection.capability_overrides AS "capabilityOverrides"
          , publication.published_amount AS "publishedPrice"
        FROM products AS product
        JOIN companies AS company ON company.id = product.company_id AND company.status = 'active'
        JOIN esl_connections AS connection ON connection.id = $3::uuid AND connection.company_id = product.company_id AND connection.status = 'active'
        JOIN esl_providers AS provider ON provider.id = connection.provider_id AND provider.active
        JOIN esl_store_mappings AS mapping ON mapping.connection_id = connection.id AND mapping.company_id = product.company_id
          AND mapping.store_id = $4::uuid AND mapping.external_id = $5 AND mapping.status = 'active'
        JOIN stores AS store ON store.id = mapping.store_id AND store.company_id = product.company_id AND store.status = 'active'
        LEFT JOIN LATERAL (
          SELECT event.published_amount
          FROM price_publication_events AS event
          WHERE event.company_id = product.company_id AND event.product_id = product.id
            AND event.connection_id = connection.id
            AND event.store_id IS NOT DISTINCT FROM mapping.store_id
            AND event.correlation_id = $6
            AND event.status = 'publication_processing'
          ORDER BY event.created_at DESC
          LIMIT 1
        ) AS publication ON TRUE
        WHERE product.id = $1::uuid AND product.company_id = $2::uuid AND product.status = 'active'
          AND (product.store_id IS NULL OR product.store_id = mapping.store_id)
      `, [job.product_id, job.company_id, job.connection_id, job.store_id, job.external_store_id, job.correlation_id])).rows[0];
      if (!target) throw syncError('PROVIDER_TARGET_INACTIVE');
      const adapter = registry.list().find((entry) => entry.adapterKey === target.adapterKey && entry.simulated !== true);
      if (!effectiveCapabilities(adapter, target.providerCapabilities, target.capabilityOverrides).products) throw syncError('CAPABILITY_NOT_SUPPORTED');
      if (adapter.productPublicationIdempotent !== true) throw syncError('PRODUCT_RETRY_NOT_SUPPORTED');
      const pending = await client.query(`
        SELECT 1 FROM product_label_bindings WHERE company_id = $1::uuid AND product_id = $2::uuid AND connection_id = $3::uuid
          AND (status = 'pending' OR (status = 'active' AND metadata ? 'pendingUnbindId')) LIMIT 1
      `, [job.company_id, job.product_id, job.connection_id]);
      const assigning = await client.query(`SELECT 1 FROM esl_label_resource_operations WHERE company_id = $1 AND product_id = $2
        AND connection_id = $3 AND status IN ('queued','sending','unknown') LIMIT 1`, [job.company_id, job.product_id, job.connection_id]);
      if (pending.rowCount || assigning.rowCount) { await finish(client, job, null, true); return 1; }
      const connection = { id: job.connection_id, companyId: job.company_id, config: target.connectionConfig, secretVersion: target.secretVersion };
      const productRow = target.publishedPrice === null || target.publishedPrice === undefined
        ? target
        : { ...target, price: target.publishedPrice };
      const product = fromRow(productRow);
      const externalId = await reserveProductIdentity(client, { companyId: job.company_id, connectionId: job.connection_id, externalStoreId: job.external_store_id, product, adapter });
      const receipt = await adapter.publishProduct({ connection, companyId: job.company_id, connectionId: job.connection_id,
        externalStoreId: job.external_store_id, product, idempotencyKey: `product-sync:${job.id}:${job.revision}` });
      validateProductReceipt(receipt, { externalId, connectionId: job.connection_id });
      const labels = (await client.query(`
        SELECT COALESCE(binding.metadata->>'externalLabelId', label.display_code) AS "displayCode"
        FROM product_label_bindings AS binding
        JOIN labels AS label ON label.id = binding.label_id AND label.company_id = binding.company_id AND label.connection_id = binding.connection_id
        WHERE binding.company_id = $1::uuid AND binding.product_id = $2::uuid AND binding.connection_id = $3::uuid
          AND binding.status = 'active' AND label.store_id = $4::uuid
          AND COALESCE(binding.metadata->>'externalStoreId', $5) = $5
      `, [job.company_id, job.product_id, job.connection_id, job.store_id, job.external_store_id])).rows;
      if (labels.length) {
        if (typeof adapter.refreshLabels !== 'function') {
          if (adapter.productUpdatesRefreshLabels !== true) throw syncError('REFRESH_NOT_SUPPORTED');
        } else {
          for (let offset = 0; offset < labels.length; offset += 100) {
            const batch = labels.slice(offset, offset + 100);
            const refreshed = await adapter.refreshLabels({ connection, externalStoreId: job.external_store_id, labels: batch });
            if (refreshed?.refreshed !== batch.length) throw syncError('REFRESH_NOT_CONFIRMED');
          }
        }
      }
      await client.query(`
        INSERT INTO esl_resource_mappings (id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata)
        VALUES ($1::uuid, $2::uuid, $3::uuid, 'product', $4::uuid, $5, $6, $7::jsonb)
        ON CONFLICT (connection_id, resource_type, local_id, external_store_id) DO UPDATE SET
          external_id = EXCLUDED.external_id, metadata = EXCLUDED.metadata, updated_at = NOW()
      `, [randomUUID(), job.company_id, job.connection_id, job.product_id, receipt.externalId, job.external_store_id,
        JSON.stringify({ fingerprint: productFingerprint(product, job.external_store_id), simulated: false })]);
      await finish(client, job);
      return 1;
    } catch (error) {
      if (!job) throw error;
      await finish(client, job, error);
      logger.error('Product target synchronization failed', { jobId: job.id, correlationId: job.correlation_id, code: error.code ?? error.name });
      return 1;
    } finally {
      try { if (locked) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [job.id]); }
      finally { client.release(); }
    }
  }

  return Object.freeze({ schedule, enqueue, updatePrice, importProductsFile, importProductRows, status, retry, processBatch });
}

module.exports = { createProductSyncService };
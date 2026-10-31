'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');
const { productFingerprint } = require('../production/product-fingerprint');
const { reserveProductIdentity, validateProductReceipt } = require('../production/product-identity');

const keyFor = (key, id) => createHash('sha256').update(`${key}:${id}`).digest('hex');

async function transaction(database, execute) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const result = await execute(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (rollbackError) {
      console.error('Simulator binding rollback failed', { name: rollbackError.name });
    }
    throw error;
  } finally { client.release(); }
}

// mode 'demo' only ever drives simulators; 'production' only ever drives real adapters.
function createSimulatorBindingService({ database, registry, mode = 'demo', outbox = false, productSync = null }) {
  const wantSimulated = mode !== 'production';
  const adapterFor = (row) => registry.list().find((adapter) => adapter.adapterKey === row.adapterKey && (adapter.simulated === true) === wantSimulated);
  const connectionContext = (row) => ({
    id: row.connectionId, companyId: row.companyId, secretVersion: row.secretVersion, config: row.connectionConfig ?? {},
  });
  const replay = (operation, productId) => {
    const payload = operation.redacted_payload ?? {};
    if (productId && payload.productId !== productId) {
      return { status: 'rejected', code: 'IDEMPOTENCY_CONFLICT' };
    }
    if (operation.status === 'failed') return { status: 'rejected', code: operation.normalized_code ?? 'RECONCILED_NOT_APPLIED', bindingId: payload.bindingId, replayed: true };
    return operation.status === 'succeeded'
      ? { status: 'succeeded', bindingId: payload.bindingId, replayed: true }
      : { status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN', bindingId: payload.bindingId, replayed: true };
  };

  async function logReservation(client, { operationId, companyId, connectionId, providerCode, type, localId, key, correlationId, payload }) {
    await client.query(`
      INSERT INTO esl_operation_logs (
        id, company_id, connection_id, operation_type, resource_type, local_id,
        idempotency_key, correlation_id, status, redacted_payload, started_at, provider_code
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'binding', $5::uuid, $6, $7, 'pending', $8::jsonb, NOW(), $9)
    `, [operationId, companyId, connectionId, type, localId, key, correlationId, JSON.stringify(payload), providerCode]);
  }

  // Written in the reservation transaction so a queued operation can never exist without its reservation.
  async function enqueue(client, { companyId, connectionId, operationId, kind, payload }) {
    await client.query(`
      INSERT INTO esl_outbox (id, company_id, connection_id, operation_id, kind, payload)
      VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::jsonb)
    `, [randomUUID(), companyId, connectionId, operationId, kind, JSON.stringify(payload)]);
  }

  async function unknown(operationId, error, correlationId) {
    console.error('Simulator operation outcome requires reconciliation', {
      operationId, correlationId, name: error.name, code: error.code,
    });
    // Keep the reservation: an exception may have happened after the external operation succeeded.
    await database.query(`
      UPDATE esl_operation_logs SET normalized_code = 'OPERATION_OUTCOME_UNKNOWN',
        message = 'Outcome requires reconciliation; automatic retry is disabled'
      WHERE id = $1::uuid AND status = 'pending'
    `, [operationId]);
  }

  async function requirePendingOperation(client, operationId) {
    const operation = await client.query("SELECT id FROM esl_operation_logs WHERE id = $1::uuid AND status = 'pending' FOR UPDATE", [operationId]);
    if (!operation.rowCount) throw Object.assign(new Error('Provider response arrived after operation settlement'), { code: 'STALE_PROVIDER_OPERATION', outcomeUnknown: true });
  }

  async function bind({ companyId, productId, labelId, idempotencyKey, correlationId }) {
    const key = keyFor(idempotencyKey, labelId);
    const reservation = await transaction(database, async (client) => {
      const found = await client.query(`
        SELECT label.id::text, label.display_code AS "displayCode", label.status AS "labelStatus",
               label.connection_id::text AS "connectionId", label.store_id::text AS "storeId",
               connection.name AS "connectionName", connection.status AS "connectionStatus",
               provider.adapter_key AS "adapterKey", provider.active AS "providerEnabled",
               provider.code AS "providerCode", provider.display_name AS "providerName",
               provider.capabilities AS "providerCapabilities", connection.capability_overrides AS "capabilityOverrides",
               mapping.external_id AS "externalStoreId",
               connection.config AS "connectionConfig", connection.secret_version AS "secretVersion",
               identity.external_id AS "externalLabelId"
        FROM labels AS label
        JOIN esl_connections AS connection ON connection.id = label.connection_id AND connection.company_id = label.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN esl_store_mappings AS mapping ON mapping.connection_id = label.connection_id
          AND mapping.store_id = label.store_id AND mapping.company_id = label.company_id AND mapping.status = 'active'
        LEFT JOIN stores AS store ON store.id = label.store_id AND store.company_id = label.company_id
        LEFT JOIN esl_resource_mappings AS identity ON identity.connection_id = label.connection_id
          AND identity.company_id = label.company_id AND identity.local_id = label.id AND identity.resource_type = 'label'
          AND identity.external_store_id = mapping.external_id
        WHERE label.id = $1::uuid AND label.company_id = $2::uuid AND (store.status = 'active' OR label.store_id IS NULL)
        FOR UPDATE OF label
        FOR SHARE OF connection, provider
      `, [labelId, companyId]);
      const label = found.rows[0];
      if (label) label.companyId = companyId;
      if (!label) return { result: { labelId, status: 'rejected', code: 'LABEL_NOT_FOUND' } };
      const result = {
        labelId, displayCode: label.displayCode, connectionId: label.connectionId,
        connectionName: label.connectionName, providerCode: label.providerCode, providerName: label.providerName,
      };
      const prior = await client.query(`
        SELECT status, redacted_payload, normalized_code FROM esl_operation_logs
        WHERE company_id = $1::uuid AND idempotency_key = $2 AND operation_type = 'bind'
      `, [companyId, key]);
      if (prior.rows[0]) return { result: { ...result, ...replay(prior.rows[0], productId) } };

      const productResult = await client.query(`
        SELECT id::text, store_id::text AS "storeId", sku, gtin, title, price::float8 AS price, currency,
               original_price::float8 AS "originalPrice", promotion_text AS "promotionText", unit_name AS "unitName",
               attr_category AS "attrCategory", attr_name AS "attrName", cust_features AS "custFeatures"
        FROM products WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active' FOR SHARE
      `, [productId, companyId]);
      const product = productResult.rows[0];
      const adapter = adapterFor(label);
      const caps = effectiveCapabilities(adapter, label.providerCapabilities, label.capabilityOverrides);
      let code;
      if (!product) code = 'PRODUCT_NOT_FOUND';
      else if (!adapter || !label.providerEnabled || label.connectionStatus !== 'active') code = 'PROVIDER_CONNECTION_INACTIVE';
      else if (!caps.bindings || !caps.products) code = 'CAPABILITY_NOT_SUPPORTED';
      else if (!label.storeId || !label.externalStoreId) code = 'STORE_MAPPING_MISSING';
      else if (product.storeId && product.storeId !== label.storeId) code = 'PRODUCT_STORE_MISMATCH';
      else if (label.labelStatus !== 'available') code = 'LABEL_NOT_AVAILABLE';
      if (code) return { result: { ...result, status: 'rejected', code } };
      const active = await client.query(`
        SELECT id FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active') LIMIT 1
      `, [labelId]);
      if (active.rows.length) return { result: { ...result, status: 'rejected', code: 'LABEL_HAS_ACTIVE_BINDING' } };

      const bindingId = randomUUID();
      const operationId = randomUUID();
      // Legacy seeded simulator inventory predates identity mappings. Only a simulated adapter
      // may establish this identity from its own current inventory, never from another connection.
      const externalLabelId = label.externalLabelId ?? label.displayCode;
      const metadata = {
        simulated: wantSimulated, storeId: label.storeId, externalStoreId: label.externalStoreId,
        externalLabelId, displayCode: label.displayCode,
      };
      await client.query(`
        INSERT INTO product_label_bindings (
          id, company_id, connection_id, label_id, product_id, status, last_operation_id, metadata
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'pending', $6::uuid, $7::jsonb)
      `, [bindingId, companyId, label.connectionId, labelId, productId, operationId, JSON.stringify(metadata)]);
      await logReservation(client, { operationId, companyId, connectionId: label.connectionId, type: 'bind',
        providerCode: label.providerCode, localId: bindingId, key, correlationId, payload: { productId, labelId, bindingId, ...metadata } });
      if (outbox) {
        await enqueue(client, {
          companyId, connectionId: label.connectionId, operationId, kind: 'bind',
          payload: {
            kind: 'bind', companyId, productId, labelId, bindingId, operationId, key, correlationId, metadata, product,
            adapterKey: label.adapterKey, result,
            connection: { connectionId: label.connectionId, companyId, secretVersion: label.secretVersion, connectionConfig: label.connectionConfig },
          },
        });
      }
      return { label, product, adapter, bindingId, operationId, key, metadata, result };
    });
    if (!reservation.operationId) return reservation.result;
    if (outbox) return { ...reservation.result, bindingId: reservation.bindingId, status: 'pending', code: 'OPERATION_QUEUED' };
    return executeBind({ companyId, productId, labelId, correlationId, ...reservation });
  }

  async function executeBind({ companyId, productId, labelId, correlationId, label, product, adapter, bindingId, operationId, key, metadata, result, deferRetryable = false }) {
    const fingerprint = productFingerprint(product, metadata.externalStoreId);
    let expectedExternalId;
    let providerTouched = false;
    const publish = async () => {
      providerTouched = true;
      const mapped = await adapter.publishProduct({
        connection: connectionContext(label),
        companyId, connectionId: label.connectionId, externalStoreId: metadata.externalStoreId,
        product, idempotencyKey: key,
      });
      if (!mapped || typeof mapped.externalId !== 'string' || !mapped.externalId) throw new Error('Invalid product mapping result');
      if (!wantSimulated) validateProductReceipt(mapped, { externalId: expectedExternalId, connectionId: label.connectionId });
      await database.query(`
        INSERT INTO esl_resource_mappings (
          id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'product', $4::uuid, $5, $6, $7::jsonb)
        ON CONFLICT (connection_id, resource_type, local_id, external_store_id) DO UPDATE SET
          external_id = EXCLUDED.external_id, external_store_id = EXCLUDED.external_store_id,
          metadata = esl_resource_mappings.metadata || EXCLUDED.metadata, updated_at = NOW()
      `, [randomUUID(), companyId, label.connectionId, productId, mapped.externalId, metadata.externalStoreId,
        JSON.stringify({ simulated: wantSimulated, fingerprint })]);
    };
    const bindLabel = () => {
      providerTouched = true;
      return adapter.bindLabel({
      connection: connectionContext(label),
      companyId, connectionId: label.connectionId, externalStoreId: metadata.externalStoreId,
      label: { id: labelId, displayCode: metadata.externalLabelId }, product, idempotencyKey: key,
      });
    };
    try {
      if (!wantSimulated) expectedExternalId = await reserveProductIdentity(database, { companyId, connectionId: label.connectionId,
        externalStoreId: metadata.externalStoreId, product, adapter });
      // Like V1, an item the provider already holds unchanged is bound directly, saving a round trip.
      const current = await database.query(`
        SELECT metadata->>'fingerprint' AS fingerprint FROM esl_resource_mappings
        WHERE connection_id = $1::uuid AND resource_type = 'product' AND local_id = $2::uuid AND external_store_id = $3
      `, [label.connectionId, productId, metadata.externalStoreId]);
      const published = current.rows[0]?.fingerprint === fingerprint;
      if (!published) await publish();
      let outcome;
      try {
        outcome = await bindLabel();
      } catch (error) {
        // A definitive rejection means nothing changed remotely; the item may have been removed at the
        // provider since it was last published, so publish it and bind once more.
        if (!published || !error?.code || error.outcomeUnknown) throw error;
        await publish();
        outcome = await bindLabel();
      }
      if (outcome?.status !== 'bound') throw new Error('Binding outcome not confirmed');
      await transaction(database, async (client) => {
        await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [labelId]);
        await requirePendingOperation(client, operationId);
        const finalized = await client.query(`
          UPDATE product_label_bindings SET status = 'active', bound_at = NOW(), updated_at = NOW(),
            metadata = metadata || $3::jsonb
          WHERE id = $1::uuid AND last_operation_id = $2::uuid AND status = 'pending'
          RETURNING id
        `, [bindingId, operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
        if (!finalized.rowCount) throw Object.assign(new Error('Binding reservation is no longer current'), { code: 'STALE_PROVIDER_OPERATION', outcomeUnknown: true });
        await client.query(`
          UPDATE labels SET status = 'bound', updated_at = NOW() WHERE id = $1::uuid AND connection_id = $2::uuid
        `, [labelId, label.connectionId]);
        await client.query(`
          UPDATE esl_operation_logs SET status = 'succeeded', normalized_code = 'OK', completed_at = NOW(),
            redacted_payload = redacted_payload || $2::jsonb
          WHERE id = $1::uuid AND status = 'pending'
        `, [operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
        if (productSync) await productSync.schedule(client, { companyId, productIds: [productId], correlationId });
      });
      return { ...result, bindingId, status: 'succeeded' };
    } catch (error) {
      if (!providerTouched && error.retryable === false && error.outcomeUnknown === false) {
        await transaction(database, async (client) => {
          await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [labelId]);
          await client.query(`UPDATE product_label_bindings SET status = 'failed', last_error_code = $3, updated_at = NOW()
            WHERE id = $1::uuid AND last_operation_id = $2::uuid AND status = 'pending'`, [bindingId, operationId, error.code]);
          await client.query(`UPDATE esl_operation_logs SET status = 'failed', normalized_code = $2, completed_at = NOW()
            WHERE id = $1::uuid AND status = 'pending'`, [operationId, error.code]);
        });
        return { ...result, bindingId, status: 'rejected', code: error.code };
      }
      if (deferRetryable && error.retryable && !error.outcomeUnknown) throw error;
      await unknown(operationId, error, correlationId);
      return { ...result, bindingId, status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' };
    }
  }

  async function unbind({ companyId, bindingId, idempotencyKey, correlationId }) {
    const key = keyFor(idempotencyKey ?? `legacy-unbind:${bindingId}`, bindingId);
    const reservation = await transaction(database, async (client) => {
      const found = await client.query(`
        SELECT binding.id::text, binding.status, binding.company_id::text AS "companyId",
               binding.connection_id::text AS "connectionId", binding.label_id::text AS "labelId",
               binding.metadata, label.display_code AS "displayCode", label.store_id::text AS "storeId",
               connection.status AS "connectionStatus", provider.adapter_key AS "adapterKey",
               provider.code AS "providerCode",
               provider.active AS "providerEnabled", provider.capabilities AS "providerCapabilities",
               connection.capability_overrides AS "capabilityOverrides",                mapping.external_id AS "externalStoreId",
                              connection.config AS "connectionConfig", connection.secret_version AS "secretVersion"
                       FROM product_label_bindings AS binding
        JOIN labels AS label ON label.id = binding.label_id AND label.company_id = binding.company_id
        JOIN esl_connections AS connection ON connection.id = binding.connection_id AND connection.company_id = binding.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN esl_store_mappings AS mapping ON mapping.connection_id = binding.connection_id
          AND mapping.store_id = COALESCE((binding.metadata->>'storeId')::uuid, label.store_id)
          AND mapping.company_id = binding.company_id AND mapping.status = 'active'
        WHERE binding.id = $1::uuid AND binding.company_id = $2::uuid
        FOR UPDATE OF label, binding
        FOR SHARE OF connection, provider
      `, [bindingId, companyId]);
      const binding = found.rows[0];
      if (!binding) return { result: { problem: [404, 'BINDING_NOT_FOUND', 'Binding not found'] } };
      const base = { bindingId, labelId: binding.labelId };
      const prior = await client.query(`
        SELECT status, redacted_payload FROM esl_operation_logs
        WHERE company_id = $1::uuid AND idempotency_key = $2 AND operation_type = 'unbind'
      `, [companyId, key]);
      if (prior.rows[0]) {
        const previous = replay(prior.rows[0]);
        return { result: { ...base, ...previous, status: previous.status === 'succeeded' ? 'unbound' : previous.status } };
      }
      if (binding.status === 'unbound') return { result: { ...base, status: 'unbound', replayed: true } };
      if (!wantSimulated && (await client.query("SELECT 1 FROM esl_label_resource_operations WHERE binding_id = $1::uuid AND status IN ('queued','sending','unknown')", [bindingId])).rowCount) {
        return { result: { problem: [409, 'LABEL_OPERATION_PENDING', 'A resource assignment must settle before unbinding'] } };
      }
      if (binding.status !== 'active' || binding.metadata?.pendingUnbindId) {
        return { result: { ...base, status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' } };
      }
      const adapter = adapterFor(binding);
      if (!adapter || !binding.providerEnabled || binding.connectionStatus !== 'active') {
        return { result: { problem: [409, 'PROVIDER_CONNECTION_INACTIVE', 'Connection is not available'] } };
      }
      if (!effectiveCapabilities(adapter, binding.providerCapabilities, binding.capabilityOverrides).unbinding) {
        return { result: { problem: [409, 'CAPABILITY_NOT_SUPPORTED', 'Provider cannot unbind labels'] } };
      }
      // New bindings pin the exact original store and external label identity. Legacy simulator
      // bindings may use the original connection's still-active store mapping.
      const metadata = binding.metadata ?? {};
      const externalStoreId = metadata.externalStoreId ?? binding.externalStoreId;
      if (!externalStoreId || !binding.externalStoreId) return { result: { problem: [409, 'STORE_MAPPING_MISSING', 'Original active store mapping is missing'] } };
      const operationId = randomUUID();
      await client.query(`
        UPDATE product_label_bindings SET metadata = metadata || $2::jsonb, updated_at = NOW()
        WHERE id = $1::uuid
      `, [bindingId, JSON.stringify({ pendingUnbindId: operationId })]);
      await logReservation(client, { operationId, companyId, connectionId: binding.connectionId, type: 'unbind',
        providerCode: binding.providerCode, localId: bindingId, key, correlationId, payload: { bindingId, labelId: binding.labelId, externalStoreId } });
      binding.companyId = companyId;
      if (outbox) {
        await enqueue(client, {
          companyId, connectionId: binding.connectionId, operationId, kind: 'unbind',
          payload: {
            kind: 'unbind', companyId, bindingId, operationId, key, correlationId, externalStoreId, base, adapterKey: binding.adapterKey,
            binding: {
              connectionId: binding.connectionId, companyId, labelId: binding.labelId, displayCode: binding.displayCode,
              metadata: binding.metadata, secretVersion: binding.secretVersion, connectionConfig: binding.connectionConfig,
            },
          },
        });
      }
      return { binding, adapter, operationId, externalStoreId, base, key };
    });
    if (!reservation.operationId) return reservation.result;
    if (outbox) return { ...reservation.base, status: 'pending', code: 'OPERATION_QUEUED' };
    return executeUnbind({ companyId, bindingId, correlationId, ...reservation });
  }

  async function executeUnbind({ companyId, bindingId, correlationId, binding, adapter, operationId, externalStoreId, base, key, deferRetryable = false }) {
    try {
      const outcome = await adapter.unbindLabel({
        connection: connectionContext(binding),
        companyId, connectionId: binding.connectionId, externalStoreId,
        label: { id: binding.labelId, displayCode: binding.metadata?.externalLabelId ?? binding.displayCode }, idempotencyKey: key,
      });
      if (outcome?.status !== 'unbound') throw new Error('Unbinding outcome not confirmed');
      await transaction(database, async (client) => {
        await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [binding.labelId]);
        await requirePendingOperation(client, operationId);
        const finalized = await client.query(`
          UPDATE product_label_bindings SET status = 'unbound', unbound_at = NOW(), updated_at = NOW(),
            metadata = metadata - 'pendingUnbindId'
          WHERE id = $1::uuid AND status = 'active' AND metadata->>'pendingUnbindId' = $2 RETURNING id
        `, [bindingId, operationId]);
        if (!finalized.rowCount) throw Object.assign(new Error('Unbinding reservation is no longer current'), { code: 'STALE_PROVIDER_OPERATION', outcomeUnknown: true });
        await client.query(`
          UPDATE labels SET status = 'available', updated_at = NOW()
          WHERE id = $1::uuid AND connection_id = $2::uuid AND NOT EXISTS (
            SELECT 1 FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active')
          )
        `, [binding.labelId, binding.connectionId]);
        await client.query(`
          UPDATE esl_operation_logs SET status = 'succeeded', normalized_code = 'OK', completed_at = NOW(),
            redacted_payload = redacted_payload || $2::jsonb
          WHERE id = $1::uuid AND status = 'pending'
        `, [operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
      });
      return { ...base, status: 'unbound' };
    } catch (error) {
      if (deferRetryable && error.retryable && !error.outcomeUnknown) throw error;
      await unknown(operationId, error, correlationId);
      return { ...base, status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' };
    }
  }

  // Runs a queued operation from its outbox payload. Secret version and config are re-read so a credential
  // change made while the job was queued is honoured. Rethrows only retryable errors that provably did not
  // reach the provider; everything else is recorded as an unknown outcome for reconciliation.
  async function executeQueued(payload) {
    const fresh = (await database.query(
      `SELECT connection.secret_version AS "secretVersion", connection.config AS "connectionConfig",
        provider.capabilities AS "providerCapabilities", provider.adapter_key AS "adapterKey", connection.capability_overrides AS "capabilityOverrides"
       FROM esl_connections AS connection
       JOIN companies AS company ON company.id = connection.company_id AND company.status = 'active'
       JOIN esl_providers AS provider ON provider.id = connection.provider_id AND provider.active
       WHERE connection.id = $1::uuid AND connection.company_id = $2::uuid AND connection.status = 'active'`,
      [payload.kind === 'bind' ? payload.connection.connectionId : payload.binding.connectionId, payload.companyId],
    )).rows[0];
    const adapter = adapterFor({ adapterKey: payload.adapterKey });
    const capabilities = effectiveCapabilities(adapter, fresh?.providerCapabilities, fresh?.capabilityOverrides);
    if (!fresh || !adapter || fresh.adapterKey !== payload.adapterKey || (payload.kind === 'bind' ? !capabilities.products || !capabilities.bindings : !capabilities.unbinding)) {
      await markUnknown(payload.operationId, { name: 'QueuedOperationError', code: 'PROVIDER_CONNECTION_INACTIVE' }, payload.correlationId);
      return { status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' };
    }
    const original = payload.kind === 'bind' ? payload.metadata : { externalStoreId: payload.externalStoreId, storeId: payload.binding.metadata?.storeId };
    const mapping = await database.query(`SELECT 1 FROM esl_store_mappings AS mapping
      JOIN stores AS store ON store.id = mapping.store_id AND store.company_id = mapping.company_id AND store.status = 'active'
      WHERE mapping.connection_id = $1::uuid AND mapping.company_id = $2::uuid AND mapping.external_id = $3
        AND ($4::uuid IS NULL OR mapping.store_id = $4::uuid) AND mapping.status = 'active'`,
    [payload.kind === 'bind' ? payload.connection.connectionId : payload.binding.connectionId, payload.companyId, original.externalStoreId, original.storeId ?? null]);
    if (!mapping.rowCount) {
      await markUnknown(payload.operationId, { name: 'QueuedOperationError', code: 'STORE_MAPPING_MISSING' }, payload.correlationId);
      return { status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' };
    }
    if (payload.kind === 'bind') {
      return executeBind({
        companyId: payload.companyId, productId: payload.productId, labelId: payload.labelId, correlationId: payload.correlationId,
        label: { ...payload.connection, ...fresh }, product: payload.product, adapter, bindingId: payload.bindingId,
        operationId: payload.operationId, key: payload.key, metadata: payload.metadata, result: payload.result, deferRetryable: true,
      });
    }
    return executeUnbind({
      companyId: payload.companyId, bindingId: payload.bindingId, correlationId: payload.correlationId,
      binding: { ...payload.binding, ...fresh }, adapter, operationId: payload.operationId, externalStoreId: payload.externalStoreId,
      base: payload.base, key: payload.key, deferRetryable: true,
    });
  }

  const markUnknown = (operationId, error, correlationId) => unknown(operationId, error, correlationId);

  return { bind, unbind, executeQueued, markUnknown };
}

module.exports = { createSimulatorBindingService, transaction };

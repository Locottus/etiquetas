'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');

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

function createSimulatorBindingService({ database, registry }) {
  const adapterFor = (row) => registry.list().find((adapter) => adapter.adapterKey === row.adapterKey && adapter.simulated === true);
  const replay = (operation, productId) => {
    const payload = operation.redacted_payload ?? {};
    if (productId && payload.productId !== productId) {
      return { status: 'rejected', code: 'IDEMPOTENCY_CONFLICT' };
    }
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
      if (!label) return { result: { labelId, status: 'rejected', code: 'LABEL_NOT_FOUND' } };
      const result = {
        labelId, displayCode: label.displayCode, connectionId: label.connectionId,
        connectionName: label.connectionName, providerCode: label.providerCode, providerName: label.providerName,
      };
      const prior = await client.query(`
        SELECT status, redacted_payload FROM esl_operation_logs
        WHERE company_id = $1::uuid AND idempotency_key = $2 AND operation_type = 'bind'
      `, [companyId, key]);
      if (prior.rows[0]) return { result: { ...result, ...replay(prior.rows[0], productId) } };

      const productResult = await client.query(`
        SELECT id::text, store_id::text AS "storeId", sku, gtin, title, price::float8 AS price, currency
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
        simulated: true, storeId: label.storeId, externalStoreId: label.externalStoreId,
        externalLabelId, displayCode: label.displayCode,
      };
      await client.query(`
        INSERT INTO product_label_bindings (
          id, company_id, connection_id, label_id, product_id, status, last_operation_id, metadata
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'pending', $6::uuid, $7::jsonb)
      `, [bindingId, companyId, label.connectionId, labelId, productId, operationId, JSON.stringify(metadata)]);
      await logReservation(client, { operationId, companyId, connectionId: label.connectionId, type: 'bind',
        providerCode: label.providerCode, localId: bindingId, key, correlationId, payload: { productId, labelId, bindingId, ...metadata } });
      return { label, product, adapter, bindingId, operationId, key, metadata, result };
    });
    if (!reservation.operationId) return reservation.result;

    const { label, product, adapter, bindingId, operationId, metadata, result } = reservation;
    try {
      const mapped = await adapter.publishProduct({
        companyId, connectionId: label.connectionId, externalStoreId: metadata.externalStoreId,
        product, idempotencyKey: key,
      });
      if (!mapped || typeof mapped.externalId !== 'string' || !mapped.externalId) throw new Error('Invalid product mapping result');
      await database.query(`
        INSERT INTO esl_resource_mappings (
          id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'product', $4::uuid, $5, $6, '{"simulated":true}'::jsonb)
        ON CONFLICT (connection_id, resource_type, local_id) DO UPDATE SET
          external_id = EXCLUDED.external_id, external_store_id = EXCLUDED.external_store_id, updated_at = NOW()
      `, [randomUUID(), companyId, label.connectionId, productId, mapped.externalId, metadata.externalStoreId]);
      const outcome = await adapter.bindLabel({
        companyId, connectionId: label.connectionId, externalStoreId: metadata.externalStoreId,
        label: { id: labelId, displayCode: metadata.externalLabelId }, product, idempotencyKey: key,
      });
      if (outcome?.status !== 'bound') throw new Error('Binding outcome not confirmed');
      await transaction(database, async (client) => {
        await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [labelId]);
        await client.query(`
          UPDATE product_label_bindings SET status = 'active', bound_at = NOW(), updated_at = NOW(),
            metadata = metadata || $3::jsonb
          WHERE id = $1::uuid AND last_operation_id = $2::uuid AND status = 'pending'
        `, [bindingId, operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
        await client.query(`
          UPDATE labels SET status = 'bound', updated_at = NOW() WHERE id = $1::uuid AND connection_id = $2::uuid
        `, [labelId, label.connectionId]);
        await client.query(`
          UPDATE esl_operation_logs SET status = 'succeeded', normalized_code = 'OK', completed_at = NOW(),
            redacted_payload = redacted_payload || $2::jsonb
          WHERE id = $1::uuid
        `, [operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
      });
      return { ...result, bindingId, status: 'succeeded' };
    } catch (error) {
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
               connection.capability_overrides AS "capabilityOverrides", mapping.external_id AS "externalStoreId"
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
        return { result: { ...base, ...previous, status: previous.status === 'succeeded' ? 'unbound' : 'pending' } };
      }
      if (binding.status === 'unbound') return { result: { ...base, status: 'unbound', replayed: true } };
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
      return { binding, adapter, operationId, externalStoreId, base };
    });
    if (!reservation.operationId) return reservation.result;
    const { binding, adapter, operationId, externalStoreId, base } = reservation;
    try {
      const outcome = await adapter.unbindLabel({
        companyId, connectionId: binding.connectionId, externalStoreId,
        label: { id: binding.labelId, displayCode: binding.metadata?.externalLabelId ?? binding.displayCode }, idempotencyKey: key,
      });
      if (outcome?.status !== 'unbound') throw new Error('Unbinding outcome not confirmed');
      await transaction(database, async (client) => {
        await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [binding.labelId]);
        await client.query(`
          UPDATE product_label_bindings SET status = 'unbound', unbound_at = NOW(), updated_at = NOW(),
            metadata = metadata - 'pendingUnbindId'
          WHERE id = $1::uuid AND metadata->>'pendingUnbindId' = $2
        `, [bindingId, operationId]);
        await client.query(`
          UPDATE labels SET status = 'available', updated_at = NOW()
          WHERE id = $1::uuid AND connection_id = $2::uuid AND NOT EXISTS (
            SELECT 1 FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active')
          )
        `, [binding.labelId, binding.connectionId]);
        await client.query(`
          UPDATE esl_operation_logs SET status = 'succeeded', normalized_code = 'OK', completed_at = NOW(),
            redacted_payload = redacted_payload || $2::jsonb
          WHERE id = $1::uuid
        `, [operationId, JSON.stringify({ providerOperationId: outcome.externalOperationId })]);
      });
      return { ...base, status: 'unbound' };
    } catch (error) {
      await unknown(operationId, error, correlationId);
      return { ...base, status: 'pending', code: 'OPERATION_OUTCOME_UNKNOWN' };
    }
  }

  return { bind, unbind };
}

module.exports = { createSimulatorBindingService, transaction };

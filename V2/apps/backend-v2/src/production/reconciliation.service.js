'use strict';

const { transaction } = require('../demo/simulator-bindings');

const GRACE_MS = 300_000;

// Resolves operations left as OPERATION_OUTCOME_UNKNOWN by asking the provider what it actually holds.
// It only acts on unambiguous evidence; anything else is reported as unresolved for manual review.
function createReconciliationService({ database, registry, graceMs = GRACE_MS, logger = console, productSync = null }) {
  const adapterFor = (adapterKey) => registry.list().find((adapter) => adapter.adapterKey === adapterKey && adapter.simulated !== true);

  async function pendingOperations(companyId, operationId) {
    const result = await database.query(`
      SELECT op.id::text AS "operationId", op.operation_type AS "type", binding.id::text AS "bindingId",
             binding.label_id::text AS "labelId", binding.status AS "bindingStatus",
             binding.metadata AS "bindingMetadata", label.display_code AS "displayCode",
             connection.id::text AS "connectionId", connection.config AS "connectionConfig",
             connection.status AS "connectionStatus", provider.active AS "providerEnabled",
             connection.secret_version AS "secretVersion", provider.adapter_key AS "adapterKey",
             product.id::text AS "productId", product.sku, product.gtin,
             COALESCE(binding.metadata->>'externalStoreId', mapping.external_id) AS "externalStoreId"
      FROM esl_operation_logs AS op
      JOIN product_label_bindings AS binding ON binding.id = op.local_id AND binding.company_id = op.company_id
      JOIN labels AS label ON label.id = binding.label_id AND label.company_id = binding.company_id
      JOIN products AS product ON product.id = binding.product_id AND product.company_id = binding.company_id
      JOIN esl_connections AS connection ON connection.id = binding.connection_id AND connection.company_id = binding.company_id
      JOIN esl_providers AS provider ON provider.id = connection.provider_id
      LEFT JOIN esl_store_mappings AS mapping ON mapping.connection_id = binding.connection_id
        AND mapping.store_id = label.store_id AND mapping.company_id = binding.company_id AND mapping.status = 'active'
      WHERE op.company_id = $1::uuid AND op.status = 'pending'
        AND (op.normalized_code = 'OPERATION_OUTCOME_UNKNOWN' OR (op.normalized_code IS NULL AND NOT EXISTS (
          SELECT 1 FROM esl_outbox WHERE operation_id = op.id AND status IN ('queued', 'leased')
        )))
        AND op.operation_type IN ('bind', 'unbind') AND op.started_at < NOW() - ($2::int * INTERVAL '1 millisecond')
        AND ($3::uuid IS NULL OR op.id = $3::uuid)
      ORDER BY op.started_at
      LIMIT 200
    `, [companyId, graceMs, operationId ?? null]);
    return result.rows;
  }

  async function settle(client, op, { binding, label, operation, code }) {
    await client.query('SELECT id FROM labels WHERE id = $1::uuid FOR UPDATE', [op.labelId]);
    const current = (await client.query(`SELECT binding.last_operation_id::text AS "lastOperationId", binding.metadata
      FROM esl_operation_logs AS operation
      JOIN product_label_bindings AS binding ON binding.id = operation.local_id AND binding.company_id = operation.company_id
      WHERE operation.id = $1::uuid AND operation.status = 'pending' AND binding.id = $2::uuid AND binding.label_id = $3::uuid
      FOR UPDATE OF operation, binding`, [op.operationId, op.bindingId, op.labelId])).rows[0];
    if (!current || (op.type === 'bind' ? current.lastOperationId !== op.operationId : current.metadata?.pendingUnbindId !== op.operationId)) return false;
    if (!(await client.query(binding, [op.bindingId])).rowCount) return false;
    if (label) await client.query(label, [op.labelId]);
    await client.query(`
      UPDATE esl_operation_logs SET status = $2, normalized_code = $3, completed_at = NOW(),
        message = 'Resolved by reconciliation against provider state'
      WHERE id = $1::uuid AND status = 'pending'
    `, [op.operationId, operation, code]);
    if (productSync && op.type === 'bind' && operation === 'succeeded') {
      await productSync.schedule(client, { companyId: op.companyId, productIds: [op.productId], correlationId: `reconcile:${op.operationId}` });
    }
    return true;
  }

  const SQL = {
    confirmBind: {
      binding: "UPDATE product_label_bindings SET status = 'active', bound_at = NOW(), updated_at = NOW() WHERE id = $1::uuid AND status = 'pending'",
      label: "UPDATE labels SET status = 'bound', updated_at = NOW() WHERE id = $1::uuid",
      operation: 'succeeded', code: 'RECONCILED_CONFIRMED',
    },
    releaseBind: {
      binding: "UPDATE product_label_bindings SET status = 'failed', last_error_code = 'RECONCILED_NOT_APPLIED', updated_at = NOW() WHERE id = $1::uuid AND status = 'pending'",
      label: "UPDATE labels SET status = 'available', updated_at = NOW() WHERE id = $1::uuid AND NOT EXISTS (SELECT 1 FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active'))",
      operation: 'failed', code: 'RECONCILED_NOT_APPLIED',
    },
    confirmUnbind: {
      binding: "UPDATE product_label_bindings SET status = 'unbound', unbound_at = NOW(), updated_at = NOW(), metadata = metadata - 'pendingUnbindId' WHERE id = $1::uuid AND status = 'active'",
      label: "UPDATE labels SET status = 'available', updated_at = NOW() WHERE id = $1::uuid",
      operation: 'succeeded', code: 'RECONCILED_CONFIRMED',
    },
    releaseUnbind: {
      binding: "UPDATE product_label_bindings SET metadata = metadata - 'pendingUnbindId', updated_at = NOW() WHERE id = $1::uuid AND status = 'active'",
      label: null,
      operation: 'failed', code: 'RECONCILED_NOT_APPLIED',
    },
  };

  async function reconcile({ companyId, operationId }) {
    const operations = await pendingOperations(companyId, operationId);
    const summary = { checked: operations.length, confirmed: 0, released: 0, unresolved: 0, details: [] };
    const inventories = new Map();

    for (const op of operations) {
      const adapter = adapterFor(op.adapterKey);
      let outcome = 'unresolved';
      let reason = 'ADAPTER_UNAVAILABLE';
      try {
        if (op.connectionStatus !== 'active' || op.providerEnabled !== true) {
          reason = 'PROVIDER_CONNECTION_INACTIVE';
        } else if (adapter?.listLabels && op.externalStoreId) {
          const key = `${op.connectionId}:${op.externalStoreId}`;
          if (!inventories.has(key)) {
            const connection = { id: op.connectionId, companyId, secretVersion: op.secretVersion, config: op.connectionConfig ?? {} };
            const labels = await adapter.listLabels({ connection, externalStoreId: op.externalStoreId });
            inventories.set(key, new Map(labels.map((entry) => [
              entry.displayCode,
              Array.isArray(entry.productExternalIds) && entry.productExternalIds.length > 1 ? entry.productExternalIds : entry.productExternalId,
            ])));
          }
          const inventory = inventories.get(key);
          const expected = adapter.externalProductId({ id: op.productId, sku: op.sku, gtin: op.gtin }, { companyId, connectionId: op.connectionId, externalStoreId: op.externalStoreId });
          const code = op.bindingMetadata?.externalLabelId ?? op.displayCode;
          const actual = inventory.has(code) ? inventory.get(code) : null;
          const isBind = op.type === 'bind';

          let plan = null;
          if (isBind && actual === expected) plan = SQL.confirmBind;
          else if (isBind && actual === null) plan = SQL.releaseBind;
          else if (!isBind && actual === null) plan = SQL.confirmUnbind;
          else if (!isBind && actual === expected) plan = SQL.releaseUnbind;

          if (plan) {
            const settled = await transaction(database, (client) => settle(client, { ...op, companyId }, plan));
            outcome = settled ? plan.code === 'RECONCILED_CONFIRMED' ? 'confirmed' : 'released' : 'unresolved';
            reason = settled ? plan.code : 'STALE_OPERATION';
          } else {
            reason = 'PROVIDER_STATE_CONFLICT';
          }
        } else if (!op.externalStoreId) {
          reason = 'STORE_MAPPING_MISSING';
        }
      } catch (error) {
        reason = error.code ?? error.name;
        logger.error('Reconciliation failed for operation', { operationId: op.operationId, code: reason });
      }
      summary[outcome] += 1;
      summary.details.push({ operationId: op.operationId, bindingId: op.bindingId, type: op.type, outcome, reason });
    }
    return summary;
  }

  async function reconcileAll() {
    const companies = await database.query(`
      SELECT DISTINCT company_id::text AS id FROM esl_operation_logs
      WHERE status = 'pending' AND (normalized_code = 'OPERATION_OUTCOME_UNKNOWN' OR normalized_code IS NULL)
    `);
    const totals = { checked: 0, confirmed: 0, released: 0, unresolved: 0 };
    for (const { id } of companies.rows) {
      const result = await reconcile({ companyId: id });
      for (const key of Object.keys(totals)) totals[key] += result[key];
    }
    return totals;
  }

  return Object.freeze({ reconcile, reconcileAll });
}

module.exports = { createReconciliationService };

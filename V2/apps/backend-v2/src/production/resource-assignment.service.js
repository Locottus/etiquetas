'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');
const { transaction } = require('../demo/simulator-bindings');
const { fromRow } = require('./product-fingerprint');

const activeStates = ['queued', 'sending', 'unknown'];
const failure = (code, status = 409) => Object.assign(new Error(code), { code, status });

function createResourceAssignmentService({ database, registry, logger = console, notifications = null }) {
  const adapterFor = (key) => registry.list().find((adapter) => adapter.adapterKey === key && adapter.simulated !== true);
  const capability = (kind) => kind === 'template' ? 'templateAssignment' : 'accessPointAssignment';
  const context = (row) => ({ id: row.connection_id, companyId: row.company_id, config: row.config, secretVersion: row.secret_version });

  async function resource(client, operation) {
    const table = operation.kind === 'template' ? 'esl_templates' : 'esl_access_points';
    const row = (await client.query(`SELECT * FROM ${table} WHERE id = $1::uuid AND company_id = $2::uuid`, [operation.resource_id, operation.company_id])).rows[0];
    if (!row) throw failure('RESOURCE_NOT_FOUND', 404);
    if (row.connection_id !== operation.connection_id || row.store_id !== operation.store_id) throw failure('RESOURCE_SCOPE_MISMATCH');
    if (operation.kind === 'template' ? !row.enabled : !row.online) throw failure('RESOURCE_UNAVAILABLE');
    return row;
  }

  async function enqueue({ companyId, labelId, kind, resourceId, idempotencyKey, actor, correlationId }) {
    if (!['template', 'accessPoint'].includes(kind)) throw failure('INVALID_RESOURCE_KIND', 400);
    return transaction(database, async (client) => {
      const target = (await client.query(`SELECT label.id,label.company_id,label.connection_id,label.store_id,
        binding.id AS binding_id,binding.product_id,binding.metadata,connection.config,connection.secret_version,
        connection.status AS connection_status,provider.active AS provider_enabled,provider.adapter_key,
        provider.capabilities,connection.capability_overrides,mapping.external_id AS external_store_id,label.display_code
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id AND company.status = 'active'
        JOIN product_label_bindings AS binding ON binding.label_id = label.id AND binding.company_id = label.company_id
          AND binding.connection_id = label.connection_id AND binding.status = 'active'
        JOIN esl_connections AS connection ON connection.id = label.connection_id AND connection.company_id = label.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        JOIN stores AS store ON store.id = label.store_id AND store.company_id = label.company_id AND store.status = 'active'
        JOIN esl_store_mappings AS mapping ON mapping.connection_id = label.connection_id AND mapping.store_id = label.store_id
          AND mapping.company_id = label.company_id AND mapping.status = 'active'
        WHERE label.id = $1::uuid AND label.company_id = $2::uuid FOR UPDATE OF label,binding FOR SHARE OF connection,provider
      `, [labelId, companyId])).rows[0];
      if (!target) throw failure('ACTIVE_LABEL_BINDING_REQUIRED');
      const prior = (await client.query(`SELECT id,status,resource_id FROM esl_label_resource_operations
        WHERE company_id = $1::uuid AND label_id = $2::uuid AND kind = $3 AND idempotency_key = $4`, [companyId, labelId, kind, idempotencyKey])).rows[0];
      if (prior) {
        if (prior.resource_id !== resourceId) throw failure('IDEMPOTENCY_CONFLICT');
        return { id: prior.id, labelId, status: prior.status, replayed: true };
      }
      const adapter = adapterFor(target.adapter_key);
      if (target.connection_status !== 'active' || !target.provider_enabled) throw failure('PROVIDER_CONNECTION_INACTIVE');
      if (!effectiveCapabilities(adapter, target.capabilities, target.capability_overrides)[capability(kind)]) throw failure('CAPABILITY_NOT_SUPPORTED');
      if (target.metadata?.pendingUnbindId || (target.metadata?.externalStoreId && target.metadata.externalStoreId !== target.external_store_id)) throw failure('LABEL_OPERATION_PENDING');
      const operation = { ...target, kind, resource_id: resourceId };
      const selected = await resource(client, operation);
      if (kind === 'template' && adapter.supportedTemplateScenes && !adapter.supportedTemplateScenes.includes(selected.scene_number)) throw failure('TEMPLATE_SCENE_NOT_SUPPORTED');
      const busy = await client.query('SELECT 1 FROM esl_label_resource_operations WHERE label_id = $1::uuid AND status = ANY($2::text[])', [labelId, activeStates]);
      if (busy.rowCount) throw failure('LABEL_OPERATION_PENDING');
      const id = randomUUID();
      const key = createHash('sha256').update(`${kind}:${labelId}:${idempotencyKey}`).digest('hex');
      const externalResourceId = kind === 'template' ? selected.external_id : selected.mac;
      await client.query(`INSERT INTO esl_operation_logs (id,company_id,connection_id,operation_type,resource_type,local_id,idempotency_key,
        correlation_id,status,normalized_code,started_at,redacted_payload)
        VALUES ($1,$2,$3,$4,'label',$5,$6,$7,'pending','OPERATION_QUEUED',NOW(),$8)`,
      [id, companyId, target.connection_id, kind === 'template' ? 'assign_template' : 'assign_access_point', labelId, key, correlationId, JSON.stringify({ resourceId, kind })]);
      await client.query(`INSERT INTO esl_label_resource_operations (id,company_id,connection_id,store_id,label_id,binding_id,product_id,kind,
        resource_id,external_store_id,external_label_id,external_resource_id,idempotency_key,requested_by,correlation_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id, companyId, target.connection_id, target.store_id, labelId, target.binding_id, target.product_id, kind, resourceId,
        target.external_store_id, target.metadata?.externalLabelId ?? target.display_code, externalResourceId, idempotencyKey, actor?.id ?? null, correlationId]);
      return { id, labelId, status: 'queued', replayed: false };
    });
  }

  async function status({ companyId, ids = null, connectionId = null, storeId = null }) {
    return (await database.query(`SELECT id,label_id AS "labelId",resource_id AS "resourceId",kind,status,command_accepted AS "commandAccepted",
      error_code AS "errorCode",correlation_id AS "correlationId" FROM esl_label_resource_operations WHERE company_id = $1::uuid
      AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[])) AND ($3::uuid IS NULL OR connection_id = $3::uuid)
      AND ($4::uuid IS NULL OR store_id = $4::uuid) ORDER BY updated_at DESC,id LIMIT 50`, [companyId, ids, connectionId, storeId])).rows;
  }

  async function targets({ companyId, connectionId, storeId, search = '' }) {
    return (await database.query(`SELECT label.id,label.display_code AS "displayCode",product.title AS "productTitle"
      FROM labels AS label JOIN product_label_bindings AS binding ON binding.label_id = label.id AND binding.company_id = label.company_id
        AND binding.connection_id = label.connection_id AND binding.status = 'active' AND NOT binding.metadata ? 'pendingUnbindId'
      JOIN products AS product ON product.id = binding.product_id AND product.company_id = binding.company_id AND product.status = 'active'
      WHERE label.company_id = $1::uuid AND label.connection_id = $2::uuid AND label.store_id = $3::uuid
        AND (label.display_code ILIKE $4 OR product.title ILIKE $4) ORDER BY label.display_code,label.id LIMIT 50`,
    [companyId, connectionId, storeId, `%${search}%`])).rows;
  }

  async function loadTarget(job) {
    const row = (await database.query(`SELECT product.*,connection.config,connection.secret_version,provider.adapter_key,provider.capabilities,
      connection.capability_overrides FROM products AS product
      JOIN companies AS company ON company.id = product.company_id AND company.status = 'active'
      JOIN esl_connections AS connection ON connection.id = $3 AND connection.company_id = product.company_id AND connection.status = 'active'
      JOIN esl_providers AS provider ON provider.id = connection.provider_id AND provider.active
      JOIN labels AS label ON label.id = $4 AND label.connection_id = connection.id AND label.company_id = product.company_id AND label.store_id = $5
      JOIN stores AS store ON store.id = label.store_id AND store.company_id = product.company_id AND store.status = 'active'
      JOIN esl_store_mappings AS mapping ON mapping.connection_id = connection.id AND mapping.company_id = product.company_id
        AND mapping.store_id = store.id AND mapping.external_id = $6 AND mapping.status = 'active'
      JOIN product_label_bindings AS binding ON binding.id = $7 AND binding.label_id = label.id AND binding.product_id = product.id
        AND binding.connection_id = connection.id AND binding.status = 'active' AND NOT binding.metadata ? 'pendingUnbindId'
      WHERE product.id = $1 AND product.company_id = $2 AND product.status = 'active'`,
    [job.product_id, job.company_id, job.connection_id, job.label_id, job.store_id, job.external_store_id, job.binding_id])).rows[0];
    if (!row) throw failure('PROVIDER_TARGET_INACTIVE');
    const adapter = adapterFor(row.adapter_key);
    if (!effectiveCapabilities(adapter, row.capabilities, row.capability_overrides)[capability(job.kind)]) throw failure('CAPABILITY_NOT_SUPPORTED');
    return { row, adapter, connection: context({ ...row, company_id: job.company_id, connection_id: job.connection_id }) };
  }

  async function reconcile({ companyId, id }) {
    const job = (await database.query("SELECT * FROM esl_label_resource_operations WHERE id = $1 AND company_id = $2 AND status = 'unknown'", [id, companyId])).rows[0];
    if (!job) throw failure('OPERATION_NOT_RECONCILABLE');
    const { adapter, connection } = await loadTarget(job);
    if (typeof adapter.getLabelResourceState !== 'function') throw failure('CAPABILITY_NOT_SUPPORTED');
    const observed = await adapter.getLabelResourceState({ connection, externalStoreId: job.external_store_id, label: { displayCode: job.external_label_id } });
    const expected = job.kind === 'template' ? observed.templateExternalId : observed.accessPointExternalId;
    if (observed.externalLabelCode !== job.external_label_id || expected !== job.external_resource_id) return { id, status: 'unknown', code: 'PROVIDER_STATE_NOT_CONFIRMED' };
    await transaction(database, async (client) => {
      await client.query('SELECT id FROM labels WHERE id = $1 FOR UPDATE', [job.label_id]);
      const changed = await client.query(`UPDATE esl_label_resource_operations SET command_accepted = TRUE,status = 'queued',attempts = 0,
        error_code = NULL,next_attempt_at = NOW(),updated_at = NOW() WHERE id = $1 AND status = 'unknown' RETURNING id`, [id]);
      if (!changed.rowCount) throw failure('STALE_PROVIDER_OPERATION');
      await client.query("UPDATE esl_operation_logs SET normalized_code = 'REFRESH_QUEUED' WHERE id = $1 AND status = 'pending'", [id]);
    });
    return { id, status: 'queued', commandAccepted: true };
  }

  async function complete(job) {
    await transaction(database, async (client) => {
      await client.query('SELECT id FROM labels WHERE id = $1 FOR UPDATE', [job.label_id]);
      const updated = await client.query(`UPDATE esl_label_resource_operations SET status = 'accepted',error_code = NULL,
        lease_token = NULL,lease_until = NULL,updated_at = NOW() WHERE id = $1 AND lease_token = $2 AND status = 'sending' RETURNING id`, [job.id, job.lease_token]);
      if (!updated.rowCount) throw failure('STALE_PROVIDER_OPERATION');
      await client.query(`UPDATE product_label_bindings SET metadata = metadata || $2::jsonb,
        template_local_id = CASE WHEN $3 = 'template' THEN $4::uuid ELSE template_local_id END,updated_at = NOW()
        WHERE id = $1 AND status = 'active'`, [job.binding_id, JSON.stringify({ [job.kind === 'template' ? 'assignedTemplateId' : 'assignedAccessPointId']: job.resource_id }), job.kind, job.resource_id]);
      await client.query("UPDATE esl_operation_logs SET status = 'succeeded',normalized_code = 'OK',completed_at = NOW() WHERE id = $1 AND status = 'pending'", [job.id]);
      await client.query(`INSERT INTO esl_connection_audit_logs (id,company_id,connection_id,event_type,actor_user_id,correlation_id,after_snapshot)
        VALUES ($1,$2,$3,'label_resource_assigned',$4,$5,$6)`, [randomUUID(), job.company_id, job.connection_id, job.requested_by, job.correlation_id,
        JSON.stringify({ labelId: job.label_id, resourceId: job.resource_id, kind: job.kind, providerAccepted: true })]);
    });
  }

  async function processBatch() {
    await transaction(database, async (client) => {
      const expired = (await client.query(`UPDATE esl_label_resource_operations SET status = CASE WHEN command_accepted THEN 'queued' ELSE 'unknown' END,
        error_code = 'LEASE_EXPIRED',lease_token = NULL,lease_until = NULL,updated_at = NOW() WHERE status = 'sending' AND lease_until < NOW() RETURNING id`)).rows;
      for (const row of expired) await client.query("UPDATE esl_operation_logs SET normalized_code = 'OPERATION_OUTCOME_UNKNOWN' WHERE id = $1 AND status = 'pending'", [row.id]);
    });
    const job = (await database.query(`UPDATE esl_label_resource_operations SET status = 'sending',attempts = attempts + 1,
      lease_token = $1,lease_until = NOW() + INTERVAL '2 minutes',updated_at = NOW()
      WHERE id = (SELECT id FROM esl_label_resource_operations WHERE status = 'queued' AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`, [randomUUID()])).rows[0];
    if (!job) return 0;
    let touched = false;
    try {
      const { row, adapter, connection } = await loadTarget(job);
      if (job.requested_by && !(await database.query(`SELECT 1 FROM app_users WHERE id = $1 AND role = 'platform_admin' AND active
        AND valid_from <= NOW() AND (valid_until IS NULL OR valid_until >= NOW())`, [job.requested_by])).rowCount) throw failure('REQUESTOR_INACTIVE');
      const selected = await resource(database, job);
      const label = { displayCode: job.external_label_id };
      if (!job.command_accepted) {
        if (adapter.requiresAssignmentBindingProof) {
          const observed = await adapter.getLabelResourceState({ connection, externalStoreId: job.external_store_id, label });
          const expected = adapter.externalProductId(fromRow(row), { companyId: job.company_id, connectionId: job.connection_id, externalStoreId: job.external_store_id });
          if (observed.externalLabelCode !== job.external_label_id || observed.productExternalIds?.length !== 1 || observed.productExternalIds[0] !== expected) throw failure('PROVIDER_PRODUCT_BINDING_MISMATCH');
        }
        const method = job.kind === 'template' ? 'assignTemplate' : 'assignAccessPoint';
        touched = true;
        const receipt = await adapter[method]({ connection, externalStoreId: job.external_store_id, label, product: fromRow(row),
          template: { externalId: selected.external_id, sceneNumber: selected.scene_number }, accessPoint: { mac: selected.mac }, idempotencyKey: job.id });
        if (receipt?.status !== 'accepted' || receipt.connectionId !== job.connection_id || receipt.externalLabelCode !== job.external_label_id || receipt.externalResourceId !== job.external_resource_id) throw failure('INVALID_PROVIDER_RECEIPT');
        const saved = await database.query("UPDATE esl_label_resource_operations SET command_accepted = TRUE WHERE id = $1 AND lease_token = $2 AND status = 'sending'", [job.id, job.lease_token]);
        if (!saved.rowCount) throw failure('STALE_PROVIDER_OPERATION');
        job.command_accepted = true;
      }
      const refreshed = await adapter.refreshLabels({ connection, externalStoreId: job.external_store_id, labels: [label] });
      if (refreshed?.refreshed !== 1) throw failure('REFRESH_NOT_CONFIRMED');
      await complete(job);
    } catch (error) {
      const retryable = job.command_accepted || (error.retryable === true && error.outcomeUnknown === false);
      const state = retryable && job.attempts < 5 ? 'queued' : job.command_accepted || !touched || error.outcomeUnknown === false ? 'failed' : 'unknown';
      await transaction(database, async (client) => {
        const changed = await client.query(`UPDATE esl_label_resource_operations SET status = $3,error_code = $4,lease_token = NULL,lease_until = NULL,
          next_attempt_at = NOW() + ($5::int * INTERVAL '1 second'),updated_at = NOW() WHERE id = $1 AND lease_token = $2 AND status = 'sending' RETURNING id`,
        [job.id, job.lease_token, state, error.code ?? 'PROVIDER_OUTCOME_UNKNOWN', Math.min(60, 2 ** job.attempts)]);
        if (changed.rowCount) await client.query(`UPDATE esl_operation_logs SET status = $2::varchar,normalized_code = $3,
          completed_at = CASE WHEN $2::varchar = 'failed' THEN NOW() ELSE completed_at END WHERE id = $1 AND status = 'pending'`,
        [job.id, state === 'failed' ? 'failed' : 'pending', state === 'unknown' ? 'OPERATION_OUTCOME_UNKNOWN' : error.code ?? 'RESOURCE_ASSIGNMENT_FAILED']);
      });
      logger.error('Label resource assignment requires attention', { operationId: job.id, code: error.code ?? error.name });
      if (state === 'failed' || state === 'unknown') {
        try {
          await notifications?.publishOperational?.({
            type: 'provisioning.failed',
            eventId: job.id,
            correlationId: job.correlation_id,
            data: {
              operationId: job.id,
              operationStatus: state === 'unknown' ? 'label_assignment_unknown' : 'label_assignment_failed',
              errorCode: error.code ?? 'RESOURCE_ASSIGNMENT_FAILED',
            },
          });
        } catch (notificationError) {
          logger.error('Label assignment failure notification could not be published', {
            operationId: job.id,
            code: notificationError.code ?? notificationError.name,
          });
        }
      }
    }
    return 1;
  }

  return Object.freeze({ enqueue, targets, status, reconcile, processBatch });
}

module.exports = { createResourceAssignmentService };
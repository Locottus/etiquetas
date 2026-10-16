'use strict';

const { randomUUID } = require('node:crypto');

function installSimulatorOnboarding(router, { database, registry, sendProblem, companyCode, uuidPattern }) {
  const invalid = (response, request, detail) => sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid request', detail);
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
  const uuid = (value) => typeof value === 'string' && uuidPattern.test(value);
  const installed = (key) => registry.list().find((entry) => entry.adapterKey === key && entry.simulated === true);

  router.get('/admin/adapters', (request, response) => {
    response.json({ adapters: registry.list().map(({ adapterKey, version, simulated, capabilities }) => ({
      adapterKey, version, simulated: simulated === true, capabilities,
    })) });
  });

  router.get('/admin/stores', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT store.id::text, store.code, store.name FROM stores AS store
        JOIN companies AS company ON company.id = store.company_id
        WHERE company.code = $1 AND company.status = 'active' AND store.status = 'active'
        ORDER BY store.name
      `, [companyCode]);
      response.json({ stores: result.rows });
    } catch (error) { next(error); }
  });

  router.post('/admin/providers', async (request, response, next) => {
    const { code, displayName, adapterKey } = request.body ?? {};
    const adapter = installed(adapterKey);
    if (typeof code !== 'string' || !/^[a-z][a-z0-9_-]{1,59}$/.test(code) || !text(displayName, 140) || !adapter) {
      return invalid(response, request, 'Use a valid provider code, displayName and installed simulated adapterKey.');
    }
    try {
      const result = await database.query(`
        INSERT INTO esl_providers (
          id, code, display_name, adapter_key, adapter_version, config_schema, secret_schema, capabilities, active
        ) VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, TRUE)
        RETURNING id::text, code, display_name AS "displayName", adapter_key AS "adapterKey",
                  adapter_version AS "adapterVersion", active AS enabled, capabilities
      `, [randomUUID(), code, displayName.trim(), adapter.adapterKey, adapter.version,
        JSON.stringify(adapter.configSchema ?? { type: 'object', additionalProperties: false }),
        JSON.stringify(adapter.secretSchema ?? { type: 'object', additionalProperties: false }),
        JSON.stringify(adapter.capabilities)]);
      response.status(201).json({ ...result.rows[0], adapterInstalled: true, simulated: true });
    } catch (error) {
      if (error.code === '23505') return sendProblem(response, request, 409, 'PROVIDER_ALREADY_EXISTS', 'Provider code or adapter is already registered');
      next(error);
    }
  });

  // A single transaction prevents orphan accounts or inventory without a store mapping.
  async function transact(request, response, next, execute) {
    let client;
    try {
      client = await database.connect();
      await client.query('BEGIN');
      const result = await execute(client);
      if (result.problem) {
        await client.query('ROLLBACK');
        return sendProblem(response, request, ...result.problem);
      }
      await client.query('COMMIT');
      response.status(201).json(result);
    } catch (error) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) {
          console.error('Simulator onboarding rollback failed', { correlationId: request.correlationId, name: rollbackError.name });
        }
      }
      if (error.code === '23505') return sendProblem(response, request, 409, 'RESOURCE_ALREADY_EXISTS', 'Connection name or label identity already exists');
      next(error);
    } finally { client?.release(); }
  }

  router.post('/admin/connections', async (request, response, next) => {
    const { providerId, name, storeId, externalStoreId } = request.body ?? {};
    if (!uuid(providerId) || !uuid(storeId) || !text(name, 180) || !text(externalStoreId, 180)) {
      return invalid(response, request, 'providerId, name, storeId and externalStoreId are required.');
    }
    return transact(request, response, next, async (client) => {
      const context = await client.query(`
        SELECT company.id::text AS "companyId", provider.adapter_key AS "adapterKey"
        FROM companies AS company
        JOIN stores AS store ON store.company_id = company.id AND store.id = $2::uuid AND store.status = 'active'
        JOIN esl_providers AS provider ON provider.id = $3::uuid AND provider.active = TRUE
        WHERE company.code = $1 AND company.status = 'active'
        FOR SHARE OF company, store, provider
      `, [companyCode, storeId, providerId]);
      const row = context.rows[0];
      if (!row || !installed(row.adapterKey)) {
        return { problem: [400, 'INVALID_SIMULATOR_CONNECTION', 'An active demo store and enabled simulated provider are required'] };
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`demo-connections:${row.companyId}`]);
      const duplicate = await client.query(`
        SELECT id FROM esl_connections WHERE company_id = $1::uuid AND LOWER(name) = LOWER($2)
      `, [row.companyId, name.trim()]);
      if (duplicate.rows.length) return { problem: [409, 'CONNECTION_ALREADY_EXISTS', 'Connection name already exists'] };
      const id = randomUUID();
      await client.query(`
        INSERT INTO esl_connections (id, company_id, provider_id, name, status, config)
        VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'active', $5::jsonb)
      `, [id, row.companyId, providerId, name.trim(), JSON.stringify({ simulation: true, simulationProfile: 'SIMULATED' })]);
      await client.query(`
        INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id, metadata)
        VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, '{"simulated":true}'::jsonb)
      `, [randomUUID(), row.companyId, id, storeId, externalStoreId.trim()]);
      return { id, name: name.trim(), status: 'active', simulationProfile: 'SIMULATED', providerId, storeId, externalStoreId: externalStoreId.trim() };
    });
  });

  router.post('/admin/labels', async (request, response, next) => {
    const { connectionId, storeId, displayCode } = request.body ?? {};
    if (!uuid(connectionId) || !uuid(storeId) || !text(displayCode, 140)) {
      return invalid(response, request, 'connectionId, storeId and displayCode are required.');
    }
    return transact(request, response, next, async (client) => {
      const context = await client.query(`
        SELECT company.id::text AS "companyId", provider.adapter_key AS "adapterKey", mapping.external_id AS "externalStoreId"
        FROM companies AS company
        JOIN esl_connections AS connection ON connection.company_id = company.id AND connection.id = $2::uuid AND connection.status = 'active'
        JOIN esl_providers AS provider ON provider.id = connection.provider_id AND provider.active = TRUE
        JOIN stores AS store ON store.company_id = company.id AND store.id = $3::uuid AND store.status = 'active'
        JOIN esl_store_mappings AS mapping ON mapping.company_id = company.id AND mapping.connection_id = connection.id
          AND mapping.store_id = store.id AND mapping.status = 'active'
        WHERE company.code = $1 AND company.status = 'active'
        FOR SHARE OF company, connection, provider, store, mapping
      `, [companyCode, connectionId, storeId]);
      const row = context.rows[0];
      if (!row || !installed(row.adapterKey)) {
        return { problem: [400, 'INVALID_SIMULATOR_CONNECTION', 'An active mapped demo simulator connection is required'] };
      }
      const id = randomUUID();
      await client.query(`
        INSERT INTO labels (id, company_id, connection_id, store_id, display_code, status)
        VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 'available')
      `, [id, row.companyId, connectionId, storeId, displayCode.trim()]);
      await client.query(`
        INSERT INTO esl_resource_mappings (id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata)
        VALUES ($1::uuid, $2::uuid, $3::uuid, 'label', $4::uuid, $5, $6, '{"simulated":true}'::jsonb)
      `, [randomUUID(), row.companyId, connectionId, id, displayCode.trim(), row.externalStoreId]);
      return { id, connectionId, storeId, displayCode: displayCode.trim(), status: 'available', simulated: true };
    });
  });

  router.post('/admin/labels/:labelId/enroll-target', async (request, response, next) => {
    const { connectionId, externalId } = request.body ?? {};
    if (!uuid(connectionId) || !text(externalId, 180)) {
      return invalid(response, request, 'connectionId and an explicit externalId (1–180 characters) are required.');
    }
    return transact(request, response, next, async (client) => {
      const found = await client.query(`
        SELECT label.id::text, label.company_id::text AS "companyId",
               label.connection_id::text AS "currentConnectionId", label.store_id::text AS "storeId",
               label.display_code AS "displayCode", label.status
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id
        WHERE label.id = $1::uuid AND company.code = $2 AND company.status = 'active'
        FOR UPDATE OF label
      `, [request.params.labelId, companyCode]);
      const label = found.rows[0];
      if (!label) return { problem: [404, 'RESOURCE_NOT_FOUND', 'Demo label not found'] };
      if (label.currentConnectionId === connectionId) {
        return { problem: [409, 'TARGET_CONNECTION_UNCHANGED', 'Select a different target connection'] };
      }
      const binding = await client.query(
        "SELECT 1 FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active') LIMIT 1",
        [label.id]
      );
      if (binding.rowCount || label.status !== 'available') {
        return { problem: [409, 'LABEL_NOT_AVAILABLE', 'Unbind and resolve pending operations before target enrollment'] };
      }
      const context = await client.query(`
        SELECT provider.adapter_key AS "adapterKey", mapping.external_id AS "externalStoreId"
        FROM esl_connections AS connection
        JOIN esl_providers AS provider ON provider.id = connection.provider_id AND provider.active = TRUE
        JOIN stores AS store ON store.company_id = connection.company_id AND store.id = $3::uuid AND store.status = 'active'
        JOIN esl_store_mappings AS mapping ON mapping.company_id = connection.company_id
          AND mapping.connection_id = connection.id AND mapping.store_id = store.id AND mapping.status = 'active'
        WHERE connection.id = $1::uuid AND connection.company_id = $2::uuid AND connection.status = 'active'
        FOR SHARE OF connection, provider, store, mapping
      `, [connectionId, label.companyId, label.storeId]);
      const target = context.rows[0];
      if (!target || !installed(target.adapterKey)) {
        return { problem: [409, 'INVALID_SIMULATOR_CONNECTION', 'Target must be an enabled same-company simulator with an active mapping for the label store'] };
      }
      const collision = await client.query(`
        SELECT id FROM labels WHERE company_id = $1::uuid AND connection_id = $2::uuid
          AND display_code = $3 AND id <> $4::uuid
      `, [label.companyId, connectionId, label.displayCode, label.id]);
      if (collision.rowCount) {
        return { problem: [409, 'TARGET_LABEL_CONFLICT', 'A different local label already uses this display code in the target connection'] };
      }
      const existing = await client.query(`
        SELECT external_id AS "externalId", external_store_id AS "externalStoreId"
        FROM esl_resource_mappings WHERE company_id = $1::uuid AND connection_id = $2::uuid
          AND resource_type = 'label' AND local_id = $3::uuid
      `, [label.companyId, connectionId, label.id]);
      const result = {
        labelId: label.id, connectionId, externalId: externalId.trim(),
        externalStoreId: target.externalStoreId, simulated: true, routingChanged: false,
      };
      if (existing.rows[0]) {
        if (existing.rows[0].externalId !== result.externalId || existing.rows[0].externalStoreId !== result.externalStoreId) {
          return { problem: [409, 'LABEL_IDENTITY_CONFLICT', 'Target identity is already enrolled differently; no mapping was overwritten'] };
        }
        return { ...result, unchanged: true };
      }
      await client.query(`
        INSERT INTO esl_resource_mappings (id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata)
        VALUES ($1::uuid, $2::uuid, $3::uuid, 'label', $4::uuid, $5, $6, '{"simulated":true,"explicitEnrollment":true}'::jsonb)
      `, [randomUUID(), label.companyId, connectionId, label.id, result.externalId, result.externalStoreId]);
      await client.query(`
        INSERT INTO esl_connection_audit_logs (
          id, connection_id, company_id, event_type, actor_user_id, actor_role,
          before_snapshot, after_snapshot, correlation_id
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'simulator_label_target_enrolled', $4::uuid, 'platform_admin',
                  $5::jsonb, $6::jsonb, $7)
      `, [randomUUID(), connectionId, label.companyId, request.auth.sub ?? null,
        JSON.stringify({ labelId: label.id, connectionId: label.currentConnectionId }),
        JSON.stringify(result), request.correlationId]);
      return { ...result, unchanged: false };
    });
  });
}

module.exports = { installSimulatorOnboarding };

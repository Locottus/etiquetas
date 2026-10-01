'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { Router } = require('express');
const { createProblemDetails } = require('@esl-v2/shared-contracts');

const DEMO_COMPANY_CODE = 'V2-DEMO-MULTIPROVIDER';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendProblem(response, request, status, code, title, detail) {
  const problem = createProblemDetails({
    status,
    code,
    title,
    detail,
    instance: request.originalUrl,
    correlationId: request.correlationId,
  });

  response.status(status).type('application/problem+json').json(problem);
}

function makeIdempotencyKey(parentKey, labelId) {
  return createHash('sha256').update(`${parentKey}:${labelId}`).digest('hex');
}

function supportAuditDetails(request) {
  const body = request.body ?? {};
  if (request.path === '/bindings') {
    return {
      productId: typeof body.productId === 'string' ? body.productId : null,
      labelIds: Array.isArray(body.labelIds) ? body.labelIds.filter((id) => typeof id === 'string').slice(0, 20) : [],
    };
  }

  const bindingMatch = request.path.match(/^\/bindings\/([^/]+)\/unbind$/);
  return bindingMatch ? { bindingId: bindingMatch[1] } : {};
}

function createDemoRouter({ database, registry, authenticate, authorizeAdmin, authorizeCustomer }) {
  const router = Router();

  router.use('/admin', authenticate, authorizeAdmin);
  router.use('/customer', authenticate, (request, response, next) => {
    if (request.auth?.role === 'platform_admin') return next();
    return authorizeCustomer(request, response, next);
  });
  router.use('/customer', async (request, response, next) => {
    try {
      const isPlatformAdmin = request.auth.role === 'platform_admin';
      const hasCompanyOverride = request.query.companyId !== undefined ||
        Object.hasOwn(request.body ?? {}, 'companyId');
      let companyId = request.auth.companyId;

      if (isPlatformAdmin) {
        companyId = request.method === 'GET' ? request.query.companyId : request.body?.companyId;
        if (typeof companyId !== 'string' || !UUID_PATTERN.test(companyId)) {
          return sendProblem(response, request, 400, 'COMPANY_SCOPE_REQUIRED', 'Select an active company to use Customer support.');
        }
      } else if (hasCompanyOverride) {
        return sendProblem(response, request, 403, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN', 'Customer company scope comes from the signed-in account.');
      }

      if (!companyId) {
        return sendProblem(response, request, 403, 'TENANT_ACCESS_DENIED', 'Customer account has no company assignment');
      }

      const companyResult = await database.query(
        "SELECT id::text FROM companies WHERE id = $1::uuid AND status = 'active'",
        [companyId]
      );
      if (!companyResult.rows[0]) {
        return sendProblem(response, request, isPlatformAdmin ? 404 : 403, 'TENANT_ACCESS_DENIED', 'Company access denied');
      }

      request.customerCompanyId = companyId;

      if (isPlatformAdmin) {
        const eventType = request.method === 'GET'
          ? 'customer_workspace_viewed'
          : request.path.endsWith('/unbind') ? 'customer_binding_unbind_requested' : 'customer_binding_requested';
        const auditResult = await database.query(`
          INSERT INTO platform_admin_customer_access_logs (
            id, actor_user_id, company_id, event_type, http_method, request_path,
            resource_type, resource_id, request_details, correlation_id, ip_address, user_agent
          ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
          RETURNING id::text
        `, [
          randomUUID(), request.auth.sub, companyId, eventType, request.method, request.path,
          request.path === '/workspace' ? 'workspace' : 'binding',
          request.params.bindingId ?? null, JSON.stringify(supportAuditDetails(request)),
          request.correlationId, request.ip ?? null, request.get('user-agent') ?? null,
        ]);
        const auditId = auditResult.rows[0]?.id;
        if (auditId) {
          response.on('finish', () => {
            void database.query(
              'UPDATE platform_admin_customer_access_logs SET response_status = $2 WHERE id = $1::uuid',
              [auditId, response.statusCode]
            ).catch((error) => {
              console.error('Failed to complete platform admin customer audit', {
                correlationId: request.correlationId,
                name: error.name,
              });
            });
          });
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/summary', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT company.name AS "companyName",
               (SELECT COUNT(*)::integer FROM products WHERE company_id = company.id AND status = 'active') AS products,
               (SELECT COUNT(*)::integer FROM labels WHERE company_id = company.id) AS labels,
               (SELECT COUNT(*)::integer FROM esl_connections WHERE company_id = company.id) AS connections,
               (SELECT COUNT(*)::integer FROM esl_providers WHERE active = TRUE) AS "enabledProviders"
        FROM companies AS company
        WHERE company.code = $1
      `, [DEMO_COMPANY_CODE]);
      if (!result.rows[0]) {
        return sendProblem(response, request, 404, 'DEMO_COMPANY_NOT_FOUND', 'Demo company not found');
      }

      response.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/companies', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT id::text, code, name
        FROM companies
        WHERE status = 'active'
        ORDER BY name
      `);
      response.json({ companies: result.rows });
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/providers', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT id::text, code, display_name AS "displayName", adapter_key AS "adapterKey",
               adapter_version AS "adapterVersion", active AS enabled, capabilities
        FROM esl_providers
        ORDER BY display_name
      `);
      const installedAdapters = new Set(registry.list().map((adapter) => adapter.adapterKey));
      const simulatedAdapters = new Set(
        registry.list().filter((adapter) => adapter.simulated).map((adapter) => adapter.adapterKey)
      );

      response.json({
        providers: result.rows.map((provider) => ({
          ...provider,
          adapterInstalled: installedAdapters.has(provider.adapterKey),
          simulated: simulatedAdapters.has(provider.adapterKey),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/admin/providers/:providerId', async (request, response, next) => {
    const { active } = request.body ?? {};
    if (typeof active !== 'boolean') {
      return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid request', 'active must be a boolean.');
    }

    try {
      const current = await database.query(
        'SELECT id::text, adapter_key FROM esl_providers WHERE id = $1::uuid',
        [request.params.providerId]
      );
      if (!current.rows[0]) {
        return sendProblem(response, request, 404, 'PROVIDER_NOT_FOUND', 'Provider not found');
      }

      const installed = registry.list().some((adapter) => adapter.adapterKey === current.rows[0].adapter_key);
      if (active && !installed) {
        return sendProblem(response, request, 409, 'ADAPTER_NOT_INSTALLED', 'Adapter not installed');
      }

      const updated = await database.query(
        'UPDATE esl_providers SET active = $2, updated_at = NOW() WHERE id = $1::uuid RETURNING id::text, active AS enabled',
        [request.params.providerId, active]
      );

      response.json(updated.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/connections', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT connection.id::text, connection.name, connection.status,
               provider.code AS "providerCode", provider.display_name AS "providerName",
               provider.active AS "providerEnabled", provider.adapter_key AS "adapterKey",
               connection.config->>'simulationProfile' AS "simulationProfile"
        FROM esl_connections AS connection
        JOIN companies AS company ON company.id = connection.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        WHERE company.code = $1
        ORDER BY provider.code
      `, [DEMO_COMPANY_CODE]);

      response.json({ connections: result.rows });
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/labels', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT label.id::text, label.display_code AS "displayCode", label.status,
               label.connection_id::text AS "connectionId", connection.name AS "connectionName",
               provider.code AS "providerCode", provider.display_name AS "providerName",
               provider.active AS "providerEnabled", mapping.external_id AS "externalStoreId",
               product.id::text AS "suggestedProductId", product.title AS "suggestedProductTitle",
               EXISTS (
                 SELECT 1 FROM product_label_bindings AS binding
                 WHERE binding.label_id = label.id AND binding.status IN ('pending', 'active')
               ) AS "hasActiveBinding"
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id
        JOIN esl_connections AS connection ON connection.id = label.connection_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN esl_store_mappings AS mapping
          ON mapping.connection_id = label.connection_id AND mapping.store_id = label.store_id
        LEFT JOIN LATERAL (
          SELECT candidate.id, candidate.title
          FROM products AS candidate
          WHERE candidate.company_id = label.company_id AND candidate.gtin = label.display_code
          LIMIT 1
        ) AS product ON TRUE
        WHERE company.code = $1
        ORDER BY label.display_code
      `, [DEMO_COMPANY_CODE]);

      response.json({ labels: result.rows });
    } catch (error) {
      next(error);
    }
  });

  router.post('/admin/labels/:labelId/connection', async (request, response, next) => {
    const { connectionId } = request.body ?? {};
    if (typeof connectionId !== 'string' || !UUID_PATTERN.test(connectionId)) {
      return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid request', 'A valid connectionId is required.');
    }

    const client = await database.connect();
    let inTransaction = false;
    try {
      await client.query('BEGIN');
      inTransaction = true;

      const labelResult = await client.query(`
        SELECT label.id::text, label.company_id::text AS "companyId",
               label.connection_id::text AS "currentConnectionId", company.code AS "companyCode"
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id
        WHERE label.id = $1::uuid
        FOR UPDATE OF label
      `, [request.params.labelId]);
      const label = labelResult.rows[0];
      if (!label || label.companyCode !== DEMO_COMPANY_CODE) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return sendProblem(response, request, 404, 'RESOURCE_NOT_FOUND', 'Label not found');
      }

      if (label.currentConnectionId === connectionId) {
        await client.query('COMMIT');
        inTransaction = false;
        return response.json({ labelId: label.id, connectionId, unchanged: true });
      }

      const binding = await client.query(
        "SELECT 1 FROM product_label_bindings WHERE label_id = $1::uuid AND status IN ('pending', 'active') LIMIT 1",
        [label.id]
      );
      if (binding.rowCount) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return sendProblem(response, request, 409, 'LABEL_HAS_ACTIVE_BINDING', 'Label cannot be reassigned', 'Unbind the label before changing its provider connection.');
      }

      const targetResult = await client.query(`
        SELECT connection.id::text, connection.status, provider.active,
               provider.adapter_key, provider.code
        FROM esl_connections AS connection
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        WHERE connection.id = $1::uuid AND connection.company_id = $2::uuid
      `, [connectionId, label.companyId]);
      const target = targetResult.rows[0];
      const adapterInstalled = target && registry.list().some((adapter) => adapter.adapterKey === target.adapter_key);
      if (!target || target.status !== 'active' || !target.active || !adapterInstalled) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return sendProblem(response, request, 409, 'PROVIDER_CONNECTION_INACTIVE', 'Connection is not available');
      }

      await client.query(
        'UPDATE labels SET connection_id = $2::uuid, updated_at = NOW() WHERE id = $1::uuid',
        [label.id, connectionId]
      );
      await client.query(`
        INSERT INTO esl_connection_audit_logs (
          id, connection_id, company_id, event_type, actor_role,
          before_snapshot, after_snapshot, correlation_id
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'label_connection_changed', 'DEMO_ADMIN', $4::jsonb, $5::jsonb, $6)
      `, [
        randomUUID(),
        label.currentConnectionId,
        label.companyId,
        JSON.stringify({ labelId: label.id, connectionId: label.currentConnectionId }),
        JSON.stringify({ labelId: label.id, connectionId }),
        request.correlationId,
      ]);
      await client.query('COMMIT');
      inTransaction = false;
      response.json({ labelId: label.id, connectionId, providerCode: target.code });
    } catch (error) {
      if (inTransaction) await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  router.get('/customer/workspace', async (request, response, next) => {
    try {
      const companyResult = await database.query(
        "SELECT id::text, code, name FROM companies WHERE id = $1::uuid AND status = 'active'",
        [request.customerCompanyId]
      );
      const company = companyResult.rows[0];
      if (!company) {
        return sendProblem(response, request, 404, 'DEMO_COMPANY_NOT_FOUND', 'Demo company not found');
      }

      const [connections, products, labels] = await Promise.all([
        database.query(`
          SELECT connection.id::text, connection.name, connection.status,
                 provider.code AS "providerCode", provider.display_name AS "providerName",
                 provider.active AS "providerEnabled", provider.capabilities
          FROM esl_connections AS connection
          JOIN esl_providers AS provider ON provider.id = connection.provider_id
          WHERE connection.company_id = $1::uuid
          ORDER BY provider.code
        `, [company.id]),
        database.query(`
          SELECT id::text, sku, gtin, title, price::float8 AS price, currency, status
          FROM products WHERE company_id = $1::uuid AND status = 'active'
          ORDER BY title
        `, [company.id]),
        database.query(`
          SELECT label.id::text, label.display_code AS "displayCode", label.status,
                 label.connection_id::text AS "connectionId", connection.name AS "connectionName",
                 provider.code AS "providerCode", provider.display_name AS "providerName",
                 provider.active AS "providerEnabled", store.name AS "storeName",
                 product.id::text AS "suggestedProductId", product.title AS "suggestedProductTitle",
                 binding.id::text AS "bindingId", binding.status AS "bindingStatus",
                 binding.product_id::text AS "boundProductId"
          FROM labels AS label
          JOIN esl_connections AS connection ON connection.id = label.connection_id
          JOIN esl_providers AS provider ON provider.id = connection.provider_id
          LEFT JOIN stores AS store ON store.id = label.store_id
          LEFT JOIN LATERAL (
            SELECT candidate.id, candidate.title
            FROM products AS candidate
            WHERE candidate.company_id = label.company_id AND candidate.gtin = label.display_code
            LIMIT 1
          ) AS product ON TRUE
          LEFT JOIN product_label_bindings AS binding
            ON binding.label_id = label.id AND binding.status IN ('pending', 'active')
          WHERE label.company_id = $1::uuid
          ORDER BY label.display_code
        `, [company.id]),
      ]);

      response.json({
        company,
        connections: connections.rows,
        products: products.rows,
        labels: labels.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/customer/bindings', async (request, response, next) => {
    const body = request.body ?? {};
    if ('connectionId' in body || 'providerCode' in body) {
      return sendProblem(response, request, 400, 'ROUTING_OVERRIDE_FORBIDDEN', 'Routing is server controlled');
    }

    const { productId, labelIds, idempotencyKey } = body;
    if (
      typeof productId !== 'string' || !UUID_PATTERN.test(productId) ||
      !Array.isArray(labelIds) || labelIds.length === 0 || labelIds.length > 20 ||
      labelIds.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id)) ||
      typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 120
    ) {
      return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid binding request');
    }

    const uniqueLabelIds = [...new Set(labelIds)];
    if (uniqueLabelIds.length !== labelIds.length) {
      return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Duplicate label IDs are not allowed.');
    }

    try {
      const companyId = request.customerCompanyId;
      if (!companyId) return sendProblem(response, request, 403, 'TENANT_ACCESS_DENIED', 'Customer account has no company assignment');

      const productResult = await database.query(`
        SELECT id::text, sku, gtin, title, price::float8 AS price, currency
        FROM products WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
      `, [productId, companyId]);
      const product = productResult.rows[0];
      if (!product) {
        return sendProblem(response, request, 404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }

      const labelsResult = await database.query(`
        SELECT label.id::text, label.display_code AS "displayCode", label.connection_id::text AS "connectionId",
               label.store_id::text AS "storeId", connection.name AS "connectionName",
               connection.status AS "connectionStatus", provider.code AS "providerCode",
               provider.display_name AS "providerName", provider.adapter_key AS "adapterKey",
               provider.active AS "providerEnabled", store_mapping.external_id AS "externalStoreId",
               EXISTS (
                 SELECT 1 FROM product_label_bindings AS binding
                 WHERE binding.label_id = label.id AND binding.status IN ('pending', 'active')
               ) AS "hasActiveBinding"
        FROM labels AS label
        JOIN esl_connections AS connection ON connection.id = label.connection_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN esl_store_mappings AS store_mapping
          ON store_mapping.connection_id = label.connection_id AND store_mapping.store_id = label.store_id
        WHERE label.company_id = $1::uuid AND label.id = ANY($2::uuid[])
      `, [companyId, uniqueLabelIds]);
      if (labelsResult.rowCount !== uniqueLabelIds.length) {
        return sendProblem(response, request, 404, 'LABEL_NOT_FOUND', 'One or more labels do not belong to this company.');
      }

      const results = [];
      for (const label of labelsResult.rows) {
        const adapter = registry.list().find((entry) => entry.adapterKey === label.adapterKey);
        const result = {
          labelId: label.id,
          displayCode: label.displayCode,
          connectionId: label.connectionId,
          connectionName: label.connectionName,
          providerCode: label.providerCode,
          providerName: label.providerName,
        };

        if (label.hasActiveBinding) {
          results.push({ ...result, status: 'rejected', code: 'LABEL_HAS_ACTIVE_BINDING' });
          continue;
        }
        if (!label.providerEnabled || label.connectionStatus !== 'active' || !adapter) {
          results.push({ ...result, status: 'rejected', code: 'PROVIDER_CONNECTION_INACTIVE' });
          continue;
        }
        if (!adapter.capabilities.bindings || typeof adapter.bindLabel !== 'function') {
          results.push({ ...result, status: 'rejected', code: 'CAPABILITY_NOT_SUPPORTED' });
          continue;
        }
        if (!label.storeId || !label.externalStoreId) {
          results.push({ ...result, status: 'rejected', code: 'STORE_MAPPING_MISSING' });
          continue;
        }

        const operationId = randomUUID();
        const childIdempotencyKey = makeIdempotencyKey(idempotencyKey, label.id);
        const startedAt = new Date();
        let bindingId;

        try {
          const productMapping = await adapter.publishProduct({
            companyId,
            connectionId: label.connectionId,
            externalStoreId: label.externalStoreId,
            product,
            idempotencyKey: childIdempotencyKey,
          });

          await database.query(`
            INSERT INTO esl_resource_mappings (
              id, company_id, connection_id, resource_type, local_id,
              external_id, external_store_id, metadata
            ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'product', $4::uuid, $5, $6, $7::jsonb)
            ON CONFLICT (connection_id, resource_type, local_id) DO UPDATE SET
              external_id = EXCLUDED.external_id,
              external_store_id = EXCLUDED.external_store_id,
              metadata = EXCLUDED.metadata,
              updated_at = NOW()
          `, [
            randomUUID(), companyId, label.connectionId, product.id,
            productMapping.externalId, label.externalStoreId, JSON.stringify({ simulated: true }),
          ]);

          bindingId = randomUUID();
          await database.query(`
            INSERT INTO product_label_bindings (
              id, company_id, connection_id, label_id, product_id, status,
              last_operation_id, metadata
            ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'pending', $6::uuid, $7::jsonb)
          `, [
            bindingId, companyId, label.connectionId, label.id, product.id, operationId,
            JSON.stringify({ simulated: true }),
          ]);

          const providerResult = await adapter.bindLabel({
            companyId,
            connectionId: label.connectionId,
            externalStoreId: label.externalStoreId,
            label: { id: label.id, displayCode: label.displayCode },
            product,
            idempotencyKey: childIdempotencyKey,
          });
          await database.query(`
            UPDATE product_label_bindings
            SET status = 'active', bound_at = NOW(), updated_at = NOW(),
                metadata = metadata || $2::jsonb
            WHERE id = $1::uuid
          `, [bindingId, JSON.stringify({ simulated: true, providerOperationId: providerResult.externalOperationId })]);
          await database.query("UPDATE labels SET status = 'bound', updated_at = NOW() WHERE id = $1::uuid", [label.id]);
          await database.query(`
            INSERT INTO esl_operation_logs (
              id, connection_id, company_id, operation_type, resource_type, local_id,
              idempotency_key, correlation_id, status, duration_ms, provider_code,
              normalized_code, message, redacted_payload, started_at, completed_at
            ) VALUES (
              $1::uuid, $2::uuid, $3::uuid, 'bind', 'label', $4::uuid,
              $5, $6, 'succeeded', $7, $8, 'OK', 'Simulated binding succeeded',
              $9::jsonb, $10, NOW()
            )
          `, [
            operationId, label.connectionId, companyId, label.id, childIdempotencyKey,
            request.correlationId, Date.now() - startedAt.getTime(), label.providerCode,
            JSON.stringify({ productId: product.id, labelId: label.id, simulated: true }), startedAt,
          ]);

          results.push({ ...result, status: 'succeeded', bindingId });
        } catch (error) {
          if (bindingId) {
            await database.query(
              "UPDATE product_label_bindings SET status = 'failed', last_error_code = 'PROVIDER_UNAVAILABLE', updated_at = NOW() WHERE id = $1::uuid",
              [bindingId]
            );
          }
          results.push({ ...result, status: 'failed', code: 'PROVIDER_UNAVAILABLE' });
        }
      }

      response.status(200).json({
        correlationId: request.correlationId,
        results,
        summary: {
          succeeded: results.filter((result) => result.status === 'succeeded').length,
          failed: results.filter((result) => result.status !== 'succeeded').length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/customer/bindings/:bindingId/unbind', async (request, response, next) => {
    try {
      const bindingResult = await database.query(`
        SELECT binding.id::text, binding.company_id::text AS "companyId",
               binding.connection_id::text AS "connectionId", binding.label_id::text AS "labelId",
               label.display_code AS "displayCode", connection.status AS "connectionStatus",
               provider.adapter_key AS "adapterKey", provider.code AS "providerCode"
        FROM product_label_bindings AS binding
        JOIN labels AS label ON label.id = binding.label_id
        JOIN esl_connections AS connection ON connection.id = binding.connection_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        JOIN companies AS company ON company.id = binding.company_id
        WHERE binding.id = $1::uuid AND binding.company_id = $2::uuid AND binding.status = 'active'
      `, [request.params.bindingId, request.customerCompanyId]);
      const binding = bindingResult.rows[0];
      if (!binding) {
        return sendProblem(response, request, 404, 'BINDING_NOT_FOUND', 'Active binding not found');
      }

      const adapter = registry.list().find((entry) => entry.adapterKey === binding.adapterKey);
      if (!adapter || !adapter.capabilities.unbinding) {
        return sendProblem(response, request, 409, 'CAPABILITY_NOT_SUPPORTED', 'Provider cannot unbind labels');
      }

      const idempotencyKey = randomUUID();
      const outcome = await adapter.unbindLabel({
        companyId: binding.companyId,
        connectionId: binding.connectionId,
        label: { id: binding.labelId, displayCode: binding.displayCode },
        idempotencyKey,
      });
      await database.query(`
        UPDATE product_label_bindings
        SET status = 'unbound', unbound_at = NOW(), updated_at = NOW()
        WHERE id = $1::uuid
      `, [binding.id]);
      await database.query("UPDATE labels SET status = 'available', updated_at = NOW() WHERE id = $1::uuid", [binding.labelId]);
      await database.query(`
        INSERT INTO esl_operation_logs (
          id, connection_id, company_id, operation_type, resource_type, local_id,
          idempotency_key, correlation_id, status, provider_code, normalized_code,
          message, redacted_payload, started_at, completed_at
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'unbind', 'label', $4::uuid,
                  $5, $6, 'succeeded', $7, 'OK', 'Simulated unbinding succeeded', $8::jsonb, NOW(), NOW())
      `, [
        randomUUID(), binding.connectionId, binding.companyId, binding.labelId,
        idempotencyKey, request.correlationId, binding.providerCode,
        JSON.stringify({ labelId: binding.labelId, simulated: true, providerOperationId: outcome.externalOperationId }),
      ]);

      response.json({ bindingId: binding.id, labelId: binding.labelId, status: outcome.status });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createDemoRouter };
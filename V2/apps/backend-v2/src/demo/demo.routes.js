'use strict';

const { randomUUID } = require('node:crypto');
const { Router } = require('express');
const { createProblemDetails } = require('@esl-v2/shared-contracts');
const { effectiveCapabilities } = require('@esl-v2/provider-sdk');
const XLSX = require('xlsx');
const { installSimulatorOnboarding } = require('./simulator-onboarding');
const { createSimulatorBindingService } = require('./simulator-bindings');
const { rateLimit } = require('express-rate-limit');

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

function createDemoRouter({ database, registry, authenticate, authorizeAdmin, authorizeCustomer, mode = 'demo', allowSupportMode = mode === 'demo', bindingService = null, productSync = null, priceService = null, pricingIdempotency = null }) {
  const router = Router();
  const production = mode === 'production';
  const drivable = (adapter) => (adapter.simulated === true) !== production;
  const bindings = bindingService ?? createSimulatorBindingService({ database, registry, mode });
  for (const name of ['providerId', 'labelId', 'bindingId']) {
    router.param(name, (request, response, next, value) => {
      if (!UUID_PATTERN.test(value)) return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid resource ID');
      next();
    });
  }

  router.use('/admin', authenticate, authorizeAdmin);
  router.use('/customer', authenticate, (request, response, next) => {
    if (allowSupportMode && request.auth?.role === 'platform_admin') return next();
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

      if (typeof companyId !== 'string' || !UUID_PATTERN.test(companyId)) {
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

  if (!production) {
    installSimulatorOnboarding(router, { database, registry, sendProblem, companyCode: DEMO_COMPANY_CODE, uuidPattern: UUID_PATTERN });
  }

  // Production is platform-wide (every active company); demo mode stays scoped to the demo company.
  const companyScope = production
    ? { where: "company.status = 'active'", params: [] }
    : { where: 'company.code = $1', params: [DEMO_COMPANY_CODE] };

  function toWorksheetRows(rows) {
    return rows.map((row) => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, value === null || value === undefined ? '' : value])
    ));
  }

  function sendWorkbook(response, fileName, sheetName, rows) {
    const workbook = XLSX.utils.book_new();
    const normalized = toWorksheetRows(rows);
    const worksheet = XLSX.utils.json_to_sheet(normalized);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    response.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('content-disposition', `attachment; filename="${fileName}"`);
    response.status(200).send(buffer);
  }

  if (production) {
    router.get('/admin/stores', async (request, response, next) => {
      try {
        const result = await database.query(`
          SELECT store.id::text, store.code, store.name, company.id::text AS "companyId", company.name AS "companyName"
          FROM stores AS store
          JOIN companies AS company ON company.id = store.company_id
          WHERE ${companyScope.where} AND store.status = 'active'
          ORDER BY company.name, store.name
        `, companyScope.params);
        response.json({ stores: result.rows });
      } catch (error) {
        next(error);
      }
    });
  }

  router.get('/admin/summary', async (request, response, next) => {
    try {
      if (production) {
        const platform = await database.query(`
          SELECT NULL::text AS "companyName",
                 (SELECT COUNT(*)::integer FROM companies WHERE status = 'active') AS companies,
                 (SELECT COUNT(*)::integer FROM products AS product JOIN companies AS company ON company.id = product.company_id
                   WHERE product.status = 'active' AND company.status = 'active') AS products,
                 (SELECT COUNT(*)::integer FROM labels AS label JOIN companies AS company ON company.id = label.company_id
                   WHERE company.status = 'active') AS labels,
                 (SELECT COUNT(*)::integer FROM esl_connections AS connection JOIN companies AS company ON company.id = connection.company_id
                   WHERE company.status = 'active') AS connections,
                 (SELECT COUNT(*)::integer FROM esl_providers WHERE active = TRUE) AS "enabledProviders"
        `);
        return response.json(platform.rows[0]);
      }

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
        registry.list().filter(drivable).map((adapter) => adapter.adapterKey)
      );

      response.json({
        providers: result.rows.map((provider) => ({
          ...provider,
          adapterInstalled: installedAdapters.has(provider.adapterKey),
          simulated: !production && simulatedAdapters.has(provider.adapterKey),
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

      const installed = registry.list().some((adapter) => adapter.adapterKey === current.rows[0].adapter_key && drivable(adapter));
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
               connection.config->>'simulationProfile' AS "simulationProfile",
               store.id::text AS "storeId", store.code AS "storeCode", store.name AS "storeName",
               mapping.external_id AS "externalStoreId",
               company.id::text AS "companyId", company.name AS "companyName"
        FROM esl_connections AS connection
        JOIN companies AS company ON company.id = connection.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN esl_store_mappings AS mapping ON mapping.connection_id = connection.id AND mapping.status = 'active'
        LEFT JOIN stores AS store ON store.id = mapping.store_id AND store.company_id = connection.company_id
        WHERE ${companyScope.where}
        ORDER BY company.name, provider.code, connection.name
      `, companyScope.params);

      response.json({ connections: result.rows });
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/exports/products.xlsx', async (request, response, next) => {
    try {
      const companyId = typeof request.query.companyId === 'string' ? request.query.companyId : null;
      if (companyId && !UUID_PATTERN.test(companyId)) {
        return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid request', 'companyId must be a UUID.');
      }
      const parameters = [...companyScope.params];
      const filters = [companyScope.where, "product.status = 'active'"];
      if (companyId) {
        parameters.push(companyId);
        filters.push(`company.id = $${parameters.length}::uuid`);
      }
      const result = await database.query(`
        SELECT company.name AS "companyName",
               company.id::text AS "companyId",
               product.id::text AS "productId",
               product.store_id::text AS "storeId",
               store.name AS "storeName",
               product.sku AS sku,
               product.gtin AS gtin,
               product.title AS title,
               product.price::text AS price,
               product.currency AS currency,
               product.status AS status,
               product.updated_at AS "updatedAt"
        FROM products AS product
        JOIN companies AS company ON company.id = product.company_id
        LEFT JOIN stores AS store
          ON store.id = product.store_id AND store.company_id = product.company_id
        WHERE ${filters.join(' AND ')}
        ORDER BY company.name, product.title, product.id
      `, parameters);
      const suffix = companyId ? `_${companyId}` : '_all';
      sendWorkbook(response, `products${suffix}.xlsx`, 'Products', result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.get('/admin/exports/labels.xlsx', async (request, response, next) => {
    try {
      const companyId = typeof request.query.companyId === 'string' ? request.query.companyId : null;
      if (companyId && !UUID_PATTERN.test(companyId)) {
        return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid request', 'companyId must be a UUID.');
      }
      const parameters = [...companyScope.params];
      const filters = [companyScope.where];
      if (companyId) {
        parameters.push(companyId);
        filters.push(`company.id = $${parameters.length}::uuid`);
      }
      const result = await database.query(`
        SELECT company.name AS "companyName",
               company.id::text AS "companyId",
               label.id::text AS "labelId",
               label.display_code AS "displayCode",
               label.status AS status,
               label.store_id::text AS "storeId",
               store.name AS "storeName",
               label.connection_id::text AS "connectionId",
               connection.name AS "connectionName",
               provider.code AS "providerCode",
               provider.display_name AS "providerName",
               binding.id::text AS "bindingId",
               binding.status AS "bindingStatus",
               binding.product_id::text AS "boundProductId",
               product.title AS "boundProductTitle",
               label.updated_at AS "updatedAt"
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id
        JOIN esl_connections AS connection
          ON connection.id = label.connection_id AND connection.company_id = label.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN stores AS store
          ON store.id = label.store_id AND store.company_id = label.company_id
        LEFT JOIN product_label_bindings AS binding
          ON binding.label_id = label.id AND binding.status IN ('pending', 'active')
        LEFT JOIN products AS product
          ON product.id = binding.product_id AND product.company_id = label.company_id
        WHERE ${filters.join(' AND ')}
        ORDER BY company.name, label.display_code, label.id
      `, parameters);
      const suffix = companyId ? `_${companyId}` : '_all';
      sendWorkbook(response, `labels${suffix}.xlsx`, 'Labels', result.rows);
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
               label.store_id::text AS "storeId",
               company.id::text AS "companyId", company.name AS "companyName",
               EXISTS (
                 SELECT 1 FROM esl_store_mappings AS active_mapping
                 JOIN stores AS mapped_store ON mapped_store.id = active_mapping.store_id
                   AND mapped_store.company_id = label.company_id AND mapped_store.status = 'active'
                 WHERE active_mapping.connection_id = label.connection_id AND active_mapping.store_id = label.store_id
                   AND active_mapping.company_id = label.company_id AND active_mapping.status = 'active'
               ) AS "storeMapped",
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
          ON mapping.connection_id = label.connection_id AND mapping.store_id = label.store_id AND mapping.status = 'active'
        LEFT JOIN LATERAL (
          SELECT candidate.id, candidate.title
          FROM products AS candidate
          WHERE candidate.company_id = label.company_id AND candidate.gtin = label.display_code
            AND (candidate.store_id IS NULL OR candidate.store_id = label.store_id)
          LIMIT 1
        ) AS product ON TRUE
        WHERE ${companyScope.where}
        ORDER BY company.name, label.display_code
      `, companyScope.params);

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

    let client;
    let inTransaction = false;
    try {
      client = await database.connect();
      await client.query('BEGIN');
      inTransaction = true;

      const labelResult = await client.query(`
        SELECT label.id::text, label.company_id::text AS "companyId",
               label.connection_id::text AS "currentConnectionId", label.store_id::text AS "storeId",
               label.display_code AS "displayCode", company.code AS "companyCode"
        FROM labels AS label
        JOIN companies AS company ON company.id = label.company_id
        WHERE label.id = $1::uuid
        FOR UPDATE OF label
      `, [request.params.labelId]);
      const label = labelResult.rows[0];
      if (!label || (!production && label.companyCode !== DEMO_COMPANY_CODE)) {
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
      const adapterInstalled = target && registry.list().some((adapter) => adapter.adapterKey === target.adapter_key && drivable(adapter));
      if (!target || target.status !== 'active' || !target.active || !adapterInstalled) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return sendProblem(response, request, 409, 'PROVIDER_CONNECTION_INACTIVE', 'Connection is not available');
      }

      const identity = await client.query(`
        SELECT identity.external_id FROM esl_resource_mappings AS identity
        JOIN esl_store_mappings AS mapping ON mapping.connection_id = identity.connection_id
          AND mapping.company_id = identity.company_id AND mapping.external_id = identity.external_store_id
          AND mapping.store_id = $4::uuid AND mapping.status = 'active'
        JOIN stores AS store ON store.id = mapping.store_id AND store.company_id = mapping.company_id AND store.status = 'active'
        WHERE identity.company_id = $1::uuid AND identity.connection_id = $2::uuid
          AND identity.local_id = $3::uuid AND identity.resource_type = 'label'
      `, [label.companyId, connectionId, label.id, label.storeId]);
      if (!identity.rows[0]) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return sendProblem(response, request, 409, 'LABEL_IDENTITY_MAPPING_MISSING', 'Target connection has no verified label identity and active store mapping');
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
      if (error.code === '23505') {
        return sendProblem(response, request, 409, 'TARGET_LABEL_CONFLICT', 'Target connection already contains this display code');
      }
      next(error);
    } finally {
      client?.release();
    }
  });

  router.get('/customer/workspace', async (request, response, next) => {
    const number = (name, fallback, maximum) => {
      const value = request.query[name];
      if (value === undefined) return fallback;
      return typeof value === 'string' && /^\d+$/.test(value) && Number(value) <= maximum ? Number(value) : NaN;
    };
    const pageSize = number('pageSize', 50, 100);
    const productOffset = number('productOffset', 0, 10000000);
    const labelOffset = number('labelOffset', 0, 10000000);
    const text = (name, maximum = 100) => request.query[name] === undefined ? '' : typeof request.query[name] === 'string' && request.query[name].length <= maximum ? request.query[name].trim() : null;
    const productSearch = text('productSearch');
    const labelSearch = text('labelSearch');
    const productCode = text('productCode', 140);
    const labelCode = text('labelCode', 180);
    const providerCode = text('providerCode', 60);
    const connectionId = text('connectionId', 36);
    const state = text('state', 20);
    const include = request.query.include === undefined ? 'all' : text('include', 10);
    if (!pageSize || !Number.isInteger(pageSize) || !Number.isInteger(productOffset) || !Number.isInteger(labelOffset)) {
      return sendProblem(response, request, 400, 'INVALID_PAGINATION', 'Invalid pagination');
    }
    if ([productSearch, labelSearch, productCode, labelCode, providerCode, connectionId, state].some((value) => value === null)
      || (connectionId && !UUID_PATTERN.test(connectionId)) || (state && !['available', 'bound', 'pending', 'unavailable'].includes(state))
      || !['all', 'products', 'labels'].includes(include)) return sendProblem(response, request, 400, 'INVALID_FILTER', 'Invalid catalog filter');
    const pattern = (value) => `%${value.replace(/[\\%_]/g, '\\$&')}%`;
    try {
      const companyResult = await database.query(
        "SELECT id::text, code, name FROM companies WHERE id = $1::uuid AND status = 'active'",
        [request.customerCompanyId]
      );
      const company = companyResult.rows[0];
      if (!company) {
        return sendProblem(response, request, 404, 'DEMO_COMPANY_NOT_FOUND', 'Demo company not found');
      }

      const connections = await database.query(`
          SELECT connection.id::text, connection.name, connection.status,
                 provider.code AS "providerCode", provider.display_name AS "providerName",
                 provider.active AS "providerEnabled", provider.capabilities,
                 provider.adapter_key AS "adapterKey", connection.capability_overrides AS "capabilityOverrides"
          FROM esl_connections AS connection
          JOIN esl_providers AS provider ON provider.id = connection.provider_id
          WHERE connection.company_id = $1::uuid
          ORDER BY provider.code
        `, [company.id]);
      const normalizedConnections = connections.rows.map(({ adapterKey, capabilityOverrides, ...connection }) => {
        const capabilities = effectiveCapabilities(registry.list().find((adapter) => adapter.adapterKey === adapterKey && drivable(adapter)), connection.capabilities, capabilityOverrides);
        const active = connection.status === 'active' && connection.providerEnabled === true;
        return { ...connection, capabilities, canBind: active && capabilities.bindings === true && capabilities.products === true,
          canUnbind: active && capabilities.unbinding === true };
      });

      const bindableConnections = normalizedConnections.filter((connection) => connection.canBind).map((connection) => connection.id);
      const [products, labels, counts] = await Promise.all([
        include === 'labels' ? { rows: [] } : database.query(`
          SELECT id::text, store_id::text AS "storeId", (SELECT name FROM stores WHERE stores.id = products.store_id) AS "storeName",
            sku, gtin, title, price::float8 AS price, currency, status
          FROM products WHERE company_id = $1::uuid AND status = 'active'
            AND (store_id IS NULL OR EXISTS (SELECT 1 FROM stores WHERE stores.id = products.store_id AND stores.status = 'active'))
            AND ($4 = '%%' OR title ILIKE $4 OR sku ILIKE $4 OR gtin ILIKE $4)
            AND ($5 = '' OR LOWER(sku) = LOWER($5) OR LOWER(gtin) = LOWER($5))
          ORDER BY title,id LIMIT $2 OFFSET $3
        `, [company.id, pageSize + 1, productOffset, pattern(productSearch), productCode]),
        include === 'products' ? { rows: [] } : database.query(`WITH inventory AS (
          SELECT label.id::text, label.display_code AS "displayCode", label.status,
                 label.connection_id::text AS "connectionId", connection.name AS "connectionName",
                 provider.code AS "providerCode", provider.display_name AS "providerName",
                 provider.active AS "providerEnabled", store.name AS "storeName",
                 label.store_id::text AS "storeId",
                 EXISTS (
                   SELECT 1 FROM esl_store_mappings AS active_mapping
                   WHERE active_mapping.connection_id = label.connection_id AND active_mapping.store_id = label.store_id
                     AND active_mapping.company_id = label.company_id AND active_mapping.status = 'active' AND store.status = 'active'
                 ) AS "storeMapped",
                 product.id::text AS "suggestedProductId", product.title AS "suggestedProductTitle",
                 binding.id::text AS "bindingId", binding.status AS "bindingStatus",
                 COALESCE(binding.metadata ? 'pendingUnbindId', FALSE) AS "unbindPending",
                 binding.product_id::text AS "boundProductId", bound_product.title AS "boundProductTitle",
                 CASE WHEN binding.status = 'pending' OR COALESCE(binding.metadata ? 'pendingUnbindId', FALSE) THEN 'pending'
                   WHEN binding.status = 'active' THEN 'bound'
                   WHEN label.status = 'available' AND label.connection_id = ANY($9::uuid[]) AND store.status = 'active'
                     AND EXISTS (SELECT 1 FROM esl_store_mappings WHERE company_id = label.company_id AND connection_id = label.connection_id AND store_id = label.store_id AND status = 'active')
                     THEN 'available' ELSE 'unavailable' END AS availability
          FROM labels AS label
          JOIN esl_connections AS connection ON connection.id = label.connection_id
          JOIN esl_providers AS provider ON provider.id = connection.provider_id
          LEFT JOIN stores AS store ON store.id = label.store_id
          LEFT JOIN LATERAL (
            SELECT candidate.id, candidate.title
            FROM products AS candidate
            WHERE candidate.company_id = label.company_id AND candidate.gtin = label.display_code AND candidate.status = 'active'
              AND (candidate.store_id IS NULL OR candidate.store_id = label.store_id)
            LIMIT 1
          ) AS product ON TRUE
          LEFT JOIN product_label_bindings AS binding
            ON binding.label_id = label.id AND binding.status IN ('pending', 'active')
          LEFT JOIN products AS bound_product ON bound_product.id = binding.product_id AND bound_product.company_id = label.company_id
          WHERE label.company_id = $1::uuid
            AND ($5 = '' OR LOWER(label.display_code) = LOWER($5))
            AND ($6 = '' OR provider.code = $6) AND ($7::uuid IS NULL OR label.connection_id = $7::uuid)
        ) SELECT * FROM inventory WHERE ($8 = '' OR availability = $8)
          AND ($4 = '%%' OR "displayCode" ILIKE $4 OR "connectionName" ILIKE $4 OR "providerName" ILIKE $4
            OR "storeName" ILIKE $4 OR "boundProductTitle" ILIKE $4 OR "suggestedProductTitle" ILIKE $4)
          ORDER BY "displayCode",id LIMIT $2 OFFSET $3
        `, [company.id, pageSize + 1, labelOffset, pattern(labelSearch), labelCode, providerCode, connectionId || null, state, bindableConnections]),
        database.query(`/* workspace-counts */ SELECT
          (SELECT COUNT(*)::int FROM products AS product WHERE product.company_id = $1::uuid AND product.status = 'active'
            AND (product.store_id IS NULL OR EXISTS (SELECT 1 FROM stores WHERE stores.id = product.store_id AND stores.status = 'active'))) AS products,
          (SELECT COUNT(*)::int FROM labels AS label WHERE label.company_id = $1::uuid) AS labels,
          (SELECT COUNT(*)::int FROM product_label_bindings AS binding WHERE binding.company_id = $1::uuid AND binding.status = 'active') AS bindings`, [company.id]),
      ]);

      response.json({
        company,
        connections: normalizedConnections,
        counts: counts.rows[0],
        products: products.rows.slice(0, pageSize),
        labels: labels.rows.slice(0, pageSize),
        pagination: {
          pageSize,
          products: { offset: productOffset, hasMore: products.rows.length > pageSize, nextOffset: products.rows.length > pageSize ? productOffset + pageSize : null },
          labels: { offset: labelOffset, hasMore: labels.rows.length > pageSize, nextOffset: labels.rows.length > pageSize ? labelOffset + pageSize : null },
        },
        synchronization: productSync ? await productSync.status({ companyId: company.id }) : null,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/customer/exports/products.xlsx', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT product.id::text AS "productId",
               product.store_id::text AS "storeId",
               store.name AS "storeName",
               product.sku AS sku,
               product.gtin AS gtin,
               product.title AS title,
               product.price::text AS price,
               product.currency AS currency,
               product.status AS status,
               product.updated_at AS "updatedAt"
        FROM products AS product
        LEFT JOIN stores AS store
          ON store.id = product.store_id AND store.company_id = product.company_id
        WHERE product.company_id = $1::uuid
          AND product.status = 'active'
          AND (product.store_id IS NULL OR EXISTS (
            SELECT 1 FROM stores
            WHERE stores.id = product.store_id AND stores.company_id = product.company_id AND stores.status = 'active'
          ))
        ORDER BY product.title, product.id
      `, [request.customerCompanyId]);
      sendWorkbook(response, `customer_products_${request.customerCompanyId}.xlsx`, 'Products', result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.get('/customer/exports/labels.xlsx', async (request, response, next) => {
    try {
      const result = await database.query(`
        SELECT label.id::text AS "labelId",
               label.display_code AS "displayCode",
               label.status AS status,
               label.store_id::text AS "storeId",
               store.name AS "storeName",
               label.connection_id::text AS "connectionId",
               connection.name AS "connectionName",
               provider.code AS "providerCode",
               provider.display_name AS "providerName",
               binding.id::text AS "bindingId",
               binding.status AS "bindingStatus",
               binding.product_id::text AS "boundProductId",
               product.title AS "boundProductTitle",
               label.updated_at AS "updatedAt"
        FROM labels AS label
        JOIN esl_connections AS connection
          ON connection.id = label.connection_id AND connection.company_id = label.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        LEFT JOIN stores AS store
          ON store.id = label.store_id AND store.company_id = label.company_id
        LEFT JOIN product_label_bindings AS binding
          ON binding.label_id = label.id AND binding.status IN ('pending', 'active')
        LEFT JOIN products AS product
          ON product.id = binding.product_id AND product.company_id = label.company_id
        WHERE label.company_id = $1::uuid
        ORDER BY label.display_code, label.id
      `, [request.customerCompanyId]);
      sendWorkbook(response, `customer_labels_${request.customerCompanyId}.xlsx`, 'Labels', result.rows);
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

      const results = [];
      for (const labelId of uniqueLabelIds) {
        results.push(await bindings.bind({ companyId, productId, labelId, idempotencyKey, correlationId: request.correlationId }));
      }

      response.status(200).json({
        correlationId: request.correlationId,
        results,
        summary: {
          succeeded: results.filter((result) => result.status === 'succeeded').length,
          failed: results.filter((result) => result.status !== 'succeeded' && result.status !== 'pending').length,
          pending: results.filter((result) => result.status === 'pending').length,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  if (productSync || priceService) {
    router.put('/customer/products/:productId/price', async (request, response, next) => {
      if (!UUID_PATTERN.test(request.params.productId)) return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid product ID');
      if (Object.keys(request.body ?? {}).some((key) => !['price', 'companyId'].includes(key))) return sendProblem(response, request, 400, 'ROUTING_OVERRIDE_FORBIDDEN', 'Routing is server controlled');
      try {
        const apply = async () => priceService
          ? priceService.setProductPrice({
              companyId: request.customerCompanyId, productId: request.params.productId,
              price: request.body?.price, actorUserId: request.auth.sub,
              correlationId: request.correlationId,
            })
          : productSync.updatePrice({
              companyId: request.customerCompanyId, productId: request.params.productId,
              price: request.body?.price, correlationId: request.correlationId,
              actor: { id: request.auth.sub, role: request.auth.role },
            });
        const result = pricingIdempotency
          ? await pricingIdempotency.execute({
              companyId: request.customerCompanyId, request,
              operation: `customer-price:${request.params.productId}`,
              action: async () => ({ status: 202, body: await apply() }),
            })
          : { status: 202, body: await apply() };
        response.status(result.status).json(result.body);
      } catch (error) {
        if (error.status >= 400 && error.status < 500) return sendProblem(response, request, error.status, error.code, error.code);
        next(error);
      }
    });
    router.get('/customer/product-sync', async (request, response, next) => {
      if (!productSync) return response.json({ total: 0, pending: 0, synced: 0, failed: 0, lastSyncedAt: null });
      try { response.json(await productSync.status({ companyId: request.customerCompanyId })); } catch (error) { next(error); }
    });
    router.post('/customer/product-sync', rateLimit({ windowMs: 60000, limit: 10, keyGenerator: (request) => request.customerCompanyId,
      standardHeaders: 'draft-8', legacyHeaders: false, handler: (request, response) => sendProblem(response, request, 429, 'SYNC_RATE_LIMITED', 'Please wait before requesting another update') }), async (request, response, next) => {
      const body = request.body ?? {};
      if (Object.keys(body).some((key) => key !== 'companyId')) return sendProblem(response, request, 400, 'ROUTING_OVERRIDE_FORBIDDEN', 'Routing is server controlled');
      if (!productSync) return sendProblem(response, request, 409, 'PROVIDER_SYNC_NOT_CONFIGURED', 'Provider synchronization is not configured');
      try {
        response.status(202).json(await productSync.enqueue({ companyId: request.customerCompanyId, boundOnly: true, correlationId: request.correlationId, actor: { id: request.auth.sub, role: request.auth.role } }));
      } catch (error) { next(error); }
    });
  }

  router.post('/customer/bindings/:bindingId/unbind', async (request, response, next) => {
    const { idempotencyKey } = request.body ?? {};
    if (idempotencyKey !== undefined &&
        (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 120)) {
      return sendProblem(response, request, 400, 'INVALID_REQUEST', 'Invalid idempotency key');
    }
    try {
      const outcome = await bindings.unbind({
        companyId: request.customerCompanyId, bindingId: request.params.bindingId,
        idempotencyKey, correlationId: request.correlationId,
      });
      if (outcome.problem) return sendProblem(response, request, ...outcome.problem);
      if (outcome.status === 'rejected') return sendProblem(response, request, 409, outcome.code, 'Operation was not applied; submit a new intent');
      response.json(outcome);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createDemoRouter };
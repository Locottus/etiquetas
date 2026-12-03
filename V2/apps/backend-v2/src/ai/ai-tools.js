'use strict';

const { validId } = require('./ai-admin.service');
const { AiError } = require('./errors');

const definitions = [
  {
    type: 'function',
    function: {
      name: 'platform_health',
      description: 'Consulta salud operativa agregada de colas, procesos y alertas de plataforma, sin datos de empresas.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sync_status',
      description: 'Consulta el estado agregado de sincronización de productos de la empresa actual.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookup_operation',
      description: 'Consulta hasta diez operaciones de la empresa seleccionada en soporte por UUID o identificador de correlación exacto; indique solo uno.',
      parameters: { type: 'object', properties: { operationId: { type: 'string' }, correlationId: { type: 'string' } }, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_products',
      description: 'Busca hasta diez productos visibles de la empresa por nombre, SKU o GTIN.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_labels',
      description: 'Busca hasta diez etiquetas de la empresa por código y muestra su estado y vinculación.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'effective_price',
      description: 'Consulta el precio efectivo autorizado de un producto de la empresa, por su UUID.',
      parameters: { type: 'object', properties: { productId: { type: 'string' } }, required: ['productId'], additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'application_help',
      description: 'Consulta la ayuda funcional aprobada de Fast-Price V2.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
];

function createAiTools({ database, priceService, getProductSync, getOperationalHealth }) {
  async function execute({ companyId, name, args, mode }) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
    if (name === 'application_help') {
      if (Object.keys(args).length) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      return { source: 'Ayuda Fast-Price V2', text: 'Productos muestra el catálogo y su precio; Etiquetas muestra el inventario; Vinculaciones permite asociar etiquetas a productos. Los combos multiproducto ZKONG todavía no están disponibles en V2. La importación de una tienda con combos detectados se rechaza; contacta a soporte. La aceptación del proveedor no confirma la pantalla física.' };
    }
    if (name === 'platform_health') {
      if (companyId !== null) throw new AiError(403, 'AI_TOOL_NOT_ALLOWED');
      if (Object.keys(args).length) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      const health = getOperationalHealth?.();
      if (!health) return { source: 'Salud operativa de plataforma', available: false };
      return { source: 'Salud operativa de plataforma', available: true, ...(await health.snapshot()) };
    }
    if (!validId(companyId)) throw new AiError(403, 'AI_FORBIDDEN');
    if (name === 'sync_status') {
      if (Object.keys(args).length) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      const productSync = getProductSync?.();
      if (!productSync) return { source: 'Sincronización de productos', available: false };
      return { source: 'Sincronización de productos', available: true, ...(await productSync.status({ companyId })) };
    }
    if (name === 'lookup_operation') {
      if (mode !== 'support') throw new AiError(403, 'AI_TOOL_NOT_ALLOWED');
      const byId = Object.hasOwn(args, 'operationId');
      if (Object.keys(args).length !== 1 || (byId ? !validId(args.operationId) :
        typeof args.correlationId !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(args.correlationId))) {
        throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      }
      const filter = byId ? 'operation.id = $2::uuid' : 'operation.correlation_id = $2';
      const result = await database.query(`SELECT operation.id::text AS id, operation.operation_type AS "operationType",
        operation.resource_type AS "resourceType", operation.status, operation.attempt,
        operation.correlation_id AS "correlationId", operation.provider_code AS "providerCode",
        operation.normalized_code AS "normalizedCode", operation.started_at AS "startedAt",
        operation.completed_at AS "completedAt", operation.next_retry_at AS "nextRetryAt"
        FROM esl_operation_logs operation WHERE operation.company_id = $1::uuid AND ${filter}
        ORDER BY operation.started_at DESC, operation.id DESC LIMIT 10`,
      [companyId, byId ? args.operationId : args.correlationId]);
      return { source: 'Historial de operaciones', operations: result.rows };
    }
    if (name === 'search_products' || name === 'search_labels') {
      if (Object.keys(args).length !== 1 || typeof args.query !== 'string' || args.query.trim().length < 2 || args.query.length > 100) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      const pattern = `%${args.query.trim().replace(/[\\%_]/g, '\\$&')}%`;
      if (name === 'search_products') {
        const result = await database.query(`SELECT p.id::text, p.sku, p.gtin, p.title, p.price::text, p.currency, p.store_id::text AS "storeId"
          FROM products p WHERE p.company_id = $1::uuid AND p.status = 'active'
            AND (p.store_id IS NULL OR EXISTS (SELECT 1 FROM stores s WHERE s.id = p.store_id AND s.company_id = p.company_id AND s.status = 'active'))
            AND (p.title ILIKE $2 OR p.sku ILIKE $2 OR p.gtin ILIKE $2)
          ORDER BY p.title,p.id LIMIT 10`, [companyId, pattern]);
        return { source: 'Catálogo de productos', products: result.rows };
      }
      const result = await database.query(`SELECT l.id::text, l.display_code AS "displayCode", l.status,
        b.status AS "bindingStatus", p.title AS "boundProductTitle", c.name AS "connectionName", s.name AS "storeName"
        FROM labels l JOIN esl_connections c ON c.id = l.connection_id AND c.company_id = l.company_id
        LEFT JOIN stores s ON s.id = l.store_id AND s.company_id = l.company_id
        LEFT JOIN product_label_bindings b ON b.label_id = l.id AND b.company_id = l.company_id AND b.status IN ('pending','active')
        LEFT JOIN products p ON p.id = b.product_id AND p.company_id = l.company_id
        WHERE l.company_id = $1::uuid AND l.display_code ILIKE $2 ORDER BY l.display_code,l.id LIMIT 10`, [companyId, pattern]);
      return { source: 'Inventario de etiquetas', labels: result.rows };
    }
    if (name === 'effective_price') {
      if (Object.keys(args).length !== 1 || !validId(args.productId) || !priceService) throw new AiError(400, 'AI_INVALID_TOOL_ARGUMENTS');
      const effective = await priceService.resolveEffectivePrice({ companyId, productId: args.productId, storeId: null });
      if (effective.id === null) {
        const product = (await database.query('SELECT currency FROM products WHERE company_id = $1::uuid AND id = $2::uuid',
          [companyId, args.productId])).rows[0];
        effective.currency = product?.currency ?? null;
      }
      return { source: 'Precio efectivo', effective };
    }
    throw new AiError(403, 'AI_TOOL_NOT_ALLOWED');
  }

  return { definitions, execute };
}

module.exports = { createAiTools };

'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('./errors');
const { withTransaction } = require('./transaction');
const { PRICE_TYPES, parseAmount } = require('./price.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHANNEL = /^[a-z][a-z0-9_-]{0,39}$/;

function validateId(value, field) {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a UUID.`);
  }
  return value;
}

function validateCurrency(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3,10}$/.test(value.trim())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'currency must be an uppercase code between 3 and 10 chars.');
  }
  return value.trim();
}

function validateStatus(value) {
  if (!['active', 'inactive'].includes(value)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'status must be active or inactive.');
  }
  return value;
}

function validateReason(reason, status) {
  if (status !== 'inactive') return reason ?? null;
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'A reason between 3 and 500 characters is required to deactivate pricing data.');
  }
  return reason.trim();
}

function parseTimestamp(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a valid date time.`);
  }
  return date.toISOString();
}

function validatePriority(value, field = 'priority') {
  if (value === undefined) return 100;
  if (!Number.isInteger(value) || value < 0 || value > 1000000) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be an integer between 0 and 1000000.`);
  }
  return value;
}

function validateActor(actor) {
  if (!actor?.id || !actor?.role) {
    throw new DomainError(401, 'AUTH_MISSING_TOKEN', 'Authentication required', 'An authenticated actor is required for pricing changes.');
  }
}

function createPriceListService({ database }) {
  async function audit(client, { entityType, entityId, companyId, eventType, reason = null, before = null, after, actor, context, priceListId }) {
    validateActor(actor);
    await client.query(`
      INSERT INTO admin_entity_audit_logs (
        entity_type, entity_id, company_id, event_type, reason, actor_user_id, actor_role,
        before_snapshot, after_snapshot, ip_address, user_agent, correlation_id
      ) VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6::uuid, $7, $8::jsonb, $9::jsonb, $10, $11, $12)
    `, [
      entityType, entityId, companyId, eventType, reason, actor.id, actor.role,
      before ? JSON.stringify({ ...before, priceListId }) : null,
      JSON.stringify({ ...after, priceListId }),
      context?.ip?.slice(0, 80) ?? null,
      context?.userAgent?.slice(0, 300) ?? null,
      context?.correlationId ?? 'price-list',
    ]);
  }

  async function listPriceLists({ companyId }) {
    const result = await database.query(`
      SELECT list.id::text AS id, list.company_id::text AS "companyId",
             list.name, list.description, list.currency, list.status,
             list.created_at AS "createdAt", list.updated_at AS "updatedAt",
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', item.id::text, 'productId', item.product_id::text, 'productTitle', product.title,
                 'storeId', item.store_id::text, 'storeName', store.name,
                 'priceType', item.price_type, 'amount', item.amount::text,
                 'effectiveFrom', item.effective_from, 'effectiveTo', item.effective_to,
                 'isActive', item.is_active, 'priority', item.priority
               ) ORDER BY product.title, item.store_id NULLS FIRST, item.priority, item.id)
               FROM price_list_items AS item
               JOIN products AS product ON product.id = item.product_id AND product.company_id = item.company_id
               LEFT JOIN stores AS store ON store.id = item.store_id AND store.company_id = item.company_id
               WHERE item.company_id = list.company_id AND item.price_list_id = list.id
             ), '[]'::jsonb) AS items,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', assignment.id::text, 'storeId', assignment.store_id::text, 'storeName', store.name,
                 'channel', assignment.channel, 'priority', assignment.priority, 'status', assignment.status,
                 'createdAt', assignment.created_at
               ) ORDER BY assignment.priority, assignment.created_at, assignment.id)
               FROM price_list_assignments AS assignment
               LEFT JOIN stores AS store ON store.id = assignment.store_id AND store.company_id = assignment.company_id
               WHERE assignment.company_id = list.company_id AND assignment.price_list_id = list.id
             ), '[]'::jsonb) AS assignments
      FROM price_lists AS list
      WHERE list.company_id = $1::uuid
      ORDER BY list.updated_at DESC, list.id
      LIMIT 500
    `, [companyId]);
    return result.rows;
  }

  async function createPriceList({ companyId, data, actor, context }) {
    validateActor(actor);
    if (typeof data?.name !== 'string' || data.name.trim().length < 3 || data.name.trim().length > 180) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'name is required and must have between 3 and 180 chars.');
    }
    const currency = validateCurrency(data.currency);
    const description = data.description === undefined || data.description === null ? null : String(data.description).trim();
    if (description && description.length > 2000) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'description cannot exceed 2000 chars.');
    }
    const id = randomUUID();
    try {
      return await withTransaction(database, async (client) => {
        await client.query(`
          INSERT INTO price_lists (id, company_id, name, description, currency, status, created_by)
          VALUES ($1::uuid, $2::uuid, $3, $4, $5, 'inactive', $6::uuid)
        `, [id, companyId, data.name.trim(), description, currency, actor.id]);
        await audit(client, {
          entityType: 'price_list', entityId: id, companyId, eventType: 'price_list_created',
          after: { name: data.name.trim(), currency, status: 'inactive' }, actor, context, priceListId: id,
        });
        return { id, companyId, name: data.name.trim(), description, currency, status: 'inactive', items: [], assignments: [] };
      });
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'price_lists_company_id_name_key') {
        throw new DomainError(409, 'PRICE_LIST_NAME_EXISTS', 'Price list name already exists', 'Use a different name for this company.');
      }
      throw error;
    }
  }

  async function getEditablePriceList(client, companyId, priceListId) {
    const result = await client.query(`
      SELECT id::text AS id, status
      FROM price_lists
      WHERE id = $1::uuid AND company_id = $2::uuid
      FOR UPDATE
    `, [priceListId, companyId]);
    const list = result.rows[0];
    if (!list) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price list was not found.');
    if (list.status === 'active') {
      throw new DomainError(409, 'PRICE_LIST_MUST_BE_INACTIVE', 'Deactivate the price list first', 'Deactivate a price list before changing its items or assignments.');
    }
    return list;
  }

  async function createItem({ companyId, priceListId, data, actor, context }) {
    validateActor(actor);
    validateId(priceListId, 'priceListId');
    const productId = validateId(data?.productId, 'productId');
    const storeId = data?.storeId ? validateId(data.storeId, 'storeId') : null;
    const priceType = data?.priceType ?? 'regular';
    if (!PRICE_TYPES.has(priceType)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `priceType must be one of: ${Array.from(PRICE_TYPES).join(', ')}.`);
    }
    const amount = parseAmount(data?.amount);
    const effectiveFrom = parseTimestamp(data?.effectiveFrom, 'effectiveFrom') ?? new Date().toISOString();
    const effectiveTo = parseTimestamp(data?.effectiveTo, 'effectiveTo');
    if (effectiveTo && effectiveTo <= effectiveFrom) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'effectiveTo must be greater than effectiveFrom.');
    }
    const priority = validatePriority(data?.priority);
    const id = randomUUID();

    return withTransaction(database, async (client) => {
      await getEditablePriceList(client, companyId, priceListId);
      const productResult = await client.query(`
        SELECT id::text AS id, store_id::text AS "storeId"
        FROM products
        WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
      `, [productId, companyId]);
      const product = productResult.rows[0];
      if (!product) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Active product was not found in this company.');
      if (storeId) {
        const storeResult = await client.query(`
          SELECT id::text AS id FROM stores
          WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
        `, [storeId, companyId]);
        if (!storeResult.rowCount) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Active store was not found in this company.');
        if (product.storeId && product.storeId !== storeId) {
          throw new DomainError(409, 'PRODUCT_STORE_MISMATCH', 'Product/store mismatch', 'The item store does not own this product.');
        }
      }
      await client.query(`
        INSERT INTO price_list_items (
          id, company_id, price_list_id, product_id, store_id, price_type,
          amount, effective_from, effective_to, is_active, priority
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6,
          $7::numeric, $8::timestamptz, $9::timestamptz, TRUE, $10::int)
      `, [id, companyId, priceListId, productId, storeId, priceType, amount, effectiveFrom, effectiveTo, priority]);
      await audit(client, {
        entityType: 'price_item', entityId: id, companyId, eventType: 'price_item_created',
        after: { productId, storeId, priceType, amount: amount.toFixed(4), priority, isActive: true },
        actor, context, priceListId,
      });
      return {
        id, companyId, priceListId, productId, storeId, priceType,
        amount: amount.toFixed(4), effectiveFrom, effectiveTo, priority, isActive: true,
      };
    });
  }

  async function createAssignment({ companyId, priceListId, data, actor, context }) {
    validateActor(actor);
    validateId(priceListId, 'priceListId');
    const storeId = data?.storeId ? validateId(data.storeId, 'storeId') : null;
    const channel = data?.channel ? String(data.channel).trim().toLowerCase() : null;
    if (!storeId && !channel) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'Provide a storeId, a channel, or both for an explicit assignment.');
    }
    if (channel && !CHANNEL.test(channel)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'channel must start with a letter and contain only lowercase letters, digits, underscores, or hyphens (max 40 chars).');
    }
    const priority = validatePriority(data?.priority);
    const id = randomUUID();

    return withTransaction(database, async (client) => {
      await getEditablePriceList(client, companyId, priceListId);
      if (storeId) {
        const store = await client.query(`
          SELECT id::text AS id FROM stores
          WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
        `, [storeId, companyId]);
        if (!store.rowCount) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Active store was not found in this company.');
      }
      await client.query(`
        INSERT INTO price_list_assignments (
          id, company_id, price_list_id, store_id, channel, priority, status, created_by
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::int, 'active', $7::uuid)
      `, [id, companyId, priceListId, storeId, channel, priority, actor.id]);
      await audit(client, {
        entityType: 'price_assignment', entityId: id, companyId, eventType: 'price_assignment_created',
        after: { storeId, channel, priority, status: 'active' }, actor, context, priceListId,
      });
      return { id, companyId, priceListId, storeId, channel, priority, status: 'active' };
    });
  }

  async function setListStatus({ companyId, priceListId, status: requestedStatus, reason, actor, context }) {
    validateActor(actor);
    const status = validateStatus(requestedStatus);
    const normalizedReason = validateReason(reason, status);
    validateId(priceListId, 'priceListId');
    return withTransaction(database, async (client) => {
      const result = await client.query(`
        SELECT id::text AS id, name, currency, status
        FROM price_lists
        WHERE id = $1::uuid AND company_id = $2::uuid
        FOR UPDATE
      `, [priceListId, companyId]);
      const current = result.rows[0];
      if (!current) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price list was not found.');
      if (current.status === status) return { ...current, changed: false };
      if (status === 'active') {
        const readiness = await client.query(`
          SELECT
            EXISTS (SELECT 1 FROM price_list_items WHERE company_id = $1::uuid AND price_list_id = $2::uuid AND is_active) AS "hasItems",
            EXISTS (SELECT 1 FROM price_list_assignments WHERE company_id = $1::uuid AND price_list_id = $2::uuid AND status = 'active') AS "hasAssignments"
        `, [companyId, priceListId]);
        if (!readiness.rows[0].hasItems || !readiness.rows[0].hasAssignments) {
          throw new DomainError(409, 'PRICE_LIST_NOT_READY', 'Price list is not ready', 'Add at least one active item and one explicit active assignment before activating this list.');
        }
      }
      const updated = (await client.query(`
        UPDATE price_lists SET status = $3, updated_at = NOW()
        WHERE id = $1::uuid AND company_id = $2::uuid
        RETURNING id::text AS id, name, currency, status
      `, [priceListId, companyId, status])).rows[0];
      await audit(client, {
        entityType: 'price_list', entityId: priceListId, companyId,
        eventType: `price_list_${status === 'active' ? 'activated' : 'deactivated'}`,
        reason: normalizedReason, before: { status: current.status }, after: { status: updated.status },
        actor, context, priceListId,
      });
      return { ...updated, changed: true };
    });
  }

  async function setItemStatus({ companyId, priceListId, itemId, status: requestedStatus, reason, actor, context }) {
    validateActor(actor);
    const status = validateStatus(requestedStatus);
    const normalizedReason = validateReason(reason, status);
    validateId(priceListId, 'priceListId');
    validateId(itemId, 'itemId');
    return withTransaction(database, async (client) => {
      await getEditablePriceList(client, companyId, priceListId);
      const result = await client.query(`
        SELECT id::text AS id, is_active AS "isActive", product_id::text AS "productId",
               store_id::text AS "storeId", amount::text AS amount
        FROM price_list_items
        WHERE id = $1::uuid AND price_list_id = $2::uuid AND company_id = $3::uuid
        FOR UPDATE
      `, [itemId, priceListId, companyId]);
      const current = result.rows[0];
      if (!current) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price list item was not found.');
      const isActive = status === 'active';
      if (current.isActive === isActive) return { ...current, status, changed: false };
      const updated = (await client.query(`
        UPDATE price_list_items SET is_active = $4, updated_at = NOW()
        WHERE id = $1::uuid AND price_list_id = $2::uuid AND company_id = $3::uuid
        RETURNING id::text AS id, is_active AS "isActive"
      `, [itemId, priceListId, companyId, isActive])).rows[0];
      await audit(client, {
        entityType: 'price_item', entityId: itemId, companyId,
        eventType: `price_item_${status === 'active' ? 'activated' : 'deactivated'}`,
        reason: normalizedReason, before: { isActive: current.isActive },
        after: { isActive: updated.isActive, productId: current.productId, storeId: current.storeId, amount: current.amount },
        actor, context, priceListId,
      });
      return { ...updated, status, changed: true };
    });
  }

  async function setAssignmentStatus({ companyId, priceListId, assignmentId, status: requestedStatus, reason, actor, context }) {
    validateActor(actor);
    const status = validateStatus(requestedStatus);
    const normalizedReason = validateReason(reason, status);
    validateId(priceListId, 'priceListId');
    validateId(assignmentId, 'assignmentId');
    return withTransaction(database, async (client) => {
      await getEditablePriceList(client, companyId, priceListId);
      const result = await client.query(`
        SELECT id::text AS id, status, store_id::text AS "storeId", channel, priority
        FROM price_list_assignments
        WHERE id = $1::uuid AND price_list_id = $2::uuid AND company_id = $3::uuid
        FOR UPDATE
      `, [assignmentId, priceListId, companyId]);
      const current = result.rows[0];
      if (!current) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price list assignment was not found.');
      if (current.status === status) return { ...current, changed: false };
      const updated = (await client.query(`
        UPDATE price_list_assignments SET status = $4, updated_at = NOW()
        WHERE id = $1::uuid AND price_list_id = $2::uuid AND company_id = $3::uuid
        RETURNING id::text AS id, status
      `, [assignmentId, priceListId, companyId, status])).rows[0];
      await audit(client, {
        entityType: 'price_assignment', entityId: assignmentId, companyId,
        eventType: `price_assignment_${status === 'active' ? 'activated' : 'deactivated'}`,
        reason: normalizedReason, before: { status: current.status },
        after: { status: updated.status, storeId: current.storeId, channel: current.channel, priority: current.priority },
        actor, context, priceListId,
      });
      return { ...updated, storeId: current.storeId, channel: current.channel, priority: current.priority, changed: true };
    });
  }

  async function history({ companyId, priceListId }) {
    validateId(priceListId, 'priceListId');
    return (await database.query(`
      SELECT log.entity_type AS "entityType", log.entity_id::text AS "entityId",
             log.event_type AS "eventType", log.reason,
             log.before_snapshot AS "before", log.after_snapshot AS "after",
             log.actor_user_id::text AS "actorId", actor.email AS "actorEmail",
             log.created_at AS "createdAt"
      FROM admin_entity_audit_logs AS log
      LEFT JOIN app_users AS actor ON actor.id = log.actor_user_id
      WHERE log.company_id = $1::uuid
        AND log.entity_type IN ('price_list', 'price_item', 'price_assignment')
        AND (log.entity_id = $2::uuid
          OR log.before_snapshot->>'priceListId' = $2
          OR log.after_snapshot->>'priceListId' = $2)
      ORDER BY log.created_at DESC
      LIMIT 200
    `, [companyId, priceListId])).rows;
  }

  return Object.freeze({
    listPriceLists, createPriceList, createItem, createAssignment,
    setListStatus, setItemStatus, setAssignmentStatus, history,
  });
}

module.exports = { createPriceListService, CHANNEL };

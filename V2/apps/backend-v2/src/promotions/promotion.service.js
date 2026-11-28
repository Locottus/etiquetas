'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('../prices/errors');
const { parseAmount } = require('../prices/price.service');
const { withTransaction } = require('../prices/transaction');

const DISCOUNT_TYPES = new Set(['percent', 'amount', 'fixed_price']);

function validateTimestamp(value, field) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a valid date time.`);
  }
  return date.toISOString();
}

function createPromotionService({ database }) {
  async function listPromotions({ companyId, storeId = null, productId = null, activeAt = null, status = null }) {
    const parameters = [companyId];
    const filters = ['promotion.company_id = $1::uuid'];
    if (storeId) {
      parameters.push(storeId);
      filters.push(`(assignment.store_id IS NULL OR assignment.store_id = $${parameters.length}::uuid)`);
    }
    if (productId) {
      parameters.push(productId);
      filters.push(`(assignment.product_id IS NULL OR assignment.product_id = $${parameters.length}::uuid)`);
    }
    if (status !== null) {
      if (!['active', 'inactive'].includes(status)) {
        throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'status must be active or inactive.');
      }
      parameters.push(status);
      filters.push(`promotion.status = $${parameters.length}`);
    }
    if (activeAt) {
      parameters.push(activeAt);
      const param = `$${parameters.length}::timestamptz`;
      filters.push(`promotion.starts_at <= ${param} AND (promotion.ends_at IS NULL OR promotion.ends_at > ${param})`);
    }
    const result = await database.query(`
      SELECT promotion.id::text AS id,
             promotion.name,
             promotion.promotion_type AS "promotionType",
             promotion.discount_type AS "discountType",
             promotion.discount_value::text AS "discountValue",
             promotion.multibuy_buy_qty AS "multibuyBuyQty",
             promotion.multibuy_pay_qty AS "multibuyPayQty",
             promotion.priority,
             promotion.stackable,
             promotion.status,
             promotion.starts_at AS "startsAt",
             promotion.ends_at AS "endsAt",
             promotion.timezone,
             promotion.metadata,
             promotion.created_at AS "createdAt",
             promotion.updated_at AS "updatedAt",
             assignment.id::text AS "assignmentId",
             assignment.store_id::text AS "storeId",
             store.name AS "storeName",
             assignment.product_id::text AS "productId",
             product.title AS "productName",
             assignment.category,
             assignment.brand
      FROM promotions AS promotion
      LEFT JOIN promotion_assignments AS assignment
        ON assignment.promotion_id = promotion.id
       AND assignment.company_id = promotion.company_id
       AND assignment.status = 'active'
      LEFT JOIN stores AS store
        ON store.id = assignment.store_id AND store.company_id = assignment.company_id
      LEFT JOIN products AS product
        ON product.id = assignment.product_id AND product.company_id = assignment.company_id
      WHERE ${filters.join(' AND ')}
      ORDER BY promotion.priority ASC, promotion.created_at DESC
      LIMIT 2000
    `, parameters);
    return result.rows;
  }

  async function setPromotionStatus({ companyId, promotionId, status, reason = null, actor, context = {} }) {
    if (!['active', 'inactive'].includes(status)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'status must be active or inactive.');
    }
    if (reason !== null && (typeof reason !== 'string' || reason.length > 500)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'reason must be text up to 500 characters.');
    }
    const normalizedReason = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
    if (status === 'inactive' && (!normalizedReason || normalizedReason.length < 3)) {
      throw new DomainError(400, 'REASON_REQUIRED', 'A reason is required to deactivate the promotion.');
    }

    return withTransaction(database, async (client) => {
      const current = (await client.query(`
        SELECT id::text AS id, company_id::text AS "companyId", name, status
        FROM promotions
        WHERE id = $1::uuid AND company_id = $2::uuid
        FOR UPDATE
      `, [promotionId, companyId])).rows[0];
      if (!current) {
        throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Promotion was not found.');
      }
      if (current.status === status) return { ...current, changed: false };

      const updated = (await client.query(`
        UPDATE promotions
        SET status = $3, updated_at = NOW()
        WHERE id = $1::uuid AND company_id = $2::uuid
        RETURNING id::text AS id, company_id::text AS "companyId", name, status
      `, [promotionId, companyId, status])).rows[0];

      await client.query(`
        INSERT INTO admin_entity_audit_logs (
          entity_type, entity_id, company_id, event_type, reason, actor_user_id, actor_role,
          before_snapshot, after_snapshot, ip_address, user_agent, correlation_id
        ) VALUES (
          'promotion', $1::uuid, $2::uuid, $3, $4, $5::uuid, $6,
          $7::jsonb, $8::jsonb, $9, $10, $11
        )
      `, [
        promotionId, companyId, `promotion_${status === 'active' ? 'activated' : 'deactivated'}`,
        normalizedReason, actor.id, actor.role,
        JSON.stringify({ status: current.status }), JSON.stringify({ status: updated.status }),
        context.ip?.slice(0, 80) ?? null, context.userAgent?.slice(0, 300) ?? null,
        context.correlationId ?? 'promotion-lifecycle',
      ]);

      return { ...updated, changed: true };
    });
  }

  async function promotionHistory({ companyId, promotionId }) {
    return (await database.query(`
      SELECT log.event_type AS "eventType",
             log.reason,
             log.before_snapshot AS "before",
             log.after_snapshot AS "after",
             log.actor_user_id::text AS "actorId",
             actor.email AS "actorEmail",
             log.created_at AS "createdAt"
      FROM admin_entity_audit_logs AS log
      LEFT JOIN app_users AS actor ON actor.id = log.actor_user_id
      WHERE log.entity_type = 'promotion'
        AND log.entity_id = $1::uuid
        AND log.company_id = $2::uuid
      ORDER BY log.created_at DESC
      LIMIT 50
    `, [promotionId, companyId])).rows;
  }

  async function createPromotion({ companyId, actorUserId = null, data }) {
    const discountType = data?.discountType;
    if (!DISCOUNT_TYPES.has(discountType)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `discountType must be one of ${Array.from(DISCOUNT_TYPES).join(', ')}.`);
    }
    const startsAt = validateTimestamp(data?.startsAt, 'startsAt');
    const endsAt = data?.endsAt ? validateTimestamp(data.endsAt, 'endsAt') : null;
    if (endsAt && endsAt <= startsAt) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'endsAt must be greater than startsAt.');
    }
    if (typeof data?.name !== 'string' || data.name.trim().length < 3) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'name is required and must have at least 3 chars.');
    }

    const discountValue = discountType === 'multibuy' ? null : parseAmount(data.discountValue ?? 0, 'discountValue');
    if (discountType === 'percent' && discountValue > 100) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'percent discountValue cannot exceed 100.');
    }
    if (discountType === 'multibuy'
      && (!Number.isInteger(data?.multibuyBuyQty) || !Number.isInteger(data?.multibuyPayQty)
        || data.multibuyBuyQty <= data.multibuyPayQty || data.multibuyPayQty < 1)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'multibuy requires buy quantity greater than pay quantity.');
    }
    if (!['active', 'inactive'].includes(data?.status ?? 'active')) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'status must be active or inactive.');
    }
    const priority = Number.isInteger(data?.priority) ? data.priority : 100;
    const assignments = Array.isArray(data?.assignments) ? data.assignments : [];
    const promotionId = randomUUID();

    return withTransaction(database, async (client) => {
      await client.query(`
        INSERT INTO promotions (
          id, company_id, name, promotion_type, discount_type, discount_value,
          multibuy_buy_qty, multibuy_pay_qty, priority, stackable, status,
          starts_at, ends_at, timezone, metadata, created_by
        ) VALUES (
          $1::uuid, $2::uuid, $3, $4, $5, $6::numeric,
          $7::int, $8::int, $9::int, $10, $11,
          $12::timestamptz, $13::timestamptz, $14, $15::jsonb, $16::uuid
        )
      `, [
        promotionId, companyId, data.name.trim(), data.promotionType ?? 'generic', discountType, discountValue,
        data.multibuyBuyQty ?? null, data.multibuyPayQty ?? null, priority, Boolean(data.stackable),
        data.status ?? 'active', startsAt, endsAt, data.timezone ?? 'UTC',
        JSON.stringify(data.metadata ?? {}), actorUserId
      ]);

      for (const assignment of assignments) {
        if (assignment.storeId) {
          const store = await client.query('SELECT 1 FROM stores WHERE id = $1::uuid AND company_id = $2::uuid', [assignment.storeId, companyId]);
          if (!store.rowCount) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Promotion assignment store was not found.');
        }
        if (assignment.productId) {
          const product = await client.query('SELECT 1 FROM products WHERE id = $1::uuid AND company_id = $2::uuid', [assignment.productId, companyId]);
          if (!product.rowCount) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Promotion assignment product was not found.');
        }
        await client.query(`
          INSERT INTO promotion_assignments (
            id, company_id, promotion_id, store_id, product_id, category, brand, priority_override, status
          ) VALUES (
            $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8::int, 'active'
          )
        `, [
          randomUUID(), companyId, promotionId, assignment.storeId ?? null, assignment.productId ?? null,
          assignment.category ?? null, assignment.brand ?? null, assignment.priorityOverride ?? null,
        ]);
      }

      return {
        id: promotionId,
        companyId,
        name: data.name.trim(),
        discountType,
        discountValue: discountValue === null ? null : discountValue.toFixed(4),
        startsAt,
        endsAt,
        priority,
        assignments: assignments.length,
      };
    });
  }

  function applyDiscount(baseAmount, promotion) {
    if (promotion.discountType === 'fixed_price') return Number(promotion.discountValue);
    if (promotion.discountType === 'percent') {
      const next = baseAmount - ((baseAmount * Number(promotion.discountValue)) / 100);
      return Number(Math.max(next, 0).toFixed(4));
    }
    if (promotion.discountType === 'amount') {
      return Number(Math.max(baseAmount - Number(promotion.discountValue), 0).toFixed(4));
    }
    return baseAmount;
  }

  async function resolvePromotion({ companyId, productId, storeId = null, amount, effectiveAt = new Date().toISOString() }) {
    const candidates = await database.query(`
      SELECT DISTINCT ON (promotion.id)
             promotion.id::text AS id,
             promotion.discount_type AS "discountType",
             promotion.discount_value::text AS "discountValue",
             COALESCE(assignment.priority_override, promotion.priority) AS priority,
             promotion.stackable,
             assignment.id::text AS "assignmentId"
      FROM promotions AS promotion
      JOIN products AS product
        ON product.id = $3::uuid AND product.company_id = promotion.company_id
      LEFT JOIN promotion_assignments AS assignment
        ON assignment.promotion_id = promotion.id
       AND assignment.company_id = promotion.company_id
       AND assignment.status = 'active'
        AND (assignment.product_id IS NULL OR assignment.product_id = product.id)
        AND (assignment.store_id IS NULL OR assignment.store_id = $4::uuid)
        AND (assignment.category IS NULL OR assignment.category = product.attr_category)
        AND (assignment.brand IS NULL OR assignment.brand = product.attr_name)
      WHERE promotion.company_id = $1::uuid
        AND promotion.status = 'active'
        AND promotion.discount_type <> 'multibuy'
        AND promotion.starts_at <= $2::timestamptz
        AND (promotion.ends_at IS NULL OR promotion.ends_at > $2::timestamptz)
        AND (
          NOT EXISTS (SELECT 1 FROM promotion_assignments AS configured WHERE configured.promotion_id = promotion.id
            AND configured.company_id = promotion.company_id AND configured.status = 'active')
          OR assignment.id IS NOT NULL
        )
      ORDER BY promotion.id ASC, COALESCE(assignment.priority_override, promotion.priority) ASC
    `, [companyId, effectiveAt, productId, storeId]);

    candidates.rows.sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id));
    if (!candidates.rows.length) {
      return { finalAmount: Number(amount).toFixed(4), appliedPromotions: [], conflicts: [] };
    }

    const applied = [];
    const conflicts = [];
    let final = Number(amount);
    for (const candidate of candidates.rows) {
      if (!candidate.stackable && applied.length > 0) {
        conflicts.push(candidate.id);
        continue;
      }
      final = applyDiscount(final, candidate);
      applied.push(candidate.id);
      if (!candidate.stackable) break;
    }

    if (candidates.rows.length > 1) {
      const winner = applied[0];
      for (const candidate of candidates.rows.slice(1)) {
        if (candidate.id === winner) continue;
        await database.query(`
          INSERT INTO promotion_conflicts (
            id, company_id, left_promotion_id, right_promotion_id, product_id, store_id, resolution, resolved_promotion_id, metadata
          )
          SELECT
            $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, 'winner_priority', $7::uuid, $8::jsonb
          WHERE NOT EXISTS (
            SELECT 1 FROM promotion_conflicts
            WHERE company_id = $2::uuid AND left_promotion_id = $3::uuid
              AND right_promotion_id = $4::uuid
              AND (product_id IS NOT DISTINCT FROM $5::uuid)
              AND (store_id IS NOT DISTINCT FROM $6::uuid)
              AND detected_at >= NOW() - INTERVAL '1 hour'
          )
        `, [
          randomUUID(), companyId, winner, candidate.id, productId, storeId,
          winner, JSON.stringify({ evaluatedAt: effectiveAt }),
        ]);
      }
    }

    return { finalAmount: final.toFixed(4), appliedPromotions: applied, conflicts };
  }

  return {
    listPromotions,
    createPromotion,
    setPromotionStatus,
    promotionHistory,
    resolvePromotion,
  };
}

module.exports = { createPromotionService };

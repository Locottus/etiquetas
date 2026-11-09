'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('./errors');
const { withTransaction } = require('./transaction');

const PRICE_TYPES = new Set(['regular', 'promotional', 'offer', 'wholesale', 'retail']);

function parseAmount(value, field = 'amount') {
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(number) || number < 0) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a positive number.`);
  }
  return Number(number.toFixed(4));
}

function validateCurrency(currency) {
  if (typeof currency !== 'string' || !/^[A-Z]{3,10}$/.test(currency.trim())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'currency must be an uppercase code between 3 and 10 chars.');
  }
  return currency.trim();
}

function validatePriceType(priceType) {
  if (!PRICE_TYPES.has(priceType)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `priceType must be one of: ${Array.from(PRICE_TYPES).join(', ')}.`);
  }
  return priceType;
}

function parseOptionalTimestamp(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a valid date time.`);
  }
  return date.toISOString();
}

function createPriceService({ database }) {
  async function assertScope(client, companyId, productId, storeId) {
    const product = await client.query(`
      SELECT id::text AS id, store_id::text AS "storeId", status
      FROM products
      WHERE id = $1::uuid AND company_id = $2::uuid
    `, [productId, companyId]);
    const row = product.rows[0];
    if (!row) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Product does not exist in the requested company.');
    if (storeId) {
      const store = await client.query(`
        SELECT id::text AS id, status
        FROM stores
        WHERE id = $1::uuid AND company_id = $2::uuid
      `, [storeId, companyId]);
      if (!store.rows[0]) {
        throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Store does not exist in the requested company.');
      }
    }
    return row;
  }

  async function listPrices({ companyId, storeId = null, productId = null, asOf = null, includeInactive = false }) {
    const parameters = [companyId];
    const filters = ['price.company_id = $1::uuid'];
    if (storeId) {
      parameters.push(storeId);
      filters.push(`price.store_id = $${parameters.length}::uuid`);
    }
    if (productId) {
      parameters.push(productId);
      filters.push(`price.product_id = $${parameters.length}::uuid`);
    }
    if (!includeInactive) filters.push('price.is_active = TRUE');
    if (asOf) {
      parameters.push(asOf);
      const param = `$${parameters.length}::timestamptz`;
      filters.push(`price.effective_from <= ${param} AND (price.effective_to IS NULL OR price.effective_to > ${param})`);
    }
    const result = await database.query(`
      SELECT price.id::text AS id,
             price.company_id::text AS "companyId",
             price.store_id::text AS "storeId",
             price.product_id::text AS "productId",
             product.title AS "productTitle",
             price.price_type AS "priceType",
             price.amount::text AS amount,
             price.currency,
             price.unit_of_measure AS "unitOfMeasure",
             price.min_quantity::text AS "minQuantity",
             price.is_active AS "isActive",
             price.effective_from AS "effectiveFrom",
             price.effective_to AS "effectiveTo",
             price.source,
             price.created_at AS "createdAt",
             price.updated_at AS "updatedAt"
      FROM product_prices AS price
      JOIN products AS product
        ON product.id = price.product_id AND product.company_id = price.company_id
      WHERE ${filters.join(' AND ')}
      ORDER BY price.updated_at DESC
      LIMIT 1000
    `, parameters);
    return result.rows;
  }

  async function createPrice({ companyId, actorUserId = null, data, changeOrigin = 'manual' }) {
    const productId = data?.productId;
    const storeId = data?.storeId ?? null;
    const amount = parseAmount(data?.amount);
    const currency = validateCurrency(data?.currency ?? 'USD');
    const priceType = validatePriceType(data?.priceType ?? 'regular');
    const effectiveFrom = parseOptionalTimestamp(data?.effectiveFrom, 'effectiveFrom') ?? new Date().toISOString();
    const effectiveTo = parseOptionalTimestamp(data?.effectiveTo, 'effectiveTo');
    if (effectiveTo && effectiveTo <= effectiveFrom) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'effectiveTo must be greater than effectiveFrom.');
    }

    return withTransaction(database, async (client) => {
      await assertScope(client, companyId, productId, storeId);
      const previous = await client.query(`
        SELECT id::text AS id, amount::text AS amount, currency
        FROM product_prices
        WHERE company_id = $1::uuid
          AND product_id = $2::uuid
          AND (store_id IS NOT DISTINCT FROM $3::uuid)
          AND price_type = $4
          AND is_active = TRUE
          AND effective_to IS NULL
        ORDER BY effective_from DESC, created_at DESC
        LIMIT 1
      `, [companyId, productId, storeId, priceType]);

      if (previous.rows[0]) {
        await client.query(`
          UPDATE product_prices
          SET is_active = FALSE, effective_to = $5::timestamptz, updated_at = NOW()
          WHERE id = $1::uuid
            AND company_id = $2::uuid
            AND product_id = $3::uuid
            AND (store_id IS NOT DISTINCT FROM $4::uuid)
            AND is_active = TRUE
            AND effective_to IS NULL
        `, [previous.rows[0].id, companyId, productId, storeId, effectiveFrom]);
      }

      const priceId = randomUUID();
      await client.query(`
        INSERT INTO product_prices (
          id, company_id, store_id, product_id, price_type, amount, currency,
          unit_of_measure, min_quantity, is_active, effective_from, effective_to, source, metadata, created_by
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::numeric, $7,
          $8, $9::numeric, TRUE, $10::timestamptz, $11::timestamptz, $12, $13::jsonb, $14::uuid
        )
      `, [
        priceId, companyId, storeId, productId, priceType, amount, currency,
        data.unitOfMeasure ?? null, data.minQuantity ?? null, effectiveFrom, effectiveTo,
        data.source ?? 'manual', JSON.stringify(data.metadata ?? {}), actorUserId
      ]);

      await client.query(`
        INSERT INTO price_history (
          id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
          change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::numeric, $7::numeric, $8,
          $9, $10::uuid, $11, $12::timestamptz, 'price_active', 'publication_pending', $13::jsonb
        )
      `, [
        randomUUID(), companyId, storeId, productId, priceId,
        previous.rows[0]?.amount ?? null, amount, currency,
        previous.rows[0] ? 'updated' : 'created', actorUserId, changeOrigin, effectiveFrom,
        JSON.stringify({ previousPriceId: previous.rows[0]?.id ?? null }),
      ]);

      return {
        id: priceId,
        companyId,
        storeId,
        productId,
        priceType,
        amount: amount.toFixed(4),
        currency,
        effectiveFrom,
        effectiveTo,
      };
    });
  }

  async function updatePrice({ companyId, priceId, actorUserId = null, patch, changeOrigin = 'manual' }) {
    const currentResult = await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
             product_id::text AS "productId", amount::text AS amount, currency,
             price_type AS "priceType", is_active AS "isActive",
             effective_from AS "effectiveFrom", effective_to AS "effectiveTo"
      FROM product_prices
      WHERE id = $1::uuid AND company_id = $2::uuid
      LIMIT 1
    `, [priceId, companyId]);
    const current = currentResult.rows[0];
    if (!current) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price was not found.');

    const nextAmount = patch.amount === undefined ? Number(current.amount) : parseAmount(patch.amount);
    const nextCurrency = patch.currency === undefined ? current.currency : validateCurrency(patch.currency);
    const nextEffectiveTo = patch.effectiveTo === undefined ? current.effectiveTo : parseOptionalTimestamp(patch.effectiveTo, 'effectiveTo');
    const nextIsActive = patch.isActive === undefined ? current.isActive : Boolean(patch.isActive);
    if (nextEffectiveTo && nextEffectiveTo <= current.effectiveFrom) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'effectiveTo must be greater than effectiveFrom.');
    }

    await database.query(`
      UPDATE product_prices
      SET amount = $3::numeric,
          currency = $4,
          unit_of_measure = COALESCE($5, unit_of_measure),
          min_quantity = COALESCE($6::numeric, min_quantity),
          effective_to = $7::timestamptz,
          is_active = $8,
          source = COALESCE($9, source),
          metadata = COALESCE($10::jsonb, metadata),
          updated_at = NOW()
      WHERE id = $1::uuid AND company_id = $2::uuid
    `, [
      priceId, companyId, nextAmount, nextCurrency, patch.unitOfMeasure ?? null, patch.minQuantity ?? null,
      nextEffectiveTo, nextIsActive, patch.source ?? null, patch.metadata ? JSON.stringify(patch.metadata) : null,
    ]);

    await database.query(`
      INSERT INTO price_history (
        id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
        change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::numeric, $7::numeric, $8,
        'updated', $9::uuid, $10, NOW(), $11, 'publication_pending', $12::jsonb
      )
    `, [
      randomUUID(), companyId, current.storeId, current.productId, priceId,
      current.amount, nextAmount, nextCurrency, actorUserId, changeOrigin,
      nextIsActive ? 'price_active' : 'price_pending', JSON.stringify({ patch }),
    ]);

    return {
      id: priceId,
      companyId,
      storeId: current.storeId,
      productId: current.productId,
      priceType: current.priceType,
      amount: nextAmount.toFixed(4),
      currency: nextCurrency,
      isActive: nextIsActive,
      effectiveFrom: current.effectiveFrom,
      effectiveTo: nextEffectiveTo,
    };
  }

  async function priceHistory({ companyId, priceId }) {
    const history = await database.query(`
      SELECT id::text AS id,
             company_id::text AS "companyId",
             store_id::text AS "storeId",
             product_id::text AS "productId",
             price_id::text AS "priceId",
             previous_amount::text AS "previousAmount",
             new_amount::text AS "newAmount",
             currency,
             change_type AS "changeType",
             changed_by::text AS "changedBy",
             change_origin AS "changeOrigin",
             effective_at AS "effectiveAt",
             status,
             publication_status AS "publicationStatus",
             metadata,
             created_at AS "createdAt"
      FROM price_history
      WHERE company_id = $1::uuid AND price_id = $2::uuid
      ORDER BY effective_at DESC, created_at DESC
      LIMIT 500
    `, [companyId, priceId]);
    return history.rows;
  }

  async function getPrice({ companyId, priceId }) {
    const result = await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
             product_id::text AS "productId", price_type AS "priceType",
             amount::text AS amount, currency, is_active AS "isActive",
             effective_from AS "effectiveFrom", effective_to AS "effectiveTo"
      FROM product_prices
      WHERE id = $1::uuid AND company_id = $2::uuid
    `, [priceId, companyId]);
    return result.rows[0] ?? null;
  }

  return {
    listPrices,
    createPrice,
    updatePrice,
    priceHistory,
    getPrice,
  };
}

module.exports = {
  createPriceService,
  PRICE_TYPES,
  parseAmount,
};

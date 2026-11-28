'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('./errors');
const { withTransaction } = require('./transaction');

const PRICE_TYPES = new Set(['regular', 'promotional', 'offer', 'wholesale', 'retail']);

function parseAmount(value, field = 'amount') {
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(number) || number < 0 || number > 9999999) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', `${field} must be a number between 0 and 9999999.`);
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

function createPriceService({ database, productSync = null, promotionService = null }) {
  let syncService = productSync;
  let publicationService = null;

  function setProductSync(service) {
    syncService = service;
  }

  function setPricePublication(service) {
    publicationService = service;
  }

  async function assertScope(client, companyId, productId, storeId) {
    const product = await client.query(`
      SELECT id::text AS id, store_id::text AS "storeId", status, price::text AS price, currency
      FROM products
      WHERE id = $1::uuid AND company_id = $2::uuid
    `, [productId, companyId]);
    const row = product.rows[0];
    if (!row) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Product does not exist in the requested company.');
    if (row.status !== 'active') {
      throw new DomainError(409, 'PRODUCT_NOT_ACTIVE', 'Product is not active', 'Prices can only be changed for active products.');
    }
    if (storeId) {
      const store = await client.query(`
        SELECT id::text AS id, status
        FROM stores
        WHERE id = $1::uuid AND company_id = $2::uuid
      `, [storeId, companyId]);
      if (!store.rows[0]) {
        throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Store does not exist in the requested company.');
      }
      if (store.rows[0].status !== 'active') {
        throw new DomainError(409, 'STORE_NOT_ACTIVE', 'Store is not active', 'Prices can only be changed for active stores.');
      }
    }
    if (storeId && row.storeId && row.storeId !== storeId) {
      throw new DomainError(409, 'PRODUCT_STORE_MISMATCH', 'Product/store mismatch', 'The selected store does not own this product.');
    }
    return row;
  }

  async function lockPriceScope(client, companyId, productId, storeId, priceType) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `${companyId}:${productId}:${storeId ?? 'company'}:${priceType}`,
    ]);
  }

  async function projectCurrentPrice(client, { companyId, productId, storeId, asOf = new Date().toISOString() }) {
    const current = await client.query(`
      SELECT amount::text AS amount, currency
      FROM product_prices
      WHERE company_id = $1::uuid
        AND product_id = $2::uuid
        AND ($3::uuid IS NULL OR store_id IS NULL OR store_id = $3::uuid)
        AND price_type = 'regular'
        AND is_active = TRUE
        AND effective_from <= $4::timestamptz
        AND (effective_to IS NULL OR effective_to > $4::timestamptz)
      ORDER BY (store_id = $3::uuid) DESC NULLS LAST, effective_from DESC, created_at DESC
      LIMIT 1
    `, [companyId, productId, storeId, asOf]);
    if (!current.rows[0]) return null;
    await client.query(`
      UPDATE products SET price = $3::numeric, currency = $4, updated_at = NOW()
      WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
    `, [productId, companyId, current.rows[0].amount, current.rows[0].currency]);
    return current.rows[0];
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
      SELECT price.id::text AS id, price.company_id::text AS "companyId",
             price.store_id::text AS "storeId", price.product_id::text AS "productId",
             product.title AS "productTitle", price.price_type AS "priceType",
             price.amount::text AS amount, price.currency,
             price.unit_of_measure AS "unitOfMeasure", price.min_quantity::text AS "minQuantity",
             price.is_active AS "isActive", price.effective_from AS "effectiveFrom",
             price.effective_to AS "effectiveTo", price.source,
             price.created_at AS "createdAt", price.updated_at AS "updatedAt"
      FROM product_prices AS price
      JOIN products AS product ON product.id = price.product_id AND product.company_id = price.company_id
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
      const product = await assertScope(client, companyId, productId, storeId);
      await lockPriceScope(client, companyId, productId, storeId, priceType);
      const previous = await client.query(`
        SELECT id::text AS id, amount::text AS amount, currency
        FROM product_prices
        WHERE company_id = $1::uuid AND product_id = $2::uuid
          AND (store_id IS NOT DISTINCT FROM $3::uuid)
          AND price_type = $4 AND is_active = TRUE
          AND (effective_to IS NULL OR effective_to > $5::timestamptz)
          AND effective_from < $5::timestamptz
        ORDER BY effective_from DESC, created_at DESC
        LIMIT 1
      `, [companyId, productId, storeId, priceType, effectiveFrom]);

      if (previous.rows[0]) {
        await client.query(`
          UPDATE product_prices SET effective_to = $2::timestamptz, updated_at = NOW()
          WHERE id = $1::uuid AND is_active = TRUE AND (effective_to IS NULL OR effective_to > $2::timestamptz)
        `, [previous.rows[0].id, effectiveFrom]);
      }

      const priceId = randomUUID();
      await client.query(`
        INSERT INTO product_prices (
          id, company_id, store_id, product_id, price_type, amount, currency,
          unit_of_measure, min_quantity, is_active, effective_from, effective_to,
          source, metadata, created_by
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::numeric, $7,
          $8, $9::numeric, TRUE, $10::timestamptz, $11::timestamptz,
          $12, $13::jsonb, $14::uuid
        )
      `, [
        priceId, companyId, storeId, productId, priceType, amount, currency,
        data.unitOfMeasure ?? null, data.minQuantity ?? null, effectiveFrom, effectiveTo,
        data.source ?? 'manual', JSON.stringify(data.metadata ?? {}), actorUserId,
      ]);

      await client.query(`
        INSERT INTO price_history (
          id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
          change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::numeric, $7::numeric, $8,
          $9, $10::uuid, $11, $12::timestamptz, $13, 'publication_pending', $14::jsonb
        )
      `, [
        randomUUID(), companyId, storeId, productId, priceId,
        previous.rows[0]?.amount ?? null, amount, currency,
        previous.rows[0] ? 'updated' : 'created', actorUserId, changeOrigin, effectiveFrom,
        new Date(effectiveFrom).getTime() > Date.now() ? 'price_scheduled' : 'price_active',
        JSON.stringify({ previousPriceId: previous.rows[0]?.id ?? null }),
      ]);

      await projectCurrentPrice(client, { companyId, productId, storeId: product.storeId ?? storeId });
      return {
        id: priceId, companyId, storeId, productId, priceType,
        amount: amount.toFixed(4), currency, effectiveFrom, effectiveTo,
        isActive: true,
      };
    });
  }

  async function updatePrice({ companyId, priceId, actorUserId = null, patch, changeOrigin = 'manual' }) {
    return withTransaction(database, async (client) => {
      const currentResult = await client.query(`
        SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
               product_id::text AS "productId", amount::text AS amount, currency,
               price_type AS "priceType", is_active AS "isActive",
               effective_from AS "effectiveFrom", effective_to AS "effectiveTo"
        FROM product_prices
        WHERE id = $1::uuid AND company_id = $2::uuid
        FOR UPDATE
      `, [priceId, companyId]);
      const current = currentResult.rows[0];
      if (!current) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price was not found.');
      await assertScope(client, companyId, current.productId, current.storeId);
      await lockPriceScope(client, companyId, current.productId, current.storeId, current.priceType);

      const nextAmount = patch.amount === undefined ? Number(current.amount) : parseAmount(patch.amount);
      const nextCurrency = patch.currency === undefined ? current.currency : validateCurrency(patch.currency);
      const nextEffectiveTo = patch.effectiveTo === undefined ? current.effectiveTo : parseOptionalTimestamp(patch.effectiveTo, 'effectiveTo');
      const nextIsActive = patch.isActive === undefined ? current.isActive : Boolean(patch.isActive);
      if (nextEffectiveTo && nextEffectiveTo <= current.effectiveFrom) {
        throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'effectiveTo must be greater than effectiveFrom.');
      }

      await client.query(`
        UPDATE product_prices
        SET amount = $3::numeric, currency = $4,
            unit_of_measure = COALESCE($5, unit_of_measure),
            min_quantity = COALESCE($6::numeric, min_quantity),
            effective_to = $7::timestamptz, is_active = $8,
            source = COALESCE($9, source), metadata = COALESCE($10::jsonb, metadata),
            updated_at = NOW()
        WHERE id = $1::uuid AND company_id = $2::uuid
      `, [
        priceId, companyId, nextAmount, nextCurrency, patch.unitOfMeasure ?? null, patch.minQuantity ?? null,
        nextEffectiveTo, nextIsActive, patch.source ?? null, patch.metadata ? JSON.stringify(patch.metadata) : null,
      ]);
      await client.query(`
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
      await projectCurrentPrice(client, { companyId, productId: current.productId, storeId: current.storeId });
      return {
        id: priceId, companyId, storeId: current.storeId, productId: current.productId,
        priceType: current.priceType, amount: nextAmount.toFixed(4), currency: nextCurrency,
        isActive: nextIsActive, effectiveFrom: current.effectiveFrom, effectiveTo: nextEffectiveTo,
      };
    });
  }

  async function setProductPrice({ companyId, productId, storeId = null, price, currency = null, actorUserId = null, correlationId = 'price-update' }) {
    const productResult = await database.query(`
      SELECT store_id::text AS "storeId", price::text AS "previousPrice", COALESCE(currency, 'USD') AS currency
      FROM products WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
    `, [productId, companyId]);
    const product = productResult.rows[0];
    if (!product) throw new DomainError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    const created = await createPrice({
      companyId,
      actorUserId,
      changeOrigin: 'customer',
      data: {
        productId, storeId: storeId ?? product.storeId,
        amount: price, currency: currency ?? product.currency,
        priceType: 'regular', source: 'legacy_product_price',
      },
    });
    const assignedList = await database.query(`
      SELECT EXISTS (
        SELECT 1
        FROM price_list_assignments AS assignment
        JOIN price_lists AS list
          ON list.id = assignment.price_list_id AND list.company_id = assignment.company_id
        JOIN price_list_items AS item
          ON item.price_list_id = list.id AND item.company_id = list.company_id
        WHERE assignment.company_id = $1::uuid
          AND assignment.status = 'active' AND list.status = 'active'
          AND (assignment.store_id IS NULL OR $3::uuid IS NULL OR assignment.store_id = $3::uuid)
          AND (assignment.channel IS NULL OR assignment.channel = 'esl')
          AND item.product_id = $2::uuid AND item.price_type = 'regular' AND item.is_active = TRUE
          AND (item.store_id IS NULL OR $3::uuid IS NULL OR item.store_id = $3::uuid)
          AND item.effective_from <= NOW()
          AND (item.effective_to IS NULL OR item.effective_to > NOW())
      ) AS "hasAssignedList"
    `, [companyId, productId, created.storeId]);
    const queued = assignedList.rows[0]?.hasAssignedList && publicationService
      ? await publicationService.publishPrice({
        companyId, priceId: created.id, actorUserId, correlationId,
      })
      : syncService
        ? await syncService.enqueue({ companyId, productIds: [productId], storeId: created.storeId, boundOnly: true, correlationId })
        : { status: 'not_configured', queued: 0 };
    return {
      productId,
      previousPrice: product.previousPrice === null ? null : Number(product.previousPrice),
      price: Number(created.amount),
      priceId: created.id,
      providerSync: queued.providerSync ?? queued.status,
      queued: queued.queued,
      refreshedLabels: 0,
      errorCode: null,
    };
  }

  async function resolveEffectivePrice({ companyId, productId, storeId = null, channel = null, effectiveAt = new Date().toISOString(), priceType = 'regular' }) {
    if (channel !== null && (typeof channel !== 'string' || !/^[a-z][a-z0-9_-]{0,39}$/.test(channel))) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'channel must start with a letter and contain only lowercase letters, digits, underscores, or hyphens (max 40 chars).');
    }
    const listResult = await database.query(`
      SELECT item.id::text AS "priceListItemId", item.amount::text AS amount,
             list.currency, list.id::text AS "priceListId", list.name AS "priceListName",
             assignment.id::text AS "priceListAssignmentId", product.title AS "productTitle"
      FROM price_list_assignments AS assignment
      JOIN price_lists AS list
        ON list.id = assignment.price_list_id AND list.company_id = assignment.company_id
      JOIN price_list_items AS item
        ON item.price_list_id = list.id AND item.company_id = list.company_id
      JOIN products AS product
        ON product.id = item.product_id AND product.company_id = item.company_id
      WHERE assignment.company_id = $1::uuid
        AND assignment.status = 'active' AND list.status = 'active'
        AND (assignment.store_id IS NULL OR assignment.store_id = $3::uuid)
        AND (assignment.channel IS NULL OR assignment.channel = $6)
        AND item.product_id = $2::uuid AND item.price_type = $5
        AND item.is_active = TRUE AND product.status = 'active'
        AND (item.store_id IS NULL OR item.store_id = $3::uuid)
        AND item.effective_from <= $4::timestamptz
        AND (item.effective_to IS NULL OR item.effective_to > $4::timestamptz)
      ORDER BY
        ((assignment.store_id IS NOT NULL)::int + (assignment.channel IS NOT NULL)::int) DESC,
        assignment.priority ASC,
        assignment.created_at ASC,
        assignment.id ASC,
        (item.store_id = $3::uuid) DESC NULLS LAST,
        item.priority ASC,
        item.effective_from DESC,
        item.updated_at DESC,
        item.id ASC
      LIMIT 1
    `, [companyId, productId, storeId, effectiveAt, priceType, channel]);
    const listPrice = listResult.rows[0] ?? null;

    const result = await database.query(`
      SELECT price.id::text AS id, price.company_id::text AS "companyId",
             price.store_id::text AS "storeId", price.product_id::text AS "productId",
             price.price_type AS "priceType", price.amount::text AS amount, price.currency,
             price.effective_from AS "effectiveFrom", price.effective_to AS "effectiveTo",
             product.title AS "productTitle", product.price::text AS "projectionPrice"
      FROM product_prices AS price
      JOIN products AS product ON product.id = price.product_id AND product.company_id = price.company_id
      WHERE price.company_id = $1::uuid AND price.product_id = $2::uuid
        AND price.price_type = $5
        AND price.is_active = TRUE
        AND price.effective_from <= $4::timestamptz
        AND (price.effective_to IS NULL OR price.effective_to > $4::timestamptz)
        AND ($3::uuid IS NULL OR price.store_id IS NULL OR price.store_id = $3::uuid)
      ORDER BY (price.store_id = $3::uuid) DESC NULLS LAST, price.effective_from DESC, price.created_at DESC
      LIMIT 1
    `, [companyId, productId, storeId, effectiveAt, priceType]);
    let selected = result.rows[0] ?? null;
    if (!selected && !listPrice) {
      const legacy = await database.query(`
        SELECT price::text AS amount, COALESCE(currency, 'USD') AS currency, title AS "productTitle"
        FROM products WHERE id = $1::uuid AND company_id = $2::uuid AND status = 'active'
      `, [productId, companyId]);
      if (!legacy.rows[0]?.amount) {
        throw new DomainError(409, 'PRICE_NOT_AVAILABLE', 'Price is not available', 'No active price exists for the product and store.');
      }
      selected = { ...legacy.rows[0], id: null, productId, storeId, priceType, source: 'legacy_product' };
    } else if (!selected && listPrice) {
      selected = {
        id: null, companyId, storeId, productId, priceType, productTitle: listPrice.productTitle,
        amount: listPrice.amount, currency: listPrice.currency, source: 'price_list',
      };
    }
    if (listPrice) {
      selected = {
        ...selected,
        amount: listPrice.amount,
        currency: listPrice.currency,
        source: 'price_list',
        priceListId: listPrice.priceListId,
        priceListName: listPrice.priceListName,
        priceListItemId: listPrice.priceListItemId,
        priceListAssignmentId: listPrice.priceListAssignmentId,
      };
    } else if (selected.source !== 'legacy_product') {
      selected = { ...selected, source: 'product_price' };
    }
    const baseAmount = Number(selected.amount);
    const promotion = promotionService
      ? await promotionService.resolvePromotion({ companyId, productId, storeId, amount: baseAmount, effectiveAt })
      : { finalAmount: baseAmount.toFixed(4), appliedPromotions: [], conflicts: [] };
    return {
      ...selected,
      baseAmount: baseAmount.toFixed(4),
      amount: promotion.finalAmount,
      appliedPromotions: promotion.appliedPromotions,
      promotionConflicts: promotion.conflicts,
    };
  }

  async function priceHistory({ companyId, priceId }) {
    return (await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
             product_id::text AS "productId", price_id::text AS "priceId",
             previous_amount::text AS "previousAmount", new_amount::text AS "newAmount", currency,
             change_type AS "changeType", changed_by::text AS "changedBy",
             change_origin AS "changeOrigin", effective_at AS "effectiveAt", status,
             publication_status AS "publicationStatus", metadata, created_at AS "createdAt"
      FROM price_history
      WHERE company_id = $1::uuid AND price_id = $2::uuid
      ORDER BY effective_at DESC, created_at DESC
      LIMIT 500
    `, [companyId, priceId])).rows;
  }

  async function getPrice({ companyId, priceId }) {
    return (await database.query(`
      SELECT id::text AS id, company_id::text AS "companyId", store_id::text AS "storeId",
             product_id::text AS "productId", price_type AS "priceType",
             amount::text AS amount, currency, is_active AS "isActive",
             effective_from AS "effectiveFrom", effective_to AS "effectiveTo"
      FROM product_prices WHERE id = $1::uuid AND company_id = $2::uuid
    `, [priceId, companyId])).rows[0] ?? null;
  }

  return Object.freeze({
    listPrices, createPrice, updatePrice, setProductPrice, resolveEffectivePrice,
    priceHistory, getPrice, setProductSync, setPricePublication,
  });
}

module.exports = { createPriceService, PRICE_TYPES, parseAmount };

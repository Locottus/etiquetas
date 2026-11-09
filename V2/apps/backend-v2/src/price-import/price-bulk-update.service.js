'use strict';

const { DomainError } = require('../prices/errors');

function adjustAmount(baseAmount, operation) {
  const value = Number(operation.value);
  if (!Number.isFinite(value)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'operation.value must be numeric.');
  }
  let next = baseAmount;
  if (operation.mode === 'percentage') {
    next = operation.direction === 'decrease'
      ? baseAmount * (1 - (value / 100))
      : baseAmount * (1 + (value / 100));
  } else if (operation.mode === 'amount') {
    next = operation.direction === 'decrease' ? baseAmount - value : baseAmount + value;
  } else {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'operation.mode must be percentage or amount.');
  }
  if (operation.roundTo !== undefined) {
    const roundTo = Number(operation.roundTo);
    if (!Number.isInteger(roundTo) || roundTo < 0 || roundTo > 4) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'operation.roundTo must be an integer between 0 and 4.');
    }
    return Number(Math.max(next, 0).toFixed(roundTo));
  }
  return Number(Math.max(next, 0).toFixed(4));
}

function createPriceBulkUpdateService({ database, priceService }) {
  async function previewOrCommit({ companyId, actorUserId = null, payload }) {
    if (!payload?.operation || !payload?.scope) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'scope and operation are required.');
    }
    const isDryRun = payload.preview !== false;
    const parameters = [companyId];
    const filters = ["product.company_id = $1::uuid", "product.status = 'active'"];
    if (Array.isArray(payload.scope.productIds) && payload.scope.productIds.length) {
      parameters.push(payload.scope.productIds);
      filters.push(`product.id = ANY($${parameters.length}::uuid[])`);
    }
    if (Array.isArray(payload.scope.storeIds) && payload.scope.storeIds.length) {
      parameters.push(payload.scope.storeIds);
      filters.push(`(product.store_id IS NULL OR product.store_id = ANY($${parameters.length}::uuid[]))`);
    }
    if (typeof payload.scope.category === 'string' && payload.scope.category.trim()) {
      parameters.push(payload.scope.category.trim());
      filters.push(`product.attr_category = $${parameters.length}`);
    }
    if (typeof payload.scope.brand === 'string' && payload.scope.brand.trim()) {
      parameters.push(payload.scope.brand.trim());
      filters.push(`product.attr_name = $${parameters.length}`);
    }

    const candidates = await database.query(`
      SELECT product.id::text AS "productId",
             product.title AS "productTitle",
             product.store_id::text AS "storeId",
             current.id::text AS "currentPriceId",
             current.amount::text AS "currentAmount",
             current.currency
      FROM products AS product
      LEFT JOIN LATERAL (
        SELECT id, amount, currency
        FROM product_prices
        WHERE company_id = product.company_id
          AND product_id = product.id
          AND is_active = TRUE
          AND price_type = 'regular'
          AND (effective_to IS NULL OR effective_to > NOW())
          AND effective_from <= NOW()
        ORDER BY effective_from DESC, created_at DESC
        LIMIT 1
      ) AS current ON TRUE
      WHERE ${filters.join(' AND ')}
      ORDER BY product.title ASC
      LIMIT 5000
    `, parameters);

    const preview = candidates.rows
      .filter((row) => row.currentAmount !== null)
      .map((row) => {
        const previousAmount = Number(row.currentAmount);
        const nextAmount = adjustAmount(previousAmount, payload.operation);
        return {
          productId: row.productId,
          productTitle: row.productTitle,
          storeId: row.storeId,
          currency: row.currency,
          previousAmount: previousAmount.toFixed(4),
          nextAmount: nextAmount.toFixed(4),
        };
      });

    if (isDryRun) {
      return {
        mode: 'preview',
        total: preview.length,
        items: preview.slice(0, 500),
      };
    }

    const failures = [];
    let updated = 0;
    for (const item of preview) {
      try {
        await priceService.createPrice({
          companyId,
          actorUserId,
          changeOrigin: 'bulk',
          data: {
            productId: item.productId,
            storeId: item.storeId,
            amount: item.nextAmount,
            currency: item.currency,
            priceType: payload.operation.priceType ?? 'regular',
            source: 'bulk',
            metadata: { bulkJob: true, previousAmount: item.previousAmount },
          }
        });
        updated += 1;
      } catch (error) {
        failures.push({ productId: item.productId, code: error.code ?? 'BULK_UPDATE_FAILED', detail: error.message });
      }
    }

    return {
      mode: 'commit',
      total: preview.length,
      updated,
      failed: failures.length,
      failures: failures.slice(0, 200),
    };
  }

  return { previewOrCommit };
}

module.exports = { createPriceBulkUpdateService };

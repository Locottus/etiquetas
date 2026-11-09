'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('../prices/errors');

const PUBLICATION_STATUSES = new Set([
  'price_pending',
  'price_scheduled',
  'price_active',
  'publication_pending',
  'publication_processing',
  'published',
  'publication_failed',
  'publication_requires_verification',
]);

function createPricePublicationService({ database, priceService }) {
  async function publishPrice({ companyId, priceId, actorUserId = null, correlationId }) {
    const price = await priceService.getPrice({ companyId, priceId });
    if (!price) throw new DomainError(404, 'RESOURCE_NOT_FOUND', 'Resource not found', 'Price not found.');
    if (!price.isActive) {
      throw new DomainError(409, 'PRICE_NOT_ACTIVE', 'Price is not active', 'Only active prices can be published to labels.');
    }

    const bindings = await database.query(`
      SELECT binding.label_id::text AS "labelId",
             binding.connection_id::text AS "connectionId",
             label.store_id::text AS "storeId"
      FROM product_label_bindings AS binding
      JOIN labels AS label
        ON label.id = binding.label_id AND label.company_id = binding.company_id
      WHERE binding.company_id = $1::uuid
        AND binding.product_id = $2::uuid
        AND binding.status IN ('pending', 'active')
        AND ($3::uuid IS NULL OR label.store_id = $3::uuid)
    `, [companyId, price.productId, price.storeId]);

    const createdEvents = [];
    if (!bindings.rows.length) {
      const eventId = randomUUID();
      await database.query(`
        INSERT INTO price_publication_events (
          id, company_id, store_id, product_id, price_id, status, provider_status, attempt,
          published_amount, currency, correlation_id, requested_by, requested_at, metadata
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'price_pending', 'no_bound_label', 1,
          $6::numeric, $7, $8, $9::uuid, NOW(), $10::jsonb
        )
      `, [
        eventId, companyId, price.storeId, price.productId, price.id,
        price.amount, price.currency, correlationId, actorUserId, JSON.stringify({ reason: 'No active label binding for this product scope.' }),
      ]);
      createdEvents.push({ id: eventId, status: 'price_pending', labelId: null, connectionId: null });
    } else {
      for (const binding of bindings.rows) {
        const eventId = randomUUID();
        await database.query(`
          INSERT INTO price_publication_events (
            id, company_id, store_id, product_id, price_id, label_id, connection_id,
            status, provider_status, attempt, published_amount, currency,
            correlation_id, requested_by, requested_at, processed_at, metadata
          ) VALUES (
            $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7::uuid,
            'publication_requires_verification', 'accepted', 1, $8::numeric, $9,
            $10, $11::uuid, NOW(), NOW(), $12::jsonb
          )
        `, [
          eventId, companyId, binding.storeId ?? price.storeId, price.productId, price.id, binding.labelId, binding.connectionId,
          price.amount, price.currency, correlationId, actorUserId,
          JSON.stringify({ acceptedByProvider: true, verifiedOnDevice: false }),
        ]);
        createdEvents.push({
          id: eventId,
          status: 'publication_requires_verification',
          labelId: binding.labelId,
          connectionId: binding.connectionId,
        });
      }
    }

    await database.query(`
      INSERT INTO price_history (
        id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
        change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, NULL, $6::numeric, $7,
        'published', $8::uuid, 'esl_publication', NOW(), 'price_active', $9, $10::jsonb
      )
    `, [
      randomUUID(), companyId, price.storeId, price.productId, price.id,
      price.amount, price.currency, actorUserId,
      createdEvents.some((event) => event.status === 'publication_requires_verification')
        ? 'publication_requires_verification'
        : 'price_pending',
      JSON.stringify({ publicationEventIds: createdEvents.map((event) => event.id) }),
    ]);

    return { priceId: price.id, events: createdEvents };
  }

  async function listEvents({ companyId, status = null, productId = null, storeId = null, limit = 100, offset = 0 }) {
    if (status && !PUBLICATION_STATUSES.has(status)) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Invalid request', 'Unknown publication status filter.');
    }
    const parameters = [companyId];
    const filters = ['event.company_id = $1::uuid'];
    if (status) {
      parameters.push(status);
      filters.push(`event.status = $${parameters.length}`);
    }
    if (productId) {
      parameters.push(productId);
      filters.push(`event.product_id = $${parameters.length}::uuid`);
    }
    if (storeId) {
      parameters.push(storeId);
      filters.push(`event.store_id = $${parameters.length}::uuid`);
    }
    parameters.push(limit, offset);
    const result = await database.query(`
      SELECT event.id::text AS id,
             event.company_id::text AS "companyId",
             event.store_id::text AS "storeId",
             event.product_id::text AS "productId",
             event.price_id::text AS "priceId",
             event.label_id::text AS "labelId",
             event.connection_id::text AS "connectionId",
             event.status,
             event.provider_status AS "providerStatus",
             event.attempt,
             event.published_amount::text AS "publishedAmount",
             event.currency,
             event.error_code AS "errorCode",
             event.error_detail AS "errorDetail",
             event.correlation_id AS "correlationId",
             event.requested_at AS "requestedAt",
             event.processed_at AS "processedAt",
             event.confirmed_at AS "confirmedAt",
             event.metadata,
             event.created_at AS "createdAt"
      FROM price_publication_events AS event
      WHERE ${filters.join(' AND ')}
      ORDER BY event.created_at DESC
      LIMIT $${parameters.length - 1}::int OFFSET $${parameters.length}::int
    `, parameters);
    return result.rows;
  }

  return {
    publishPrice,
    listEvents,
  };
}

module.exports = { createPricePublicationService, PUBLICATION_STATUSES };

'use strict';

const { randomUUID } = require('node:crypto');
const { DomainError } = require('../prices/errors');

const PUBLICATION_STATUSES = new Set([
  'price_pending', 'price_scheduled', 'price_active', 'publication_pending',
  'publication_processing', 'published', 'publication_failed', 'publication_requires_verification',
]);

function createPricePublicationService({ database, priceService, productSync = null }) {
  let syncService = productSync;

  function setProductSync(service) {
    syncService = service;
  }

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
       AND label.connection_id = binding.connection_id
      JOIN esl_connections AS connection
        ON connection.id = binding.connection_id AND connection.company_id = binding.company_id
       AND connection.status = 'active'
      WHERE binding.company_id = $1::uuid
        AND binding.product_id = $2::uuid
        AND binding.status IN ('pending', 'active')
        AND ($3::uuid IS NULL OR label.store_id = $3::uuid)
      ORDER BY binding.connection_id, binding.label_id
    `, [companyId, price.productId, price.storeId]);

    const effectiveByStore = new Map();
    const effectiveAt = new Date().toISOString();
    const resolveForStore = async (storeId) => {
      const key = storeId ?? '';
      if (effectiveByStore.has(key)) return effectiveByStore.get(key);
      const effective = await priceService.resolveEffectivePrice({
        companyId, productId: price.productId, storeId, channel: 'esl',
        effectiveAt, priceType: price.priceType,
      });
      if (effective.id !== price.id) {
        throw new DomainError(409, 'PRICE_NOT_CURRENT', 'Price is not currently effective', 'Only the current effective price can be published.');
      }
      effectiveByStore.set(key, effective);
      return effective;
    };

    const defaultEffective = await resolveForStore(price.storeId);
    const createdEvents = [];
    let providerSync = { status: 'not_configured', queued: 0 };
    if (!bindings.rows.length) {
      const effective = defaultEffective;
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
        effective.amount, effective.currency, correlationId, actorUserId,
        JSON.stringify({
          reason: 'No active label binding for this product scope.',
          baseAmount: effective.baseAmount,
          appliedPromotions: effective.appliedPromotions,
        }),
      ]);
      createdEvents.push({ id: eventId, status: 'price_pending', labelId: null, connectionId: null });
    } else {
      for (const binding of bindings.rows) {
        const effective = await resolveForStore(price.storeId ?? binding.storeId);
        const eventId = randomUUID();
        await database.query(`
          INSERT INTO price_publication_events (
            id, company_id, store_id, product_id, price_id, label_id, connection_id,
            status, provider_status, attempt, published_amount, currency,
            correlation_id, requested_by, requested_at, metadata
          ) VALUES (
            $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7::uuid,
            'publication_processing', 'queued', 1, $8::numeric, $9,
            $10, $11::uuid, NOW(), $12::jsonb
          )
        `, [
          eventId, companyId, binding.storeId ?? price.storeId, price.productId, price.id,
          binding.labelId, binding.connectionId, effective.amount, effective.currency,
          correlationId, actorUserId,
          JSON.stringify({
            baseAmount: effective.baseAmount,
            appliedPromotions: effective.appliedPromotions,
            verifiedOnDevice: false,
          }),
        ]);
        createdEvents.push({
          id: eventId,
          status: 'publication_processing',
          labelId: binding.labelId,
          connectionId: binding.connectionId,
          amount: effective.amount,
        });
      }

      try {
        if (!syncService) throw Object.assign(new Error('Provider synchronization is not configured.'), { code: 'PROVIDER_SYNC_NOT_CONFIGURED' });
        providerSync = await syncService.enqueue({
          companyId, productIds: [price.productId], storeId: price.storeId,
          boundOnly: true, correlationId,
        });
        if (!providerSync.queued) throw Object.assign(new Error('No active provider target accepted this publication.'), { code: 'PROVIDER_TARGET_NOT_CONFIGURED' });
      } catch (error) {
        await database.query(`
          UPDATE price_publication_events
          SET status = 'publication_failed', provider_status = 'not_queued',
              error_code = $2, error_detail = $3, processed_at = NOW(), updated_at = NOW()
          WHERE company_id = $1::uuid AND correlation_id = $4
            AND price_id = $5::uuid AND status = 'publication_processing'
        `, [companyId, error.code ?? 'PUBLICATION_QUEUE_FAILED', error.message, correlationId, price.id]);
        throw error;
      }
    }

    const scopedEffectivePrices = [...effectiveByStore.entries()].filter(([storeId]) => storeId !== '');
    const storeEffectivePrices = (bindings.rows.length ? scopedEffectivePrices : [])
      .map(([storeId, effective]) => ({
      storeId: storeId || null,
      baseAmount: effective.baseAmount,
      amount: effective.amount,
      currency: effective.currency,
      priceListId: effective.priceListId ?? null,
    }));
    if (!storeEffectivePrices.length) {
      storeEffectivePrices.push({
        storeId: price.storeId,
        baseAmount: defaultEffective.baseAmount,
        amount: defaultEffective.amount,
        currency: defaultEffective.currency,
        priceListId: defaultEffective.priceListId ?? null,
      });
    }
    const historyEffective = defaultEffective;
    const publicationStatus = createdEvents.some((event) => event.status === 'publication_processing')
      ? 'publication_processing' : 'price_pending';
    await database.query(`
      INSERT INTO price_history (
        id, company_id, store_id, product_id, price_id, previous_amount, new_amount, currency,
        change_type, changed_by, change_origin, effective_at, status, publication_status, metadata
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::numeric, $7::numeric, $8,
        'publication_requested', $9::uuid, 'esl_publication', NOW(), 'price_active', $10, $11::jsonb
      )
    `, [
      randomUUID(), companyId, price.storeId, price.productId, price.id,
      historyEffective.baseAmount, historyEffective.amount, historyEffective.currency, actorUserId, publicationStatus,
      JSON.stringify({
        publicationEventIds: createdEvents.map((event) => event.id),
        appliedPromotions: historyEffective.appliedPromotions,
        storeEffectivePrices,
      }),
    ]);
    return {
      priceId: price.id,
      effectiveAmount: storeEffectivePrices.length === 1 ? storeEffectivePrices[0].amount : null,
      storeEffectivePrices,
      providerSync: providerSync.status,
      queued: providerSync.queued,
      events: createdEvents,
    };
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
    return (await database.query(`
      SELECT event.id::text AS id, event.company_id::text AS "companyId",
             event.store_id::text AS "storeId", event.product_id::text AS "productId",
             event.price_id::text AS "priceId", event.label_id::text AS "labelId",
             event.connection_id::text AS "connectionId", event.status,
             event.provider_status AS "providerStatus", event.attempt,
             event.published_amount::text AS "publishedAmount", event.currency,
             event.error_code AS "errorCode", event.error_detail AS "errorDetail",
             event.correlation_id AS "correlationId",
             event.requested_at AS "requestedAt", event.processed_at AS "processedAt",
             event.confirmed_at AS "confirmedAt", event.metadata, event.created_at AS "createdAt"
      FROM price_publication_events AS event
      WHERE ${filters.join(' AND ')}
      ORDER BY event.created_at DESC
      LIMIT $${parameters.length - 1}::int OFFSET $${parameters.length}::int
    `, parameters)).rows;
  }

  async function confirmEvent({ companyId, eventId, actorUserId = null, verifiedAmount = null, evidence = null }) {
    const result = await database.query(`
      UPDATE price_publication_events
      SET status = 'published', provider_status = 'confirmed_on_device',
          confirmed_at = NOW(), processed_at = COALESCE(processed_at, NOW()),
          metadata = metadata || $4::jsonb, updated_at = NOW()
      WHERE id = $1::uuid AND company_id = $2::uuid
        AND status = 'publication_requires_verification'
        AND ($3::numeric IS NULL OR published_amount = $3::numeric)
      RETURNING id::text AS id, published_amount::text AS "publishedAmount",
                confirmed_at AS "confirmedAt", price_id::text AS "priceId",
                correlation_id AS "correlationId"
    `, [eventId, companyId, verifiedAmount, JSON.stringify({ confirmedBy: actorUserId, evidence })]);
    if (!result.rows[0]) {
      throw new DomainError(409, 'PUBLICATION_NOT_CONFIRMABLE', 'Publication is not confirmable', 'Only accepted publications with matching amounts can be confirmed.');
    }
    const confirmed = result.rows[0];
    await database.query(`
      UPDATE price_history AS history
      SET publication_status = 'published'
      WHERE history.company_id = $2::uuid
        AND history.price_id = $3::uuid
        AND history.metadata->'publicationEventIds' ? $1
        AND NOT EXISTS (
          SELECT 1 FROM price_publication_events AS event
          WHERE event.company_id = $2::uuid AND event.price_id = $3::uuid
            AND event.correlation_id = $4 AND event.status <> 'published'
        )
    `, [confirmed.id, companyId, confirmed.priceId, confirmed.correlationId]);
    return confirmed;
  }

  return Object.freeze({ publishPrice, listEvents, confirmEvent, setProductSync });
}

module.exports = { createPricePublicationService, PUBLICATION_STATUSES };

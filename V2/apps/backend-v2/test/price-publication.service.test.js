'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPricePublicationService } = require('../src/price-publication/price-publication.service');

const companyId = '10000000-0000-4000-8000-000000000001';
const priceId = '20000000-0000-4000-8000-000000000001';
const productId = '30000000-0000-4000-8000-000000000001';
const storeId = '40000000-0000-4000-8000-000000000001';

test('publication does not mark label as published only from provider acceptance', async () => {
  const inserts = [];
  const database = {
    async query(sql, parameters = []) {
      if (sql.includes('FROM product_label_bindings')) {
        return {
          rows: [{
            labelId: '50000000-0000-4000-8000-000000000001',
            connectionId: '60000000-0000-4000-8000-000000000001',
            storeId,
          }]
        };
      }
      if (sql.includes('INSERT INTO price_publication_events')) {
        inserts.push({ sql, parameters });
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO price_history')) return { rows: [] };
      return { rows: [] };
    }
  };

  const service = createPricePublicationService({
    database,
    priceService: {
      getPrice: async () => ({ id: priceId, companyId, productId, storeId, amount: '10.0000', currency: 'USD', isActive: true, priceType: 'regular' }),
      resolveEffectivePrice: async () => ({
        id: priceId, amount: '10.0000', baseAmount: '10.0000', currency: 'USD',
        appliedPromotions: [], promotionConflicts: [],
      }),
    },
    productSync: { enqueue: async () => ({ queued: 1, status: 'queued' }) },
  });

  const result = await service.publishPrice({
    companyId,
    priceId,
    actorUserId: '70000000-0000-4000-8000-000000000001',
    correlationId: 'corr-1',
  });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].status, 'publication_processing');
  assert.equal(inserts.length, 1);
  assert.match(inserts[0].sql, /publication_processing/);
  assert.doesNotMatch(inserts[0].sql, /acceptedByProvider/);
});

test('publication with no bound label keeps pending price event', async () => {
  const inserts = [];
  const database = {
    async query(sql, parameters = []) {
      if (sql.includes('FROM product_label_bindings')) return { rows: [] };
      if (sql.includes('INSERT INTO price_publication_events')) inserts.push({ sql, parameters });
      if (sql.includes('INSERT INTO price_history')) return { rows: [] };
      return { rows: [] };
    }
  };

  const service = createPricePublicationService({
    database,
    priceService: {
      getPrice: async () => ({ id: priceId, companyId, productId, storeId, amount: '10.0000', currency: 'USD', isActive: true, priceType: 'regular' }),
      resolveEffectivePrice: async () => ({
        id: priceId, amount: '10.0000', baseAmount: '10.0000', currency: 'USD',
        appliedPromotions: [], promotionConflicts: [],
      }),
    }
  });
  const result = await service.publishPrice({ companyId, priceId, actorUserId: null, correlationId: 'corr-2' });

  assert.equal(result.events[0].status, 'price_pending');
  assert.match(inserts[0].sql, /price_pending/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPromotionService } = require('../src/promotions/promotion.service');

const companyId = '10000000-0000-4000-8000-000000000001';
const productId = '20000000-0000-4000-8000-000000000001';
const storeId = '30000000-0000-4000-8000-000000000001';

test('resolvePromotion applies highest priority non-stackable and records conflict', async () => {
  const inserts = [];
  const service = createPromotionService({
    database: {
      async query(sql, params) {
        if (sql.includes('FROM promotions AS promotion')) {
          return {
            rows: [
              { id: '40000000-0000-4000-8000-000000000001', discountType: 'percent', discountValue: '10.0000', priority: 10, stackable: false, assignmentId: 'a1' },
              { id: '40000000-0000-4000-8000-000000000002', discountType: 'amount', discountValue: '5.0000', priority: 20, stackable: false, assignmentId: 'a2' },
            ]
          };
        }
        if (sql.includes('INSERT INTO promotion_conflicts')) {
          inserts.push(params);
          return { rows: [] };
        }
        throw new Error(`Unexpected query in test: ${sql}`);
      }
    }
  });

  const result = await service.resolvePromotion({ companyId, productId, storeId, amount: '100.0000' });
  assert.equal(result.finalAmount, '90.0000');
  assert.deepEqual(result.appliedPromotions, ['40000000-0000-4000-8000-000000000001']);
  assert.deepEqual(result.conflicts, []);
  assert.equal(inserts.length, 1);
});

test('resolvePromotion supports stackable deterministic application order', async () => {
  const service = createPromotionService({
    database: {
      async query(sql) {
        if (sql.includes('FROM promotions AS promotion')) {
          return {
            rows: [
              { id: '40000000-0000-4000-8000-000000000010', discountType: 'percent', discountValue: '10.0000', priority: 10, stackable: true, assignmentId: 'a10' },
              { id: '40000000-0000-4000-8000-000000000011', discountType: 'amount', discountValue: '5.0000', priority: 20, stackable: true, assignmentId: 'a11' },
            ]
          };
        }
        if (sql.includes('INSERT INTO promotion_conflicts')) return { rows: [] };
        throw new Error(`Unexpected query in test: ${sql}`);
      }
    }
  });

  const result = await service.resolvePromotion({ companyId, productId, storeId, amount: '100.0000' });
  assert.equal(result.finalAmount, '85.0000');
  assert.deepEqual(result.appliedPromotions, [
    '40000000-0000-4000-8000-000000000010',
    '40000000-0000-4000-8000-000000000011',
  ]);
  assert.deepEqual(result.conflicts, []);
});

test('resolvePromotion returns original amount when no active promotions match', async () => {
  const service = createPromotionService({
    database: {
      async query(sql) {
        if (sql.includes('FROM promotions AS promotion')) return { rows: [] };
        throw new Error(`Unexpected query in test: ${sql}`);
      }
    }
  });

  const result = await service.resolvePromotion({ companyId, productId, amount: '19.9000' });
  assert.equal(result.finalAmount, '19.9000');
  assert.deepEqual(result.appliedPromotions, []);
  assert.deepEqual(result.conflicts, []);
});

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

test('createPromotion rejects deferred multibuy promotions without writing them', async () => {
  let queried = false;
  const service = createPromotionService({
    database: {
      async query() {
        queried = true;
        return { rows: [] };
      }
    }
  });

  await assert.rejects(
    service.createPromotion({ companyId, data: { discountType: 'multibuy' } }),
    /discountType must be one of/
  );
  assert.equal(queried, false);
});

test('resolvePromotion excludes deferred multibuy promotions from effective prices', async () => {
  const service = createPromotionService({
    database: {
      async query(sql) {
        assert.match(sql, /promotion\.discount_type <> 'multibuy'/);
        return { rows: [] };
      }
    }
  });

  const result = await service.resolvePromotion({ companyId, productId, amount: '19.9000' });
  assert.equal(result.finalAmount, '19.9000');
  assert.deepEqual(result.appliedPromotions, []);
});

test('listPromotions returns future, expired, active and inactive records without an effective-time filter', async () => {
  let captured;
  const service = createPromotionService({
    database: {
      async query(sql, params) {
        captured = { sql, params };
        return { rows: [{ id: 'promotion-1', status: 'inactive' }] };
      }
    }
  });

  const result = await service.listPromotions({ companyId });
  assert.deepEqual(result, [{ id: 'promotion-1', status: 'inactive' }]);
  assert.deepEqual(captured.params, [companyId]);
  assert.doesNotMatch(captured.sql, /promotion\.starts_at <=/);
  assert.doesNotMatch(captured.sql, /promotion\.status =/);
});

test('setPromotionStatus requires a reason to deactivate and audits an actual status change', async () => {
  const calls = [];
  const service = createPromotionService({
    database: {
      async query(sql, params) {
        calls.push({ sql, params });
        if (sql.includes('FROM promotions')) {
          return { rows: [{ id: '50000000-0000-4000-8000-000000000001', companyId, name: 'Oferta', status: 'active' }] };
        }
        if (sql.includes('UPDATE promotions')) {
          return { rows: [{ id: '50000000-0000-4000-8000-000000000001', companyId, name: 'Oferta', status: 'inactive' }] };
        }
        if (sql.includes('INSERT INTO admin_entity_audit_logs')) return { rows: [] };
        throw new Error(`Unexpected query: ${sql}`);
      }
    }
  });

  await assert.rejects(
    service.setPromotionStatus({
      companyId,
      promotionId: '50000000-0000-4000-8000-000000000001',
      status: 'inactive',
      actor: { id: '60000000-0000-4000-8000-000000000001', role: 'platform_admin' },
    }),
    (error) => error.code === 'REASON_REQUIRED'
  );
  assert.equal(calls.length, 0);

  const result = await service.setPromotionStatus({
    companyId,
    promotionId: '50000000-0000-4000-8000-000000000001',
    status: 'inactive',
    reason: 'Campaña terminada',
    actor: { id: '60000000-0000-4000-8000-000000000001', role: 'platform_admin' },
    context: { ip: '127.0.0.1', userAgent: 'promotion-test', correlationId: 'promotion-correlation' },
  });
  assert.equal(result.status, 'inactive');
  assert.equal(result.changed, true);

  const audit = calls.find(({ sql }) => sql.includes('INSERT INTO admin_entity_audit_logs'));
  assert.ok(audit);
  assert.equal(audit.params[2], 'promotion_deactivated');
  assert.equal(audit.params[3], 'Campaña terminada');
  assert.equal(audit.params[4], '60000000-0000-4000-8000-000000000001');
  assert.equal(audit.params[8], '127.0.0.1');
  assert.equal(audit.params[9], 'promotion-test');
  assert.equal(audit.params[10], 'promotion-correlation');
});

test('promotion history is scoped to the requested company', async () => {
  let captured;
  const service = createPromotionService({
    database: {
      async query(sql, params) {
        captured = { sql, params };
        return { rows: [{ eventType: 'promotion_deactivated' }] };
      }
    }
  });

  const history = await service.promotionHistory({
    companyId,
    promotionId: '50000000-0000-4000-8000-000000000001',
  });
  assert.deepEqual(history, [{ eventType: 'promotion_deactivated' }]);
  assert.match(captured.sql, /log\.company_id = \$2::uuid/);
  assert.deepEqual(captured.params, ['50000000-0000-4000-8000-000000000001', companyId]);
});

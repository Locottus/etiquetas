'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createPricesRouter } = require('../src/prices/prices.routes');

const companyId = '10000000-0000-4000-8000-000000000001';
const otherCompanyId = '10000000-0000-4000-8000-000000000002';
const priceId = '20000000-0000-4000-8000-000000000001';

function createServer({ auth, services }) {
  const app = express();
  app.use(express.json());
  app.use((request, response, next) => {
    request.correlationId = 'test-correlation-id';
    next();
  });
  app.use('/api/v2', createPricesRouter({
    authenticate: (request, response, next) => {
      request.auth = auth;
      next();
    },
    ...services,
  }));
  return app.listen(0);
}

test('customer cannot access another company scope', async () => {
  const server = createServer({
    auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'customer', companyId },
    services: {
      priceService: { listPrices: async () => [] },
      promotionService: { listPromotions: async () => [] },
      priceScheduleService: { schedule: async () => ({}) },
      priceBulkUpdateService: { previewOrCommit: async () => ({}) },
      pricePublicationService: { publishPrice: async () => ({ events: [] }), listEvents: async () => [] },
    }
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/companies/${otherCompanyId}/prices`);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'TENANT_ACCESS_DENIED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('create price endpoint returns created payload and keeps actor in service call', async () => {
  const calls = [];
  const server = createServer({
    auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
    services: {
      priceService: {
        listPrices: async () => [],
        createPrice: async (payload) => {
          calls.push(payload);
          return { id: priceId, companyId, amount: '12.3400', currency: 'USD' };
        },
        updatePrice: async () => ({}),
        priceHistory: async () => [],
      },
      promotionService: { listPromotions: async () => [], createPromotion: async () => ({ id: 'p' }) },
      priceScheduleService: { schedule: async () => ({ id: 's1', status: 'pending' }) },
      priceBulkUpdateService: { previewOrCommit: async () => ({ mode: 'preview', total: 0, items: [] }) },
      pricePublicationService: { publishPrice: async () => ({ events: [] }), listEvents: async () => [] },
    }
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/prices`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ productId: '30000000-0000-4000-8000-000000000001', amount: '12.34', currency: 'USD' }),
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.price.id, priceId);
    assert.equal(calls[0].actorUserId, '11111111-1111-4111-8111-111111111111');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('publish endpoint rejects client store override', async () => {
  let called = false;
  const server = createServer({
    auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
    services: {
      priceService: { listPrices: async () => [], createPrice: async () => ({}), updatePrice: async () => ({}), priceHistory: async () => [] },
      promotionService: { listPromotions: async () => [], createPromotion: async () => ({}) },
      priceScheduleService: { schedule: async () => ({}) },
      priceBulkUpdateService: { previewOrCommit: async () => ({}) },
      pricePublicationService: {
        publishPrice: async () => {
          called = true;
          return { events: [] };
        },
        listEvents: async () => []
      },
    }
  });

  test('scheduled endpoints list and retry failed schedule', async () => {
    const scheduleId = '80000000-0000-4000-8000-000000000001';
    const server = createServer({
      auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
      services: {
        priceService: { listPrices: async () => [], createPrice: async () => ({}), updatePrice: async () => ({}), priceHistory: async () => [] },
        promotionService: { listPromotions: async () => [], createPromotion: async () => ({}) },
        priceScheduleService: {
          schedule: async () => ({}),
          listSchedules: async () => [{ id: scheduleId, status: 'failed' }],
          retryFailed: async () => ({ id: scheduleId, status: 'pending' }),
        },
        priceBulkUpdateService: { previewOrCommit: async () => ({}) },
        pricePublicationService: { publishPrice: async () => ({ events: [] }), listEvents: async () => [] },
      }
    });
    try {
      const list = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/prices/scheduled`);
      assert.equal(list.status, 200);
      assert.equal((await list.json()).schedules[0].id, scheduleId);

      const retry = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/prices/scheduled/${scheduleId}/retry`, {
        method: 'POST'
      });
      assert.equal(retry.status, 200);
      assert.equal((await retry.json()).scheduled.status, 'pending');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/prices/${priceId}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ storeId: '40000000-0000-4000-8000-000000000001' }),
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN');
    assert.equal(called, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

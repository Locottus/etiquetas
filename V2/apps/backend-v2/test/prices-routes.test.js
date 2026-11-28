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

test('effective price, schedule cancellation, and publication confirmation are registered at startup', async () => {
  const productId = '30000000-0000-4000-8000-000000000001';
  const scheduleId = '80000000-0000-4000-8000-000000000001';
  const eventId = '90000000-0000-4000-8000-000000000001';
  const server = createServer({
    auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
    services: {
      priceService: { resolveEffectivePrice: async () => ({ amount: '12.0000' }) },
      priceScheduleService: { cancel: async () => ({ id: scheduleId, status: 'cancelled' }) },
      pricePublicationService: { confirmEvent: async () => ({ id: eventId, status: 'published' }) },
    },
  });

  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}`;
    const effective = await fetch(`${base}/products/${productId}/effective-price`);
    assert.equal(effective.status, 200);
    assert.equal((await effective.json()).effective.amount, '12.0000');

    const cancelled = await fetch(`${base}/prices/scheduled/${scheduleId}/cancel`, { method: 'POST' });
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).scheduled.status, 'cancelled');

    const confirmed = await fetch(`${base}/price-publication-events/${eventId}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ verifiedAmount: '12.0000' }),
    });
    assert.equal(confirmed.status, 200);
    assert.equal((await confirmed.json()).publication.status, 'published');
  } finally {
    await new Promise((resolve) => server.close(resolve));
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

  test('price-list routes are company-scoped and pass actor context for lifecycle changes', async () => {
    const priceListId = 'a1000000-0000-4000-8000-000000000001';
    const assignmentId = 'a2000000-0000-4000-8000-000000000001';
    const calls = [];
    const server = createServer({
      auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
      services: {
        priceService: { listPrices: async () => [], resolveEffectivePrice: async () => ({ amount: '10.0000' }) },
        priceListService: {
          listPriceLists: async (args) => {
            calls.push({ type: 'list', args });
            return [{ id: priceListId, status: 'inactive', items: [], assignments: [] }];
          },
          createPriceList: async (args) => {
            calls.push({ type: 'create', args });
            return { id: priceListId, status: 'inactive' };
          },
          createAssignment: async (args) => {
            calls.push({ type: 'assignment', args });
            return { id: assignmentId, status: 'active' };
          },
          setListStatus: async (args) => {
            calls.push({ type: 'status', args });
            return { id: priceListId, status: args.status, changed: true };
          },
          history: async (args) => {
            calls.push({ type: 'history', args });
            return [{ eventType: 'price_list_activated' }];
          },
        },
        promotionService: { listPromotions: async () => [] },
        priceScheduleService: { schedule: async () => ({}) },
        priceBulkUpdateService: { previewOrCommit: async () => ({}) },
        pricePublicationService: { publishPrice: async () => ({ events: [] }), listEvents: async () => [] },
      }
    });

    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/price-lists`;
      const list = await fetch(base);
      assert.equal(list.status, 200);
      assert.equal((await list.json()).priceLists[0].id, priceListId);
      assert.deepEqual(calls[0], { type: 'list', args: { companyId } });

      const created = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Retail base', currency: 'USD' }),
      });
      assert.equal(created.status, 201);
      assert.equal((await created.json()).priceList.id, priceListId);
      assert.equal(calls[1].args.actor.id, '11111111-1111-4111-8111-111111111111');

      const forbiddenOverride = await fetch(`${base}/${priceListId}/assignments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: 'esl', companyId: otherCompanyId }),
      });
      assert.equal(forbiddenOverride.status, 403);
      assert.equal((await forbiddenOverride.json()).code, 'TENANT_SCOPE_OVERRIDE_FORBIDDEN');
      assert.equal(calls.some((call) => call.type === 'assignment'), false);

      const status = await fetch(`${base}/${priceListId}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'user-agent': 'price-list-route-test' },
        body: JSON.stringify({ status: 'active' }),
      });
      assert.equal(status.status, 200);
      assert.equal(calls[2].args.context.userAgent, 'price-list-route-test');
      assert.equal(calls[2].args.context.correlationId, 'test-correlation-id');

      const history = await fetch(`${base}/${priceListId}/history`);
      assert.equal(history.status, 200);
      assert.equal((await history.json()).history[0].eventType, 'price_list_activated');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('promotion list includes all lifecycle states and status mutation passes audit context', async () => {
    const promotionId = 'a0000000-0000-4000-8000-000000000001';
    const calls = [];
    const server = createServer({
      auth: { sub: '11111111-1111-4111-8111-111111111111', role: 'platform_admin', companyId: null },
      services: {
        promotionService: {
          listPromotions: async (args) => {
            calls.push({ type: 'list', args });
            return [{ id: promotionId, status: 'inactive' }];
          },
          setPromotionStatus: async (args) => {
            calls.push({ type: 'status', args });
            return { id: promotionId, status: args.status, changed: true };
          },
          promotionHistory: async (args) => {
            calls.push({ type: 'history', args });
            return [{ eventType: 'promotion_deactivated', reason: 'Campaña terminada' }];
          },
        },
      },
    });

    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v2/companies/${companyId}/promotions`;
      const list = await fetch(base);
      assert.equal(list.status, 200);
      assert.equal((await list.json()).promotions[0].status, 'inactive');
      assert.deepEqual(calls[0].args, {
        companyId,
        storeId: null,
        productId: null,
        activeAt: null,
        status: null,
      });

      const updated = await fetch(`${base}/${promotionId}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'user-agent': 'promotion-route-test' },
        body: JSON.stringify({ status: 'inactive', reason: 'Campaña terminada' }),
      });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).promotion.status, 'inactive');
      assert.equal(calls[1].args.actor.id, '11111111-1111-4111-8111-111111111111');
      assert.equal(calls[1].args.context.userAgent, 'promotion-route-test');
      assert.equal(calls[1].args.context.correlationId, 'test-correlation-id');

      const history = await fetch(`${base}/${promotionId}/history`);
      assert.equal(history.status, 200);
      assert.equal((await history.json()).history[0].eventType, 'promotion_deactivated');
      assert.deepEqual(calls[2], { type: 'history', args: { companyId, promotionId } });
    } finally {
      await new Promise((resolve) => server.close(resolve));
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

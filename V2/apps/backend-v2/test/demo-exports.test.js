'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createDemoRouter } = require('../src/demo/demo.routes');

const companyId = '10000000-0000-4000-8000-000000000001';

function createDatabase() {
  return {
    async query(sql, parameters = []) {
      if (sql.includes('SELECT id::text FROM companies WHERE id = $1::uuid AND status = \'active\'')) {
        return { rows: parameters[0] === companyId ? [{ id: companyId }] : [] };
      }
      if (sql.includes('FROM products AS product') && sql.includes('company.name AS "companyName"')) {
        return {
          rows: [{
            companyName: 'ACME',
            companyId,
            productId: '20000000-0000-4000-8000-000000000001',
            title: 'Producto A',
            sku: 'SKU-1',
            gtin: '7500001',
            price: '10.0000',
            currency: 'USD',
            status: 'active',
            updatedAt: '2026-11-09T00:00:00.000Z',
          }]
        };
      }
      if (sql.includes('FROM labels AS label') && sql.includes('company.name AS "companyName"')) {
        return {
          rows: [{
            companyName: 'ACME',
            companyId,
            labelId: '30000000-0000-4000-8000-000000000001',
            displayCode: 'LBL-1',
            status: 'available',
            connectionId: '40000000-0000-4000-8000-000000000001',
            providerCode: 'zkong',
            providerName: 'ZKONG',
            updatedAt: '2026-11-09T00:00:00.000Z',
          }]
        };
      }
      if (sql.includes('FROM products AS product') && sql.includes('WHERE product.company_id = $1::uuid')) {
        return { rows: [{ productId: 'x1', title: 'Producto A', sku: 'SKU-1', gtin: '7500001', price: '10.0000', currency: 'USD', status: 'active' }] };
      }
      if (sql.includes('FROM labels AS label') && sql.includes('WHERE label.company_id = $1::uuid')) {
        return { rows: [{ labelId: 'l1', displayCode: 'LBL-1', status: 'available', providerCode: 'zkong', providerName: 'ZKONG' }] };
      }
      throw new Error(`Unexpected query in export test: ${sql}`);
    }
  };
}

function createServer() {
  const app = express();
  app.use((request, response, next) => {
    request.correlationId = 'test-correlation-id';
    next();
  });
  app.use('/api/v2', createDemoRouter({
    database: createDatabase(),
    registry: { list: () => [] },
    authenticate: (request, response, next) => {
      if (request.originalUrl.includes('/admin/')) {
        request.auth = { role: 'platform_admin', sub: '50000000-0000-4000-8000-000000000001', companyId: null };
      } else {
        request.auth = { role: 'customer', sub: '50000000-0000-4000-8000-000000000002', companyId };
      }
      next();
    },
    authorizeAdmin: (request, response, next) => request.auth.role === 'platform_admin' ? next() : response.sendStatus(403),
    authorizeCustomer: (request, response, next) => request.auth.role === 'customer' ? next() : response.sendStatus(403),
    mode: 'production',
  }));
  return app.listen(0);
}

test('admin and customer export endpoints return XLSX files', async () => {
  const server = createServer();
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v2`;
    const adminProducts = await fetch(`${base}/admin/exports/products.xlsx`);
    assert.equal(adminProducts.status, 200);
    assert.match(adminProducts.headers.get('content-type') ?? '', /spreadsheetml\.sheet/);
    assert.match(adminProducts.headers.get('content-disposition') ?? '', /products/i);

    const adminLabels = await fetch(`${base}/admin/exports/labels.xlsx`);
    assert.equal(adminLabels.status, 200);
    assert.match(adminLabels.headers.get('content-type') ?? '', /spreadsheetml\.sheet/);
    assert.match(adminLabels.headers.get('content-disposition') ?? '', /labels/i);

    const customerProducts = await fetch(`${base}/customer/exports/products.xlsx`);
    assert.equal(customerProducts.status, 200);
    assert.match(customerProducts.headers.get('content-type') ?? '', /spreadsheetml\.sheet/);

    const customerLabels = await fetch(`${base}/customer/exports/labels.xlsx`);
    assert.equal(customerLabels.status, 200);
    assert.match(customerLabels.headers.get('content-type') ?? '', /spreadsheetml\.sheet/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

'use strict';

const assert = require('node:assert/strict');
const { constants, generateKeyPairSync, privateDecrypt, randomBytes } = require('node:crypto');
const test = require('node:test');

const { createZkongAdapter } = require('../src/adapters/zkong/zkong-adapter');
const { login, normalizeBaseUrl } = require('../src/adapters/zkong/zkong-auth');
const { createSecretStore } = require('../src/adapters/connection-secrets');
const { createProductionProviderRegistry } = require('../src/adapters/production-registry');
const { decryptSecret, encryptSecret } = require('../src/security/secret-box');

const env = { V2_SECRET_ENCRYPTION_KEY: randomBytes(32).toString('base64') };

function createFakeZkong({ accept = 'secret-pw' } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const fetcher = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/zk/user/getErpPublicKey')) {
      return json({ success: true, data: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') });
    }
    if (url.endsWith('/zk/user/login')) {
      const body = JSON.parse(options.body);
      const plain = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(body.password, 'base64')).toString('utf8');
      if (body.loginType !== 3 || plain !== accept) return json({ success: false, code: 1, message: 'bad credentials' });
      return json({ success: true, data: { token: 'tok-1', currentUser: { agencyId: 7, merchantId: 9 } } });
    }
    return json({}, 404);
  };
  return { fetcher, calls };
}

test('secret box round-trips and binds ciphertext to its owner', () => {
  const cipher = encryptSecret({ password: 'x' }, 'conn-1', env);
  assert.ok(!cipher.includes('"x"'));
  assert.deepEqual(decryptSecret(cipher, 'conn-1', env), { password: 'x' });
  assert.throws(() => decryptSecret(cipher, 'conn-2', env));
  assert.throws(() => encryptSecret({}, 'a', {}), /V2_SECRET_ENCRYPTION_KEY/);
  assert.throws(() => encryptSecret({}, 'a', { V2_SECRET_ENCRYPTION_KEY: 'AAAA' }), /32 bytes/);
});

test('login sends an RSA-encrypted password and returns the session', async () => {
  const { fetcher, calls } = createFakeZkong();
  const session = await login({ account: 'acme', password: 'secret-pw', fetcher });
  assert.equal(session.token, 'tok-1');
  assert.equal(session.merchantId, 9);
  assert.equal(session.baseUrl, 'https://esl-eu.zkong.com');
  assert.ok(!calls[1].options.body.includes('secret-pw'));
});

test('login maps rejected credentials and blocks foreign hosts', async () => {
  const { fetcher } = createFakeZkong();
  await assert.rejects(login({ account: 'a', password: 'wrong', fetcher }), { code: 'ZKONG_LOGIN_REJECTED' });
  await assert.rejects(login({ account: 'a', password: 'p', baseUrl: 'https://evil.example.com', fetcher }), { code: 'ZKONG_HOST_NOT_ALLOWED' });
  assert.throws(() => normalizeBaseUrl('http://esl-eu.zkong.com'), { code: 'ZKONG_HOST_NOT_ALLOWED' });
  assert.throws(() => normalizeBaseUrl('https://zkong.com.evil.io'), { code: 'ZKONG_HOST_NOT_ALLOWED' });
});

test('adapter reports ready, caches the token and never leaks the password', async () => {
  const { fetcher, calls } = createFakeZkong();
  const adapter = createZkongAdapter({ fetcher, loadCredentials: async () => ({ password: 'secret-pw' }) });
  const connection = { id: 'c1', companyId: 'co1', secretVersion: 1, config: { account: 'acme' } };

  const result = await adapter.testConnection({ connection });
  assert.deepEqual(result, { status: 'ready', simulated: false, providerCode: 'zkong', agencyId: 7, merchantId: 9 });
  assert.ok(!JSON.stringify(result).includes('secret-pw'));

  const before = calls.length;
  await adapter.authenticate(connection);
  assert.equal(calls.length, before);
});

test('adapter returns action_required without throwing on bad credentials or missing secret', async () => {
  const { fetcher } = createFakeZkong();
  const bad = createZkongAdapter({ fetcher, loadCredentials: async () => ({ password: 'nope' }) });
  const connection = { id: 'c1', companyId: 'co1', config: { account: 'acme' } };
  assert.deepEqual(await bad.testConnection({ connection }), { status: 'action_required', simulated: false, providerCode: 'zkong', errorCode: 'ZKONG_LOGIN_REJECTED' });

  const none = createZkongAdapter({ fetcher, loadCredentials: async () => null });
  assert.equal((await none.testConnection({ connection })).errorCode, 'ZKONG_CREDENTIALS_MISSING');
});

function createFakePrisma() {
  const rows = new Map([['c1', { company_id: 'co1', secret_ciphertext: null, secret_version: 1 }]]);
  const find = ({ id, company_id }) => {
    const row = rows.get(id);
    return row && row.company_id === company_id ? row : null;
  };
  return {
    rows,
    eslConnections: {
      async update({ where, data }) {
        const row = find(where.id_company_id);
        if (!row) throw Object.assign(new Error('missing'), { code: 'P2025' });
        row.secret_ciphertext = data.secret_ciphertext;
        row.secret_version += data.secret_version.increment;
        return { secret_version: row.secret_version };
      },
      async findUnique({ where }) {
        const row = find(where.id_company_id);
        return row ? { secret_ciphertext: row.secret_ciphertext } : null;
      },
    },
  };
}

test('connection secrets are stored encrypted through the ORM and scoped to company', async () => {
  const prisma = createFakePrisma();
  const store = createSecretStore({ prisma, environment: env });

  assert.equal(await store.load({ connectionId: 'c1', companyId: 'co1' }), null);
  assert.deepEqual(await store.save({ connectionId: 'c1', companyId: 'co1', secret: { password: 'pw' } }), { secretVersion: 2 });
  assert.notEqual(prisma.rows.get('c1').secret_ciphertext, JSON.stringify({ password: 'pw' }));
  assert.deepEqual(await store.load({ connectionId: 'c1', companyId: 'co1' }), { password: 'pw' });
  assert.equal(await store.load({ connectionId: 'c1', companyId: 'other' }), null);
  await assert.rejects(store.save({ connectionId: 'c1', companyId: 'other', secret: {} }), /not found/);
});

test('production registry exposes the real zkong adapter and its certified capabilities', () => {
  const adapter = createProductionProviderRegistry({ secretStore: { load: async () => null } }).resolve('zkong');
  assert.equal(adapter.simulated, false);
  assert.deepEqual({ ...adapter.capabilities }, { authentication: true, preflight: true, products: true, bindings: true, unbinding: true, accessPoints: true, templates: true, media: true, templateAssignment: true, accessPointAssignment: true });
});

function createOperationHarness({ failures = {}, rejectTokenOnce = false } = {}) {
  const zkong = createFakeZkong();
  const operations = [];
  let rejected = false;
  let logins = 0;
  const fetcher = async (url, options = {}) => {
    const path = new URL(url).pathname;
    if (path === '/zk/user/login') logins += 1;
    if (!path.startsWith('/zk/item') && !path.startsWith('/zk/bind')) return zkong.fetcher(url, options);
    operations.push({ path, auth: options.headers.Authorization, body: JSON.parse(options.body) });
    if (rejectTokenOnce && !rejected) {
      rejected = true;
      return { ok: true, status: 200, json: async () => ({ success: false, code: 14018, message: 'token expired' }) };
    }
    const failure = failures[path];
    if (failure instanceof Error) throw failure;
    if (failure) return { ok: true, status: 200, json: async () => failure };
    return { ok: true, status: 200, json: async () => ({ success: true, code: 10000 }) };
  };
  const adapter = createZkongAdapter({ fetcher, loadCredentials: async () => ({ password: 'secret-pw' }) });
  const connection = { id: 'c1', companyId: 'co1', secretVersion: 1, config: { account: 'acme' } };
  const product = { id: 'p-1', sku: 'SKU1', gtin: '7401234567890', title: 'Leche', price: 12.5 };
  const label = { displayCode: 'ESL-0001' };
  return { adapter, connection, product, label, operations, logins: () => logins };
}

test('publishProduct upserts the item with tenant ids from the ZKONG login', async () => {
  const { adapter, connection, product, operations } = createOperationHarness();
  const result = await adapter.publishProduct({ connection, externalStoreId: '555', product });
  assert.deepEqual(result, { externalId: '7401234567890', connectionId: 'c1', simulated: false });
  assert.equal(operations[0].path, '/zk/item/batchImportItem');
  assert.equal(operations[0].auth, 'tok-1');
  assert.equal(operations[0].body.storeId, 555);
  assert.equal(operations[0].body.merchantId, 9);
  assert.equal(operations[0].body.agencyId, 7);
  assert.equal(operations[0].body.itemList[0].barCode, '7401234567890');
  assert.equal(operations[0].body.itemList[0].price, '12.5');
  // Without extended data the item keeps the V1 defaults.
  assert.equal(operations[0].body.unitName, 1);
  assert.equal(operations[0].body.itemList[0].originalPrice, '12.5');
  assert.equal(operations[0].body.itemList[0].promotionText, 'Leche');
  assert.equal(operations[0].body.itemList[0].attrCategory, 'default');
  assert.equal(operations[0].body.itemList[0].custFeature1, undefined);
});

test('publishProduct sends the extended product attributes', async () => {
  const { adapter, connection, product, operations } = createOperationHarness();
  await adapter.publishProduct({
    connection, externalStoreId: '555',
    product: {
      ...product, originalPrice: 15, promotionText: 'Oferta', unitName: 3, attrCategory: 'lacteos', attrName: 'leche',
      custFeatures: { custFeature1: 'Empresa', custFeature2: '', custFeature12: 'fin', other: 'x' },
    },
  });
  const body = operations[0].body;
  assert.equal(body.unitName, 3);
  const item = body.itemList[0];
  assert.deepEqual([item.originalPrice, item.price, item.promotionText, item.attrCategory, item.attrName], ['15', '12.5', 'Oferta', 'lacteos', 'leche']);
  assert.equal(item.custFeature1, 'Empresa');
  assert.equal(item.custFeature12, 'fin');
  assert.equal('custFeature2' in item, false);
  assert.equal('other' in item, false);
});

test('bindLabel binds then refreshes in the background, and a failed refresh does not undo the binding', async () => {
  const ok = createOperationHarness();
  const bound = await ok.adapter.bindLabel({ connection: ok.connection, externalStoreId: '555', product: ok.product, label: ok.label, idempotencyKey: 'k1' });
  assert.equal(bound.status, 'bound');
  assert.equal(bound.refreshed, 'scheduled');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(ok.operations.map((o) => o.path), ['/zk/bind/bindItemPriceTag/1', '/zk/bind/updateForceByBarCodes']);
  assert.deepEqual(ok.operations[0].body, { storeId: 555, itemBarCode: '7401234567890', priceTagCode: 'ESL-0001', shelfNum: '' });

  const flaky = createOperationHarness({ failures: { '/zk/bind/updateForceByBarCodes': { success: false, code: 1, message: 'busy' } } });
  const waiting = { ...flaky.connection, config: { ...flaky.connection.config, awaitRefresh: true } };
  const result = await flaky.adapter.bindLabel({ connection: waiting, externalStoreId: '555', product: flaky.product, label: flaky.label, idempotencyKey: 'k2' });
  assert.equal(result.status, 'bound');
  assert.equal(result.refreshed, false);
});

test('unbindLabel calls batchUnbind for the label in the mapped store', async () => {
  const { adapter, connection, label, operations } = createOperationHarness();
  const result = await adapter.unbindLabel({ connection, externalStoreId: '555', label, idempotencyKey: 'k3' });
  assert.equal(result.status, 'unbound');
  assert.deepEqual(operations[0].body, { storeId: 555, tagItemBinds: [{ eslBarcode: 'ESL-0001' }] });
});

test('provider failures are normalized and timeouts flag an unknown outcome', async () => {
  const bound = createOperationHarness({ failures: { '/zk/bind/bindItemPriceTag/1': { success: false, code: 13026, message: 'already bound' } } });
  await assert.rejects(
    bound.adapter.bindLabel({ connection: bound.connection, externalStoreId: '555', product: bound.product, label: bound.label, idempotencyKey: 'k' }),
    { code: 'ZKONG_ALREADY_BOUND', providerCode: 13026 },
  );

  const timeout = createOperationHarness({ failures: { '/zk/bind/batchUnbind': Object.assign(new Error('t'), { name: 'TimeoutError' }) } });
  await assert.rejects(
    timeout.adapter.unbindLabel({ connection: timeout.connection, externalStoreId: '555', label: timeout.label, idempotencyKey: 'k' }),
    { code: 'ZKONG_TIMEOUT', outcomeUnknown: true },
  );

  const rejected = createOperationHarness({ failures: { '/zk/item/batchImportItem': { success: false, code: 17051, message: 'bad template' } } });
  await assert.rejects(
    rejected.adapter.publishProduct({ connection: rejected.connection, externalStoreId: '555', product: rejected.product }),
    { code: 'ZKONG_OPERATION_REJECTED', outcomeUnknown: false },
  );
});

test('an expired token triggers exactly one re-authentication and retry', async () => {
  const h = createOperationHarness({ rejectTokenOnce: true });
  await h.adapter.unbindLabel({ connection: h.connection, externalStoreId: '555', label: h.label, idempotencyKey: 'k' });
  assert.equal(h.logins(), 2);
  assert.equal(h.operations.length, 2);
});

test('invalid input is rejected before any provider call', async () => {
  const { adapter, connection, product, label, operations } = createOperationHarness();
  await assert.rejects(adapter.publishProduct({ connection, externalStoreId: 'abc', product }), { code: 'ZKONG_STORE_ID_INVALID' });
  await assert.rejects(adapter.publishProduct({ connection, externalStoreId: '555', product: { ...product, price: -1 } }), { code: 'ZKONG_PRODUCT_PRICE_INVALID' });
  await assert.rejects(adapter.publishProduct({ connection, externalStoreId: '9007199254740992', product }), { code: 'ZKONG_STORE_ID_INVALID' });
  await assert.rejects(adapter.publishProduct({ connection, externalStoreId: '555', product: { id: '', price: 1 } }), { code: 'ZKONG_PRODUCT_CODE_MISSING' });
  await assert.rejects(adapter.unbindLabel({ connection, externalStoreId: '555', label: {}, idempotencyKey: 'k' }), { code: 'ZKONG_LABEL_CODE_MISSING' });
  await assert.rejects(adapter.bindLabel({ externalStoreId: '555', product, label, idempotencyKey: 'k' }), { code: 'ZKONG_CONNECTION_MISSING' });
  assert.equal(operations.length, 0);
});


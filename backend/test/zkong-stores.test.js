const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createZkongStore,
  updateZkongStore,
  deactivateZkongStore
} = require('../src/modules/providers/provider.service');

test('createZkongStore posts payload to ZKONG add endpoint', async () => {
  const requests = [];

  const store = await createZkongStore(
    {
      account: 'demo',
      password: 'secret',
      baseUrl: 'https://esl.test',
      language: 'en'
    },
    {
      storeName: 'Store Norte',
      dataCombination: 1,
      externalStoreId: 'EXT-001'
    },
    async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          success: true,
          code: 14010,
          data: {
            id: 17043,
            storeId: 1632742186074,
            storeName: 'Store Norte',
            externalStoreId: 'EXT-001',
            status: 1
          }
        })
      };
    },
    async () => ({ success: true, data: { token: 'abc' } })
  );

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://esl.test/zk/store/add');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers.Authorization, 'abc');
  assert.equal(JSON.parse(requests[0].options.body).storeName, 'Store Norte');
  assert.equal(store.id, 17043);
});

test('updateZkongStore sends PUT to update endpoint', async () => {
  const requests = [];

  const store = await updateZkongStore(
    {
      account: 'demo',
      password: 'secret',
      baseUrl: 'https://esl.test',
      language: 'en'
    },
    17043,
    {
      storeName: 'Store Centro',
      contacts: 'Laura'
    },
    async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          success: true,
          code: 14012,
          data: {
            id: 17043,
            storeId: 1632742186074,
            storeName: 'Store Centro',
            contacts: 'Laura',
            status: 1
          }
        })
      };
    },
    async () => ({ success: true, data: { token: 'abc' } })
  );

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://esl.test/zk/store/update/17043');
  assert.equal(requests[0].options.method, 'PUT');
  assert.equal(JSON.parse(requests[0].options.body).storeName, 'Store Centro');
  assert.equal(store.storeName, 'Store Centro');
});

test('deactivateZkongStore resolves store and updates status to 0', async () => {
  const requests = [];

  const store = await deactivateZkongStore(
    {
      account: 'demo',
      password: 'secret',
      baseUrl: 'https://esl.test',
      language: 'en'
    },
    17043,
    async (url, options) => {
      requests.push({ url, options });

      if (url.endsWith('/zk/store/storeList')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            code: 10000,
            data: [
              {
                id: 17043,
                storeId: 1632742186074,
                storeName: 'Store Centro',
                externalStoreId: 'EXT-002',
                status: 1,
                contacts: 'Laura',
                phone: '3000000000',
                mailbox: 'store@demo.com',
                address: 'Calle 1',
                comment: 'Activa'
              }
            ]
          })
        };
      }

      return {
        ok: true,
        json: async () => ({
          success: true,
          code: 14012,
          data: {
            id: 17043,
            storeId: 1632742186074,
            storeName: 'Store Centro',
            status: 0
          }
        })
      };
    },
    async () => ({ success: true, data: { token: 'abc' } })
  );

  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://esl.test/zk/store/storeList');
  assert.equal(requests[0].options.method, 'GET');
  assert.equal(requests[1].url, 'https://esl.test/zk/store/update/17043');
  assert.equal(requests[1].options.method, 'PUT');
  assert.equal(JSON.parse(requests[1].options.body).status, 0);
  assert.equal(store.status, 0);
});

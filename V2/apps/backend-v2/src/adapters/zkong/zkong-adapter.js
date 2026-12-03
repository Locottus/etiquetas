'use strict';

const { createTokenCache, login, normalizeBaseUrl } = require('./zkong-auth');
const { zkongRequest } = require('./zkong-client');

const ADAPTER_VERSION = '1.1.0';
const DEFAULT_AUTH_TTL_MS = 600000;
const DEFAULT_TIMEOUT_MS = 25000;
const PUBLISH_BATCH_SIZE = 100;

function adapterError(code, message) {
  const error = new Error(message);
  error.code = code;
  error.outcomeUnknown = false;
  error.retryable = false;
  return error;
}

const text = (value) => (value === null || value === undefined ? '' : String(value).trim());

function numericStoreId(externalStoreId) {
  const value = text(externalStoreId);
  if (!/^\d+$/.test(value)) {
    throw adapterError('ZKONG_STORE_ID_INVALID', 'ZKONG externalStoreId must be a numeric store id.');
  }
  const numeric = Number(value);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) {
    throw adapterError('ZKONG_STORE_ID_INVALID', 'ZKONG externalStoreId must be a positive safe integer.');
  }
  return numeric;
}

// The same canonical key is used to publish an item and to bind it, so no provider id needs persisting.
function itemCode(product) {
  const code = text(product?.gtin) || text(product?.sku) || text(product?.id);
  if (!code) throw adapterError('ZKONG_PRODUCT_CODE_MISSING', 'Product needs a gtin, sku or id to be published to ZKONG.');
  return code;
}

function priceString(price) {
  const value = Number(price);
  if (price === null || price === undefined || price === '' || !Number.isFinite(value) || value < 0) {
    throw adapterError('ZKONG_PRODUCT_PRICE_INVALID', 'Product price must be a non-negative number.');
  }
  return String(price);
}

const CUST_FEATURE_KEYS = Array.from({ length: 12 }, (_, i) => `custFeature${i + 1}`);

// Same defaults as V1: the original price falls back to the price, the promotion text to the title.
function buildItem(product, code, price) {
  const features = product.custFeatures && typeof product.custFeatures === 'object' ? product.custFeatures : {};
  const original = product.originalPrice === null || product.originalPrice === undefined ? price : priceString(product.originalPrice);
  return {
    attrCategory: text(product.attrCategory) || 'default',
    attrName: text(product.attrName) || 'default',
    barCode: code,
    productCode: code,
    productSku: text(product.sku) || code,
    itemTitle: text(product.title) || code,
    originalPrice: original,
    price,
    promotionText: text(product.promotionText) || text(product.title) || code,
    ...Object.fromEntries(CUST_FEATURE_KEYS.filter((key) => text(features[key])).map((key) => [key, text(features[key])])),
  };
}

function labelCode(label) {
  const code = text(label?.displayCode);
  if (!code) throw adapterError('ZKONG_LABEL_CODE_MISSING', 'Label displayCode is required.');
  return code;
}

// Walks ZKONG's page-based listings until a short page, a reported last page, or maxPages.
async function paginate(call, maxPages = 50, buildRequest, size = 200, requireComplete = false) {
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw adapterError('PROVIDER_INVENTORY_PAGE_LIMIT_INVALID', 'Provider inventory page limit must be a positive integer.');
  }
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const { method, path, query, body } = buildRequest(page, size);
    const payload = await call(method, path, { query, body });
    const data = payload.data;
    const list = Array.isArray(data?.list) ? data.list : Array.isArray(data) ? data : [];
    rows.push(...list);
    const totalPages = Number(data?.totalPage ?? data?.pageCount ?? data?.pages ?? 0);
    const complete = totalPages > 0 ? page >= totalPages : list.length < size;
    if (complete) break;
    if (requireComplete && page === maxPages) throw adapterError('PROVIDER_INVENTORY_INCOMPLETE', 'Provider inventory exceeded the page limit; absence cannot be inferred.');
  }
  return rows;
}

// Context contract: { connection: { id, companyId, secretVersion, config }, externalStoreId, product, label, idempotencyKey }.
function createZkongAdapter({ loadCredentials, fetcher = fetch, cache = createTokenCache() } = {}) {
  if (typeof loadCredentials !== 'function') throw new TypeError('createZkongAdapter requires loadCredentials.');

  async function authenticate(connection, { force = false } = {}) {
    const config = connection?.config ?? {};
    const key = `${connection.id}:${connection.secretVersion ?? 0}`;
    if (force) cache.invalidate(key);
    return cache.get(key, config.authCacheTtlMs ?? DEFAULT_AUTH_TTL_MS, async () => {
      const secret = await loadCredentials(connection);
      if (!secret?.password) throw adapterError('ZKONG_CREDENTIALS_MISSING', 'ZKONG credentials are not configured for this connection.');
      return login({
        account: config.account,
        password: secret.password,
        baseUrl: config.baseUrl,
        language: config.language,
        timeoutMs: config.requestTimeoutMs,
        fetcher,
      });
    });
  }

  function api(connection) {
    if (!connection?.id) throw adapterError('ZKONG_CONNECTION_MISSING', 'A connection is required for ZKONG operations.');
    return (method, path, options) => zkongRequest({
      authenticate, connection, fetcher, timeoutMs: connection.config?.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS,
    }, method, path, options);
  }

  return Object.freeze({
    adapterKey: 'zkong',
    version: ADAPTER_VERSION,
    simulated: false,
    productPublicationIdempotent: true,
    supportedTemplateScenes: [4],
    requiresAssignmentBindingProof: true,
    configSchema: { type: 'object', additionalProperties: false, 'x-identity-fields': ['account', 'baseUrl'], required: ['account'], properties: {
      account: { type: 'string', title: 'Account', minLength: 1, maxLength: 200 },
      baseUrl: { type: 'string', title: 'API URL', maxLength: 250, default: 'https://esl-eu.zkong.com' },
      language: { type: 'string', title: 'Language', enum: ['en', 'es', 'fr', 'pt'] },
      requestTimeoutMs: { type: 'integer', title: 'Timeout (ms)', minimum: 1000, maximum: 60000 },
      authCacheTtlMs: { type: 'integer', title: 'Session cache (ms)', minimum: 1000, maximum: 3600000 },
      awaitRefresh: { type: 'boolean', title: 'Wait for refresh' },
    } },
    secretSchema: { type: 'object', additionalProperties: false, required: ['password'], properties: {
      password: { type: 'string', title: 'Password', minLength: 1, maxLength: 500 },
    } },
    validateConfiguration(config) { normalizeBaseUrl(config.baseUrl); },
    connectionIdentity(config) { return { account: config.account, baseUrl: normalizeBaseUrl(config.baseUrl) }; },
    capabilities: Object.freeze({ authentication: true, preflight: true, products: true, bindings: true, unbinding: true, accessPoints: true, templates: true, media: true, templateAssignment: true, accessPointAssignment: true }),
    authenticate,
    externalProductId: itemCode,
    async testConnection({ connection }) {
      try {
        const session = await authenticate(connection, { force: true });
        return { status: 'ready', simulated: false, providerCode: 'zkong', agencyId: session.agencyId, merchantId: session.merchantId };
      } catch (error) {
        return { status: 'action_required', simulated: false, providerCode: 'zkong', errorCode: error.code || 'ZKONG_AUTH_FAILED' };
      }
    },
    // batchImportItem is an upsert, so republishing the same product is safe to retry.
    async publishProduct({ connection, externalStoreId, product }) {
      const storeId = numericStoreId(externalStoreId);
      const code = itemCode(product);
      const price = priceString(product.price);
      const session = await authenticate(connection);
      const merchantId = Number(session.merchantId);
      if (!Number.isFinite(merchantId)) throw adapterError('ZKONG_MERCHANT_MISSING', 'ZKONG login did not return a merchantId.');

      await api(connection)('POST', '/zk/item/batchImportItem', {
        body: {
          merchantId,
          storeId,
          unitName: Number.isInteger(product.unitName) ? product.unitName : 1,
          ...(session.agencyId ? { agencyId: Number(session.agencyId) } : {}),
          itemList: [buildItem(product, code, price)],
        },
      });
      return { externalId: code, connectionId: connection.id, simulated: false };
    },
    // Bulk upsert for file imports: one request per batch (same unit) instead of one per product.
    // Returns the external ids that were accepted and, per failed batch, the error code.
    async publishProducts({ connection, externalStoreId, products, batchSize = PUBLISH_BATCH_SIZE }) {
      const storeId = numericStoreId(externalStoreId);
      const session = await authenticate(connection);
      const merchantId = Number(session.merchantId);
      if (!Number.isFinite(merchantId)) throw adapterError('ZKONG_MERCHANT_MISSING', 'ZKONG login did not return a merchantId.');
      const published = [];
      const failed = [];
      const byUnit = new Map();
      for (const product of products) {
        const unit = Number.isInteger(product.unitName) ? product.unitName : 1;
        if (!byUnit.has(unit)) byUnit.set(unit, []);
        byUnit.get(unit).push(product);
      }
      for (const [unitName, group] of byUnit) {
        for (let start = 0; start < group.length; start += batchSize) {
          const chunk = group.slice(start, start + batchSize);
          const codes = chunk.map((product) => itemCode(product));
          try {
            await api(connection)('POST', '/zk/item/batchImportItem', {
              body: {
                merchantId,
                storeId,
                unitName,
                ...(session.agencyId ? { agencyId: Number(session.agencyId) } : {}),
                itemList: chunk.map((product, index) => buildItem(product, codes[index], priceString(product.price))),
              },
            });
            published.push(...codes);
          } catch (error) {
            failed.push({ externalIds: codes, errorCode: error.code ?? 'ZKONG_PUBLISH_FAILED' });
          }
        }
      }
      return { published, failed };
    },
    async bindLabel({ connection, externalStoreId, product, label, idempotencyKey }) {
      const storeId = numericStoreId(externalStoreId);
      const call = api(connection);
      const priceTagCode = labelCode(label);
      const itemBarCode = itemCode(product);

      await call('POST', '/zk/bind/bindItemPriceTag/1', { body: { storeId, itemBarCode, priceTagCode, shelfNum: '' } });

      // The binding is committed; a failed refresh only delays the screen update, so by default it runs
      // in the background instead of holding up the response (config.awaitRefresh=true waits for it).
      const refresh = call('POST', '/zk/bind/updateForceByBarCodes', { body: { storeId, barCodeList: [priceTagCode] } })
        .then(() => true, () => false);
      const refreshed = connection.config?.awaitRefresh === true ? await refresh : 'scheduled';
      return {
        status: 'bound',
        externalOperationId: `zkong:bind:${idempotencyKey}`,
        externalLabelCode: priceTagCode,
        externalProductCode: itemBarCode,
        connectionId: connection.id,
        refreshed,
        simulated: false,
      };
    },
    async assignAccessPoint({ connection, externalStoreId, label, product, accessPoint }) {
      const storeId = numericStoreId(externalStoreId);
      const mac = text(accessPoint?.mac).toUpperCase().replace(/[:-]/g, '');
      if (!/^[A-F0-9]{12}$/.test(mac)) throw adapterError('ZKONG_ACCESS_POINT_INVALID', 'A valid access point MAC is required.');
      await api(connection)('POST', '/zk/bind/bindItemPriceTag/1', { body: {
        storeId, itemBarCode: itemCode(product), priceTagCode: labelCode(label), shelfNum: '', apMac: mac,
      } });
      return { status: 'accepted', connectionId: connection.id, externalResourceId: mac, externalLabelCode: labelCode(label) };
    },
    async assignTemplate({ connection, externalStoreId, label, product, template }) {
      const storeId = numericStoreId(externalStoreId);
      const templateId = Number(template?.externalId);
      if (template?.sceneNumber !== 4) throw adapterError('TEMPLATE_SCENE_NOT_SUPPORTED', 'Only the documented multiproduct template binding is supported.');
      if (!/^\d+$/.test(text(template?.externalId)) || !Number.isSafeInteger(templateId) || templateId <= 0) throw adapterError('ZKONG_TEMPLATE_INVALID', 'A numeric template ID is required.');
      await api(connection)('POST', '/zk/bind/bindMulti', { body: {
        storeId, priceTagCode: labelCode(label), templateId, shelfNum: '', itemOrders: [{ itemCode: itemCode(product), order: 1 }],
      } });
      return { status: 'accepted', connectionId: connection.id, externalResourceId: String(templateId), externalLabelCode: labelCode(label) };
    },
    async assignMultiProductTemplate({ connection, externalStoreId, label, products, template }) {
      const storeId = numericStoreId(externalStoreId);
      const priceTagCode = labelCode(label);
      const templateId = Number(template?.externalId);
      if (template?.sceneNumber !== 4) throw adapterError('TEMPLATE_SCENE_NOT_SUPPORTED', 'Only scene 4 supports multiproduct binding.');
      if (!/^\d+$/.test(text(template?.externalId)) || !Number.isSafeInteger(templateId) || templateId <= 0) {
        throw adapterError('ZKONG_TEMPLATE_INVALID', 'A numeric template ID is required.');
      }
      if (!Array.isArray(products) || products.length < 2 || products.length > 10) {
        throw adapterError('ZKONG_MULTIPRODUCT_COUNT_INVALID', 'A multiproduct template requires between 2 and 10 products.');
      }
      if (template.itemCount != null && (!Number.isInteger(template.itemCount) || template.itemCount < products.length)) {
        throw adapterError('ZKONG_TEMPLATE_CAPACITY_EXCEEDED', 'The selected template cannot hold these products.');
      }
      const codes = products.map(itemCode);
      if (new Set(codes).size !== codes.length) throw adapterError('ZKONG_MULTIPRODUCT_DUPLICATE', 'Each product must have a distinct ZKONG item code.');
      await api(connection)('POST', '/zk/bind/bindMulti', { body: {
        storeId, priceTagCode, templateId, shelfNum: '', itemOrders: codes.map((code, index) => ({ itemCode: code, order: index + 1 })),
      } });
      return { status: 'accepted', connectionId: connection.id, externalResourceId: String(templateId), externalLabelCode: priceTagCode, productExternalIds: codes };
    },
    // Read-only discovery used to onboard a connection: stores, catalogue items and installed labels.
    async listStores({ connection }) {
      const payload = await api(connection)('GET', '/zk/store/storeList');
      return (Array.isArray(payload.data) ? payload.data : [])
        .filter((store) => store?.storeId !== undefined && store?.storeId !== null)
        .map((store) => ({
          externalId: String(store.storeId),
          name: text(store.storeName ?? store.name) || String(store.storeId),
          enabled: Number(store.status ?? 1) === 1,
        }));
    },
    async listProducts({ connection, externalStoreId, maxPages }) {
      const storeId = numericStoreId(externalStoreId);
      const rows = await paginate(api(connection), maxPages, (page, size) => ({
        method: 'POST', path: '/zk/erp/item/list', query: { storeId, page, size }, body: { storeId, page, size },
      }));
      const optional = (value) => text(value) || null;
      const optionalPrice = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
      return rows
        .map((item) => {
          const unit = Number(item.unitName);
          return {
            externalId: text(item.barCode ?? item.productCode),
            sku: text(item.productSku ?? item.barCode),
            title: text(item.itemTitle ?? item.name),
            price: Number(item.price ?? item.originalPrice),
            originalPrice: optionalPrice(item.originalPrice),
            promotionText: optional(item.promotionText),
            unitName: Number.isInteger(unit) ? unit : null,
            attrCategory: optional(item.attrCategory),
            attrName: optional(item.attrName),
            custFeatures: Object.fromEntries(CUST_FEATURE_KEYS.filter((key) => text(item[key])).map((key) => [key, text(item[key])])),
          };
        })
        .filter((item) => item.externalId);
    },
    async listLabels({ connection, externalStoreId, maxPages }) {
      const storeId = numericStoreId(externalStoreId);
      const rows = await paginate(api(connection), maxPages, (page, size) => ({
        method: 'POST', path: `/zk/bind/findBinds/${page}/${size}`, body: { storeId },
      }), 200, true);
      return rows
        .map((bind) => {
          const item = Array.isArray(bind.itemBindInfos) ? bind.itemBindInfos[0] : null;
          return {
            displayCode: text(bind.priceTagCode ?? bind.eslBarcode),
            productExternalId: text(item?.itemBarCode ?? bind.itemBarCode) || null,
            productTitle: text(item?.itemTitle ?? bind.itemTitle) || null,
            ...(Array.isArray(bind.itemBindInfos) && bind.itemBindInfos.length > 1
              ? { productExternalIds: bind.itemBindInfos.map((entry) => text(entry?.itemBarCode) || null) }
              : {}),
          };
        })
        .filter((label) => label.displayCode);
    },
    async getLabelResourceState({ connection, externalStoreId, label }) {
      const storeId = numericStoreId(externalStoreId);
      const rows = await paginate(api(connection), 50, (page, size) => ({
        method: 'POST', path: `/zk/bind/findBinds/${page}/${size}`, body: { storeId },
      }), 200, true);
      const matches = rows.filter((entry) => text(entry.priceTagCode ?? entry.eslBarcode) === labelCode(label));
      if (matches.length !== 1) throw adapterError('PROVIDER_LABEL_STATE_UNAVAILABLE', 'A unique bound label is required to confirm its state.');
      const items = Array.isArray(matches[0].itemBindInfos) ? matches[0].itemBindInfos : [];
      return { externalLabelCode: labelCode(label), productExternalIds: items.map((item) => text(item.itemBarCode)).filter(Boolean), templateExternalId: text(matches[0].templateId) || null,
        accessPointExternalId: text(matches[0].apMac).toUpperCase().replace(/[:-]/g, '') || null };
    },
    // Read-only gateway inventory. ZKONG expects the paging in the query string of a POST.
    async listAccessPoints({ connection, externalStoreId, maxPages }) {
      const storeId = numericStoreId(externalStoreId);
      const rows = await paginate(api(connection), maxPages, (page, size) => ({
        method: 'POST', path: '/zk/erp/ap/list', query: { storeId, page, size },
      }), 100, true);
      const seen = new Set();
      return rows.flatMap((ap) => {
        const mac = text(ap.mac ?? ap.Mac).toUpperCase().replace(/[^A-F0-9]/g, '');
        if (!mac || seen.has(mac)) return [];
        seen.add(mac);
        const online = Number(ap.online);
        const operstate = Number(ap.operstate);
        return [{
          mac,
          externalId: text(ap.id) || null,
          name: text(ap.apName) || null,
          model: text(ap.model) || null,
          serialNumber: text(ap.sn) || null,
          online: Number.isFinite(online) && online !== 0,
          operstate: Number.isFinite(operstate) ? Math.trunc(operstate) : null,
          comment: text(ap.comment) || null,
          raw: ap,
        }];
      });
    },
    // Read-only template catalogue. ZKONG pages from 0 and returns { content, totalPages }.
    async listTemplates({ connection, externalStoreId, maxPages = 20 }) {
      const storeId = numericStoreId(externalStoreId);
      const call = api(connection);
      const size = 100;
      const rows = [];
      if (!Number.isInteger(maxPages) || maxPages < 1) {
        throw adapterError('PROVIDER_INVENTORY_PAGE_LIMIT_INVALID', 'Provider inventory page limit must be a positive integer.');
      }
      let complete = false;
      for (let page = 0; page < maxPages; page += 1) {
        const payload = await call('POST', `/zk/template/list/${page}/${size}`, { body: { storeId } });
        const content = Array.isArray(payload.data?.content) ? payload.data.content : [];
        rows.push(...content);
        const totalPages = Number(payload.data?.totalPages ?? 0);
        complete = content.length === 0 || (totalPages > 0 ? page + 1 >= totalPages : content.length < size);
        if (complete) break;
      }
      if (!complete) throw adapterError('PROVIDER_INVENTORY_INCOMPLETE', 'Provider template inventory exceeded the page limit; absence cannot be inferred.');
      const seen = new Set();
      return rows.flatMap((template) => {
        const externalId = text(template.id ?? template.templateId);
        if (!externalId || seen.has(externalId)) return [];
        seen.add(externalId);
        const sceneNumber = Number(template.sceneNumber);
        const itemCount = Number(template.itemNum);
        const flag = template.isEnable ?? template.flag;
        return [{
          externalId,
          name: text(template.templateName ?? template.templateNumber) || null,
          sceneNumber: Number.isFinite(sceneNumber) ? Math.trunc(sceneNumber) : null,
          hardwareType: text(template.hardwareType) || null,
          size: text(template.size) || null,
          resolution: text(template.resolution) || null,
          attrCategory: text(template.attrCategory) || null,
          attrName: text(template.attrName) || null,
          itemCount: Number.isFinite(itemCount) ? Math.trunc(itemCount) : null,
          enabled: flag === undefined || flag === null ? true : Number(flag) !== 0,
          raw: template,
        }];
      });
    },
    // Uploads a product picture (PNG/JPEG already validated by the caller) and returns ZKONG's media path.
    // Not idempotent at the provider: a timeout carries outcomeUnknown and must not be blindly retried.
    async uploadProductImage({ connection, externalStoreId, barCode, picNum = 1, file }) {
      const storeId = numericStoreId(externalStoreId);
      const code = text(barCode);
      if (!code) throw adapterError('ZKONG_PRODUCT_CODE_MISSING', 'barCode is required.');
      if (!file?.buffer?.length) throw adapterError('ZKONG_MEDIA_FILE_MISSING', 'An image file is required.');
      const session = await authenticate(connection);
      const payload = await api(connection)('POST', '/zk/itemPic/uploadItemPic', {
        query: { ...(session.merchantId ? { merchantId: session.merchantId } : {}), barCode: code, picNum, storeId },
        multipart: { fieldName: 'multipartFile', buffer: file.buffer, contentType: file.contentType, filename: file.filename },
      });
      const data = payload.data;
      const mediaPath = typeof data === 'string' ? data
        : text(data?.mediaPath ?? data?.path ?? data?.filePath ?? data?.url) || null;
      return { mediaPath, externalStoreId: String(storeId), barCode: code, picNum };
    },
    // Forces the physical labels to redraw. Idempotent, so safe to repeat.
    async refreshLabels({ connection, externalStoreId, labels }) {
      const storeId = numericStoreId(externalStoreId);
      const barCodeList = (labels ?? []).map(labelCode);
      if (barCodeList.length === 0) return { refreshed: 0 };
      await api(connection)('POST', '/zk/bind/updateForceByBarCodes', { body: { storeId, barCodeList } });
      return { refreshed: barCodeList.length };
    },
    async unbindLabel({ connection, externalStoreId, label, idempotencyKey }) {
      const storeId = numericStoreId(externalStoreId);
      const priceTagCode = labelCode(label);
      await api(connection)('POST', '/zk/bind/batchUnbind', { body: { storeId, tagItemBinds: [{ eslBarcode: priceTagCode }] } });
      return {
        status: 'unbound',
        externalOperationId: `zkong:unbind:${idempotencyKey}`,
        externalLabelCode: priceTagCode,
        connectionId: connection.id,
        simulated: false,
      };
    },
  });
}

module.exports = { ADAPTER_VERSION, createZkongAdapter };

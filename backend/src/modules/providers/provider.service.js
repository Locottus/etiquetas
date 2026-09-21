const { ZkongProvider } = require('./zkong.provider');

const DEFAULT_ZKONG_BASE_URL = 'https://esl-eu.zkong.com';
const DEFAULT_ZKONG_HTTP_TIMEOUT_MS = Number(process.env.ZKONG_HTTP_TIMEOUT_MS || 25000);
const DEFAULT_ZKONG_AUTH_CACHE_TTL_MS = Number(process.env.ZKONG_AUTH_CACHE_TTL_MS || 10 * 60 * 1000);
const zkongAuthCache = new Map();

function normalizeTimeoutMs(value, fallbackMs) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return fallbackMs;
  }

  return Math.floor(numericValue);
}

function buildTimeoutError(operationName, timeoutMs) {
  return new Error(`${operationName} timed out after ${timeoutMs}ms`);
}

function getZkongBaseUrl(credentials = {}) {
  return (credentials.baseUrl || process.env.ZKONG_BASE_URL || DEFAULT_ZKONG_BASE_URL).replace(/\/+$/, '');
}

function getZkongLanguage(credentials = {}) {
  return credentials.language || process.env.ZKONG_LANGUAGE || 'en';
}

function getZkongAuthCacheKey(credentials = {}) {
  return [
    credentials.account || process.env.ZKONG_ACCOUNT || '',
    credentials.password || process.env.ZKONG_PASSWORD || '',
    getZkongBaseUrl(credentials),
    getZkongLanguage(credentials)
  ].join('|');
}

function clearZkongAuthenticationCache(credentials = {}) {
  zkongAuthCache.delete(getZkongAuthCacheKey(credentials));
}

function asStringOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function isNumericLike(value) {
  if (value === null || value === undefined) {
    return false;
  }

  const text = String(value).trim();
  return /^\d+$/.test(text);
}

function toNumericStringOrNull(value) {
  if (!isNumericLike(value)) {
    return null;
  }

  return String(value).trim();
}

function toIntegerOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    return null;
  }

  return Math.trunc(numberValue);
}

function resolveZkongTenant(providerPayload = {}, credentials = {}) {
  const currentUser = providerPayload?.data?.currentUser || providerPayload?.currentUser || null;
  const loginAgencyId = toNumericStringOrNull(currentUser?.agencyId ?? providerPayload?.data?.agencyId ?? providerPayload?.agencyId);
  const loginMerchantId = toNumericStringOrNull(currentUser?.merchantId ?? providerPayload?.data?.merchantId ?? providerPayload?.merchantId);

  const configuredAgencyId = toNumericStringOrNull(credentials.agencyId ?? process.env.ZKONG_AGENCY_ID);
  const configuredMerchantId = toNumericStringOrNull(credentials.merchantId ?? process.env.ZKONG_MERCHANT_ID);

  return {
    agencyId: loginAgencyId || configuredAgencyId || null,
    merchantId: loginMerchantId || configuredMerchantId || null,
    loginAgencyId,
    loginMerchantId,
    configuredAgencyId,
    configuredMerchantId,
    agencyIdSource: loginAgencyId ? 'login' : configuredAgencyId ? 'configured' : 'none',
    merchantIdSource: loginMerchantId ? 'login' : configuredMerchantId ? 'configured' : 'none'
  };
}

function validateZkongSuccess(responsePayload, operationName) {
  if (responsePayload && responsePayload.success === false) {
    const details = responsePayload.originalMessage ? ` (${responsePayload.originalMessage})` : '';
    const error = new Error(responsePayload.message || `${operationName} failed${details}`);
    error.code = 'ZKONG_OPERATION_FAILED';
    error.details = {
      operation: operationName,
      providerCode: responsePayload.code ?? null,
      providerMessage: responsePayload.message ?? null,
      providerOriginalMessage: responsePayload.originalMessage ?? null,
      providerSuccess: responsePayload.success ?? null,
      providerData: responsePayload.data ?? null
    };
    throw error;
  }

  if (responsePayload && responsePayload.success === true) {
    return;
  }

  if (responsePayload && responsePayload.code !== undefined && responsePayload.code !== 10000 && responsePayload.code !== 17002) {
    const error = new Error(responsePayload.message || `${operationName} rejected with code ${responsePayload.code}`);
    error.code = 'ZKONG_OPERATION_REJECTED';
    error.details = {
      operation: operationName,
      providerCode: responsePayload.code ?? null,
      providerMessage: responsePayload.message ?? null,
      providerOriginalMessage: responsePayload.originalMessage ?? null,
      providerSuccess: responsePayload.success ?? null,
      providerData: responsePayload.data ?? null
    };
    throw error;
  }
}

function normalizePriceForZkong(value, fallbackValue = '1') {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallbackValue;
  }

  return String(Math.max(1, Math.round(numeric)));
}

function isAlreadyBoundError(error) {
  const code = error?.details?.providerCode ?? error?.code;
  if (code === 13026 || code === 13027) {
    return true;
  }
  const message = String(error?.message || '').toLowerCase();
  const providerMessage = String(error?.details?.providerMessage || '').toLowerCase();
  const originalMessage = String(error?.details?.providerOriginalMessage || '').toLowerCase();
  const combined = `${message} ${providerMessage} ${originalMessage}`;

  return combined.includes('already exists') || combined.includes('already bound');
}

function isProductNotExistError(error) {
  const code = error?.details?.providerCode ?? error?.code;
  if (code === 17004 || code === 17052 || code === 17001 || code === 13040) {
    return true;
  }
  const message = String(error?.message || '').toLowerCase();
  const providerMessage = String(error?.details?.providerMessage || '').toLowerCase();
  const originalMessage = String(error?.details?.providerOriginalMessage || '').toLowerCase();
  const combined = `${message} ${providerMessage} ${originalMessage}`;

  return combined.includes('product does not exist') ||
         combined.includes('item does not exist') ||
         combined.includes('barcode does not exist') ||
         combined.includes('not exist');
}

function buildFallbackBatchImportPayload(payload = {}, errorDetails = {}) {
  const itemList = Array.isArray(payload.itemList) ? payload.itemList : [];
  if (itemList.length === 0) {
    return null;
  }

  const item = { ...itemList[0] };
  const fallbackItem = {
    ...item,
    attrCategory: 'default',
    attrName: 'default',
    productSku: asStringOrNull(item.productSku) || asStringOrNull(item.barCode) || asStringOrNull(item.productCode) || '1',
    originalPrice: normalizePriceForZkong(item.originalPrice, normalizePriceForZkong(item.price, '1')),
    price: normalizePriceForZkong(item.price, normalizePriceForZkong(item.originalPrice, '1'))
  };

  const providerData = errorDetails?.providerData && typeof errorDetails.providerData === 'object'
    ? errorDetails.providerData
    : null;
  if (providerData && Object.prototype.hasOwnProperty.call(providerData, 'temp_attr_none')) {
    fallbackItem.attrCategory = 'default';
    fallbackItem.attrName = 'default';
  }

  return {
    ...payload,
    itemList: [fallbackItem]
  };
}

async function executeZkongRequest(url, token, language, body, fetcher = null, method = 'POST') {
  const timeoutMs = normalizeTimeoutMs(process.env.ZKONG_HTTP_TIMEOUT_MS, DEFAULT_ZKONG_HTTP_TIMEOUT_MS);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => controller.abort(buildTimeoutError('ZKONG request', timeoutMs)), timeoutMs)
    : null;

  const response = await (fetcher || (async (requestUrl, options) => {
    if (typeof fetch === 'function') {
      return fetch(requestUrl, options);
    }

    const { default: nodeFetch } = await import('node-fetch');
    return nodeFetch(requestUrl, options);
  }))(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
      Language: language
    },
    body: JSON.stringify(body),
    signal: controller ? controller.signal : undefined
  }).catch((error) => {
    if (error?.name === 'AbortError') {
      throw buildTimeoutError('ZKONG request', timeoutMs);
    }

    throw error;
  }).finally(() => {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  });

  if (!response.ok) {
    const error = new Error(`ZKONG request failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return response.json ? await response.json() : { success: true, code: 10000 };
}

async function executeZkongGet(url, token, language, fetcher = null) {
  const timeoutMs = normalizeTimeoutMs(process.env.ZKONG_HTTP_TIMEOUT_MS, DEFAULT_ZKONG_HTTP_TIMEOUT_MS);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => controller.abort(buildTimeoutError('ZKONG request', timeoutMs)), timeoutMs)
    : null;

  const response = await (fetcher || (async (requestUrl, options) => {
    if (typeof fetch === 'function') {
      return fetch(requestUrl, options);
    }

    const { default: nodeFetch } = await import('node-fetch');
    return nodeFetch(requestUrl, options);
  }))(url, {
    method: 'GET',
    headers: {
      Authorization: token,
      Language: language
    },
    signal: controller ? controller.signal : undefined
  }).catch((error) => {
    if (error?.name === 'AbortError') {
      throw buildTimeoutError('ZKONG request', timeoutMs);
    }

    throw error;
  }).finally(() => {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  });

  if (!response.ok) {
    throw new Error(`ZKONG request failed: ${response.status}`);
  }

  return response.json ? await response.json() : { success: true, code: 10000, data: [] };
}

function appendFormValue(formData, key, value) {
  if (value === null || value === undefined || value === '') {
    return;
  }

  formData.append(key, String(value));
}

function buildZkongRequestUrl(url, query = {}) {
  const requestUrl = new URL(url);

  Object.entries(query).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') {
      return;
    }

    requestUrl.searchParams.set(key, String(value));
  });

  return requestUrl;
}

function parseZkongResponseText(text) {
  const normalized = String(text || '').trim();
  if (!normalized) {
    return { success: true, code: 10000 };
  }

  try {
    return JSON.parse(normalized);
  } catch {
    return { success: true, code: 10000, data: normalized };
  }
}

function extractMediaPath(payload) {
  if (!payload) {
    return null;
  }

  if (typeof payload === 'string') {
    return payload;
  }

  if (typeof payload.data === 'string') {
    return payload.data;
  }

  if (payload.data && typeof payload.data === 'object') {
    return payload.data.mediaPath || payload.data.path || payload.data.filePath || payload.data.url || null;
  }

  return payload.mediaPath || payload.path || payload.filePath || payload.url || null;
}

function buildMediaResponse(endpointUsed, requestSummary, responsePayload) {
  return {
    providerCode: responsePayload?.code ?? responsePayload?.status ?? null,
    providerMessage: responsePayload?.message ?? null,
    providerOriginalMessage: responsePayload?.originalMessage ?? null,
    mediaPath: extractMediaPath(responsePayload),
    endpointUsed,
    requestSummary,
    rawResponse: responsePayload
  };
}

async function executeZkongMultipart(url, token, language, query, file, extraFields = {}, fetcher = null, method = 'POST') {
  const timeoutMs = normalizeTimeoutMs(process.env.ZKONG_HTTP_TIMEOUT_MS, DEFAULT_ZKONG_HTTP_TIMEOUT_MS);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => controller.abort(buildTimeoutError('ZKONG request', timeoutMs)), timeoutMs)
    : null;

  const requestUrl = buildZkongRequestUrl(url, query);
  const formData = new FormData();

  Object.entries(extraFields || {}).forEach(([key, value]) => appendFormValue(formData, key, value));

  if (!file || !file.buffer) {
    throw new Error('multipart file is required');
  }

  const blob = typeof Blob === 'function'
    ? new Blob([file.buffer], { type: file.mimetype || 'application/octet-stream' })
    : file.buffer;
  formData.append('multipartFile', blob, file.originalname || 'upload.bin');

  const response = await (fetcher || (async (requestUrlValue, options) => {
    if (typeof fetch === 'function') {
      return fetch(requestUrlValue, options);
    }

    const { default: nodeFetch } = await import('node-fetch');
    return nodeFetch(requestUrlValue, options);
  }))(requestUrl.toString(), {
    method,
    headers: {
      Authorization: token,
      Language: language
    },
    body: formData,
    signal: controller ? controller.signal : undefined
  }).catch((error) => {
    if (error?.name === 'AbortError') {
      throw buildTimeoutError('ZKONG request', timeoutMs);
    }

    throw error;
  }).finally(() => {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  });

  if (!response.ok) {
    const responseText = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
    const error = new Error(responseText || `ZKONG request failed: ${response.status}`);
    error.code = 'ZKONG_REQUEST_FAILED';
    error.details = {
      status: response.status,
      body: responseText || null
    };
    throw error;
  }

  if (typeof response.text === 'function') {
    return parseZkongResponseText(await response.text());
  }

  return response.json ? await response.json() : { success: true, code: 10000 };
}

async function listZkongStoresBySession(baseUrl, token, language, fetcher = null) {
  const payload = await executeZkongGet(`${baseUrl}/zk/store/storeList`, token, language, fetcher);
  validateZkongSuccess(payload, 'ZKONG store list');
  return Array.isArray(payload?.data) ? payload.data : [];
}

async function resolvePayloadStoreId(label = {}, credentials = {}, providerPayload = {}, session = {}, fetcher = null) {
  const loginStoreId = providerPayload?.data?.currentUser?.storeId ?? providerPayload?.currentUser?.storeId ?? null;
  const candidateValues = [
    credentials.storeId,
    label?.zkongStoreId,
    loginStoreId,
    process.env.ZKONG_STORE_ID
  ];

  const directStoreId = candidateValues.map(toNumericStringOrNull).find(Boolean);
  if (directStoreId) {
    return {
      storeId: directStoreId,
      source: 'direct',
      availableStores: []
    };
  }

  const availableStores = await listZkongStoresBySession(session.baseUrl, session.token, session.language, fetcher);
  const firstEnabled = availableStores.find((store) => Number(store?.status ?? 0) === 1 && toNumericStringOrNull(store?.storeId));

  if (firstEnabled) {
    return {
      storeId: toNumericStringOrNull(firstEnabled.storeId),
      source: 'storeList',
      availableStores
    };
  }

  throw new Error('Unable to resolve a numeric ZKONG storeId. Configure label.zkongStoreId or credentials.storeId.');
}

function normalizeApMac(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const cleaned = String(value).trim().toUpperCase().replace(/[^A-F0-9]/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

function buildOptionalBindingPayload(label = {}, defaultStoreId = null, options = {}) {
  const priceTagCode = asStringOrNull(
    label?.priceTagBarCode || null
  );
  const itemBarCode = asStringOrNull(label?.barCode || label?.productSku || label?.productCode || null);
  const storeIdValue = label?.zkongStoreId || defaultStoreId;
  const numericStoreId = toNumericStringOrNull(storeIdValue);
  const normalizedApMac = normalizeApMac(options?.apMac || label?.apMac || null);

  if (!priceTagCode || !itemBarCode || !numericStoreId) {
    return null;
  }

  return {
    bind: {
      storeId: Number(numericStoreId),
      itemBarCode,
      priceTagCode,
      shelfNum: '',
      ...(normalizedApMac ? { apMac: normalizedApMac } : {})
    },
    refresh: {
      storeId: Number(numericStoreId),
      barCodeList: [priceTagCode]
    }
  };
}

function isZkongAuthenticationError(error) {
  if (error?.status === 401 || error?.status === 403) {
    return true;
  }

  const code = error?.details?.providerCode ?? error?.code;
  if (code === 401 || code === 403 || code === 14018) {
    return true;
  }

  const details = error?.details || {};
  const message = `${error?.message || ''} ${details.providerMessage || ''} ${details.providerOriginalMessage || ''}`.toLowerCase();
  return /401|403|token.*(expired|invalid|expire)|expired.*token|invalid.*token|unauthorized|not logged in/.test(message);
}

async function syncLabelToZkong(label = {}, credentials = {}, fetcher = null, authFn = null, options = {}) {
  try {
    return await syncLabelToZkongOnce(label, credentials, fetcher, authFn, options);
  } catch (error) {
    if (options?.reauthAttempted || !isZkongAuthenticationError(error)) {
      throw error;
    }

    clearZkongAuthenticationCache(credentials);
    return syncLabelToZkongOnce(label, credentials, fetcher, authFn, {
      ...options,
      reauthAttempted: true
    });
  }
}

async function syncLabelToZkongOnce(label = {}, credentials = {}, fetcher = null, authFn = null, options = {}) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const tenant = resolveZkongTenant(provider, credentials);
  const storeResolution = await resolvePayloadStoreId(label, credentials, provider, { baseUrl, token, language }, fetcher);
  const payload = buildZkongSyncPayload(label, tenant, { storeId: storeResolution.storeId });

  let batchImport;
  let attempt = 'primary';
  try {
    batchImport = await executeZkongRequest(`${baseUrl}/zk/item/batchImportItem`, token, language, payload, fetcher);
    validateZkongSuccess(batchImport, 'ZKONG batch import');
  } catch (error) {
    const providerCode = error?.details?.providerCode;
    const fallbackPayload = providerCode === 17051
      ? buildFallbackBatchImportPayload(payload, error?.details || {})
      : null;

    if (fallbackPayload) {
      try {
        batchImport = await executeZkongRequest(`${baseUrl}/zk/item/batchImportItem`, token, language, fallbackPayload, fetcher);
        validateZkongSuccess(batchImport, 'ZKONG batch import fallback');
        attempt = 'fallback';
      } catch (fallbackError) {
        error = fallbackError;
      }
    }

    if (attempt !== 'fallback') {
    const safeItem = Array.isArray(payload?.itemList) && payload.itemList.length > 0 ? payload.itemList[0] : null;

    error.details = {
      ...(error.details || {}),
      syncContext: {
        agencyId: payload?.agencyId ?? null,
        merchantId: payload?.merchantId ?? null,
        storeId: payload?.storeId ?? null,
        unitName: payload?.unitName ?? null,
        item: safeItem
          ? {
              productCode: safeItem.productCode ?? null,
              productSku: safeItem.productSku ?? null,
              barCode: safeItem.barCode ?? null,
              itemTitle: safeItem.itemTitle ?? null,
              originalPrice: safeItem.originalPrice ?? null,
              price: safeItem.price ?? null,
              promotionText: safeItem.promotionText ?? null,
              attrCategory: safeItem.attrCategory ?? null,
              attrName: safeItem.attrName ?? null,
              custFeature1: safeItem.custFeature1 ?? null,
              custFeature2: safeItem.custFeature2 ?? null,
              custFeature3: safeItem.custFeature3 ?? null,
              custFeature4: safeItem.custFeature4 ?? null,
              custFeature5: safeItem.custFeature5 ?? null,
              custFeature6: safeItem.custFeature6 ?? null,
              custFeature7: safeItem.custFeature7 ?? null,
              custFeature8: safeItem.custFeature8 ?? null,
              custFeature9: safeItem.custFeature9 ?? null,
              custFeature10: safeItem.custFeature10 ?? null,
              custFeature11: safeItem.custFeature11 ?? null,
              custFeature12: safeItem.custFeature12 ?? null
            }
          : null
      }
    };

    throw error;
    }
  }

  const result = {
    tenant,
    storeResolution,
    payload: attempt === 'fallback' ? buildFallbackBatchImportPayload(payload, {}) : payload,
    batchImport,
    bind: null,
    refresh: null,
    warnings: []
  };

  if (attempt === 'fallback') {
    result.warnings.push('ZKONG accepted fallback payload (default attrs + normalized prices).');
  }

  const optionalBinding = buildOptionalBindingPayload(label, payload.storeId, options);
  if (!optionalBinding) {
    result.warnings.push('Missing physical tag data for bind/refresh (priceTagBarCode/eslBarcode/storeId numeric).');
    return result;
  }

  try {
    const bindResponse = await executeZkongRequest(
      `${baseUrl}/zk/bind/bindItemPriceTag/1`,
      token,
      language,
      optionalBinding.bind,
      fetcher
    );

    validateZkongSuccess(bindResponse, 'ZKONG bind item and price tag');
    result.bind = bindResponse;
  } catch (error) {
    if (isAlreadyBoundError(error)) {
      result.bind = {
        success: true,
        message: 'Bind already exists'
      };
    } else {
      result.warnings.push(`Bind step failed: ${error.message}`);
    }
  }

  try {
    const refreshResponse = await executeZkongRequest(
      `${baseUrl}/zk/bind/updateForceByBarCodes`,
      token,
      language,
      optionalBinding.refresh,
      fetcher
    );

    validateZkongSuccess(refreshResponse, 'ZKONG force refresh');
    result.refresh = refreshResponse;
  } catch (error) {
    result.warnings.push(`Refresh step failed: ${error.message}`);
  }

  return result;
}

function buildZkongSyncPayload(label = {}, tenant = {}, options = {}) {
  const empresaNombre = label?.empresaNombre || label?.custFeature1 || 'Fast-Price.com';
  const tiendaNombre = label?.tiendaNombre || label?.custFeature2 || 'general';
  const explicitStoreId = options.storeId || null;
  const numericStoreId = toNumericStringOrNull(explicitStoreId) || toNumericStringOrNull(label?.zkongStoreId);
  const numericMerchantId = toNumericStringOrNull(tenant.merchantId || process.env.ZKONG_MERCHANT_ID) || '1';
  const numericAgencyId = toNumericStringOrNull(tenant.agencyId || process.env.ZKONG_AGENCY_ID);
  const priceValue = label?.price ?? label?.originalPrice ?? '0';
  const descriptionValue = label?.promotionText ?? label?.itemTitle ?? 'Etiqueta ESL';
  const itemBarcode = asStringOrNull(label?.barCode || label?.productSku || label?.productCode || '') || '';
  const productCode = asStringOrNull(label?.productCode || label?.barCode || label?.productSku || '') || '';
  const productSku = asStringOrNull(label?.productSku || label?.barCode || label?.productCode || productCode || '') || '';
  const itemTitle = asStringOrNull(label?.itemTitle || label?.productCode || 'Etiqueta ESL') || 'Etiqueta ESL';
  const attrCategory = asStringOrNull(label?.attrCategory || 'default') || 'default';
  const attrName = asStringOrNull(label?.attrName || 'default') || 'default';
  const custFeature1 = asStringOrNull(label?.custFeature1 || empresaNombre) || empresaNombre;
  const custFeature2 = asStringOrNull(label?.custFeature2 || tiendaNombre) || tiendaNombre;
  const custFeature3 = asStringOrNull(label?.custFeature3);
  const custFeature4 = asStringOrNull(label?.custFeature4);
  const custFeature5 = asStringOrNull(label?.custFeature5);
  const custFeature6 = asStringOrNull(label?.custFeature6);
  const custFeature7 = asStringOrNull(label?.custFeature7);
  const custFeature8 = asStringOrNull(label?.custFeature8);
  const custFeature9 = asStringOrNull(label?.custFeature9);
  const custFeature10 = asStringOrNull(label?.custFeature10);
  const custFeature11 = asStringOrNull(label?.custFeature11);
  const custFeature12 = asStringOrNull(label?.custFeature12);

  if (!numericStoreId) {
    throw new Error('ZKONG storeId must be numeric. Configure label.zkongStoreId or credentials.storeId.');
  }

  if (!numericMerchantId) {
    throw new Error('ZKONG merchantId must be numeric. Verify the login account or configure merchantId.');
  }

  if (!itemBarcode) {
    throw new Error('ZKONG barCode is required. Set barCode, productSku or productCode before sync.');
  }

  if (!productCode) {
    throw new Error('ZKONG productCode is required. Set productCode or barCode before sync.');
  }

  const payload = {
    merchantId: Number(numericMerchantId),
    storeId: Number(numericStoreId),
    unitName: Number(label?.unitName ?? 1),
    itemList: [
      {
        attrCategory,
        attrName,
        barCode: itemBarcode,
        itemTitle,
        originalPrice: String(priceValue),
        price: String(priceValue),
        productCode,
        productSku,
        promotionText: descriptionValue,
        custFeature1,
        custFeature2,
        ...(custFeature3 ? { custFeature3 } : {}),
        ...(custFeature4 ? { custFeature4 } : {}),
        ...(custFeature5 ? { custFeature5 } : {}),
        ...(custFeature6 ? { custFeature6 } : {}),
        ...(custFeature7 ? { custFeature7 } : {}),
        ...(custFeature8 ? { custFeature8 } : {}),
        ...(custFeature9 ? { custFeature9 } : {}),
        ...(custFeature10 ? { custFeature10 } : {}),
        ...(custFeature11 ? { custFeature11 } : {}),
        ...(custFeature12 ? { custFeature12 } : {})
      }
    ]
  };

  if (numericAgencyId) {
    payload.agencyId = Number(numericAgencyId);
  }

  return payload;
}

async function authenticateZkongProvider(credentials = {}) {
  const account = credentials.account || process.env.ZKONG_ACCOUNT || '';
  const password = credentials.password || process.env.ZKONG_PASSWORD || '';

  if (!account || !password) {
    throw new Error('ZKONG credentials are not configured');
  }

  const cacheKey = getZkongAuthCacheKey(credentials);
  const cached = zkongAuthCache.get(cacheKey);
  if (cached?.provider && cached.expiresAt > Date.now()) {
    return cached.provider;
  }
  if (cached?.promise) {
    return cached.promise;
  }

  const provider = new ZkongProvider({
    baseUrl: credentials.baseUrl || process.env.ZKONG_BASE_URL,
    language: credentials.language || process.env.ZKONG_LANGUAGE,
    account,
    password
  });

  const authentication = provider.authenticate()
    .then((result) => {
      zkongAuthCache.set(cacheKey, {
        provider: result,
        expiresAt: Date.now() + normalizeTimeoutMs(process.env.ZKONG_AUTH_CACHE_TTL_MS, DEFAULT_ZKONG_AUTH_CACHE_TTL_MS)
      });
      return result;
    })
    .finally(() => {
      const current = zkongAuthCache.get(cacheKey);
      if (current?.promise === authentication) {
        zkongAuthCache.delete(cacheKey);
      }
    });

  zkongAuthCache.set(cacheKey, { promise: authentication });
  return authentication;
}

async function buildZkongSyncDiagnostics(label = {}, credentials = {}, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const tenant = resolveZkongTenant(provider, credentials);
  const token = provider?.data?.token || provider?.token || null;
  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  let storeResolution = null;
  let syncPayload = null;

  if (token) {
    storeResolution = await resolvePayloadStoreId(label, credentials, provider, { baseUrl, token, language });
    syncPayload = buildZkongSyncPayload(label, tenant, { storeId: storeResolution.storeId });
  }

  return {
    login: {
      agencyId: tenant.loginAgencyId,
      merchantId: tenant.loginMerchantId
    },
    configured: {
      agencyId: tenant.configuredAgencyId,
      merchantId: tenant.configuredMerchantId
    },
    effective: {
      agencyId: tenant.agencyId,
      merchantId: tenant.merchantId,
      agencyIdSource: tenant.agencyIdSource,
      merchantIdSource: tenant.merchantIdSource
    },
    mismatch: {
      agencyId: Boolean(tenant.loginAgencyId && tenant.configuredAgencyId && tenant.loginAgencyId !== tenant.configuredAgencyId),
      merchantId: Boolean(tenant.loginMerchantId && tenant.configuredMerchantId && tenant.loginMerchantId !== tenant.configuredMerchantId)
    },
    storeResolution,
    syncPayload,
    rawLogin: provider
  };
}

async function listZkongStores(credentials = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  return listZkongStoresBySession(baseUrl, token, language, fetcher);
}

async function listZkongAccessPoints(credentials = {}, query = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(query?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required to query ZKONG access points');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/erp/ap/list`);
  requestUrl.searchParams.set('storeId', String(storeId));

  if (query?.page !== undefined && query?.page !== null) {
    requestUrl.searchParams.set('page', String(query.page));
  }

  if (query?.size !== undefined && query?.size !== null) {
    requestUrl.searchParams.set('size', String(query.size));
  }

  if (query?.mac) {
    requestUrl.searchParams.set('mac', String(query.mac));
  }

  if (query?.useExternalStoreId !== undefined && query?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(query.useExternalStoreId));
  }

  if (query?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(query.externalStoreId));
  }

  const payload = await executeZkongRequest(requestUrl.toString(), token, language, {}, fetcher, 'POST');
  validateZkongSuccess(payload, 'ZKONG access points list');

  return Array.isArray(payload?.data?.list) ? payload.data.list : [];
}

async function listZkongItems(credentials = {}, query = {}, fetcher = null, authFn = null) {
  let provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  let token = provider?.data?.token || provider?.token || null;
  let reauthAttempted = false;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(query?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required to query ZKONG items');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const size = Math.max(1, Math.min(500, Number(query?.size) || 200));
  const maxPages = Math.max(1, Math.min(1000, Number(query?.maxPages) || 100));
  let currentPage = Math.max(1, Number(query?.page) || 1);
  let completed = false;
  const items = [];
  const requestedExternalStoreId = asStringOrNull(query?.externalStoreId || null);

  const itemMatchesRequestedStore = (item = {}) => {
    const itemStoreId = toNumericStringOrNull(item?.storeId ?? item?.sourceStoreId ?? item?.store_id ?? null);
    const itemExternalStoreId = asStringOrNull(item?.externalStoreId ?? item?.extStoreId ?? item?.external_store_id ?? null);

    if (itemStoreId) {
      return itemStoreId === String(storeId);
    }

    if (requestedExternalStoreId && itemExternalStoreId) {
      return itemExternalStoreId === requestedExternalStoreId;
    }

    // If provider does not return store metadata, keep the item to avoid data loss.
    return true;
  };

  while (!completed) {
    const requestUrl = new URL(`${baseUrl}/zk/erp/item/list`);
    requestUrl.searchParams.set('storeId', String(storeId));
    requestUrl.searchParams.set('page', String(currentPage));
    requestUrl.searchParams.set('size', String(size));

    if (query?.useExternalStoreId !== undefined && query?.useExternalStoreId !== null) {
      requestUrl.searchParams.set('useExternalStoreId', String(query.useExternalStoreId));
    }

    if (query?.externalStoreId) {
      requestUrl.searchParams.set('externalStoreId', String(query.externalStoreId));
    }

    if (query?.search) {
      requestUrl.searchParams.set('search', String(query.search));
    }

    const requestBody = {
      storeId: Number(storeId),
      page: currentPage,
      size,
      ...(query?.useExternalStoreId !== undefined && query?.useExternalStoreId !== null
        ? { useExternalStoreId: Number(query.useExternalStoreId) }
        : {}),
      ...(query?.externalStoreId ? { externalStoreId: String(query.externalStoreId) } : {}),
      ...(query?.search ? { search: String(query.search) } : {})
    };

    let payload;
    try {
      payload = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
      validateZkongSuccess(payload, 'ZKONG items list');
    } catch (error) {
      if (reauthAttempted || !isZkongAuthenticationError(error)) {
        throw error;
      }

      clearZkongAuthenticationCache(credentials);
      provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
      token = provider?.data?.token || provider?.token || null;
      if (!token) {
        throw new Error('ZKONG token is not available after reauthentication');
      }

      reauthAttempted = true;
      payload = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
      validateZkongSuccess(payload, 'ZKONG items list');
    }

    const data = payload?.data;
    const list = Array.isArray(data?.list)
      ? data.list
      : Array.isArray(data)
        ? data
        : [];

    const filteredList = list.filter((item) => itemMatchesRequestedStore(item));
    items.push(...filteredList);

    const totalPages = Number(data?.totalPage ?? data?.pageCount ?? data?.pages ?? 0);
    const resolvedPage = Number(data?.page ?? currentPage);

    if (Number.isFinite(totalPages) && totalPages > 0) {
      completed = resolvedPage >= totalPages || currentPage >= maxPages;
    } else {
      completed = filteredList.length < size || currentPage >= maxPages;
    }

    currentPage += 1;
  }

  return items;
}

async function listZkongBindings(credentials = {}, query = {}, fetcher = null, authFn = null) {
  let provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  let token = provider?.data?.token || provider?.token || null;
  let reauthAttempted = false;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(query?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required to query ZKONG bindings');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const size = Math.max(1, Math.min(500, Number(query?.size) || 200));
  const maxPages = Math.max(1, Math.min(1000, Number(query?.maxPages) || 100));
  let currentPage = Math.max(1, Number(query?.page) || 1);
  let completed = false;
  const bindings = [];

  while (!completed) {
    const requestUrl = new URL(`${baseUrl}/zk/bind/findBinds/${currentPage}/${size}`);

    if (query?.useExternalStoreId !== undefined && query?.useExternalStoreId !== null) {
      requestUrl.searchParams.set('useExternalStoreId', String(query.useExternalStoreId));
    }

    if (query?.externalStoreId) {
      requestUrl.searchParams.set('externalStoreId', String(query.externalStoreId));
    }

    const requestBody = {
      storeId: Number(storeId),
      ...(asStringOrNull(query?.model) ? { model: asStringOrNull(query.model) } : {}),
      ...(asStringOrNull(query?.state) ? { state: asStringOrNull(query.state) } : {}),
      ...(asStringOrNull(query?.deviceType) ? { deviceType: asStringOrNull(query.deviceType) } : {}),
      ...(asStringOrNull(query?.batteryLevel) ? { batteryLevel: asStringOrNull(query.batteryLevel) } : {}),
      ...(asStringOrNull(query?.turnOver) ? { turnOver: asStringOrNull(query.turnOver) } : {}),
      ...(asStringOrNull(query?.priceTagCode) ? { priceTagCode: asStringOrNull(query.priceTagCode) } : {}),
      ...(asStringOrNull(query?.itemBarCode) ? { itemBarCode: asStringOrNull(query.itemBarCode) } : {}),
      ...(asStringOrNull(query?.itemTitle) ? { itemTitle: asStringOrNull(query.itemTitle) } : {}),
      ...(asStringOrNull(query?.shelfNo) ? { shelfNo: asStringOrNull(query.shelfNo) } : {})
    };

    let payload;
    try {
      payload = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
      validateZkongSuccess(payload, 'ZKONG bindings list');
    } catch (error) {
      if (reauthAttempted || !isZkongAuthenticationError(error)) {
        throw error;
      }

      clearZkongAuthenticationCache(credentials);
      provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
      token = provider?.data?.token || provider?.token || null;
      if (!token) {
        throw new Error('ZKONG token is not available after reauthentication');
      }

      reauthAttempted = true;
      payload = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
      validateZkongSuccess(payload, 'ZKONG bindings list');
    }

    const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
    const list = Array.isArray(data?.list)
      ? data.list
      : Array.isArray(data)
        ? data
        : [];
    bindings.push(...list);

    const totalPages = Number(data?.totalPage ?? data?.pageCount ?? data?.pages ?? 0);
    const resolvedPage = Number(data?.page ?? data?.pageNum ?? currentPage);

    if (Number.isFinite(totalPages) && totalPages > 0) {
      completed = resolvedPage >= totalPages || currentPage >= maxPages;
    } else {
      completed = list.length < size || currentPage >= maxPages;
    }

    currentPage += 1;
  }

  return bindings;
}

async function listZkongTemplateCategories(credentials = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const payload = await executeZkongGet(`${baseUrl}/zk/attrCategory/findList`, token, language, fetcher);
  validateZkongSuccess(payload, 'ZKONG template categories list');

  return Array.isArray(payload?.data) ? payload.data : [];
}

async function listZkongTemplateAttributes(credentials = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const payload = await executeZkongGet(`${baseUrl}/zk/templateAttr/findList`, token, language, fetcher);
  validateZkongSuccess(payload, 'ZKONG template attributes list');

  return Array.isArray(payload?.data) ? payload.data : [];
}

async function listZkongTemplates(credentials = {}, query = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(query?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required to query ZKONG templates');
  }

  const page = Math.max(0, toIntegerOrNull(query?.page) ?? 0);
  const size = Math.max(1, Math.min(200, toIntegerOrNull(query?.size) ?? 20));
  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/template/list/${page}/${size}`);

  if (query?.useExternalStoreId !== undefined && query?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(query.useExternalStoreId));
  }

  if (query?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(query.externalStoreId));
  }

  const body = {
    storeId: Number(storeId)
  };

  if (query?.hardwareType !== undefined && query?.hardwareType !== null && query?.hardwareType !== '') {
    body.hardwareType = String(query.hardwareType);
  }

  if (query?.sceneNumber !== undefined && query?.sceneNumber !== null && query?.sceneNumber !== '') {
    const sceneNumber = toIntegerOrNull(query.sceneNumber);
    if (sceneNumber !== null) {
      body.sceneNumber = sceneNumber;
    }
  }

  if (query?.templateSize !== undefined && query?.templateSize !== null && String(query.templateSize).trim() !== '') {
    body.size = String(query.templateSize).trim();
  }

  const payload = await executeZkongRequest(requestUrl.toString(), token, language, body, fetcher, 'POST');
  validateZkongSuccess(payload, 'ZKONG templates list');

  const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
  const content = Array.isArray(data?.content) ? data.content : [];

  return {
    page,
    size,
    totalElements: toIntegerOrNull(data?.totalElements) ?? content.length,
    totalPages: toIntegerOrNull(data?.totalPages) ?? 1,
    numberOfElements: toIntegerOrNull(data?.numberOfElements) ?? content.length,
    content
  };
}

async function bindZkongMultiTemplate(credentials = {}, payload = {}, options = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(payload?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required for ZKONG multi template bind');
  }

  const priceTagCode = asStringOrNull(payload?.priceTagCode);
  if (!priceTagCode) {
    throw new Error('priceTagCode is required for ZKONG multi template bind');
  }

  const templateId = toIntegerOrNull(payload?.templateId);
  if (!templateId) {
    throw new Error('templateId is required for ZKONG multi template bind');
  }

  const itemOrders = Array.isArray(payload?.itemOrders)
    ? payload.itemOrders
      .map((item, index) => {
        const itemCode = asStringOrNull(item?.itemCode);
        const order = toIntegerOrNull(item?.order) ?? index + 1;
        if (!itemCode) {
          return null;
        }

        return {
          itemCode,
          order
        };
      })
      .filter(Boolean)
    : [];

  if (itemOrders.length === 0) {
    throw new Error('itemOrders must include at least one product code for ZKONG multi template bind');
  }

  if (itemOrders.length > 10) {
    throw new Error('ZKONG bindMulti accepts up to 10 products');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/bind/bindMulti`);

  if (options?.useExternalStoreId !== undefined && options?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(options.useExternalStoreId));
  }

  if (options?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(options.externalStoreId));
  }

  const requestBody = {
    storeId: Number(storeId),
    priceTagCode,
    templateId,
    itemOrders,
    shelfNum: asStringOrNull(payload?.shelfNum) || ''
  };

  const response = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG bind multi template');
  return response;
}

async function bindZkongItemPriceTag(credentials = {}, payload = {}, options = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(payload?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required for ZKONG single bind');
  }

  const priceTagCode = asStringOrNull(payload?.priceTagCode);
  if (!priceTagCode) {
    throw new Error('priceTagCode is required for ZKONG single bind');
  }

  const itemBarCode = asStringOrNull(payload?.itemBarCode || payload?.barCode || payload?.productCode || null);
  if (!itemBarCode) {
    throw new Error('itemBarCode is required for ZKONG single bind');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/bind/bindItemPriceTag/1`);

  if (options?.useExternalStoreId !== undefined && options?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(options.useExternalStoreId));
  }

  if (options?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(options.externalStoreId));
  }

  const apMac = normalizeApMac(payload?.apMac || null);

  const requestBody = {
    storeId: Number(storeId),
    itemBarCode,
    priceTagCode,
    shelfNum: asStringOrNull(payload?.shelfNum) || '',
    ...(apMac ? { apMac } : {})
  };

  let response;
  try {
    response = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
    validateZkongSuccess(response, 'ZKONG bind single template');
  } catch (error) {
    if (isProductNotExistError(error)) {
      const tenant = resolveZkongTenant(provider, credentials);
      if (tenant.merchantId && tenant.agencyId) {
        try {
          const createItemPayload = {
            agencyId: Number(tenant.agencyId),
            merchantId: Number(tenant.merchantId),
            storeId: Number(storeId),
            itemList: [
              {
                barCode: itemBarCode,
                productCode: itemBarCode,
                productSku: itemBarCode,
                itemTitle: payload?.itemTitle || itemBarCode,
                price: normalizePriceForZkong(payload?.price, '1'),
                originalPrice: normalizePriceForZkong(payload?.originalPrice || payload?.price, '1'),
                attrCategory: payload?.attrCategory || 'default',
                attrName: payload?.attrName || 'default'
              }
            ]
          };
          const importRes = await executeZkongRequest(`${baseUrl}/zk/item/batchImportItem`, token, language, createItemPayload, fetcher);
          validateZkongSuccess(importRes, 'ZKONG auto-create item for bind');

          response = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
          validateZkongSuccess(response, 'ZKONG bind single template after auto-create');
          return response;
        } catch {
          throw error;
        }
      }
    }
    throw error;
  }

  return response;
}

async function refreshZkongPriceTags(credentials = {}, payload = {}, options = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(payload?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required for ZKONG refresh');
  }

  const barCodeList = Array.isArray(payload?.barCodeList)
    ? payload.barCodeList.filter(Boolean)
    : payload?.priceTagCode ? [payload.priceTagCode] : [];

  if (barCodeList.length === 0) {
    throw new Error('barCodeList or priceTagCode is required for ZKONG refresh');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/bind/updateForceByBarCodes`);

  if (options?.useExternalStoreId !== undefined && options?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(options.useExternalStoreId));
  }

  if (options?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(options.externalStoreId));
  }

  const requestBody = {
    storeId: Number(storeId),
    barCodeList
  };

  const response = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG force refresh');
  return response;
}

async function bindZkongLabel(credentials = {}, label = {}, payload = {}, options = {}, fetcher = null, authFn = null) {
  const storeId = toNumericStringOrNull(payload?.storeId || label?.zkongStoreId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required for ZKONG label bind');
  }

  const itemBarCode = asStringOrNull(
    payload?.itemBarCode
    || payload?.barCode
    || label?.barCode
    || label?.productSku
    || label?.productCode
    || payload?.productCode
    || null
  );

  if (!itemBarCode) {
    throw new Error('itemBarCode is required for ZKONG label bind');
  }

  const priceTagCode = asStringOrNull(payload?.priceTagCode || label?.priceTagBarCode || null);
  if (!priceTagCode) {
    throw new Error('priceTagCode is required for ZKONG label bind');
  }

  const shelfNum = asStringOrNull(payload?.shelfNum) || '';
  const apMac = normalizeApMac(payload?.apMac || label?.accessPointMac || null);

  const bindPayload = {
    storeId,
    itemBarCode,
    priceTagCode,
    shelfNum,
    ...(apMac ? { apMac } : {})
  };

  let response;
  try {
    response = await bindZkongItemPriceTag(credentials, bindPayload, options, fetcher, authFn);
  } catch (error) {
    if (!isAlreadyBoundError(error)) {
      throw error;
    }

    response = {
      success: true,
      code: error?.details?.providerCode ?? 13026,
      message: error?.details?.providerMessage || 'The bond between the product and the ESL already exists.',
      originalMessage: error?.details?.providerOriginalMessage ?? null,
      alreadyBound: true
    };
  }

  return {
    storeId,
    itemBarCode,
    priceTagCode,
    shelfNum,
    apMac,
    response
  };
}

async function uploadZkongPictureProduct(credentials = {}, payload = {}, file, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const query = {
    merchantId: asStringOrNull(payload?.merchantId),
    barCode: asStringOrNull(payload?.barCode || payload?.barcode),
    modelColor: asStringOrNull(payload?.modelColor),
    modelSize: asStringOrNull(payload?.modelSize),
    picSize: asStringOrNull(payload?.picSize),
    itemTitle: asStringOrNull(payload?.itemTitle),
    parseAlgorithm: asStringOrNull(payload?.parseAlgorithm),
    storeId: asStringOrNull(payload?.storeId)
  };

  const response = await executeZkongMultipart(`${baseUrl}/zk/item/uploadPicItem`, token, language, query, file, {}, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG picture product upload');

  return buildMediaResponse('POST /zk/item/uploadPicItem', {
    merchantId: query.merchantId,
    barCode: query.barCode,
    storeId: query.storeId,
    modelColor: query.modelColor,
    modelSize: query.modelSize,
    picSize: query.picSize
  }, response);
}

async function uploadZkongOrdinaryProductImage(credentials = {}, payload = {}, file, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const query = {
    merchantId: asStringOrNull(payload?.merchantId),
    barcode: asStringOrNull(payload?.barcode || payload?.barCode),
    picNum: asStringOrNull(payload?.picNum),
    storeId: asStringOrNull(payload?.storeId)
  };

  const response = await executeZkongMultipart(`${baseUrl}/zk/itemPic/uploadItemPic`, token, language, query, file, {}, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG ordinary product image upload');

  return buildMediaResponse('POST /zk/itemPic/uploadItemPic', {
    merchantId: query.merchantId,
    barcode: query.barcode,
    picNum: query.picNum,
    storeId: query.storeId
  }, response);
}

async function uploadZkongMerchantMedia(credentials = {}, payload = {}, file, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const query = {
    merchantId: asStringOrNull(payload?.merchantId)
  };

  const response = await executeZkongMultipart(`${baseUrl}/lcd/content/upload`, token, language, query, file, {}, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG merchant media upload');

  return buildMediaResponse('POST /lcd/content/upload', {
    merchantId: query.merchantId
  }, response);
}

async function uploadZkongMerchantVideo(credentials = {}, payload = {}, file, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const query = {
    merchantId: asStringOrNull(payload?.merchantId)
  };

  const response = await executeZkongMultipart(`${baseUrl}/lcd/content/uploadVideo`, token, language, query, file, {}, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG merchant video upload');

  return buildMediaResponse('POST /lcd/content/uploadVideo', {
    merchantId: query.merchantId
  }, response);
}

async function deleteZkongProductImages(credentials = {}, payload = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const rawIndices = Array.isArray(payload?.picIndex) ? payload.picIndex : Array.isArray(payload?.picIndexes) ? payload.picIndexes : [];
  const picIndex = Array.from(new Set(rawIndices.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value >= 1 && value <= 10)));

  const barcode = asStringOrNull(payload?.barcode || payload?.barCode);
  if (!barcode) {
    throw new Error('barcode is required for ZKONG product image deletion');
  }

  if (picIndex.length === 0) {
    throw new Error('picIndex is required for ZKONG product image deletion');
  }

  const query = {
    merchantId: asStringOrNull(payload?.merchantId)
  };

  const response = await executeZkongRequest(
    buildZkongRequestUrl(`${baseUrl}/zk/item/delItemPic`, query).toString(),
    token,
    language,
    {
      barcode,
      picIndex,
      ...(payload?.storeId ? { storeId: asStringOrNull(payload.storeId) } : {})
    },
    fetcher,
    'POST'
  );

  validateZkongSuccess(response, 'ZKONG product image delete');

  return buildMediaResponse('POST /zk/item/delItemPic', {
    merchantId: query.merchantId,
    barcode,
    picIndex,
    storeId: asStringOrNull(payload?.storeId)
  }, response);
}

async function unbindZkongPriceTags(credentials = {}, payload = {}, options = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const storeId = toNumericStringOrNull(payload?.storeId || credentials?.storeId || null);
  if (!storeId) {
    throw new Error('storeId is required for ZKONG unbind');
  }

  const priceTagCodes = [
    ...(Array.isArray(payload?.priceTagCodes) ? payload.priceTagCodes : []),
    payload?.priceTagCode
  ]
    .map((code) => asStringOrNull(code))
    .filter(Boolean);

  const uniqueCodes = Array.from(new Set(priceTagCodes));
  if (uniqueCodes.length === 0) {
    throw new Error('At least one priceTagCode is required for ZKONG unbind');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const requestUrl = new URL(`${baseUrl}/zk/bind/batchUnbind`);

  if (options?.useExternalStoreId !== undefined && options?.useExternalStoreId !== null) {
    requestUrl.searchParams.set('useExternalStoreId', String(options.useExternalStoreId));
  }

  if (options?.externalStoreId) {
    requestUrl.searchParams.set('externalStoreId', String(options.externalStoreId));
  }

  const requestBody = {
    storeId: Number(storeId),
    tagItemBinds: uniqueCodes.map((eslBarcode) => ({ eslBarcode }))
  };

  const response = await executeZkongRequest(requestUrl.toString(), token, language, requestBody, fetcher, 'POST');
  validateZkongSuccess(response, 'ZKONG batch unbind');

  return {
    storeId,
    priceTagCodes: uniqueCodes,
    response
  };
}

async function batchDeleteZkongItems(credentials = {}, payload = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const list = Array.from(new Set([
    ...(Array.isArray(payload?.list) ? payload.list : []),
    ...(Array.isArray(payload?.barCodes) ? payload.barCodes : [])
  ].map((value) => asStringOrNull(value)).filter(Boolean)));

  if (list.length === 0) {
    throw new Error('At least one barcode is required for ZKONG batch delete');
  }

  const query = {};
  const useExternalStoreId = payload?.useExternalStoreId;
  const externalStoreId = asStringOrNull(payload?.externalStoreId);
  const storeId = asStringOrNull(payload?.storeId || credentials?.storeId || null);

  if (useExternalStoreId !== undefined && useExternalStoreId !== null) {
    query.useExternalStoreId = String(useExternalStoreId);
  }

  if (externalStoreId) {
    query.externalStoreId = externalStoreId;
  }

  const response = await executeZkongRequest(
    buildZkongRequestUrl(`${baseUrl}/zk/item/batchDeleteItem`, query).toString(),
    token,
    language,
    {
      ...(storeId ? { storeId } : {}),
      list
    },
    fetcher,
    'DELETE'
  );

  validateZkongSuccess(response, 'ZKONG batch delete');

  return {
    storeId,
    list,
    externalStoreId,
    useExternalStoreId: query.useExternalStoreId || null,
    response
  };
}

function pickStoreUpdateValue(inputValue, currentValue) {
  const value = asStringOrNull(inputValue);
  return value === null ? asStringOrNull(currentValue) : value;
}

function normalizeStorePayload(payload = {}, options = {}) {
  const {
    requireStoreName = true,
    fallbackStoreName = null,
    includeDataCombination = false,
    defaultDataCombination = 0
  } = options;

  const storeName = asStringOrNull(payload.storeName) || asStringOrNull(fallbackStoreName);
  if (requireStoreName && !storeName) {
    throw new Error('storeName is required');
  }

  const normalized = {
    storeName: storeName || ''
  };

  if (includeDataCombination) {
    const parsed = Number(payload.dataCombination);
    normalized.dataCombination = Number.isFinite(parsed) && (parsed === 0 || parsed === 1)
      ? parsed
      : defaultDataCombination;
  }

  const optionalTextFields = ['externalStoreId', 'contacts', 'phone', 'mailbox', 'address', 'comment'];
  for (const field of optionalTextFields) {
    const value = asStringOrNull(payload[field]);
    if (value !== null) {
      normalized[field] = value;
    }
  }

  if (payload.status !== undefined) {
    const status = Number(payload.status);
    if (Number.isFinite(status)) {
      normalized.status = Math.floor(status);
    }
  }

  return normalized;
}

async function createZkongStore(credentials = {}, storePayload = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const payload = normalizeStorePayload(storePayload, { includeDataCombination: true, defaultDataCombination: 0 });

  const response = await executeZkongRequest(
    `${baseUrl}/zk/store/add`,
    token,
    language,
    payload,
    fetcher,
    'POST'
  );

  validateZkongSuccess(response, 'ZKONG create store');
  return response?.data || null;
}

async function updateZkongStore(credentials = {}, storeId, storePayload = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const numericStoreId = Number(storeId);
  if (!Number.isFinite(numericStoreId)) {
    throw new Error('Invalid ZKONG store id');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const payload = normalizeStorePayload(storePayload, { includeDataCombination: false });

  const response = await executeZkongRequest(
    `${baseUrl}/zk/store/update/${Math.floor(numericStoreId)}`,
    token,
    language,
    payload,
    fetcher,
    'PUT'
  );

  validateZkongSuccess(response, 'ZKONG update store');
  return response?.data || null;
}

async function deactivateZkongStore(credentials = {}, storeId, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const numericStoreId = Number(storeId);
  if (!Number.isFinite(numericStoreId)) {
    throw new Error('Invalid ZKONG store id');
  }

  const baseUrl = getZkongBaseUrl(credentials);
  const language = getZkongLanguage(credentials);
  const stores = await listZkongStoresBySession(baseUrl, token, language, fetcher);
  const existingStore = stores.find((store) => Number(store?.id) === Math.floor(numericStoreId));

  if (!existingStore) {
    throw new Error('ZKONG store not found');
  }

  const payload = normalizeStorePayload(
    {
      storeName: pickStoreUpdateValue(null, existingStore.storeName),
      externalStoreId: pickStoreUpdateValue(null, existingStore.externalStoreId),
      contacts: pickStoreUpdateValue(null, existingStore.contacts),
      phone: pickStoreUpdateValue(null, existingStore.phone),
      mailbox: pickStoreUpdateValue(null, existingStore.mailbox),
      address: pickStoreUpdateValue(null, existingStore.address),
      comment: pickStoreUpdateValue(null, existingStore.comment),
      status: 0
    },
    {
      includeDataCombination: false,
      fallbackStoreName: existingStore.storeName
    }
  );

  const response = await executeZkongRequest(
    `${baseUrl}/zk/store/update/${Math.floor(numericStoreId)}`,
    token,
    language,
    payload,
    fetcher,
    'PUT'
  );

  validateZkongSuccess(response, 'ZKONG deactivate store');
  return response?.data || null;
}

module.exports = {
  buildZkongSyncPayload,
  resolveZkongTenant,
  buildZkongSyncDiagnostics,
  listZkongStores,
  listZkongAccessPoints,
  listZkongItems,
  listZkongBindings,
  listZkongTemplateCategories,
  listZkongTemplateAttributes,
  listZkongTemplates,
  bindZkongMultiTemplate,
  bindZkongItemPriceTag,
  bindZkongLabel,
  refreshZkongPriceTags,
  unbindZkongPriceTags,
  isAlreadyBoundError,
  isProductNotExistError,
  createZkongStore,
  updateZkongStore,
  deactivateZkongStore,
  uploadZkongPictureProduct,
  uploadZkongOrdinaryProductImage,
  deleteZkongProductImages,
  uploadZkongMerchantMedia,
  uploadZkongMerchantVideo,
  authenticateZkongProvider,
  clearZkongAuthenticationCache,
  syncLabelToZkong,
  batchDeleteZkongItems
};
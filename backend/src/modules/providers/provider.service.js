const { ZkongProvider } = require('./zkong.provider');

async function syncLabelToZkong(label = {}, credentials = {}, fetcher = null, authFn = null) {
  const provider = authFn ? await authFn(credentials) : await authenticateZkongProvider(credentials);
  const token = provider?.data?.token || provider?.token || null;

  if (!token) {
    throw new Error('ZKONG token is not available');
  }

  const payload = buildZkongSyncPayload(label);
  const requestUrl = `${(credentials.baseUrl || process.env.ZKONG_BASE_URL || 'https://esl-eu.zkong.com').replace(/\/+$/, '')}/zk/item/batchImportItem`;

  const response = await (fetcher || (async (url, options) => {
    const { default: fetch } = await import('node-fetch');
    return fetch(url, options);
  }))(requestUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
      Language: credentials.language || process.env.ZKONG_LANGUAGE || 'en'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`ZKONG sync failed: ${response.status}`);
  }

  return response.json ? await response.json() : { success: true };
}

function buildZkongSyncPayload(label = {}) {
  const empresaNombre = label?.metadata?.empresaNombre || label?.empresaNombre || 'Fast-Price.com';
  const tiendaNombre = label?.storeId || label?.metadata?.storeName || 'general';
  const priceValue = label?.metadata?.precio ?? label?.precio ?? label?.price ?? '0';
  const descriptionValue = label?.descripcion ?? label?.metadata?.descripcion ?? label?.metadata?.description ?? label?.nombre ?? 'Etiqueta ESL';

  return {
    agencyId: process.env.ZKONG_AGENCY_ID || 'default',
    merchantId: process.env.ZKONG_MERCHANT_ID || 'default',
    storeId: tiendaNombre,
    unitName: 1,
    itemList: [
      {
        attrCategory: 'default',
        attrName: 'default',
        barCode: label?.itemBarcode || label?.codigo || '',
        itemTitle: label?.nombre || label?.codigo || 'Etiqueta ESL',
        originalPrice: String(priceValue),
        price: String(priceValue),
        productCode: label?.codigo || '',
        productSku: label?.itemBarcode || '',
        promotionText: descriptionValue,
        custFeature1: empresaNombre,
        custFeature2: tiendaNombre
      }
    ]
  };
}

async function authenticateZkongProvider(credentials = {}) {
  const account = credentials.account || process.env.ZKONG_ACCOUNT || '';
  const password = credentials.password || process.env.ZKONG_PASSWORD || '';

  if (!account || !password) {
    throw new Error('ZKONG credentials are not configured');
  }

  const provider = new ZkongProvider({
    baseUrl: credentials.baseUrl || process.env.ZKONG_BASE_URL,
    language: credentials.language || process.env.ZKONG_LANGUAGE,
    account,
    password
  });

  return provider.authenticate();
}

module.exports = { buildZkongSyncPayload, authenticateZkongProvider, syncLabelToZkong };
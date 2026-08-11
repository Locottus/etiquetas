const { ZkongProvider } = require('./zkong.provider');

function buildZkongSyncPayload(label = {}) {
  const empresaNombre = label?.metadata?.empresaNombre || label?.empresaNombre || 'Fast-Price.com';
  const tiendaNombre = label?.storeId || label?.metadata?.storeName || 'general';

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
        originalPrice: '0',
        price: '0',
        productCode: label?.codigo || '',
        productSku: label?.itemBarcode || '',
        promotionText: label?.estado || 'pendiente',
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

module.exports = { buildZkongSyncPayload, authenticateZkongProvider };
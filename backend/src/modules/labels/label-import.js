const { randomUUID } = require('crypto');
const { parseSpreadsheetToRows: parseSpreadsheet } = require('../../shared/spreadsheet');

function asTextOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function firstValue(row = {}, keys = []) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      const value = row[key];
      if (value !== null && value !== undefined && String(value).trim() !== '') {
        return value;
      }
    }
  }

  return null;
}

const EXCEL_ALIASES = {
  productCode: ['productCode', 'code', 'etiqueta'],
  productSku: ['productSku', 'sku', 'barCode'],
  itemTitle: ['itemTitle', 'name'],
  promotionText: ['promotionText', 'description'],
  syncStatus: ['syncStatus', 'status'],
  barCode: ['barCode', 'barcode'],
  empresa: ['empresa', 'company', 'empresanombre'],
  tienda: ['tienda', 'store', 'tiendaNombre', 'storeName'],
  price: ['price', 'originalPrice'],
  originalPrice: ['originalPrice', 'price'],
  zkongStoreId: ['zkongStoreId', 'storeIdZkong', 'storeId'],
  priceTagBarCode: ['priceTagBarCode', 'eslBarcode', 'priceTagCode'],
  unitName: ['unitName', 'unit'],
  attrCategory: ['attrCategory'],
  attrName: ['attrName'],
  custFeature1: ['custFeature1'],
  custFeature2: ['custFeature2'],
  zkongTemplateId: ['zkongTemplateId', 'templateId'],
  zkongTemplateName: ['zkongTemplateName', 'templateName']
};

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

function normalizeImportedLabelRows(rows = [], companies = [], stores = [], fallbackCompanyId = null) {
  const companyLookup = new Map((companies || []).map((company) => [String(company.nombre || '').trim().toLowerCase(), company.id]));
  const storesByCompany = new Map();

  for (const store of stores || []) {
    const companyId = store?.empresaId || '__none__';
    if (!storesByCompany.has(companyId)) {
      storesByCompany.set(companyId, []);
    }

    storesByCompany.get(companyId).push({
      id: store.id,
      nombre: asTextOrNull(store.nombre),
      codigo: asTextOrNull(store.codigo)
    });
  }

  return (rows || []).map((row) => {
    const productCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.productCode)) || '';
    const itemTitle = asTextOrNull(firstValue(row, EXCEL_ALIASES.itemTitle));
    const promotionText = asTextOrNull(firstValue(row, EXCEL_ALIASES.promotionText));
    const syncStatus = asTextOrNull(firstValue(row, EXCEL_ALIASES.syncStatus))?.toLowerCase() || 'pendiente';
    const barCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.barCode));
    const productSku = asTextOrNull(firstValue(row, EXCEL_ALIASES.productSku)) || barCode;
    const empresaName = asTextOrNull(firstValue(row, EXCEL_ALIASES.empresa)) || '';
    const tiendaName = asTextOrNull(firstValue(row, EXCEL_ALIASES.tienda)) || '';
    const originalPrice = asTextOrNull(firstValue(row, EXCEL_ALIASES.originalPrice));
    const price = asTextOrNull(firstValue(row, EXCEL_ALIASES.price)) || originalPrice;
    const zkongStoreId = asTextOrNull(firstValue(row, EXCEL_ALIASES.zkongStoreId));
    const priceTagBarCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.priceTagBarCode));
    const unitName = toNumberOrNull(firstValue(row, EXCEL_ALIASES.unitName));
    const attrCategory = asTextOrNull(firstValue(row, EXCEL_ALIASES.attrCategory));
    const attrName = asTextOrNull(firstValue(row, EXCEL_ALIASES.attrName));
    const custFeature1 = asTextOrNull(firstValue(row, EXCEL_ALIASES.custFeature1));
    const custFeature2 = asTextOrNull(firstValue(row, EXCEL_ALIASES.custFeature2));
    const zkongTemplateId = toNumberOrNull(firstValue(row, EXCEL_ALIASES.zkongTemplateId));
    const zkongTemplateName = asTextOrNull(firstValue(row, EXCEL_ALIASES.zkongTemplateName));

    const resolvedCompanyId = companyLookup.get(empresaName.toLowerCase()) || fallbackCompanyId || null;

    let resolvedStoreId = null;

    if (tiendaName && resolvedCompanyId) {
      const storeCandidates = storesByCompany.get(resolvedCompanyId) || [];
      const normalizedStoreKey = tiendaName.toLowerCase();
      const matchedStore = storeCandidates.find((store) => {
        const nameMatch = (store.nombre || '').toLowerCase() === normalizedStoreKey;
        const codeMatch = (store.codigo || '').toLowerCase() === normalizedStoreKey;
        return nameMatch || codeMatch;
      });

      if (matchedStore) {
        resolvedStoreId = matchedStore.id;
      }
    } else if (resolvedCompanyId) {
      const storeCandidates = storesByCompany.get(resolvedCompanyId) || [];
      if (storeCandidates.length === 1) {
        resolvedStoreId = storeCandidates[0].id;
      }
    }

    return {
      empresaId: resolvedCompanyId,
      tiendaId: resolvedStoreId,
      syncStatus,
      productCode,
      productSku,
      itemTitle,
      promotionText,
      barCode,
      originalPrice,
      price,
      unitName,
      attrCategory,
      attrName,
      custFeature1,
      custFeature2,
      zkongStoreId,
      priceTagBarCode,
      zkongTemplateId,
      zkongTemplateName
    };
  }).filter((row) => row.productCode);
}

async function importLabelsFromRows(rows, companies, stores, fallbackCompanyId, createLabelFn) {
  const normalizedRows = normalizeImportedLabelRows(rows, companies, stores, fallbackCompanyId);
  const results = [];

  for (const row of normalizedRows) {
    results.push(await createLabelFn(row));
  }

  return results;
}

const PRODUCT_CODE_HEADERS = EXCEL_ALIASES.productCode;

/** Parses an uploaded spreadsheet, requiring a productCode-like column. */
function parseSpreadsheetToRows(buffer, { maxRows = 20000 } = {}) {
  return parseSpreadsheet(buffer, {
    maxRows,
    requiredColumnAliases: PRODUCT_CODE_HEADERS,
    requiredColumnLabel: 'Product Code'
  });
}

module.exports = {
  normalizeImportedLabelRows,
  importLabelsFromRows,
  parseSpreadsheetToRows
};

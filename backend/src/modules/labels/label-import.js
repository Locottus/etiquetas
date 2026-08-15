const { randomUUID } = require('crypto');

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
  codigo: ['codigo', 'code', 'etiqueta'],
  codigoZkong: ['codigoZkong', 'zkongCode'],
  nombre: ['nombre', 'name'],
  descripcion: ['descripcion', 'description'],
  estado: ['estado', 'status'],
  itemBarcode: ['itemBarcode', 'sku', 'barcode', 'item_barcode', 'barCode'],
  empresa: ['empresa', 'company', 'empresanombre'],
  tienda: ['tienda', 'store', 'tiendaNombre', 'storeName'],
  precio: ['precio', 'price', 'originalPrice'],
  zkongStoreId: ['zkongStoreId', 'storeIdZkong', 'storeId'],
  priceTagBarCode: ['priceTagBarCode', 'eslBarcode', 'priceTagCode'],
  unitName: ['unitName', 'unit'],
  attrCategory: ['attrCategory'],
  attrName: ['attrName'],
  custFeature1: ['custFeature1'],
  custFeature2: ['custFeature2'],
  itemTitle: ['itemTitle'],
  productCode: ['productCode'],
  productSku: ['productSku'],
  promotionText: ['promotionText'],
  barCode: ['barCode']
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
    const codigo = asTextOrNull(firstValue(row, EXCEL_ALIASES.codigo)) || '';
    const productCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.productCode));
    const codigoZkong = asTextOrNull(firstValue(row, EXCEL_ALIASES.codigoZkong)) || productCode;
    const itemTitle = asTextOrNull(firstValue(row, EXCEL_ALIASES.itemTitle));
    const promotionText = asTextOrNull(firstValue(row, EXCEL_ALIASES.promotionText));
    const nombre = asTextOrNull(firstValue(row, EXCEL_ALIASES.nombre)) || itemTitle;
    const descripcion = asTextOrNull(firstValue(row, EXCEL_ALIASES.descripcion)) || promotionText;
    const estado = asTextOrNull(firstValue(row, EXCEL_ALIASES.estado))?.toLowerCase() || 'pendiente';
    const barCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.barCode));
    const itemBarcode = asTextOrNull(firstValue(row, EXCEL_ALIASES.itemBarcode)) || barCode;
    const productSku = asTextOrNull(firstValue(row, EXCEL_ALIASES.productSku)) || itemBarcode;
    const empresaName = asTextOrNull(firstValue(row, EXCEL_ALIASES.empresa)) || '';
    const tiendaName = asTextOrNull(firstValue(row, EXCEL_ALIASES.tienda)) || '';
    const precio = asTextOrNull(firstValue(row, EXCEL_ALIASES.precio));
    const zkongStoreId = asTextOrNull(firstValue(row, EXCEL_ALIASES.zkongStoreId));
    const priceTagBarCode = asTextOrNull(firstValue(row, EXCEL_ALIASES.priceTagBarCode));
    const unitName = toNumberOrNull(firstValue(row, EXCEL_ALIASES.unitName));
    const attrCategory = asTextOrNull(firstValue(row, EXCEL_ALIASES.attrCategory));
    const attrName = asTextOrNull(firstValue(row, EXCEL_ALIASES.attrName));
    const custFeature1 = asTextOrNull(firstValue(row, EXCEL_ALIASES.custFeature1));
    const custFeature2 = asTextOrNull(firstValue(row, EXCEL_ALIASES.custFeature2));

    const resolvedCompanyId = companyLookup.get(empresaName.toLowerCase()) || fallbackCompanyId || null;

    let resolvedStoreId = null;
    let resolvedStoreName = tiendaName || null;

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
        resolvedStoreName = matchedStore.nombre || tiendaName;
      }
    }

    return {
      codigo,
      codigoZkong,
      nombre,
      descripcion,
      precio,
      estado,
      itemBarcode,
      empresaId: resolvedCompanyId,
      tiendaId: resolvedStoreId,
      storeId: resolvedStoreName,
      metadata: {
        importedFrom: 'excel',
        sourceRow: codigo || null,
        precio,
        descripcion,
        zkongStoreId,
        priceTagBarCode,
        unitName,
        attrCategory,
        attrName,
        custFeature1,
        custFeature2,
        itemTitle: itemTitle || nombre,
        productCode: productCode || codigoZkong || codigo,
        productSku,
        promotionText: promotionText || descripcion,
        barCode: barCode || itemBarcode
      }
    };
  }).filter((row) => row.codigo);
}

async function importLabelsFromRows(rows, companies, stores, fallbackCompanyId, createLabelFn) {
  const normalizedRows = normalizeImportedLabelRows(rows, companies, stores, fallbackCompanyId);
  const results = [];

  for (const row of normalizedRows) {
    results.push(await createLabelFn(row));
  }

  return results;
}

module.exports = {
  normalizeImportedLabelRows,
  importLabelsFromRows
};

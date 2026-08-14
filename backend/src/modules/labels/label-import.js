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

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

function normalizeImportedLabelRows(rows = [], companies = [], fallbackCompanyId = null) {
  const companyLookup = new Map((companies || []).map((company) => [String(company.nombre || '').trim().toLowerCase(), company.id]));

  return (rows || []).map((row) => {
    const codigo = asTextOrNull(firstValue(row, ['codigo', 'code', 'etiqueta'])) || '';
    const codigoZkong = asTextOrNull(firstValue(row, ['codigoZkong', 'zkongCode', 'productCode']));
    const nombre = asTextOrNull(firstValue(row, ['nombre', 'name', 'itemTitle']));
    const descripcion = asTextOrNull(firstValue(row, ['descripcion', 'description', 'promotionText']));
    const estado = asTextOrNull(firstValue(row, ['estado', 'status']))?.toLowerCase() || 'pendiente';
    const itemBarcode = asTextOrNull(firstValue(row, ['sku', 'itemBarcode', 'barcode', 'item_barcode', 'barCode']));
    const empresaName = asTextOrNull(firstValue(row, ['empresa', 'company', 'empresanombre'])) || '';
    const tiendaName = asTextOrNull(firstValue(row, ['tienda', 'store', 'tiendaNombre', 'storeName'])) || '';
    const precio = asTextOrNull(firstValue(row, ['precio', 'price', 'originalPrice']));
    const zkongStoreId = asTextOrNull(firstValue(row, ['zkongStoreId', 'storeIdZkong', 'storeId']));
    const priceTagBarCode = asTextOrNull(firstValue(row, ['priceTagBarCode', 'eslBarcode', 'priceTagCode']));
    const unitName = toNumberOrNull(firstValue(row, ['unitName', 'unit']));
    const attrCategory = asTextOrNull(firstValue(row, ['attrCategory']));
    const attrName = asTextOrNull(firstValue(row, ['attrName']));
    const custFeature1 = asTextOrNull(firstValue(row, ['custFeature1']));
    const custFeature2 = asTextOrNull(firstValue(row, ['custFeature2']));

    return {
      codigo,
      codigoZkong,
      nombre,
      descripcion,
      precio,
      estado,
      itemBarcode,
      empresaId: companyLookup.get(empresaName.toLowerCase()) || fallbackCompanyId || null,
      tiendaId: null,
      storeId: tiendaName || null,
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
        itemTitle: nombre,
        productCode: codigoZkong || codigo,
        productSku: itemBarcode || codigo
      }
    };
  }).filter((row) => row.codigo);
}

async function importLabelsFromRows(rows, companies, fallbackCompanyId, createLabelFn) {
  const normalizedRows = normalizeImportedLabelRows(rows, companies, fallbackCompanyId);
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

const {
  findAllArticulos,
  findArticuloById,
  createArticuloRecord,
  updateArticuloRecord,
  upsertArticuloByEmpresaAndProductCode,
  deactivateArticuloRecord
} = require('./articulo.repository');

function toNullableString(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function normalizeArticuloInput(data = {}) {
  return {
    empresaId: data.empresaId,
    productCode: toNullableString(data.productCode),
    productSku: toNullableString(data.productSku),
    itemTitle: toNullableString(data.itemTitle),
    promotionText: toNullableString(data.promotionText),
    barCode: toNullableString(data.barCode),
    originalPrice: data.originalPrice !== undefined && data.originalPrice !== null ? String(data.originalPrice) : null,
    price: data.price !== undefined && data.price !== null ? String(data.price) : null,
    unitName: data.unitName !== undefined && data.unitName !== null && data.unitName !== '' ? Number(data.unitName) : null,
    attrCategory: toNullableString(data.attrCategory),
    attrName: toNullableString(data.attrName),
    custFeature1: toNullableString(data.custFeature1),
    custFeature2: toNullableString(data.custFeature2),
    activo: data.activo ?? true
  };
}

function mapArticulo(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    productCode: row.product_code,
    productSku: row.product_sku ?? null,
    itemTitle: row.item_title ?? null,
    promotionText: row.promotion_text ?? null,
    barCode: row.bar_code ?? null,
    originalPrice: row.original_price ?? null,
    price: row.price ?? null,
    unitName: row.unit_name ?? null,
    attrCategory: row.attr_category ?? null,
    attrName: row.attr_name ?? null,
    custFeature1: row.cust_feature1 ?? null,
    custFeature2: row.cust_feature2 ?? null,
    activo: row.activo,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  };
}

async function listArticulos(empresaId = null) {
  const rows = await findAllArticulos(empresaId);
  return rows.map(mapArticulo);
}

async function getArticulo(id) {
  const row = await findArticuloById(id);
  return row ? mapArticulo(row) : null;
}

async function createArticulo(data) {
  const normalized = normalizeArticuloInput(data);
  if (!normalized.empresaId) {
    throw new Error('empresaId is required');
  }

  if (!normalized.productCode) {
    throw new Error('productCode is required');
  }

  const row = await createArticuloRecord(normalized);
  return mapArticulo(row);
}

async function updateArticulo(id, data) {
  const normalized = normalizeArticuloInput(data);
  const row = await updateArticuloRecord(id, normalized);
  return row ? mapArticulo(row) : null;
}

async function deactivateArticulo(id) {
  const row = await deactivateArticuloRecord(id);
  return Boolean(row);
}

async function upsertArticuloFromLabel(data) {
  const normalized = normalizeArticuloInput(data);
  if (!normalized.empresaId || !normalized.productCode) {
    return null;
  }

  const row = await upsertArticuloByEmpresaAndProductCode(normalized);
  return row ? mapArticulo(row) : null;
}

module.exports = {
  normalizeArticuloInput,
  mapArticulo,
  listArticulos,
  getArticulo,
  createArticulo,
  updateArticulo,
  deactivateArticulo,
  upsertArticuloFromLabel
};

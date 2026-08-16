const { findAllLabels, findLabelsByIds, findLabelsByCodes, findLabelById, createLabelRecord, updateLabelRecord } = require('./label.repository');
const { upsertArticuloFromLabel } = require('../articulos/articulo.service');
const { getEmpresa } = require('../empresas/empresa.service');
const { getTienda } = require('../tiendas/tienda.service');

function normalizeLabelInput(data = {}) {
  const productCode = data.productCode ?? null;
  const productSku = data.productSku ?? data.barCode ?? null;
  const itemTitle = data.itemTitle ?? null;
  const promotionText = data.promotionText ?? null;
  const barCode = data.barCode ?? data.productSku ?? null;
  const originalPrice = data.originalPrice ?? null;
  const price = data.price ?? originalPrice ?? null;
  const syncStatus = data.syncStatus ?? 'pendiente';

  return {
    empresaId: data.empresaId ?? null,
    tiendaId: data.tiendaId ?? null,
    articuloId: data.articuloId ?? null,
    syncStatus,
    productCode,
    productSku,
    itemTitle,
    promotionText,
    barCode,
    originalPrice: originalPrice !== null && originalPrice !== undefined ? String(originalPrice) : null,
    price: price !== null && price !== undefined ? String(price) : null,
    unitName: data.unitName ?? null,
    attrCategory: data.attrCategory ?? null,
    attrName: data.attrName ?? null,
    custFeature1: data.custFeature1 ?? null,
    custFeature2: data.custFeature2 ?? null,
    zkongStoreId: data.zkongStoreId ?? null,
    priceTagBarCode: data.priceTagBarCode ?? null
  };
}

function normalizeLabelPatchInput(data = {}) {
  const normalized = {};

  if (Object.prototype.hasOwnProperty.call(data, 'empresaId')) {
    normalized.empresaId = data.empresaId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'tiendaId')) {
    normalized.tiendaId = data.tiendaId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'articuloId')) {
    normalized.articuloId = data.articuloId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'syncStatus')) {
    normalized.syncStatus = data.syncStatus ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'productCode')) {
    normalized.productCode = data.productCode ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'productSku')) {
    normalized.productSku = data.productSku ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'itemTitle')) {
    normalized.itemTitle = data.itemTitle ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'promotionText')) {
    normalized.promotionText = data.promotionText ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'barCode')) {
    normalized.barCode = data.barCode ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'originalPrice')) {
    normalized.originalPrice = data.originalPrice !== null && data.originalPrice !== undefined && data.originalPrice !== ''
      ? String(data.originalPrice)
      : null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'price')) {
    normalized.price = data.price !== null && data.price !== undefined && data.price !== ''
      ? String(data.price)
      : null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'unitName')) {
    normalized.unitName = data.unitName ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'attrCategory')) {
    normalized.attrCategory = data.attrCategory ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'attrName')) {
    normalized.attrName = data.attrName ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'custFeature1')) {
    normalized.custFeature1 = data.custFeature1 ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'custFeature2')) {
    normalized.custFeature2 = data.custFeature2 ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'zkongStoreId')) {
    normalized.zkongStoreId = data.zkongStoreId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'priceTagBarCode')) {
    normalized.priceTagBarCode = data.priceTagBarCode ?? null;
  }

  return normalized;
}

function mapLabelRow(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    tiendaId: row.tienda_id ?? null,
    tiendaNombre: row.tienda_nombre ?? null,
    tiendaCodigo: row.tienda_codigo ?? null,
    articuloId: row.articulo_id ?? null,
    syncStatus: row.sync_status ?? 'pendiente',
    productCode: row.product_code,
    productSku: row.product_sku ?? null,
    itemTitle: row.item_title ?? null,
    promotionText: row.promotion_text ?? null,
    barCode: row.bar_code ?? null,
    originalPrice: row.original_price ?? null,
    price: row.price ?? row.original_price ?? null,
    unitName: row.unit_name ?? null,
    attrCategory: row.attr_category ?? null,
    attrName: row.attr_name ?? null,
    custFeature1: row.cust_feature1 ?? null,
    custFeature2: row.cust_feature2 ?? null,
    accessPointId: row.access_point_id ?? null,
    accessPointMac: row.access_point_mac ?? null,
    accessPointName: row.access_point_name ?? null,
    accessPointOnline: row.access_point_online ?? null,
    accessPointSyncStatus: row.access_point_sync_status ?? null,
    accessPointFechaSincronizacion: row.access_point_fecha_sincronizacion ?? null,
    zkongStoreId: row.zkong_store_id ?? null,
    priceTagBarCode: row.price_tag_bar_code ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion,
    fechaSincronizacion: row.fecha_sincronizacion
  };
}

async function ensureStoreAndLocalStoreRelation(empresaId, tiendaId) {
  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  if (!tiendaId) {
    throw new Error('tiendaId is required');
  }

  const [empresa, tienda] = await Promise.all([
    getEmpresa(empresaId),
    getTienda(tiendaId)
  ]);

  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  if (!tienda) {
    throw new Error('Local store not found');
  }

  if (tienda.empresaId !== empresaId) {
    throw new Error('Local store does not belong to selected store(company)');
  }

  return { empresa, tienda };
}

async function listLabels(empresaId = null) {
  const rows = await findAllLabels(empresaId);
  return rows.map(mapLabelRow);
}

async function getLabelsByIds(ids = []) {
  const rows = await findLabelsByIds(ids);
  return rows.map(mapLabelRow);
}

async function getLabelsByCodes(codes = []) {
  const rows = await findLabelsByCodes(codes);
  return rows.map(mapLabelRow);
}

async function getLabel(id) {
  const row = await findLabelById(id);
  return row ? mapLabelRow(row) : null;
}

async function createLabel(data) {
  const normalized = normalizeLabelInput(data);

  const { empresa, tienda } = await ensureStoreAndLocalStoreRelation(normalized.empresaId, normalized.tiendaId);

  if (!normalized.zkongStoreId) {
    const zkongStoreCandidate = empresa?.zkongStoreId ?? tienda?.zkongStoreId ?? null;
    normalized.zkongStoreId = zkongStoreCandidate !== null && zkongStoreCandidate !== undefined
      ? String(zkongStoreCandidate)
      : null;
  }

  if (normalized.productCode) {
    const articulo = await upsertArticuloFromLabel({
      empresaId: normalized.empresaId,
      productCode: normalized.productCode,
      productSku: normalized.productSku,
      itemTitle: normalized.itemTitle,
      promotionText: normalized.promotionText,
      barCode: normalized.barCode,
      originalPrice: normalized.originalPrice,
      price: normalized.price,
      unitName: normalized.unitName,
      attrCategory: normalized.attrCategory,
      attrName: normalized.attrName,
      custFeature1: normalized.custFeature1,
      custFeature2: normalized.custFeature2,
      activo: true
    });

    normalized.articuloId = articulo?.id ?? normalized.articuloId ?? null;
  }

  const row = await createLabelRecord(normalized);
  return mapLabelRow(row);
}

async function updateLabel(id, data) {
  const normalized = normalizeLabelPatchInput(data);

  const current = await getLabel(id);
  if (!current) {
    return null;
  }

  const effectiveEmpresaId = normalized.empresaId ?? current.empresaId;
  const effectiveTiendaId = normalized.tiendaId ?? current.tiendaId;
  const effectiveProductCode = normalized.productCode ?? current.productCode;

  const { empresa, tienda } = await ensureStoreAndLocalStoreRelation(effectiveEmpresaId, effectiveTiendaId);

  if (!normalized.zkongStoreId && !current.zkongStoreId) {
    const zkongStoreCandidate = empresa?.zkongStoreId ?? tienda?.zkongStoreId ?? null;
    normalized.zkongStoreId = zkongStoreCandidate !== null && zkongStoreCandidate !== undefined
      ? String(zkongStoreCandidate)
      : null;
  }

  const shouldUpsertArticulo = Boolean(
    effectiveEmpresaId && effectiveProductCode && (
      normalized.productCode !== undefined ||
      normalized.productSku !== undefined ||
      normalized.itemTitle !== undefined ||
      normalized.promotionText !== undefined ||
      normalized.barCode !== undefined ||
      normalized.originalPrice !== undefined ||
      normalized.price !== undefined ||
      normalized.unitName !== undefined ||
      normalized.attrCategory !== undefined ||
      normalized.attrName !== undefined ||
      normalized.custFeature1 !== undefined ||
      normalized.custFeature2 !== undefined ||
      normalized.empresaId !== undefined
    )
  );

  if (shouldUpsertArticulo) {
    const articulo = await upsertArticuloFromLabel({
      empresaId: effectiveEmpresaId,
      productCode: effectiveProductCode,
      productSku: normalized.productSku ?? current.productSku,
      itemTitle: normalized.itemTitle ?? current.itemTitle,
      promotionText: normalized.promotionText ?? current.promotionText,
      barCode: normalized.barCode ?? current.barCode,
      originalPrice: normalized.originalPrice ?? current.originalPrice,
      price: normalized.price ?? current.price,
      unitName: normalized.unitName ?? current.unitName,
      attrCategory: normalized.attrCategory ?? current.attrCategory,
      attrName: normalized.attrName ?? current.attrName,
      custFeature1: normalized.custFeature1 ?? current.custFeature1,
      custFeature2: normalized.custFeature2 ?? current.custFeature2,
      activo: true
    });

    normalized.articuloId = articulo?.id ?? normalized.articuloId ?? current.articuloId ?? null;
  }

  const row = await updateLabelRecord(id, normalized);
  return row ? mapLabelRow(row) : null;
}

async function deleteLabel(id) {
  const row = await updateLabelRecord(id, { syncStatus: 'desvinculada' });
  return Boolean(row);
}

module.exports = {
  normalizeLabelInput,
  normalizeLabelPatchInput,
  mapLabelRow,
  listLabels,
  getLabelsByIds,
  getLabelsByCodes,
  getLabel,
  createLabel,
  updateLabel,
  deleteLabel
};

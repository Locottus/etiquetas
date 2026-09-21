const {
  findAllLabels,
  findLabelsByIds,
  findLabelsByCodes,
  findLabelById,
  findLabelByEmpresaAndProductCode,
  createLabelRecord,
  updateLabelRecord,
  upsertLabelByEmpresaAndProductCode
} = require('./label.repository');
const { upsertArticuloFromLabel } = require('../articulos/articulo.service');
const { getEmpresa } = require('../empresas/empresa.service');
const { getTienda, listTiendas } = require('../tiendas/tienda.service');
const { listZkongBindings } = require('../providers/provider.service');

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
    priceTagBarCode: data.priceTagBarCode ?? null,
    zkongTemplateId: data.zkongTemplateId !== undefined && data.zkongTemplateId !== null && data.zkongTemplateId !== ''
      ? Number(data.zkongTemplateId)
      : null,
    zkongTemplateName: data.zkongTemplateName ?? null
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

  if (Object.prototype.hasOwnProperty.call(data, 'zkongTemplateId')) {
    normalized.zkongTemplateId = data.zkongTemplateId !== null && data.zkongTemplateId !== undefined && data.zkongTemplateId !== ''
      ? Number(data.zkongTemplateId)
      : null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'zkongTemplateName')) {
    normalized.zkongTemplateName = data.zkongTemplateName ?? null;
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
    zkongTemplateId: row.zkong_template_id ?? null,
    zkongTemplateName: row.zkong_template_name ?? null,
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

async function createLabel(data, options = {}) {
  const syncArticulo = options.syncArticulo !== false;
  const normalized = normalizeLabelInput(data);

  const { empresa, tienda } = await ensureStoreAndLocalStoreRelation(normalized.empresaId, normalized.tiendaId);

  if (!normalized.zkongStoreId) {
    const zkongStoreCandidate = empresa?.zkongStoreId ?? tienda?.zkongStoreId ?? null;
    normalized.zkongStoreId = zkongStoreCandidate !== null && zkongStoreCandidate !== undefined
      ? String(zkongStoreCandidate)
      : null;
  }

  if (syncArticulo && normalized.productCode) {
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
      zkongTemplateId: normalized.zkongTemplateId,
      zkongTemplateName: normalized.zkongTemplateName,
      activo: true
    });

    normalized.articuloId = articulo?.id ?? normalized.articuloId ?? null;
  }

  const row = await upsertLabelByEmpresaAndProductCode(normalized);
  return mapLabelRow(row);
}

async function updateLabel(id, data, options = {}) {
  const syncArticulo = options.syncArticulo !== false;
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
      normalized.zkongTemplateId !== undefined ||
      normalized.zkongTemplateName !== undefined ||
      normalized.empresaId !== undefined
    )
  );

  if (syncArticulo && shouldUpsertArticulo) {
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
      zkongTemplateId: normalized.zkongTemplateId ?? current.zkongTemplateId,
      zkongTemplateName: normalized.zkongTemplateName ?? current.zkongTemplateName,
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

function asTextOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function toNumericText(value) {
  const text = asTextOrNull(value);
  if (!text) {
    return null;
  }

  return /^\d+$/.test(text) ? text : null;
}

function buildZkongBindingLabelPayload(binding = {}, context = {}) {
  const firstBoundItem = Array.isArray(binding.itemBindInfos) ? binding.itemBindInfos[0] : null;
  const priceTagBarCode = asTextOrNull(binding.priceTagCode || binding.tagBarCode || binding.priceTagBarCode || null);
  const itemBarCode = asTextOrNull(firstBoundItem?.itemBarCode || binding.itemBarCode || null);
  const productCode = itemBarCode || asTextOrNull(binding.productCode || null) || (priceTagBarCode ? `UNBOUND-${priceTagBarCode}` : null);
  const productSku = itemBarCode || productCode;
  const barCode = itemBarCode || productCode;
  const itemTitle = asTextOrNull(firstBoundItem?.itemTitle || binding.itemTitle || productCode);
  const promotionText = asTextOrNull(binding.shelfNo || null);
  const originalPrice = asTextOrNull(firstBoundItem?.itemPrice ?? binding.itemPrice ?? null);
  const price = asTextOrNull(firstBoundItem?.itemPrice ?? binding.itemPrice ?? null);
  const unitName = null;

  if (!productCode) {
    return null;
  }

  return {
    empresaId: context.empresaId,
    tiendaId: context.tiendaId,
    productCode,
    productSku,
    itemTitle,
    promotionText,
    barCode,
    originalPrice,
    price,
    unitName,
    attrCategory: asTextOrNull(binding.attrCategory || null),
    attrName: asTextOrNull(binding.attrName || null),
    custFeature1: asTextOrNull(binding.custFeature1 || context.empresaNombre || null),
    custFeature2: asTextOrNull(binding.custFeature2 || context.tiendaNombre || null),
    zkongStoreId: asTextOrNull(context.zkongStoreId || null),
    priceTagBarCode,
    zkongTemplateId: binding.templateId !== undefined && binding.templateId !== null ? Number(binding.templateId) : null,
    zkongTemplateName: asTextOrNull(binding.templateName || null),
    syncStatus: 'sincronizado'
  };
}

async function resolveZkongEnabledStores(empresaId, tiendaId = null) {
  const stores = await listTiendas(empresaId);
  const filteredByStore = tiendaId ? stores.filter((store) => store.id === tiendaId) : stores;

  const zkongEnabled = filteredByStore.filter((store) => {
    const storeId = toNumericText(store?.zkongStoreId);
    return Boolean(storeId);
  });

  if (zkongEnabled.length === 0) {
    throw new Error('No local stores with numeric zkongStoreId were found for this company context.');
  }

  return zkongEnabled;
}

function resolveLocalLabel(localLabels = [], payload = {}, store = {}) {
  const priceTagBarCode = normalizeComparableText(payload.priceTagBarCode);
  if (priceTagBarCode) {
    return localLabels.find((label) =>
      normalizeComparableText(label.priceTagBarCode) === priceTagBarCode
      && (label.tiendaId === store.id || String(label.zkongStoreId || '') === String(store.zkongStoreId || ''))
    ) || localLabels.find((label) => normalizeComparableText(label.priceTagBarCode) === priceTagBarCode) || null;
  }

  const productCode = payload.productCode;
  if (!productCode) {
    return null;
  }

  return localLabels.find((label) =>
    label.productCode === productCode
    && (label.tiendaId === store.id || String(label.zkongStoreId || '') === String(store.zkongStoreId || ''))
  ) || localLabels.find((label) => label.productCode === productCode) || null;
}

function normalizeComparableText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function buildScopeKey(productCode, tiendaId, zkongStoreId, priceTagBarCode = null) {
  const safeTagCode = normalizeComparableText(priceTagBarCode) || '__NO_TAG__';
  const safeProductCode = normalizeComparableText(productCode) || '__NO_CODE__';
  const safeStoreId = normalizeComparableText(tiendaId) || normalizeComparableText(zkongStoreId) || '__NO_STORE__';
  return `${safeStoreId}:${safeTagCode}:${safeProductCode}`;
}

function hasLabelDifferences(existing = {}, payload = {}, store = {}) {
  const expected = {
    tiendaId: normalizeComparableText(store.id || payload.tiendaId),
    productCode: normalizeComparableText(payload.productCode),
    productSku: normalizeComparableText(payload.productSku),
    itemTitle: normalizeComparableText(payload.itemTitle),
    promotionText: normalizeComparableText(payload.promotionText),
    barCode: normalizeComparableText(payload.barCode),
    originalPrice: normalizeComparableText(payload.originalPrice),
    price: normalizeComparableText(payload.price),
    unitName: payload.unitName !== null && payload.unitName !== undefined && payload.unitName !== '' ? Number(payload.unitName) : null,
    attrCategory: normalizeComparableText(payload.attrCategory),
    attrName: normalizeComparableText(payload.attrName),
    custFeature1: normalizeComparableText(payload.custFeature1),
    custFeature2: normalizeComparableText(payload.custFeature2),
    zkongStoreId: normalizeComparableText(payload.zkongStoreId || store.zkongStoreId),
    priceTagBarCode: normalizeComparableText(payload.priceTagBarCode),
    zkongTemplateId: payload.zkongTemplateId !== null && payload.zkongTemplateId !== undefined && payload.zkongTemplateId !== ''
      ? Number(payload.zkongTemplateId)
      : null,
    zkongTemplateName: normalizeComparableText(payload.zkongTemplateName),
    syncStatus: 'sincronizado'
  };

  const current = {
    tiendaId: normalizeComparableText(existing.tiendaId),
    productCode: normalizeComparableText(existing.productCode),
    productSku: normalizeComparableText(existing.productSku),
    itemTitle: normalizeComparableText(existing.itemTitle),
    promotionText: normalizeComparableText(existing.promotionText),
    barCode: normalizeComparableText(existing.barCode),
    originalPrice: normalizeComparableText(existing.originalPrice),
    price: normalizeComparableText(existing.price),
    unitName: existing.unitName !== null && existing.unitName !== undefined && existing.unitName !== '' ? Number(existing.unitName) : null,
    attrCategory: normalizeComparableText(existing.attrCategory),
    attrName: normalizeComparableText(existing.attrName),
    custFeature1: normalizeComparableText(existing.custFeature1),
    custFeature2: normalizeComparableText(existing.custFeature2),
    zkongStoreId: normalizeComparableText(existing.zkongStoreId),
    priceTagBarCode: normalizeComparableText(existing.priceTagBarCode),
    zkongTemplateId: existing.zkongTemplateId !== null && existing.zkongTemplateId !== undefined && existing.zkongTemplateId !== ''
      ? Number(existing.zkongTemplateId)
      : null,
    zkongTemplateName: normalizeComparableText(existing.zkongTemplateName),
    syncStatus: normalizeComparableText(existing.syncStatus) || 'pendiente'
  };

  const fields = Object.keys(expected);
  return fields.some((field) => expected[field] !== current[field]);
}

async function listLabelsFromZkong(options = {}) {
  const empresaId = options?.empresaId || null;
  const tiendaId = options?.tiendaId || null;
  const credentials = options?.credentials || {};

  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  const empresa = await getEmpresa(empresaId);
  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  const localLabels = await listLabels(empresaId);
  const stores = await resolveZkongEnabledStores(empresaId, tiendaId);
  const merged = new Map();

  for (const store of stores) {
    const remoteBindings = await listZkongBindings(credentials, {
      storeId: String(store.zkongStoreId),
      page: 1,
      size: options?.size,
      maxPages: options?.maxPages
    }, null, options?.authFn || null);

    for (const binding of remoteBindings) {
      const payload = buildZkongBindingLabelPayload(binding, {
        empresaId,
        tiendaId: store.id,
        zkongStoreId: store.zkongStoreId,
        empresaNombre: empresa.nombre,
        tiendaNombre: store.nombre
      });

      if (!payload) {
        continue;
      }

      const local = resolveLocalLabel(localLabels, payload, store);
      const key = buildScopeKey(payload.productCode, store.id, store.zkongStoreId, payload.priceTagBarCode);
      const now = new Date().toISOString();

      merged.set(key, {
        id: local?.id || `zkong:${store.id}:${payload.priceTagBarCode || payload.productCode}`,
        empresaId,
        empresaNombre: local?.empresaNombre ?? empresa.nombre ?? null,
        tiendaId: store.id,
        tiendaNombre: local?.tiendaNombre ?? store.nombre ?? null,
        tiendaCodigo: local?.tiendaCodigo ?? store.codigo ?? null,
        articuloId: local?.articuloId ?? null,
        syncStatus: local?.syncStatus ?? 'pendiente',
        productCode: payload.productCode,
        productSku: payload.productSku,
        itemTitle: payload.itemTitle,
        promotionText: payload.promotionText,
        barCode: payload.barCode,
        originalPrice: payload.originalPrice,
        price: payload.price,
        unitName: payload.unitName,
        attrCategory: payload.attrCategory,
        attrName: payload.attrName,
        custFeature1: payload.custFeature1,
        custFeature2: payload.custFeature2,
        accessPointId: local?.accessPointId ?? null,
        accessPointMac: local?.accessPointMac ?? null,
        accessPointName: local?.accessPointName ?? null,
        accessPointOnline: local?.accessPointOnline ?? null,
        accessPointSyncStatus: local?.accessPointSyncStatus ?? null,
        accessPointFechaSincronizacion: local?.accessPointFechaSincronizacion ?? null,
        zkongStoreId: asTextOrNull(store.zkongStoreId),
        priceTagBarCode: payload.priceTagBarCode,
        fechaCreacion: local?.fechaCreacion ?? now,
        fechaActualizacion: local?.fechaActualizacion ?? now,
        fechaSincronizacion: local?.fechaSincronizacion ?? null,
        isLocal: Boolean(local),
        source: 'zkong'
      });
    }
  }

  return Array.from(merged.values());
}

async function syncLabelsFromZkongToLocal(options = {}) {
  const empresaId = options?.empresaId || null;
  const tiendaId = options?.tiendaId || null;
  const credentials = options?.credentials || {};

  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  const empresa = await getEmpresa(empresaId);
  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  const stores = await resolveZkongEnabledStores(empresaId, tiendaId);
  const localLabels = await listLabels(empresaId);
  const synced = [];
  const remoteKeys = new Set();
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let deactivated = 0;
  let skipped = 0;

  for (const store of stores) {
    const remoteBindings = await listZkongBindings(credentials, {
      storeId: String(store.zkongStoreId),
      page: 1,
      size: options?.size,
      maxPages: options?.maxPages
    }, null, options?.authFn || null);

    for (const binding of remoteBindings) {
      const payload = buildZkongBindingLabelPayload(binding, {
        empresaId,
        tiendaId: store.id,
        zkongStoreId: store.zkongStoreId,
        empresaNombre: empresa.nombre,
        tiendaNombre: store.nombre
      });

      if (!payload) {
        skipped += 1;
        continue;
      }

      remoteKeys.add(buildScopeKey(payload.productCode, store.id, store.zkongStoreId, payload.priceTagBarCode));

      const existing = resolveLocalLabel(localLabels, payload, store);

      if (existing && !hasLabelDifferences(existing, payload, store)) {
        unchanged += 1;
        synced.push(existing);
        continue;
      }

      const saved = existing
        ? await updateLabel(existing.id, payload, { syncArticulo: false })
        : await createLabel(payload, { syncArticulo: false });

      if (!saved) {
        skipped += 1;
        continue;
      }

      if (existing) {
        updated += 1;
      } else {
        created += 1;
      }

      synced.push(saved);
      localLabels.push(saved);
    }
  }

  const scopedStoreIds = new Set(stores.map((store) => String(store.id)));
  const scopedZkongStoreIds = new Set(stores.map((store) => String(store.zkongStoreId || '')));
  const scopedLocals = localLabels.filter((label) => {
    const localStoreId = String(label.tiendaId || '');
    const localZkongStoreId = String(label.zkongStoreId || '');
    return scopedStoreIds.has(localStoreId) || scopedZkongStoreIds.has(localZkongStoreId);
  });

  for (const local of scopedLocals) {
    const localKey = buildScopeKey(local.productCode, local.tiendaId, local.zkongStoreId, local.priceTagBarCode);
    if (remoteKeys.has(localKey)) {
      continue;
    }

    if (local.syncStatus === 'desvinculada') {
      continue;
    }

    const deactivatedLabel = await updateLabel(local.id, { syncStatus: 'desvinculada' });
    if (deactivatedLabel) {
      deactivated += 1;
    }
  }

  return {
    empresaId,
    tiendaId,
    storesProcessed: stores.length,
    processed: synced.length + skipped + deactivated,
    remoteProcessed: synced.length + skipped,
    created,
    updated,
    unchanged,
    deactivated,
    skipped,
    labels: synced
  };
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
  deleteLabel,
  listLabelsFromZkong,
  syncLabelsFromZkongToLocal
};

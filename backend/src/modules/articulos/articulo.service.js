const {
  findAllArticulos,
  findArticuloById,
  createArticuloRecord,
  updateArticuloRecord,
  upsertArticuloByEmpresaAndProductCode,
  deactivateArticuloRecord
} = require('./articulo.repository');
const { getEmpresa } = require('../empresas/empresa.service');
const { listTiendas } = require('../tiendas/tienda.service');
const { listZkongItems } = require('../providers/provider.service');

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
    custFeature3: toNullableString(data.custFeature3),
    custFeature4: toNullableString(data.custFeature4),
    custFeature5: toNullableString(data.custFeature5),
    custFeature6: toNullableString(data.custFeature6),
    custFeature7: toNullableString(data.custFeature7),
    custFeature8: toNullableString(data.custFeature8),
    custFeature9: toNullableString(data.custFeature9),
    custFeature10: toNullableString(data.custFeature10),
    custFeature11: toNullableString(data.custFeature11),
    custFeature12: toNullableString(data.custFeature12),
    syncStatus: toNullableString(data.syncStatus) || 'pendiente',
    zkongStoreId: toNullableString(data.zkongStoreId),
    priceTagBarCode: toNullableString(data.priceTagBarCode),
    zkongTemplateId: data.zkongTemplateId !== undefined && data.zkongTemplateId !== null && data.zkongTemplateId !== ''
      ? Number(data.zkongTemplateId)
      : null,
    zkongTemplateName: toNullableString(data.zkongTemplateName),
    source: toNullableString(data.source) || 'local',
    fechaSincronizacion: data.fechaSincronizacion ?? null,
    activo: data.activo ?? true
  };
}

function normalizeArticuloPatchInput(data = {}) {
  const normalized = {};

  if (Object.prototype.hasOwnProperty.call(data, 'empresaId')) normalized.empresaId = data.empresaId ?? null;
  if (Object.prototype.hasOwnProperty.call(data, 'productCode')) normalized.productCode = toNullableString(data.productCode);
  if (Object.prototype.hasOwnProperty.call(data, 'productSku')) normalized.productSku = toNullableString(data.productSku);
  if (Object.prototype.hasOwnProperty.call(data, 'itemTitle')) normalized.itemTitle = toNullableString(data.itemTitle);
  if (Object.prototype.hasOwnProperty.call(data, 'promotionText')) normalized.promotionText = toNullableString(data.promotionText);
  if (Object.prototype.hasOwnProperty.call(data, 'barCode')) normalized.barCode = toNullableString(data.barCode);
  if (Object.prototype.hasOwnProperty.call(data, 'originalPrice')) normalized.originalPrice = data.originalPrice !== null && data.originalPrice !== undefined && data.originalPrice !== '' ? String(data.originalPrice) : null;
  if (Object.prototype.hasOwnProperty.call(data, 'price')) normalized.price = data.price !== null && data.price !== undefined && data.price !== '' ? String(data.price) : null;
  if (Object.prototype.hasOwnProperty.call(data, 'unitName')) normalized.unitName = data.unitName !== null && data.unitName !== undefined && data.unitName !== '' ? Number(data.unitName) : null;
  if (Object.prototype.hasOwnProperty.call(data, 'attrCategory')) normalized.attrCategory = toNullableString(data.attrCategory);
  if (Object.prototype.hasOwnProperty.call(data, 'attrName')) normalized.attrName = toNullableString(data.attrName);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature1')) normalized.custFeature1 = toNullableString(data.custFeature1);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature2')) normalized.custFeature2 = toNullableString(data.custFeature2);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature3')) normalized.custFeature3 = toNullableString(data.custFeature3);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature4')) normalized.custFeature4 = toNullableString(data.custFeature4);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature5')) normalized.custFeature5 = toNullableString(data.custFeature5);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature6')) normalized.custFeature6 = toNullableString(data.custFeature6);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature7')) normalized.custFeature7 = toNullableString(data.custFeature7);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature8')) normalized.custFeature8 = toNullableString(data.custFeature8);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature9')) normalized.custFeature9 = toNullableString(data.custFeature9);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature10')) normalized.custFeature10 = toNullableString(data.custFeature10);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature11')) normalized.custFeature11 = toNullableString(data.custFeature11);
  if (Object.prototype.hasOwnProperty.call(data, 'custFeature12')) normalized.custFeature12 = toNullableString(data.custFeature12);
  if (Object.prototype.hasOwnProperty.call(data, 'syncStatus')) normalized.syncStatus = toNullableString(data.syncStatus);
  if (Object.prototype.hasOwnProperty.call(data, 'zkongStoreId')) normalized.zkongStoreId = toNullableString(data.zkongStoreId);
  if (Object.prototype.hasOwnProperty.call(data, 'priceTagBarCode')) normalized.priceTagBarCode = toNullableString(data.priceTagBarCode);
  if (Object.prototype.hasOwnProperty.call(data, 'zkongTemplateId')) normalized.zkongTemplateId = data.zkongTemplateId !== null && data.zkongTemplateId !== undefined && data.zkongTemplateId !== '' ? Number(data.zkongTemplateId) : null;
  if (Object.prototype.hasOwnProperty.call(data, 'zkongTemplateName')) normalized.zkongTemplateName = toNullableString(data.zkongTemplateName);
  if (Object.prototype.hasOwnProperty.call(data, 'source')) normalized.source = toNullableString(data.source);
  if (Object.prototype.hasOwnProperty.call(data, 'fechaSincronizacion')) normalized.fechaSincronizacion = data.fechaSincronizacion ?? null;
  if (Object.prototype.hasOwnProperty.call(data, 'activo')) normalized.activo = Boolean(data.activo);

  return normalized;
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
    custFeature3: row.cust_feature3 ?? null,
    custFeature4: row.cust_feature4 ?? null,
    custFeature5: row.cust_feature5 ?? null,
    custFeature6: row.cust_feature6 ?? null,
    custFeature7: row.cust_feature7 ?? null,
    custFeature8: row.cust_feature8 ?? null,
    custFeature9: row.cust_feature9 ?? null,
    custFeature10: row.cust_feature10 ?? null,
    custFeature11: row.cust_feature11 ?? null,
    custFeature12: row.cust_feature12 ?? null,
    syncStatus: row.sync_status ?? 'pendiente',
    zkongStoreId: row.zkong_store_id ?? null,
    priceTagBarCode: row.price_tag_bar_code ?? null,
    zkongTemplateId: row.zkong_template_id ?? null,
    zkongTemplateName: row.zkong_template_name ?? null,
    source: row.source ?? 'local',
    fechaSincronizacion: row.fecha_sincronizacion ?? null,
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

  const row = await upsertArticuloByEmpresaAndProductCode(normalized);
  const mapped = mapArticulo(row);

  if (normalized.priceTagBarCode) {
    try {
      const { upsertLabelByEmpresaAndProductCode } = require('../labels/label.repository');
      await upsertLabelByEmpresaAndProductCode({
        empresaId: normalized.empresaId,
        articuloId: mapped.id,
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
        zkongStoreId: normalized.zkongStoreId,
        priceTagBarCode: normalized.priceTagBarCode,
        zkongTemplateId: normalized.zkongTemplateId,
        zkongTemplateName: normalized.zkongTemplateName,
        syncStatus: normalized.syncStatus || 'pendiente'
      });
    } catch {
      // label upsert fallback
    }
  }

  return mapped;
}

async function updateArticulo(id, data) {
  const normalized = normalizeArticuloPatchInput(data);
  const row = await updateArticuloRecord(id, normalized);
  if (!row) {
    return null;
  }

  const mapped = mapArticulo(row);
  if (mapped.priceTagBarCode || mapped.productCode) {
    try {
      const { upsertLabelByEmpresaAndProductCode } = require('../labels/label.repository');
      await upsertLabelByEmpresaAndProductCode({
        empresaId: mapped.empresaId,
        articuloId: mapped.id,
        productCode: mapped.productCode,
        productSku: mapped.productSku,
        itemTitle: mapped.itemTitle,
        promotionText: mapped.promotionText,
        barCode: mapped.barCode,
        originalPrice: mapped.originalPrice,
        price: mapped.price,
        unitName: mapped.unitName,
        attrCategory: mapped.attrCategory,
        attrName: mapped.attrName,
        custFeature1: mapped.custFeature1,
        custFeature2: mapped.custFeature2,
        zkongStoreId: mapped.zkongStoreId,
        priceTagBarCode: mapped.priceTagBarCode,
        zkongTemplateId: mapped.zkongTemplateId,
        zkongTemplateName: mapped.zkongTemplateName,
        syncStatus: mapped.syncStatus || 'pendiente'
      });
    } catch {
      // label upsert fallback
    }
  }

  return mapped;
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

function toNumericText(value) {
  const text = toNullableString(value);
  return text && /^\d+$/.test(text) ? text : null;
}

function normalizeComparableText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function hasArticuloDifferences(existing = {}, normalized = {}, context = {}) {
  const expected = {
    productCode: normalizeComparableText(normalized.productCode),
    productSku: normalizeComparableText(normalized.productSku),
    itemTitle: normalizeComparableText(normalized.itemTitle),
    promotionText: normalizeComparableText(normalized.promotionText),
    barCode: normalizeComparableText(normalized.barCode),
    originalPrice: normalizeComparableText(normalized.originalPrice),
    price: normalizeComparableText(normalized.price),
    unitName: normalized.unitName !== null && normalized.unitName !== undefined && normalized.unitName !== '' ? Number(normalized.unitName) : null,
    attrCategory: normalizeComparableText(normalized.attrCategory),
    attrName: normalizeComparableText(normalized.attrName),
    custFeature1: normalizeComparableText(normalized.custFeature1),
    custFeature2: normalizeComparableText(normalized.custFeature2),
    custFeature3: normalizeComparableText(normalized.custFeature3),
    custFeature4: normalizeComparableText(normalized.custFeature4),
    custFeature5: normalizeComparableText(normalized.custFeature5),
    custFeature6: normalizeComparableText(normalized.custFeature6),
    custFeature7: normalizeComparableText(normalized.custFeature7),
    custFeature8: normalizeComparableText(normalized.custFeature8),
    custFeature9: normalizeComparableText(normalized.custFeature9),
    custFeature10: normalizeComparableText(normalized.custFeature10),
    custFeature11: normalizeComparableText(normalized.custFeature11),
    custFeature12: normalizeComparableText(normalized.custFeature12),
    zkongStoreId: normalizeComparableText(normalized.zkongStoreId || context.zkongStoreId),
    priceTagBarCode: normalizeComparableText(normalized.priceTagBarCode),
    zkongTemplateId: normalized.zkongTemplateId !== null && normalized.zkongTemplateId !== undefined && normalized.zkongTemplateId !== ''
      ? Number(normalized.zkongTemplateId)
      : null,
    zkongTemplateName: normalizeComparableText(normalized.zkongTemplateName),
    syncStatus: 'sincronizado',
    activo: true
  };

  const current = {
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
    custFeature3: normalizeComparableText(existing.custFeature3),
    custFeature4: normalizeComparableText(existing.custFeature4),
    custFeature5: normalizeComparableText(existing.custFeature5),
    custFeature6: normalizeComparableText(existing.custFeature6),
    custFeature7: normalizeComparableText(existing.custFeature7),
    custFeature8: normalizeComparableText(existing.custFeature8),
    custFeature9: normalizeComparableText(existing.custFeature9),
    custFeature10: normalizeComparableText(existing.custFeature10),
    custFeature11: normalizeComparableText(existing.custFeature11),
    custFeature12: normalizeComparableText(existing.custFeature12),
    zkongStoreId: normalizeComparableText(existing.zkongStoreId),
    priceTagBarCode: normalizeComparableText(existing.priceTagBarCode),
    zkongTemplateId: existing.zkongTemplateId !== null && existing.zkongTemplateId !== undefined && existing.zkongTemplateId !== ''
      ? Number(existing.zkongTemplateId)
      : null,
    zkongTemplateName: normalizeComparableText(existing.zkongTemplateName),
    syncStatus: normalizeComparableText(existing.syncStatus) || 'pendiente',
    activo: existing.activo !== false
  };

  const fields = Object.keys(expected);
  return fields.some((field) => expected[field] !== current[field]);
}

function buildItemFromZkong(item = {}, context = {}) {
  const productCode = toNullableString(item.productCode || item.barCode || item.productSku);
  if (!productCode) {
    return null;
  }

  return {
    empresaId: context.empresaId,
    productCode,
    productSku: toNullableString(item.productSku || item.barCode || productCode),
    itemTitle: toNullableString(item.itemTitle || productCode),
    promotionText: toNullableString(item.promotionText),
    barCode: toNullableString(item.barCode || item.productSku || productCode),
    originalPrice: item.originalPrice !== null && item.originalPrice !== undefined ? String(item.originalPrice) : null,
    price: item.price !== null && item.price !== undefined ? String(item.price) : null,
    unitName: item.unitName !== null && item.unitName !== undefined && item.unitName !== '' ? Number(item.unitName) : null,
    attrCategory: toNullableString(item.attrCategory),
    attrName: toNullableString(item.attrName),
    custFeature1: toNullableString(item.custFeature1 || context.empresaNombre),
    custFeature2: toNullableString(item.custFeature2 || context.tiendaNombre),
    custFeature3: toNullableString(item.custFeature3),
    custFeature4: toNullableString(item.custFeature4),
    custFeature5: toNullableString(item.custFeature5),
    custFeature6: toNullableString(item.custFeature6),
    custFeature7: toNullableString(item.custFeature7),
    custFeature8: toNullableString(item.custFeature8),
    custFeature9: toNullableString(item.custFeature9),
    custFeature10: toNullableString(item.custFeature10),
    custFeature11: toNullableString(item.custFeature11),
    custFeature12: toNullableString(item.custFeature12),
    syncStatus: 'sincronizado',
    zkongStoreId: toNullableString(context.zkongStoreId),
    priceTagBarCode: toNullableString(item.priceTagBarCode || item.priceTagCode),
    zkongTemplateId: item.templateId !== undefined && item.templateId !== null ? Number(item.templateId) : null,
    zkongTemplateName: toNullableString(item.templateName || null),
    source: 'zkong',
    fechaSincronizacion: new Date().toISOString(),
    activo: true
  };
}

async function resolveZkongStoresByEmpresa(empresaId, tiendaId = null) {
  const stores = await listTiendas(empresaId);
  const scopedStores = tiendaId ? stores.filter((store) => store.id === tiendaId) : stores;
  let zkongStores = scopedStores.filter((store) => Boolean(toNumericText(store.zkongStoreId)));

  if (zkongStores.length === 0) {
    const empresa = await getEmpresa(empresaId);
    if (empresa && toNumericText(empresa.zkongStoreId)) {
      zkongStores = [{
        id: null,
        nombre: empresa.nombre,
        zkongStoreId: empresa.zkongStoreId
      }];
    }
  }

  if (zkongStores.length === 0) {
    throw new Error('No local stores with numeric zkongStoreId were found for this company context.');
  }

  return zkongStores;
}

async function listArticulosFromZkong(options = {}) {
  const empresaId = options?.empresaId || null;
  const tiendaId = options?.tiendaId || null;

  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  const empresa = await getEmpresa(empresaId);
  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  const stores = await resolveZkongStoresByEmpresa(empresaId, tiendaId);
  const merged = new Map();

  for (const store of stores) {
    const remoteItems = await listZkongItems(options?.credentials || {}, {
      storeId: String(store.zkongStoreId),
      size: options?.size,
      maxPages: options?.maxPages
    }, null, options?.authFn || null);

    for (const item of remoteItems) {
      const normalized = buildItemFromZkong(item, {
        empresaId,
        empresaNombre: empresa.nombre,
        tiendaNombre: store.nombre,
        zkongStoreId: store.zkongStoreId
      });

      if (!normalized) {
        continue;
      }

      merged.set(normalized.productCode, {
        id: `zkong:${empresaId}:${normalized.productCode}`,
        empresaId,
        empresaNombre: empresa.nombre,
        ...normalized,
        isLocal: false
      });
    }
  }

  return Array.from(merged.values());
}

async function syncArticulosFromZkongToLocal(options = {}) {
  const empresaId = options?.empresaId || null;
  const tiendaId = options?.tiendaId || null;

  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  const empresa = await getEmpresa(empresaId);
  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  const stores = await resolveZkongStoresByEmpresa(empresaId, tiendaId);
  const localItems = await listArticulos(empresaId);
  const synced = [];
  const remoteKeys = new Set();
  const scopedStoreIds = new Set(stores.map((store) => String(store.zkongStoreId)));
  const byProductCode = new Map(localItems.map((item) => [item.productCode, item]));
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let deactivated = 0;
  let skipped = 0;

  for (const store of stores) {
    const remoteItems = await listZkongItems(options?.credentials || {}, {
      storeId: String(store.zkongStoreId),
      size: options?.size,
      maxPages: options?.maxPages
    }, null, options?.authFn || null);

    for (const item of remoteItems) {
      const normalized = buildItemFromZkong(item, {
        empresaId,
        empresaNombre: empresa.nombre,
        tiendaNombre: store.nombre,
        zkongStoreId: store.zkongStoreId
      });

      if (!normalized) {
        skipped += 1;
        continue;
      }

      remoteKeys.add(normalized.productCode);

      const existing = byProductCode.get(normalized.productCode) || null;
      if (existing && !hasArticuloDifferences(existing, normalized, { zkongStoreId: store.zkongStoreId })) {
        unchanged += 1;
        synced.push(existing);
        continue;
      }

      const saved = await upsertArticuloByEmpresaAndProductCode(normalized);
      if (!saved) {
        skipped += 1;
        continue;
      }

      const mapped = mapArticulo(saved);
      synced.push(mapped);
      byProductCode.set(mapped.productCode, mapped);
      if (existing) {
        updated += 1;
      } else {
        created += 1;
      }
    }
  }

  const scopedLocals = localItems.filter((item) => scopedStoreIds.has(String(item.zkongStoreId || '')));
  for (const local of scopedLocals) {
    if (remoteKeys.has(local.productCode)) {
      continue;
    }

    if (local.syncStatus === 'desvinculada' || local.activo === false) {
      continue;
    }

    const deactivatedRow = await updateArticuloRecord(local.id, {
      syncStatus: 'desvinculada',
      activo: false,
      fechaSincronizacion: null
    });

    if (deactivatedRow) {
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
    createdOrUpdated: created + updated,
    skipped,
    items: synced
  };
}

function readRowValue(row = {}, aliases = []) {
  for (const key of aliases) {
    if (!Object.prototype.hasOwnProperty.call(row, key)) {
      continue;
    }

    const value = row[key];
    if (value === null || value === undefined) {
      continue;
    }

    const text = String(value).trim();
    if (text.length > 0) {
      return text;
    }
  }

  return null;
}

const IMPORT_PRODUCT_CODE_ALIASES = ['productCode', 'code', 'product_code'];

function normalizeImportRow(row = {}, empresaId) {
  const productCode = readRowValue(row, IMPORT_PRODUCT_CODE_ALIASES);
  if (!productCode) {
    return null;
  }

  const payload = normalizeArticuloInput({
    empresaId,
    productCode,
    productSku: readRowValue(row, ['productSku', 'sku', 'product_sku']),
    itemTitle: readRowValue(row, ['itemTitle', 'name', 'item_title']),
    promotionText: readRowValue(row, ['promotionText', 'description', 'promotion_text']),
    barCode: readRowValue(row, ['barCode', 'barcode', 'bar_code']),
    originalPrice: readRowValue(row, ['originalPrice', 'original_price']),
    price: readRowValue(row, ['price']),
    unitName: readRowValue(row, ['unitName', 'unit', 'unit_name']),
    attrCategory: readRowValue(row, ['attrCategory', 'attr_category']),
    attrName: readRowValue(row, ['attrName', 'attr_name']),
    custFeature1: readRowValue(row, ['custFeature1', 'cust_feature1']),
    custFeature2: readRowValue(row, ['custFeature2', 'cust_feature2']),
    custFeature3: readRowValue(row, ['custFeature3', 'cust_feature3', 'extendedField1', 'extended_field1', 'extendedField3', 'extended_field3']),
    custFeature4: readRowValue(row, ['custFeature4', 'cust_feature4', 'extendedField2', 'extended_field2', 'extendedField4', 'extended_field4']),
    custFeature5: readRowValue(row, ['custFeature5', 'cust_feature5', 'extendedField3', 'extended_field3', 'extendedField5', 'extended_field5']),
    custFeature6: readRowValue(row, ['custFeature6', 'cust_feature6', 'extendedField4', 'extended_field4', 'extendedField6', 'extended_field6']),
    custFeature7: readRowValue(row, ['custFeature7', 'cust_feature7', 'extendedField5', 'extended_field5', 'extendedField7', 'extended_field7']),
    custFeature8: readRowValue(row, ['custFeature8', 'cust_feature8', 'extendedField6', 'extended_field6', 'extendedField8', 'extended_field8']),
    custFeature9: readRowValue(row, ['custFeature9', 'cust_feature9', 'extendedField7', 'extended_field7', 'extendedField9', 'extended_field9']),
    custFeature10: readRowValue(row, ['custFeature10', 'cust_feature10', 'extendedField8', 'extended_field8', 'extendedField10', 'extended_field10']),
    custFeature11: readRowValue(row, ['custFeature11', 'cust_feature11', 'extendedField9', 'extended_field9', 'extendedField11', 'extended_field11']),
    custFeature12: readRowValue(row, ['custFeature12', 'cust_feature12', 'extendedField10', 'extended_field10', 'extendedField12', 'extended_field12']),
    zkongStoreId: readRowValue(row, ['zkongStoreId', 'storeIdZkong', 'storeId', 'zkong_store_id']),
    priceTagBarCode: readRowValue(row, ['priceTagBarCode', 'eslBarcode', 'priceTagCode', 'price_tag_bar_code']),
    zkongTemplateId: readRowValue(row, ['zkongTemplateId', 'templateId', 'zkong_template_id']),
    zkongTemplateName: readRowValue(row, ['zkongTemplateName', 'templateName', 'zkong_template_name']),
    syncStatus: readRowValue(row, ['syncStatus', 'sync_status']) || 'pendiente',
    source: 'local',
    activo: true
  });

  if (!payload.price && payload.originalPrice) {
    payload.price = payload.originalPrice;
  }

  if (!payload.originalPrice && payload.price) {
    payload.originalPrice = payload.price;
  }

  return payload;
}

async function importArticulosFromRows(options = {}) {
  const empresaId = options?.empresaId || null;
  const rows = Array.isArray(options?.rows) ? options.rows : [];
  const syncToZkong = Boolean(options?.syncToZkong);
  const syncFn = options?.syncFn || null;
  const authFn = options?.authFn || null;
  const credentials = options?.credentials || {};

  if (!empresaId) {
    throw new Error('empresaId is required');
  }

  if (rows.length === 0) {
    return {
      empresaId,
      processed: 0,
      imported: 0,
      synced: 0,
      failed: 0,
      skipped: 0,
      items: []
    };
  }

  const importedItems = [];
  const details = [];
  const onProgress = typeof options?.onProgress === 'function' ? options.onProgress : null;
  const collectItems = options?.collectItems !== false;
  let imported = 0;
  let synced = 0;
  let failed = 0;
  let skipped = 0;

  const reportProgress = () => {
    if (!onProgress) {
      return;
    }

    onProgress({ processed: imported + skipped + failed, imported, synced, failed, skipped, details });
  };

  for (const row of rows) {
    const normalized = normalizeImportRow(row, empresaId);
    if (!normalized) {
      skipped += 1;
      details.push({ productCode: null, operation: 'skipped', status: 'skipped', code: 'PRODUCT_CODE_MISSING', message: 'Row was skipped because Product Code is missing.' });
      reportProgress();
      continue;
    }

    // 1. Guardar/actualizar localmente primero
    let saved = await upsertArticuloByEmpresaAndProductCode(normalized);
    if (!saved) {
      failed += 1;
      details.push({ productCode: normalized.productCode, operation: 'upsert', status: 'error', code: 'ARTICLE_SAVE_FAILED', message: 'Unable to save the item locally.' });
      reportProgress();
      continue;
    }

    let mapped = mapArticulo(saved);
    let detail = { productCode: mapped.productCode, operation: 'upsert', status: 'success', code: null, message: 'Saved locally.' };

    // 2. Si trae etiqueta física, upsert local de la etiqueta
    if (normalized.priceTagBarCode) {
      try {
        const { upsertLabelByEmpresaAndProductCode } = require('../labels/label.repository');
        await upsertLabelByEmpresaAndProductCode({
          empresaId: normalized.empresaId,
          articuloId: mapped.id,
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
          zkongStoreId: normalized.zkongStoreId,
          priceTagBarCode: normalized.priceTagBarCode,
          zkongTemplateId: normalized.zkongTemplateId,
          zkongTemplateName: normalized.zkongTemplateName,
          syncStatus: mapped.syncStatus || 'pendiente'
        });
      } catch {
        // label upsert fallback
      }
    }

    // 3. Enviar a ZKong de uno en uno después de haberlo insertado localmente
    if (syncToZkong && syncFn) {
      try {
        await syncFn(mapped, credentials, null, authFn);
        saved = await updateArticuloRecord(mapped.id, {
          syncStatus: 'sincronizado',
          fechaSincronizacion: new Date().toISOString()
        });
        mapped = saved ? mapArticulo(saved) : mapped;
        synced += 1;
        detail = { productCode: mapped.productCode, operation: 'synced', status: 'success', code: null, message: 'Synced to ZKONG.' };

        if (mapped.priceTagBarCode) {
          try {
            const { upsertLabelByEmpresaAndProductCode } = require('../labels/label.repository');
            await upsertLabelByEmpresaAndProductCode({
              empresaId: mapped.empresaId,
              articuloId: mapped.id,
              productCode: mapped.productCode,
              syncStatus: 'sincronizado'
            });
          } catch {
            // ignore
          }
        }
      } catch (error) {
        saved = await updateArticuloRecord(mapped.id, {
          syncStatus: 'error',
          fechaSincronizacion: null
        });
        mapped = saved ? mapArticulo(saved) : mapped;
        failed += 1;
        detail = {
          productCode: mapped.productCode,
          operation: 'synced',
          status: 'error',
          code: error?.details?.providerCode ?? error?.code ?? 'ARTICLE_SYNC_FAILED',
          message: error?.details?.providerMessage || error?.message || 'ZKONG sync failed.'
        };
      }
    }

    imported += 1;
    details.push(detail);
    if (collectItems) {
      importedItems.push(mapped);
    }

    reportProgress();
  }

  return {
    empresaId,
    processed: rows.length,
    imported,
    synced,
    failed,
    skipped,
    details,
    items: importedItems
  };
}

/** Normalizes rows without persisting anything, used by the import dry-run. */
function previewArticuloImportRows(rows = [], empresaId) {
  return (rows || [])
    .map((row) => normalizeImportRow(row, empresaId))
    .filter(Boolean);
}

module.exports = {
  normalizeArticuloInput,
  normalizeArticuloPatchInput,
  mapArticulo,
  listArticulos,
  getArticulo,
  createArticulo,
  updateArticulo,
  deactivateArticulo,
  upsertArticuloFromLabel,
  listArticulosFromZkong,
  syncArticulosFromZkongToLocal,
  importArticulosFromRows,
  previewArticuloImportRows,
  IMPORT_PRODUCT_CODE_ALIASES
};

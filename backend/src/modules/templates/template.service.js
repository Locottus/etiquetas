const {
  findAllTemplates,
  upsertTemplateByTiendaAndTemplateId,
  findTemplateByTiendaAndTemplateId,
  createTemplateLabelBindingRecord,
  findTemplateLabelBindingsByLabelId
} = require('./template.repository');
const {
  listZkongTemplates,
  listZkongTemplateCategories,
  listZkongTemplateAttributes,
  bindZkongMultiTemplate
} = require('../providers/provider.service');
const { getEmpresa } = require('../empresas/empresa.service');
const { listTiendas, getTienda } = require('../tiendas/tienda.service');
const { getLabel, updateLabel } = require('../labels/label.service');
const { listArticulos, upsertArticuloFromLabel } = require('../articulos/articulo.service');

function asTextOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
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

function toNumericText(value) {
  const text = asTextOrNull(value);
  if (!text) {
    return null;
  }

  return /^\d+$/.test(text) ? text : null;
}

function mapTemplateRow(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    tiendaId: row.tienda_id,
    tiendaNombre: row.tienda_nombre ?? null,
    tiendaCodigo: row.tienda_codigo ?? null,
    zkongStoreId: row.zkong_store_id !== null && row.zkong_store_id !== undefined ? String(row.zkong_store_id) : null,
    templateId: row.template_id,
    templateName: row.template_name ?? null,
    sceneNumber: row.scene_number ?? null,
    hardwareType: row.hardware_type ?? null,
    templateSize: row.template_size ?? null,
    resolution: row.resolution ?? null,
    attrCategory: row.attr_category ?? null,
    attrName: row.attr_name ?? null,
    itemNum: row.item_num ?? null,
    isEnable: row.is_enable ?? null,
    payload: row.payload ?? {},
    activo: Boolean(row.activo),
    fechaSincronizacion: row.fecha_sincronizacion ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  };
}

function mapTemplateFromZkong(template = {}, context = {}) {
  const templateId = toIntegerOrNull(template?.id ?? template?.templateId);
  if (templateId === null) {
    return null;
  }

  return {
    empresaId: context.empresaId,
    empresaNombre: context.empresaNombre,
    tiendaId: context.tiendaId,
    tiendaNombre: context.tiendaNombre,
    tiendaCodigo: context.tiendaCodigo,
    zkongStoreId: String(context.zkongStoreId),
    templateId,
    templateName: asTextOrNull(template?.templateName ?? template?.templateNumber ?? null),
    sceneNumber: toIntegerOrNull(template?.sceneNumber),
    hardwareType: toIntegerOrNull(template?.hardwareType),
    templateSize: asTextOrNull(template?.size ?? null),
    resolution: asTextOrNull(template?.resolution ?? null),
    attrCategory: asTextOrNull(template?.attrCategory ?? null),
    attrName: asTextOrNull(template?.attrName ?? null),
    itemNum: toIntegerOrNull(template?.itemNum),
    isEnable: toIntegerOrNull(template?.isEnable ?? template?.flag),
    payload: template,
    activo: true,
    fechaSincronizacion: new Date().toISOString(),
    source: 'zkong'
  };
}

function mapTemplateBindingRow(row) {
  return {
    id: row.id,
    labelId: row.etiqueta_id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    tiendaId: row.tienda_id,
    tiendaNombre: row.tienda_nombre ?? null,
    zkongStoreId: row.zkong_store_id !== null && row.zkong_store_id !== undefined ? String(row.zkong_store_id) : null,
    templateId: row.template_id ?? null,
    templateName: row.template_name ?? null,
    sceneNumber: row.scene_number ?? null,
    operation: row.operation,
    status: row.status,
    priceTagCode: row.price_tag_code ?? null,
    itemBarCode: row.item_bar_code ?? null,
    productCodes: Array.isArray(row.product_codes) ? row.product_codes : [],
    providerCode: row.provider_code ?? null,
    providerMessage: row.provider_message ?? null,
    providerPayload: row.provider_payload ?? null,
    errorCode: row.error_code ?? null,
    errorMessage: row.error_message ?? null,
    createdBy: row.created_by ?? null,
    createdAt: row.fecha_creacion
  };
}

async function resolveZkongEnabledStores(empresaId, tiendaId = null) {
  const stores = await listTiendas(empresaId);
  const scoped = tiendaId ? stores.filter((store) => store.id === tiendaId) : stores;

  const enabled = scoped.filter((store) => Boolean(toNumericText(store?.zkongStoreId)));
  if (enabled.length === 0) {
    throw new Error('No local stores with numeric zkongStoreId were found for this company context.');
  }

  return enabled;
}

async function listTemplates(empresaId = null, tiendaId = null) {
  const rows = await findAllTemplates(empresaId, tiendaId);
  return rows.map(mapTemplateRow);
}

async function listTemplatesFromZkong(options = {}) {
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
  const merged = new Map();

  for (const store of stores) {
    const remote = await listZkongTemplates(credentials, {
      storeId: String(store.zkongStoreId),
      page: options?.page,
      size: options?.size,
      sceneNumber: options?.sceneNumber,
      hardwareType: options?.hardwareType,
      templateSize: options?.templateSize
    }, null, options?.authFn || null);

    for (const template of remote.content || []) {
      const normalized = mapTemplateFromZkong(template, {
        empresaId,
        empresaNombre: empresa.nombre,
        tiendaId: store.id,
        tiendaNombre: store.nombre,
        tiendaCodigo: store.codigo,
        zkongStoreId: store.zkongStoreId
      });

      if (!normalized) {
        continue;
      }

      merged.set(`${store.id}:${normalized.templateId}`, {
        ...normalized,
        id: `zkong:${store.id}:${normalized.templateId}`,
        isLocal: false
      });
    }
  }

  return Array.from(merged.values());
}

async function syncTemplatesFromZkongToLocal(options = {}) {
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
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const templates = [];

  for (const store of stores) {
    const remote = await listZkongTemplates(credentials, {
      storeId: String(store.zkongStoreId),
      page: options?.page,
      size: options?.size,
      sceneNumber: options?.sceneNumber,
      hardwareType: options?.hardwareType,
      templateSize: options?.templateSize
    }, null, options?.authFn || null);

    for (const template of remote.content || []) {
      const normalized = mapTemplateFromZkong(template, {
        empresaId,
        empresaNombre: empresa.nombre,
        tiendaId: store.id,
        tiendaNombre: store.nombre,
        tiendaCodigo: store.codigo,
        zkongStoreId: store.zkongStoreId
      });

      if (!normalized) {
        skipped += 1;
        continue;
      }

      const existing = await findTemplateByTiendaAndTemplateId(store.id, normalized.templateId);
      const saved = await upsertTemplateByTiendaAndTemplateId({
        empresaId,
        tiendaId: store.id,
        zkongStoreId: Number(store.zkongStoreId),
        templateId: normalized.templateId,
        templateName: normalized.templateName,
        sceneNumber: normalized.sceneNumber,
        hardwareType: normalized.hardwareType,
        templateSize: normalized.templateSize,
        resolution: normalized.resolution,
        attrCategory: normalized.attrCategory,
        attrName: normalized.attrName,
        itemNum: normalized.itemNum,
        isEnable: normalized.isEnable,
        payload: normalized.payload,
        activo: true,
        fechaSincronizacion: normalized.fechaSincronizacion
      });

      if (!saved) {
        skipped += 1;
        continue;
      }

      templates.push(mapTemplateRow({
        ...saved,
        empresa_nombre: empresa.nombre,
        tienda_nombre: store.nombre,
        tienda_codigo: store.codigo
      }));

      if (existing) {
        updated += 1;
      } else {
        created += 1;
      }
    }
  }

  return {
    empresaId,
    tiendaId,
    storesProcessed: stores.length,
    processed: created + updated + skipped,
    created,
    updated,
    skipped,
    templates
  };
}

async function getTemplateCategoriesFromZkong(credentials = {}, authFn = null) {
  return listZkongTemplateCategories(credentials, null, authFn || null);
}

async function getTemplateAttributesFromZkong(credentials = {}, authFn = null) {
  return listZkongTemplateAttributes(credentials, null, authFn || null);
}

async function createTemplateBindingHistoryEvent(data = {}) {
  if (!data?.labelId) {
    throw new Error('labelId is required for template binding history event');
  }

  const saved = await createTemplateLabelBindingRecord({
    labelId: data.labelId,
    empresaId: data.empresaId ?? null,
    tiendaId: data.tiendaId ?? null,
    zkongStoreId: data.zkongStoreId ?? null,
    templateId: data.templateId ?? null,
    templateName: data.templateName ?? null,
    sceneNumber: data.sceneNumber ?? null,
    operation: data.operation || 'bind_template',
    status: data.status || 'success',
    priceTagCode: data.priceTagCode ?? null,
    itemBarCode: data.itemBarCode ?? null,
    productCodes: Array.isArray(data.productCodes) ? data.productCodes : [],
    providerCode: data.providerCode ?? null,
    providerMessage: data.providerMessage ?? null,
    providerPayload: data.providerPayload ?? null,
    errorCode: data.errorCode ?? null,
    errorMessage: data.errorMessage ?? null,
    createdBy: data.createdBy ?? null
  });

  return saved ? mapTemplateBindingRow(saved) : null;
}

async function listTemplateBindingHistoryByLabel(labelId, limit = 30) {
  if (!labelId) {
    throw new Error('labelId is required');
  }

  const rows = await findTemplateLabelBindingsByLabelId(labelId, limit);
  return rows.map(mapTemplateBindingRow);
}

async function bindTemplateToLabel(options = {}) {
  const labelId = options?.labelId || null;
  if (!labelId) {
    throw new Error('labelId is required');
  }

  const templateId = toIntegerOrNull(options?.templateId);
  if (!templateId) {
    throw new Error('templateId is required');
  }

  const label = await getLabel(labelId);
  if (!label) {
    throw new Error('Label not found');
  }

  if (!label.tiendaId) {
    throw new Error('Label has no local store assigned');
  }

  const tienda = await getTienda(label.tiendaId);
  const storeId = toNumericText(options?.storeId || label.zkongStoreId || tienda?.zkongStoreId);
  if (!storeId) {
    throw new Error('A numeric zkong store id is required to bind template');
  }

  const priceTagCode = asTextOrNull(options?.priceTagCode || label.priceTagBarCode);
  if (!priceTagCode) {
    throw new Error('priceTagCode is required (set priceTagBarCode in label first)');
  }

  const productCodes = Array.isArray(options?.productCodes)
    ? Array.from(new Set(options.productCodes.map((code) => asTextOrNull(code)).filter(Boolean)))
    : [];

  const fallbackProductCode = asTextOrNull(label.productCode);
  const resolvedCodes = productCodes.length > 0
    ? productCodes
    : (fallbackProductCode ? [fallbackProductCode] : []);

  if (resolvedCodes.length === 0) {
    throw new Error('At least one product code is required for bind');
  }

  if (!label.empresaId) {
    throw new Error('Label has no company assigned');
  }

  const companyProducts = await listArticulos(label.empresaId);
  const activeProductCodes = new Set(
    companyProducts
      .filter((product) => product.activo)
      .map((product) => asTextOrNull(product.productCode))
      .filter(Boolean)
  );
  const missingProductCodes = resolvedCodes.filter((code) => !activeProductCodes.has(code));
  if (missingProductCodes.length > 0) {
    const error = new Error(`Products not found in the company catalog: ${missingProductCodes.join(', ')}`);
    error.code = 'TEMPLATE_PRODUCTS_NOT_FOUND';
    throw error;
  }

  const localTemplates = await listTemplates(label.empresaId, label.tiendaId);
  const matchingTemplate = localTemplates.find((item) => Number(item.templateId) === Number(templateId)) || null;

  if (!matchingTemplate) {
    throw new Error('Template must be synchronized locally before binding. Run templates sync first.');
  }

  const sceneNumber = Number(matchingTemplate.sceneNumber || 0);
  if (sceneNumber !== 4 && sceneNumber !== 1) {
    throw new Error('Template scene is not supported for binding in this flow (supported: 1 single, 4 multi).');
  }

  if (sceneNumber === 4 && resolvedCodes.length > 10) {
    throw new Error('bindMulti accepts up to 10 product codes per request.');
  }

  const templateItemLimit = toIntegerOrNull(matchingTemplate.itemNum);
  if (sceneNumber === 4 && templateItemLimit && resolvedCodes.length > templateItemLimit) {
    throw new Error(`Selected template accepts up to ${templateItemLimit} product codes.`);
  }

  if (sceneNumber === 1 && resolvedCodes.length !== 1) {
    throw new Error('Single-product template binding requires exactly one product code.');
  }

  // Template-link semantics in ZKONG depend on sending templateId explicitly.
  // Use bindMulti for both scene 4 and scene 1 (single item) to guarantee relation.
  const itemOrders = resolvedCodes.map((itemCode, index) => ({
    itemCode,
    order: index + 1
  }));

  const bindResponse = await bindZkongMultiTemplate(options?.credentials || {}, {
    storeId,
    priceTagCode,
    templateId,
    shelfNum: asTextOrNull(options?.shelfNum) || '',
    itemOrders
  }, {}, null, options?.authFn || null);

  await updateLabel(label.id, {
    zkongTemplateId: templateId,
    zkongTemplateName: matchingTemplate?.templateName || asTextOrNull(options?.templateName) || null,
    syncStatus: 'sincronizado'
  });

  await createTemplateBindingHistoryEvent({
    labelId: label.id,
    empresaId: label.empresaId,
    tiendaId: label.tiendaId,
    zkongStoreId: storeId,
    templateId,
    templateName: matchingTemplate?.templateName || asTextOrNull(options?.templateName) || null,
    sceneNumber,
    operation: 'bind_template',
    status: 'success',
    priceTagCode,
    itemBarCode: sceneNumber === 1 ? resolvedCodes[0] : null,
    productCodes: resolvedCodes,
    providerCode: bindResponse?.code ?? null,
    providerMessage: bindResponse?.message ?? null,
    providerPayload: bindResponse ?? null,
    createdBy: options?.createdBy || null
  });

  if (fallbackProductCode) {
    await upsertArticuloFromLabel({
      empresaId: label.empresaId,
      productCode: fallbackProductCode,
      productSku: label.productSku,
      itemTitle: label.itemTitle,
      promotionText: label.promotionText,
      barCode: label.barCode,
      originalPrice: label.originalPrice,
      price: label.price,
      unitName: label.unitName,
      attrCategory: label.attrCategory,
      attrName: label.attrName,
      custFeature1: label.custFeature1,
      custFeature2: label.custFeature2,
      zkongStoreId: label.zkongStoreId,
      priceTagBarCode: label.priceTagBarCode,
      zkongTemplateId: templateId,
      zkongTemplateName: matchingTemplate?.templateName || asTextOrNull(options?.templateName) || null,
      activo: true
    });
  }

  return {
    labelId: label.id,
    templateId,
    templateName: matchingTemplate?.templateName || asTextOrNull(options?.templateName) || null,
    sceneNumber,
    productCodes: resolvedCodes,
    bindResponse
  };
}

module.exports = {
  listTemplates,
  listTemplatesFromZkong,
  syncTemplatesFromZkongToLocal,
  getTemplateCategoriesFromZkong,
  getTemplateAttributesFromZkong,
  bindTemplateToLabel,
  createTemplateBindingHistoryEvent,
  listTemplateBindingHistoryByLabel
};

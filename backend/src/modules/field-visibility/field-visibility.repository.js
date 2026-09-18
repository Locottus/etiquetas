const { query } = require('../../config/database');
const { randomUUID } = require('crypto');

const DEFAULT_COMPONENTS = {
  products: [
    'productCode',
    'productSku',
    'barCode',
    'itemTitle',
    'price',
    'originalPrice',
    'promotionText',
    'attrCategory',
    'attrName',
    'priceTagBarCode',
    'productImage',
    'multiProductCombo',
    'custFeature3',
    'custFeature4',
    'custFeature5',
    'custFeature6',
    'custFeature7',
    'custFeature8',
    'custFeature9',
    'custFeature10',
    'custFeature11',
    'custFeature12'
  ],
  labels: [
    'productCode',
    'productSku',
    'barCode',
    'itemTitle',
    'promotionText',
    'originalPrice',
    'price',
    'syncStatus',
    'tiendaId',
    'zkongStoreId',
    'priceTagBarCode',
    'productImage'
  ],
  dashboard: ['userInfo', 'companyInfo'],
  stores: ['storeName', 'storeAddress', 'storeId', 'externalStoreId', 'contact', 'status', 'syncButton'],
  users: ['userList', 'userEmail', 'userRole', 'userCompany', 'userAdmin', 'userStatus'],
  settings: ['account', 'password', 'baseUrl', 'language', 'storeId'],
  audit: ['title', 'message'],
  handheld: [
    'productSection',
    'productManualCode',
    'scanProductButton',
    'labelSection',
    'labelManualCode',
    'scanLabelButton',
    'syncButton',
    'unbindButton',
    'catalogState',
    'diagnostics'
  ],
  files: [
    'barcode',
    'barCode',
    'picNum',
    'picIndexes',
    'modelColor',
    'modelSize',
    'picSize',
    'itemTitle',
    'parseAlgorithm',
    'pictureBarCode',
    'productBarcode',
    'deleteBarcode'
  ]
};

function normalizeComponent(value) {
  return Object.prototype.hasOwnProperty.call(DEFAULT_COMPONENTS, value) ? value : null;
}

function createCatalogForComponent({ component, fields, overrides = {} }) {
  const normalizedComponent = normalizeComponent(component);
  if (!normalizedComponent) {
    return [];
  }

  const sourceFields = Array.isArray(fields) && fields.length > 0 ? fields : DEFAULT_COMPONENTS[normalizedComponent];

  return sourceFields.map((campo) => ({
    campo,
    visible: resolveFieldVisibility({
      defaultVisibility: { [campo]: true },
      overrides,
      field: campo
    })
  }));
}

function resolveFieldVisibility({ defaultVisibility = {}, overrides = {}, field }) {
  if (!field) {
    return true;
  }

  if (Object.prototype.hasOwnProperty.call(overrides, field)) {
    return Boolean(overrides[field]);
  }

  return Boolean(defaultVisibility[field] ?? true);
}

async function listFieldVisibilitySettings({ empresaId, componente }) {
  const normalizedComponente = normalizeComponent(componente);

  if (!normalizedComponente) {
    return [];
  }

  const result = await query(
    `
      SELECT id, empresa_id, componente, campo, visible, fecha_creacion, fecha_actualizacion
      FROM campo_visibilidad_personalizada
      WHERE empresa_id = $1 AND componente = $2
      ORDER BY campo ASC
    `,
    [empresaId, normalizedComponente]
  );

  return result.rows;
}

async function findFieldVisibilitySetting({ empresaId, componente, campo }) {
  const normalizedComponente = normalizeComponent(componente);
  if (!normalizedComponente) {
    return null;
  }

  const result = await query(
    `
      SELECT id, empresa_id, componente, campo, visible, fecha_creacion, fecha_actualizacion
      FROM campo_visibilidad_personalizada
      WHERE empresa_id = $1 AND componente = $2 AND campo = $3
      LIMIT 1
    `,
    [empresaId, normalizedComponente, campo]
  );

  return result.rows[0] ?? null;
}

async function upsertFieldVisibilitySetting({ empresaId, componente, campo, visible }) {
  const normalizedComponente = normalizeComponent(componente);
  if (!normalizedComponente) {
    throw new Error('Invalid componente');
  }

  const existing = await findFieldVisibilitySetting({ empresaId, componente: normalizedComponente, campo });

  if (existing) {
    const result = await query(
      `
        UPDATE campo_visibilidad_personalizada
        SET visible = $1,
            fecha_actualizacion = NOW()
        WHERE id = $2
        RETURNING id, empresa_id, componente, campo, visible, fecha_creacion, fecha_actualizacion
      `,
      [Boolean(visible), existing.id]
    );

    return result.rows[0];
  }

  const result = await query(
    `
      INSERT INTO campo_visibilidad_personalizada (
        id,
        empresa_id,
        componente,
        campo,
        visible,
        fecha_creacion,
        fecha_actualizacion
      ) VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
      RETURNING id, empresa_id, componente, campo, visible, fecha_creacion, fecha_actualizacion
    `,
    [randomUUID(), empresaId, normalizedComponente, campo, Boolean(visible)]
  );

  return result.rows[0];
}

module.exports = {
  DEFAULT_COMPONENTS,
  normalizeComponent,
  resolveFieldVisibility,
  createCatalogForComponent,
  listFieldVisibilitySettings,
  findFieldVisibilitySetting,
  upsertFieldVisibilitySetting
};

const {
  DEFAULT_COMPONENTS,
  normalizeComponent,
  resolveFieldVisibility,
  createCatalogForComponent,
  listFieldVisibilitySettings,
  upsertFieldVisibilitySetting
} = require('./field-visibility.repository');

function buildComponentFieldCatalog({ empresaId, componente, fields, overrides = {} }) {
  const normalizedComponente = normalizeComponent(componente);
  if (!normalizedComponente) {
    return [];
  }

  const sourceFields = Array.isArray(fields) && fields.length > 0 ? fields : DEFAULT_COMPONENTS[normalizedComponente];
  return sourceFields.map((campo) => ({
    campo,
    visible: resolveFieldVisibility({
      defaultVisibility: Object.fromEntries(sourceFields.map((item) => [item, true])),
      overrides,
      field: campo
    })
  }));
}

async function getFieldVisibilityCatalog({ empresaId, componente }) {
  const normalizedComponente = normalizeComponent(componente);
  if (!normalizedComponente) {
    return { empresaId, componente: null, fields: [] };
  }

  const rows = await listFieldVisibilitySettings({ empresaId, componente: normalizedComponente });
  const overrideMap = Object.fromEntries(rows.map((row) => [row.campo, row.visible]));
  const catalog = createCatalogForComponent({
    component: normalizedComponente,
    fields: DEFAULT_COMPONENTS[normalizedComponente],
    overrides: overrideMap
  });

  return {
    empresaId,
    componente: normalizedComponente,
    fields: catalog
  };
}

async function setFieldVisibility({ empresaId, componente, campo, visible }) {
  if (!empresaId || !campo) {
    throw new Error('empresaId and campo are required');
  }

  const normalizedComponente = normalizeComponent(componente);
  if (!normalizedComponente) {
    throw new Error('Invalid componente');
  }

  const result = await upsertFieldVisibilitySetting({
    empresaId,
    componente: normalizedComponente,
    campo,
    visible
  });

  return {
    id: result.id,
    empresaId: result.empresa_id,
    componente: result.componente,
    campo: result.campo,
    visible: result.visible,
    fechaCreacion: result.fecha_creacion,
    fechaActualizacion: result.fecha_actualizacion
  };
}

module.exports = {
  buildComponentFieldCatalog,
  getFieldVisibilityCatalog,
  setFieldVisibility,
  resolveFieldVisibility,
  createCatalogForComponent
};

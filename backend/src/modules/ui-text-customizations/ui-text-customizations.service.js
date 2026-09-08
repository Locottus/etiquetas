const {
  listUiTextCustomizations,
  getUiTextCustomizationById,
  findUiTextCustomization,
  createOrUpdateUiTextCustomization,
  deleteUiTextCustomization,
  cloneUiTextCustomizations
} = require('./ui-text-customizations.repository');
const fs = require('fs');
const path = require('path');
const { promises: fsPromises } = require('fs');

const CATALOG_ADMIN_PATH = path.join(__dirname, 'catalog-keys.administrator.json');
const CATALOG_CUSTOMER_PATH = path.join(__dirname, 'catalog-keys.customer.json');
const FRONT_ADMIN_LOCALIZATION_PATH = path.resolve(__dirname, '../../../../frontend-administrator/src/app/core/services/localization.service.ts');
const FRONT_CUSTOMER_LOCALIZATION_PATH = path.resolve(__dirname, '../../../../frontend-customer/src/app/core/services/localization.service.ts');

let adminCatalogKeys = [];
let customerCatalogKeys = [];

const VALID_PORTALS = ['customer', 'administrator'];
const VALID_IDIOMAS = ['en', 'es', 'fr', 'pt'];
const VALID_MODULES = ['labels', 'products', 'stores', 'dashboard', 'files'];
const HTML_TAG_PATTERN = /<\s*([a-zA-Z][\w-]*)(?:\s[^>]*)?>|<\s*\/\s*[a-zA-Z][\w-]*\s*>/;

function normalizeCatalogKeys(keys) {
  if (!Array.isArray(keys)) {
    return [];
  }

  return [...new Set(keys
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0))].sort((a, b) => a.localeCompare(b));
}

function loadCatalogKeysFromDisk(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return normalizeCatalogKeys(JSON.parse(content));
  } catch {
    return [];
  }
}

function refreshCatalogKeysCache() {
  adminCatalogKeys = loadCatalogKeysFromDisk(CATALOG_ADMIN_PATH);
  customerCatalogKeys = loadCatalogKeysFromDisk(CATALOG_CUSTOMER_PATH);
}

function extractEnBlockKeys(content) {
  const enMatch = /\ben\s*:\s*\{/.exec(content);
  if (!enMatch) {
    return [];
  }

  const blockStart = content.indexOf('{', enMatch.index);
  if (blockStart < 0) {
    return [];
  }

  let depth = 0;
  let blockEnd = -1;

  for (let index = blockStart; index < content.length; index += 1) {
    const char = content[index];
    if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        blockEnd = index;
        break;
      }
    }
  }

  if (blockEnd <= blockStart) {
    return [];
  }

  const enBlock = content.slice(blockStart + 1, blockEnd);
  const keys = [...enBlock.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map((match) => match[1]);
  return normalizeCatalogKeys(keys);
}

async function extractEnKeysFromLocalizationFile(filePath) {
  const content = await fsPromises.readFile(filePath, 'utf8');
  return extractEnBlockKeys(content);
}

refreshCatalogKeysCache();

function normalizePortal(value) {
  return VALID_PORTALS.includes(value) ? value : null;
}

function normalizeIdioma(value) {
  return VALID_IDIOMAS.includes(value) ? value : null;
}

function normalizeModulo(value) {
  return VALID_MODULES.includes(value) ? value : null;
}

function validateUiTextCustomizationInput({
  empresaId,
  portal,
  idioma,
  modulo,
  clave,
  texto,
  baseText = ''
}) {
  const errors = [];

  if (!empresaId || !/^[0-9a-fA-F-]{36}$/.test(empresaId)) {
    errors.push({ field: 'empresaId', message: 'empresaId must be a valid UUID' });
  }

  const normalizedPortal = normalizePortal(portal);
  if (!normalizedPortal) {
    errors.push({ field: 'portal', message: 'Invalid portal' });
  }

  const normalizedIdioma = normalizeIdioma(idioma);
  if (!normalizedIdioma) {
    errors.push({ field: 'idioma', message: 'Invalid idioma' });
  }

  const normalizedModulo = normalizeModulo(modulo);
  if (!normalizedModulo) {
    errors.push({ field: 'modulo', message: 'Invalid modulo' });
  }

  if (!clave || typeof clave !== 'string' || clave.trim().length === 0) {
    errors.push({ field: 'clave', message: 'clave is required' });
  }

  if (typeof texto !== 'string' || texto.trim().length === 0) {
    errors.push({ field: 'texto', message: 'texto is required' });
  }

  if (typeof texto === 'string' && texto.length > 500) {
    errors.push({ field: 'texto', message: 'texto must be 500 characters or fewer' });
  }

  if (typeof texto === 'string' && HTML_TAG_PATTERN.test(texto)) {
    errors.push({ field: 'texto', message: 'HTML is not allowed in custom UI text' });
  }

  if (typeof baseText === 'string' && typeof texto === 'string') {
    const basePlaceholders = [...baseText.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
    const customPlaceholders = [...texto.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
    const missing = basePlaceholders.filter((placeholder) => !customPlaceholders.includes(placeholder));
    const extra = customPlaceholders.filter((placeholder) => !basePlaceholders.includes(placeholder));

    if (missing.length > 0 || extra.length > 0) {
      errors.push({ field: 'texto', message: 'Text placeholders must match the base translation exactly' });
    }
  }

  return {
    success: errors.length === 0,
    errors,
    data: {
      empresaId,
      portal: normalizedPortal,
      idioma: normalizedIdioma,
      modulo: normalizedModulo,
      clave: clave?.trim(),
      texto: texto?.trim()
    }
  };
}

function resolveUiTextCustomization({ baseCatalog = {}, overrides = {}, key }) {
  if (!key) {
    return undefined;
  }

  if (Object.prototype.hasOwnProperty.call(overrides, key)) {
    return overrides[key];
  }

  return baseCatalog[key];
}

function getAllowedPortalModules(portal) {
  const normalizedPortal = normalizePortal(portal);
  if (!normalizedPortal) {
    return [];
  }

  return [...VALID_MODULES];
}

function getCatalogKeysForPortal(portal) {
  const normalizedPortal = normalizePortal(portal);
  if (normalizedPortal === 'administrator') {
    return [...adminCatalogKeys];
  }

  if (normalizedPortal === 'customer') {
    return [...customerCatalogKeys];
  }

  return [];
}

async function rebuildCatalogFromFrontends() {
  const [adminKeys, customerKeys] = await Promise.all([
    extractEnKeysFromLocalizationFile(FRONT_ADMIN_LOCALIZATION_PATH),
    extractEnKeysFromLocalizationFile(FRONT_CUSTOMER_LOCALIZATION_PATH)
  ]);

  await Promise.all([
    fsPromises.writeFile(CATALOG_ADMIN_PATH, `${JSON.stringify(adminKeys, null, 2)}\n`, 'utf8'),
    fsPromises.writeFile(CATALOG_CUSTOMER_PATH, `${JSON.stringify(customerKeys, null, 2)}\n`, 'utf8')
  ]);

  adminCatalogKeys = adminKeys;
  customerCatalogKeys = customerKeys;

  return {
    administrator: adminKeys.length,
    customer: customerKeys.length,
    files: {
      administrator: CATALOG_ADMIN_PATH,
      customer: CATALOG_CUSTOMER_PATH
    }
  };
}

async function listCustomizationsForScope({ empresaId, portal, idioma, modulo }) {
  const rows = await listUiTextCustomizations({ empresaId, portal, idioma, modulo });
  return rows.map((row) => ({
    id: row.id,
    empresaId: row.empresa_id,
    portal: row.portal,
    idioma: row.idioma,
    modulo: row.modulo,
    clave: row.clave,
    texto: row.texto,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  }));
}

async function getCatalog({ empresaId, portal, modulo, idioma }) {
  const normalizedPortal = normalizePortal(portal);
  if (!normalizedPortal) {
    throw new Error('Invalid portal');
  }

  const normalizedModulo = normalizeModulo(modulo);
  if (!normalizedModulo) {
    throw new Error('Invalid modulo');
  }

  const normalizedIdioma = normalizeIdioma(idioma);
  if (!normalizedIdioma) {
    throw new Error('Invalid idioma');
  }

  const rows = await listUiTextCustomizations({
    empresaId,
    portal: normalizedPortal,
    idioma: normalizedIdioma,
    modulo: normalizedModulo
  });

  return {
    empresaId,
    portal: normalizedPortal,
    idioma: normalizedIdioma,
    modulo: normalizedModulo,
    allowedModules: getAllowedPortalModules(normalizedPortal),
    keys: getCatalogKeysForPortal(normalizedPortal),
    overrides: rows.map((row) => ({ clave: row.clave, texto: row.texto }))
  };
}

async function upsertCustomization(input) {
  const validation = validateUiTextCustomizationInput(input);
  if (!validation.success) {
    const error = new Error('Invalid UI customization payload');
    error.code = 'VALIDATION_ERROR';
    error.details = validation.errors;
    throw error;
  }

  const saved = await createOrUpdateUiTextCustomization(validation.data);
  return {
    id: saved.id,
    empresaId: saved.empresa_id,
    portal: saved.portal,
    idioma: saved.idioma,
    modulo: saved.modulo,
    clave: saved.clave,
    texto: saved.texto,
    fechaCreacion: saved.fecha_creacion,
    fechaActualizacion: saved.fecha_actualizacion
  };
}

async function deleteCustomization(id) {
  const result = await deleteUiTextCustomization(id);
  if (!result) {
    const error = new Error('Customization not found');
    error.code = 'NOT_FOUND';
    error.statusCode = 404;
    throw error;
  }

  return result;
}

async function cloneCustomizations({ empresaOrigenId, empresaDestinoId, portal }) {
  const normalizedPortal = normalizePortal(portal);
  if (!normalizedPortal) {
    throw new Error('Invalid portal');
  }

  if (empresaOrigenId === empresaDestinoId) {
    const error = new Error('Source and destination company must be different');
    error.code = 'CUSTOMIZATIONS_ALREADY_EXIST';
    error.statusCode = 409;
    throw error;
  }

  return cloneUiTextCustomizations({ empresaOrigenId, empresaDestinoId, portal: normalizedPortal });
}

module.exports = {
  VALID_PORTALS,
  VALID_IDIOMAS,
  VALID_MODULES,
  normalizePortal,
  normalizeIdioma,
  normalizeModulo,
  validateUiTextCustomizationInput,
  resolveUiTextCustomization,
  getAllowedPortalModules,
  getCatalogKeysForPortal,
  rebuildCatalogFromFrontends,
  listCustomizationsForScope,
  getCatalog,
  upsertCustomization,
  deleteCustomization,
  cloneCustomizations
};

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validateUiTextCustomizationInput,
  resolveUiTextCustomization,
  getAllowedPortalModules,
  normalizePortal,
  normalizeIdioma
} = require('../src/modules/ui-text-customizations/ui-text-customizations.service');

test('resolveUiTextCustomization prefers the company override over the base text', () => {
  const baseCatalog = { productsTitle: 'Products' };
  const overrides = { productsTitle: 'Catálogo comercial' };

  const result = resolveUiTextCustomization({
    baseCatalog,
    overrides,
    key: 'productsTitle'
  });

  assert.equal(result, 'Catálogo comercial');
});

test('resolveUiTextCustomization falls back to base translation when no override exists', () => {
  const baseCatalog = { productsTitle: 'Products' };

  const result = resolveUiTextCustomization({
    baseCatalog,
    overrides: {},
    key: 'productsTitle'
  });

  assert.equal(result, 'Products');
});

test('validateUiTextCustomizationInput rejects HTML and mismatched placeholders', () => {
  const result = validateUiTextCustomizationInput({
    empresaId: '11111111-1111-4111-8111-111111111111',
    portal: 'customer',
    idioma: 'es',
    modulo: 'products',
    clave: 'productsTitle',
    texto: '<b>Catálogo</b>',
    baseText: 'Products'
  });

  assert.equal(result.success, false);
  assert.ok(result.errors.some((error) => error.field === 'texto'));
});

test('getAllowedPortalModules returns allowed modules for each portal', () => {
  assert.deepEqual(getAllowedPortalModules('customer'), ['labels', 'products', 'stores', 'dashboard', 'files']);
  assert.deepEqual(getAllowedPortalModules('administrator'), ['labels', 'products', 'stores', 'dashboard', 'files']);
});

test('normalizePortal and normalizeIdioma keep valid values and reject invalid ones', () => {
  assert.equal(normalizePortal('customer'), 'customer');
  assert.equal(normalizeIdioma('es'), 'es');
  assert.equal(normalizePortal('unknown'), null);
  assert.equal(normalizeIdioma('zz'), null);
});

const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeLabelInput, normalizeLabelPatchInput, mapLabelRow } = require('../src/modules/labels/label.service');

test('normalizeLabelInput applies company-scoped defaults and preserves store relation', () => {
  const normalized = normalizeLabelInput({
    empresaId: '11111111-1111-1111-1111-111111111111',
    tiendaId: '22222222-2222-2222-2222-222222222222',
    productCode: 'ESL-1001',
    productSku: 'SKU-1001',
    syncStatus: 'pendiente'
  });

  assert.equal(normalized.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(normalized.tiendaId, '22222222-2222-2222-2222-222222222222');
  assert.equal(normalized.productCode, 'ESL-1001');
  assert.equal(normalized.productSku, 'SKU-1001');
  assert.equal(normalized.syncStatus, 'pendiente');
});

test('mapLabelRow exposes the company and store relations and sync metadata', () => {
  const mapped = mapLabelRow({
    id: '33333333-3333-3333-3333-333333333333',
    empresa_id: '11111111-1111-1111-1111-111111111111',
    empresa_nombre: 'Fast-Price.com',
    tienda_id: '22222222-2222-2222-2222-222222222222',
    tienda_nombre: 'Tienda Norte',
    tienda_codigo: 'TN-01',
    sync_status: 'sincronizado',
    product_code: 'ZK-1002',
    product_sku: 'ITEM-1002',
    item_title: 'Etiqueta 1002',
    promotion_text: 'Piso 2',
    bar_code: 'ITEM-1002',
    original_price: '150.00',
    price: '149.90',
    unit_name: 1,
    attr_category: 'default',
    attr_name: 'default',
    cust_feature1: 'Fast-Price.com',
    cust_feature2: 'Tienda Norte',
    zkong_store_id: '1760015968050',
    price_tag_bar_code: '816753723',
    fecha_creacion: '2026-08-11T00:00:00.000Z',
    fecha_actualizacion: '2026-08-11T00:05:00.000Z',
    fecha_sincronizacion: '2026-08-11T00:05:00.000Z'
  });

  assert.equal(mapped.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(mapped.empresaNombre, 'Fast-Price.com');
  assert.equal(mapped.tiendaId, '22222222-2222-2222-2222-222222222222');
  assert.equal(mapped.tiendaNombre, 'Tienda Norte');
  assert.equal(mapped.tiendaCodigo, 'TN-01');
  assert.equal(mapped.syncStatus, 'sincronizado');
  assert.equal(mapped.productCode, 'ZK-1002');
  assert.equal(mapped.productSku, 'ITEM-1002');
  assert.equal(mapped.price, '149.90');
});

test('normalizeLabelPatchInput updates only provided fields for partial updates', () => {
  const normalized = normalizeLabelPatchInput({ price: '149.90', productCode: '816753723', syncStatus: 'sincronizado' });

  assert.equal(normalized.price, '149.90');
  assert.equal(normalized.productCode, '816753723');
  assert.equal(normalized.syncStatus, 'sincronizado');
});

test('normalizeLabelPatchInput preserves explicit canonical fields when provided', () => {
  const normalized = normalizeLabelPatchInput({
    productSku: '816753723',
    barCode: '816753723',
    promotionText: 'Texto'
  });

  assert.equal(normalized.productSku, '816753723');
  assert.equal(normalized.barCode, '816753723');
  assert.equal(normalized.promotionText, 'Texto');
});

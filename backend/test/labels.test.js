const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeLabelInput, normalizeLabelPatchInput, mapLabelRow } = require('../src/modules/labels/label.service');

test('normalizeLabelInput applies company-scoped defaults and preserves store relation', () => {
  const normalized = normalizeLabelInput({
    empresaId: '11111111-1111-1111-1111-111111111111',
    tiendaId: '22222222-2222-2222-2222-222222222222',
    codigo: 'ESL-1001',
    storeId: 'Tienda Norte'
  });

  assert.equal(normalized.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(normalized.tiendaId, '22222222-2222-2222-2222-222222222222');
  assert.equal(normalized.codigo, 'ESL-1001');
  assert.equal(normalized.storeId, 'Tienda Norte');
  assert.equal(normalized.estado, 'pendiente');
  assert.deepEqual(normalized.metadata, {});
});

test('mapLabelRow exposes the company and store relations and sync metadata', () => {
  const mapped = mapLabelRow({
    id: '33333333-3333-3333-3333-333333333333',
    empresa_id: '11111111-1111-1111-1111-111111111111',
    empresa_nombre: 'Fast-Price.com',
    tienda_id: '22222222-2222-2222-2222-222222222222',
    tienda_nombre: 'Tienda Norte',
    tienda_codigo: 'TN-01',
    codigo: 'ESL-1002',
    codigo_zkong: 'ZK-1002',
    estado: 'sincronizado',
    nombre: 'Etiqueta 1002',
    descripcion: 'Piso 2',
    item_barcode: 'ITEM-1002',
    store_id: 'Tienda Norte',
    metadata: { source: 'zkong' },
    fecha_creacion: '2026-08-11T00:00:00.000Z',
    fecha_actualizacion: '2026-08-11T00:05:00.000Z',
    fecha_sincronizacion: '2026-08-11T00:05:00.000Z'
  });

  assert.equal(mapped.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(mapped.empresaNombre, 'Fast-Price.com');
  assert.equal(mapped.tiendaId, '22222222-2222-2222-2222-222222222222');
  assert.equal(mapped.tiendaNombre, 'Tienda Norte');
  assert.equal(mapped.tiendaCodigo, 'TN-01');
  assert.equal(mapped.estado, 'sincronizado');
  assert.equal(mapped.metadata.source, 'zkong');
});

test('normalizeLabelPatchInput updates only provided fields for partial updates', () => {
  const normalized = normalizeLabelPatchInput({ precio: '149.90' });

  assert.deepEqual(normalized, {
    metadata: {
      precio: '149.90'
    }
  });
});

test('normalizeLabelPatchInput preserves explicit label identifiers when provided', () => {
  const normalized = normalizeLabelPatchInput({
    codigo: '816753723',
    codigoZkong: '816753723',
    itemBarcode: '816753723',
    storeId: 'general',
    descripcion: 'Texto'
  });

  assert.equal(normalized.codigo, '816753723');
  assert.equal(normalized.codigoZkong, '816753723');
  assert.equal(normalized.itemBarcode, '816753723');
  assert.equal(normalized.storeId, 'general');
  assert.equal(normalized.descripcion, 'Texto');
  assert.equal(normalized.metadata.descripcion, 'Texto');
});

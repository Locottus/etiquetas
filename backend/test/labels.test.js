const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeLabelInput, mapLabelRow } = require('../src/modules/labels/label.service');

test('normalizeLabelInput applies company-scoped defaults', () => {
  const normalized = normalizeLabelInput({
    empresaId: '11111111-1111-1111-1111-111111111111',
    codigo: 'ESL-1001'
  });

  assert.equal(normalized.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(normalized.codigo, 'ESL-1001');
  assert.equal(normalized.estado, 'pendiente');
  assert.deepEqual(normalized.metadata, {});
});

test('mapLabelRow exposes the company relation and sync metadata', () => {
  const mapped = mapLabelRow({
    id: '22222222-2222-2222-2222-222222222222',
    empresa_id: '11111111-1111-1111-1111-111111111111',
    empresa_nombre: 'Fast-Price.com',
    codigo: 'ESL-1002',
    codigo_zkong: 'ZK-1002',
    estado: 'sincronizado',
    nombre: 'Etiqueta 1002',
    descripcion: 'Piso 2',
    item_barcode: 'ITEM-1002',
    store_id: 'STORE-1002',
    metadata: { source: 'zkong' },
    fecha_creacion: '2026-08-11T00:00:00.000Z',
    fecha_actualizacion: '2026-08-11T00:05:00.000Z',
    fecha_sincronizacion: '2026-08-11T00:05:00.000Z'
  });

  assert.equal(mapped.empresaId, '11111111-1111-1111-1111-111111111111');
  assert.equal(mapped.empresaNombre, 'Fast-Price.com');
  assert.equal(mapped.estado, 'sincronizado');
  assert.equal(mapped.metadata.source, 'zkong');
});

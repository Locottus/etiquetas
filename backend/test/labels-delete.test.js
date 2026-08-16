const test = require('node:test');
const assert = require('node:assert/strict');

test('deleteLabel performs logical delete setting syncStatus=desvinculada', async () => {
  const servicePath = require.resolve('../src/modules/labels/label.service');
  const repositoryPath = require.resolve('../src/modules/labels/label.repository');

  const repository = require(repositoryPath);
  const originalUpdateLabelRecord = repository.updateLabelRecord;

  let capturedId = null;
  let capturedPatch = null;

  repository.updateLabelRecord = async (id, patch) => {
    capturedId = id;
    capturedPatch = patch;
    return {
      id,
      empresa_id: '11111111-1111-1111-1111-111111111111',
      empresa_nombre: 'Fast-Price.com',
      tienda_id: null,
      tienda_nombre: null,
      tienda_codigo: null,
      codigo: 'FP-DELETE-1',
      codigo_zkong: null,
      nombre: 'Etiqueta Demo',
      descripcion: null,
      estado: 'desvinculada',
      item_barcode: null,
      store_id: null,
      metadata: {},
      fecha_creacion: '2026-01-01T00:00:00.000Z',
      fecha_actualizacion: '2026-01-01T00:00:00.000Z',
      fecha_sincronizacion: null
    };
  };

  delete require.cache[servicePath];
  const service = require(servicePath);

  try {
    const result = await service.deleteLabel('label-1');

    assert.equal(result, true);
    assert.equal(capturedId, 'label-1');
    assert.deepEqual(capturedPatch, { syncStatus: 'desvinculada' });
  } finally {
    repository.updateLabelRecord = originalUpdateLabelRecord;
    delete require.cache[servicePath];
  }
});

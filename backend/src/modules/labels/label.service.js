const { randomUUID } = require('crypto');
const { findAllLabels, findLabelById, createLabelRecord, updateLabelRecord } = require('./label.repository');

function normalizeLabelInput(data = {}) {
  const metadata = { ...(data.metadata ?? {}) };

  if (data.precio !== undefined && data.precio !== null && data.precio !== '') {
    metadata.precio = String(data.precio);
  }

  if (data.descripcion !== undefined && data.descripcion !== null) {
    metadata.descripcion = data.descripcion;
  }

  return {
    empresaId: data.empresaId ?? null,
    tiendaId: data.tiendaId ?? null,
    codigo: data.codigo ?? `ESL-${randomUUID().slice(0, 8).toUpperCase()}`,
    codigoZkong: data.codigoZkong ?? null,
    nombre: data.nombre ?? null,
    descripcion: data.descripcion ?? null,
    estado: data.estado ?? 'pendiente',
    itemBarcode: data.itemBarcode ?? null,
    storeId: data.storeId ?? null,
    metadata
  };
}

function mapLabelRow(row) {
  const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata || '{}') : (row.metadata || {});

  return {
    id: row.id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    tiendaId: row.tienda_id ?? null,
    tiendaNombre: row.tienda_nombre ?? row.store_id ?? null,
    tiendaCodigo: row.tienda_codigo ?? null,
    codigo: row.codigo,
    codigoZkong: row.codigo_zkong,
    nombre: row.nombre,
    descripcion: row.descripcion,
    estado: row.estado,
    itemBarcode: row.item_barcode,
    storeId: row.store_id ?? row.tienda_nombre ?? null,
    metadata,
    precio: metadata.precio ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion,
    fechaSincronizacion: row.fecha_sincronizacion
  };
}

async function listLabels(empresaId = null) {
  const rows = await findAllLabels(empresaId);
  return rows.map(mapLabelRow);
}

async function getLabel(id) {
  const row = await findLabelById(id);
  return row ? mapLabelRow(row) : null;
}

async function createLabel(data) {
  const normalized = normalizeLabelInput(data);
  const row = await createLabelRecord(normalized);
  return mapLabelRow(row);
}

async function updateLabel(id, data) {
  const normalized = normalizeLabelInput(data);
  const row = await updateLabelRecord(id, normalized);
  return row ? mapLabelRow(row) : null;
}

module.exports = {
  normalizeLabelInput,
  mapLabelRow,
  listLabels,
  getLabel,
  createLabel,
  updateLabel
};

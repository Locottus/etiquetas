const { randomUUID } = require('crypto');
const { findAllLabels, findLabelsByIds, findLabelsByCodes, findLabelById, createLabelRecord, updateLabelRecord } = require('./label.repository');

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

function normalizeLabelPatchInput(data = {}) {
  const normalized = {};

  if (Object.prototype.hasOwnProperty.call(data, 'empresaId')) {
    normalized.empresaId = data.empresaId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'tiendaId')) {
    normalized.tiendaId = data.tiendaId ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'codigo')) {
    normalized.codigo = data.codigo ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'codigoZkong')) {
    normalized.codigoZkong = data.codigoZkong ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'nombre')) {
    normalized.nombre = data.nombre ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'descripcion')) {
    normalized.descripcion = data.descripcion ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'estado')) {
    normalized.estado = data.estado;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'itemBarcode')) {
    normalized.itemBarcode = data.itemBarcode ?? null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'storeId')) {
    normalized.storeId = data.storeId ?? null;
  }

  const shouldBuildMetadata =
    Object.prototype.hasOwnProperty.call(data, 'metadata') ||
    Object.prototype.hasOwnProperty.call(data, 'precio') ||
    Object.prototype.hasOwnProperty.call(data, 'descripcion');

  if (shouldBuildMetadata) {
    const metadata = { ...(data.metadata ?? {}) };

    if (Object.prototype.hasOwnProperty.call(data, 'precio')) {
      if (data.precio !== undefined && data.precio !== null && data.precio !== '') {
        metadata.precio = String(data.precio);
      } else {
        delete metadata.precio;
      }
    }

    if (Object.prototype.hasOwnProperty.call(data, 'descripcion')) {
      if (data.descripcion !== undefined && data.descripcion !== null && data.descripcion !== '') {
        metadata.descripcion = data.descripcion;
      } else {
        delete metadata.descripcion;
      }
    }

    normalized.metadata = metadata;
  }

  return normalized;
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

async function getLabelsByIds(ids = []) {
  const rows = await findLabelsByIds(ids);
  return rows.map(mapLabelRow);
}

async function getLabelsByCodes(codes = []) {
  const rows = await findLabelsByCodes(codes);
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
  const normalized = normalizeLabelPatchInput(data);
  const row = await updateLabelRecord(id, normalized);
  return row ? mapLabelRow(row) : null;
}

async function deleteLabel(id) {
  const row = await updateLabelRecord(id, { estado: 'desvinculada' });
  return Boolean(row);
}

module.exports = {
  normalizeLabelInput,
  normalizeLabelPatchInput,
  mapLabelRow,
  listLabels,
  getLabelsByIds,
  getLabelsByCodes,
  getLabel,
  createLabel,
  updateLabel,
  deleteLabel
};

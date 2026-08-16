const { findAllTiendas, findTiendaById, createTiendaRecord, updateTiendaRecord, upsertTiendaFromZkongStore } = require('./tienda.repository');

function mapTienda(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id ?? null,
    empresaNombre: row.empresa_nombre ?? null,
    nombre: row.nombre,
    codigo: row.codigo ?? null,
    direccion: row.direccion ?? null,
    activo: row.activo,
    zkongStoreId: row.zkong_store_id ?? null,
    externalStoreId: row.external_store_id ?? null,
    contacts: row.contacts ?? null,
    phone: row.phone ?? null,
    mailbox: row.mailbox ?? null,
    comment: row.comment ?? null,
    zkongStatus: row.zkong_status ?? null,
    fechaSincronizacion: row.fecha_sincronizacion ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  };
}

async function listTiendas(empresaId = null) {
  const rows = await findAllTiendas(empresaId);
  return rows.map(mapTienda);
}

async function getTienda(id) {
  const row = await findTiendaById(id);
  return row ? mapTienda(row) : null;
}

async function createTienda(data) {
  const row = await createTiendaRecord(data);
  return mapTienda(row);
}

async function updateTienda(id, data) {
  const row = await updateTiendaRecord(id, data);
  return row ? mapTienda(row) : null;
}

async function syncTiendaFromZkongStore(empresaId, store) {
  const row = await upsertTiendaFromZkongStore(empresaId, store);
  return row ? mapTienda(row) : null;
}

module.exports = { mapTienda, listTiendas, getTienda, createTienda, updateTienda, syncTiendaFromZkongStore };
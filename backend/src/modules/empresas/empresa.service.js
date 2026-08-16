const { findAllEmpresas, findEmpresaById, createEmpresaRecord, updateEmpresaRecord, upsertEmpresaFromZkongStore } = require('./empresa.repository');

function mapEmpresa(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    direccion: row.direccion,
    telefono: row.telefono,
    paginaWeb: row.pagina_web ?? null,
    activo: row.activo,
    fechaInicio: row.fecha_inicio ?? null,
    fechaExpiracion: row.fecha_expiracion ?? null,
    zkongStoreId: row.zkong_store_id ?? null,
    externalStoreId: row.external_store_id ?? null,
    agencyId: row.agency_id ?? null,
    merchantId: row.merchant_id ?? null,
    merchantName: row.merchant_name ?? null,
    contacts: row.contacts ?? null,
    mailbox: row.mailbox ?? null,
    comment: row.comment ?? null,
    zkongStatus: row.zkong_status ?? null,
    dataSource: row.zkong_source ?? null,
    fechaSincronizacion: row.fecha_sincronizacion ?? null,
    ...(row.total_usuarios !== undefined && { totalUsuarios: row.total_usuarios })
  };
}

async function listEmpresas() {
  const rows = await findAllEmpresas();
  return rows.map(mapEmpresa);
}

async function getEmpresa(id) {
  const row = await findEmpresaById(id);
  return row ? mapEmpresa(row) : null;
}

async function createEmpresa(data) {
  const row = await createEmpresaRecord(data);
  return mapEmpresa(row);
}

async function updateEmpresa(id, data) {
  const existing = await findEmpresaById(id);
  if (!existing) throw new Error('Company not found');
  const row = await updateEmpresaRecord(id, data);
  if (!row) throw new Error('Update failed');
  return mapEmpresa(row);
}

async function syncEmpresaFromZkongStore(store, options = {}) {
  const row = await upsertEmpresaFromZkongStore(store, options);
  return row ? mapEmpresa(row) : null;
}

module.exports = { listEmpresas, getEmpresa, createEmpresa, updateEmpresa, syncEmpresaFromZkongStore };

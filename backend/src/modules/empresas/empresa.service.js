const { findAllEmpresas, findEmpresaById, createEmpresaRecord, updateEmpresaRecord } = require('./empresa.repository');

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

module.exports = { listEmpresas, getEmpresa, createEmpresa, updateEmpresa };

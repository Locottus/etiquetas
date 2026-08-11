const { findAllDepartamentos, findDepartamentoById, createDepartamentoRecord, updateDepartamentoRecord } = require('./departamento.repository');

function mapDepartamento(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id ?? null,
    empresaNombre: row.empresa_nombre ?? null,
    nombre: row.nombre,
    codigo: row.codigo ?? null,
    activo: row.activo,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  };
}

async function listDepartamentos() {
  const rows = await findAllDepartamentos();
  return rows.map(mapDepartamento);
}

async function getDepartamento(id) {
  const row = await findDepartamentoById(id);
  return row ? mapDepartamento(row) : null;
}

async function createDepartamento(data) {
  const row = await createDepartamentoRecord(data);
  return mapDepartamento(row);
}

async function updateDepartamento(id, data) {
  const row = await updateDepartamentoRecord(id, data);
  return row ? mapDepartamento(row) : null;
}

module.exports = { mapDepartamento, listDepartamentos, getDepartamento, createDepartamento, updateDepartamento };
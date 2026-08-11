const { query } = require('../../config/database');
const { randomUUID } = require('crypto');

async function findAllDepartamentos() {
  const result = await query(`
    SELECT d.id, d.empresa_id, e.nombre AS empresa_nombre, d.nombre, d.codigo, d.activo, d.fecha_creacion, d.fecha_actualizacion
    FROM departamento d
    LEFT JOIN empresa e ON e.id = d.empresa_id
    ORDER BY d.nombre ASC
  `);
  return result.rows;
}

async function findDepartamentoById(id) {
  const result = await query(`
    SELECT d.id, d.empresa_id, e.nombre AS empresa_nombre, d.nombre, d.codigo, d.activo, d.fecha_creacion, d.fecha_actualizacion
    FROM departamento d
    LEFT JOIN empresa e ON e.id = d.empresa_id
    WHERE d.id = $1
    LIMIT 1
  `, [id]);
  return result.rows[0] ?? null;
}

async function createDepartamentoRecord(data) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO departamento (id, empresa_id, nombre, codigo, activo, fecha_creacion, fecha_actualizacion)
    VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
    RETURNING id, empresa_id, nombre, codigo, activo, fecha_creacion, fecha_actualizacion
  `, [id, data.empresaId ?? null, data.nombre, data.codigo ?? null, data.activo ?? true]);
  return result.rows[0];
}

async function updateDepartamentoRecord(id, data) {
  const fields = [];
  const values = [];
  let index = 1;

  if (data.empresaId !== undefined) { fields.push(`empresa_id = $${index++}`); values.push(data.empresaId ?? null); }
  if (data.nombre !== undefined) { fields.push(`nombre = $${index++}`); values.push(data.nombre); }
  if (data.codigo !== undefined) { fields.push(`codigo = $${index++}`); values.push(data.codigo ?? null); }
  if (data.activo !== undefined) { fields.push(`activo = $${index++}`); values.push(data.activo); }

  fields.push(`fecha_actualizacion = NOW()`);
  if (fields.length === 0) return null;

  values.push(id);
  const result = await query(`
    UPDATE departamento SET ${fields.join(', ')} WHERE id = $${index} RETURNING id, empresa_id, nombre, codigo, activo, fecha_creacion, fecha_actualizacion
  `, values);
  return result.rows[0] ?? null;
}

module.exports = { findAllDepartamentos, findDepartamentoById, createDepartamentoRecord, updateDepartamentoRecord };
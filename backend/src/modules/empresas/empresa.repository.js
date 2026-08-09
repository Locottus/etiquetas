const { query } = require('../../config/database');

async function findAllEmpresas() {
  const result = await query(`
    SELECT
      e.id, e.nombre, e.direccion, e.telefono, e.pagina_web,
      e.activo, e.fecha_inicio, e.fecha_expiracion, e.fecha_creacion,
      COUNT(u.id)::int AS total_usuarios
    FROM empresa e
    LEFT JOIN usuarios u ON u.empresa = e.id
    GROUP BY e.id
    ORDER BY e.nombre ASC
  `);
  return result.rows;
}

async function findEmpresaById(id) {
  const result = await query(
    `SELECT id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion
     FROM empresa WHERE id = $1 LIMIT 1`,
    [id]
  );
  return result.rows[0] ?? null;
}

async function createEmpresaRecord({ nombre, direccion, telefono, paginaWeb, activo, fechaInicio, fechaExpiracion }) {
  const result = await query(
    `INSERT INTO empresa (id, nombre, direccion, telefono, pagina_web, activo, fecha_creacion, fecha_inicio, fecha_expiracion)
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7, $8)
     RETURNING id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion`,
    [require('crypto').randomUUID(), nombre, direccion, telefono, paginaWeb ?? null, activo ?? true, fechaInicio ?? null, fechaExpiracion ?? null]
  );
  return result.rows[0];
}

async function updateEmpresaRecord(id, fields) {
  const cols = [];
  const vals = [];
  let i = 1;

  if (fields.nombre !== undefined)          { cols.push(`nombre = $${i++}`);           vals.push(fields.nombre); }
  if (fields.direccion !== undefined)       { cols.push(`direccion = $${i++}`);        vals.push(fields.direccion); }
  if (fields.telefono !== undefined)        { cols.push(`telefono = $${i++}`);         vals.push(fields.telefono); }
  if (fields.paginaWeb !== undefined)       { cols.push(`pagina_web = $${i++}`);       vals.push(fields.paginaWeb); }
  if (fields.activo !== undefined)          { cols.push(`activo = $${i++}`);           vals.push(fields.activo); }
  if (fields.fechaInicio !== undefined)     { cols.push(`fecha_inicio = $${i++}`);     vals.push(fields.fechaInicio); }
  if (fields.fechaExpiracion !== undefined) { cols.push(`fecha_expiracion = $${i++}`); vals.push(fields.fechaExpiracion); }

  if (cols.length === 0) return null;

  vals.push(id);
  const result = await query(
    `UPDATE empresa SET ${cols.join(', ')} WHERE id = $${i} RETURNING id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion`,
    vals
  );
  return result.rows[0] ?? null;
}

module.exports = { findAllEmpresas, findEmpresaById, createEmpresaRecord, updateEmpresaRecord };

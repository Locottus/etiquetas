const { query } = require('../../config/database');

async function findUserByEmail(email) {
  const result = await query(
    `
      SELECT
        u.id,
        u.usuario,
        u.clave,
        u.activo,
        u.es_administrador,
        u.fecha_inicio,
        u.fecha_expiracion,
        tu.id AS tipo_usuario_id,
        tu.descripcion AS tipo_usuario_descripcion,
        e.id AS empresa_id,
        e.nombre AS empresa_nombre,
        e.direccion AS empresa_direccion,
        e.telefono AS empresa_telefono,
        e.pagina_web AS empresa_pagina_web,
        e.activo AS empresa_activo,
        e.fecha_creacion AS empresa_fecha_creacion,
        e.fecha_inicio AS empresa_fecha_inicio,
        e.fecha_expiracion AS empresa_fecha_expiracion,
        e.zkong_store_id AS empresa_zkong_store_id,
        e.external_store_id AS empresa_external_store_id,
        e.agency_id AS empresa_agency_id,
        e.merchant_id AS empresa_merchant_id,
        e.merchant_name AS empresa_merchant_name,
        e.fecha_sincronizacion AS empresa_fecha_sincronizacion
      FROM usuarios u
      INNER JOIN tipo_usuario tu ON tu.id = u.tipo_usuario
      LEFT JOIN empresa e ON e.id = u.empresa
      WHERE u.usuario = $1
      LIMIT 1
    `,
    [email]
  );

  return result.rows[0] ?? null;
}

async function findTipoUsuarioIdByDescription(descripcion) {
  const result = await query(
    `
      SELECT id
      FROM tipo_usuario
      WHERE descripcion = $1
      LIMIT 1
    `,
    [descripcion]
  );

  return result.rows[0]?.id ?? null;
}

async function createUserRecord({ usuario, passwordHash, tipoUsuarioId, empresaId, activo = true, esAdministrador = false }) {
  const result = await query(
    `
      INSERT INTO usuarios (
        id, usuario, clave, tipo_usuario, empresa,
        activo, es_administrador, fecha_creacion, fecha_inicio, fecha_expiracion
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), NULL)
      RETURNING id, usuario, activo, es_administrador
    `,
    [require('crypto').randomUUID(), usuario, passwordHash, tipoUsuarioId, empresaId ?? null, activo, esAdministrador]
  );

  return result.rows[0];
}

async function findUserById(id) {
  const result = await query(
    `
      SELECT
        u.id,
        u.usuario,
        u.activo,
        u.es_administrador,
        u.fecha_inicio,
        u.fecha_expiracion,
        tu.id AS tipo_usuario_id,
        tu.descripcion AS tipo_usuario_descripcion,
        u.empresa AS empresa_id
      FROM usuarios u
      INNER JOIN tipo_usuario tu ON tu.id = u.tipo_usuario
      WHERE u.id = $1
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

async function findUserProfileById(id) {
  const result = await query(
    `
      SELECT
        u.id,
        u.usuario,
        u.activo,
        u.es_administrador,
        u.fecha_creacion,
        u.fecha_inicio,
        u.fecha_expiracion,
        tu.id AS tipo_usuario_id,
        tu.descripcion AS tipo_usuario_descripcion,
        e.id AS empresa_id,
        e.nombre AS empresa_nombre,
        e.direccion AS empresa_direccion,
        e.telefono AS empresa_telefono,
        e.pagina_web AS empresa_pagina_web,
        e.activo AS empresa_activo,
        e.fecha_creacion AS empresa_fecha_creacion,
        e.fecha_inicio AS empresa_fecha_inicio,
        e.fecha_expiracion AS empresa_fecha_expiracion,
        e.zkong_store_id AS empresa_zkong_store_id,
        e.external_store_id AS empresa_external_store_id,
        e.agency_id AS empresa_agency_id,
        e.merchant_id AS empresa_merchant_id,
        e.merchant_name AS empresa_merchant_name,
        e.fecha_sincronizacion AS empresa_fecha_sincronizacion
      FROM usuarios u
      INNER JOIN tipo_usuario tu ON tu.id = u.tipo_usuario
      LEFT JOIN empresa e ON e.id = u.empresa
      WHERE u.id = $1
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

async function updateUserPassword(id, passwordHash) {
  const result = await query(
    `UPDATE usuarios SET clave = $1 WHERE id = $2 RETURNING id`,
    [passwordHash, id]
  );

  return result.rowCount > 0;
}

async function updateUserRecord(id, { activo, tipoUsuarioId, empresaId, esAdministrador, fechaInicio, fechaExpiracion }) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (activo !== undefined)         { fields.push(`activo = $${idx++}`);           values.push(activo); }
  if (tipoUsuarioId !== undefined)  { fields.push(`tipo_usuario = $${idx++}`);     values.push(tipoUsuarioId); }
  if (empresaId !== undefined)      { fields.push(`empresa = $${idx++}`);          values.push(empresaId); }
  if (esAdministrador !== undefined){ fields.push(`es_administrador = $${idx++}`); values.push(esAdministrador); }
  if (fechaInicio !== undefined)    { fields.push(`fecha_inicio = $${idx++}`);     values.push(fechaInicio); }
  if (fechaExpiracion !== undefined){ fields.push(`fecha_expiracion = $${idx++}`); values.push(fechaExpiracion); }

  if (fields.length === 0) return null;

  values.push(id);
  const result = await query(
    `UPDATE usuarios SET ${fields.join(', ')} WHERE id = $${idx} RETURNING id, usuario, activo, es_administrador, fecha_inicio, fecha_expiracion`,
    values
  );

  return result.rows[0] ?? null;
}

async function findAllUsers(empresaId) {
  const values = [];
  const where = empresaId ? 'WHERE u.empresa = $1' : '';
  if (empresaId) values.push(empresaId);

  const result = await query(
    `SELECT
      u.id, u.usuario, u.activo, u.es_administrador, u.fecha_inicio, u.fecha_expiracion,
      tu.id AS tipo_usuario_id, tu.descripcion AS tipo_usuario_descripcion,
      e.id AS empresa_id, e.nombre AS empresa_nombre
    FROM usuarios u
    INNER JOIN tipo_usuario tu ON tu.id = u.tipo_usuario
    LEFT JOIN empresa e ON e.id = u.empresa
    ${where}
    ORDER BY e.nombre NULLS LAST, u.usuario ASC`,
    values
  );
  return result.rows;
}

async function findAllTipoUsuario() {
  const result = await query(`SELECT id, descripcion FROM tipo_usuario ORDER BY descripcion ASC`);
  return result.rows;
}

module.exports = { findUserByEmail, findTipoUsuarioIdByDescription, createUserRecord, findUserById, findUserProfileById, updateUserPassword, updateUserRecord, findAllUsers, findAllTipoUsuario };
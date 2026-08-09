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
        tu.descripcion AS tipo_usuario_descripcion
      FROM usuarios u
      INNER JOIN tipo_usuario tu ON tu.id = u.tipo_usuario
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

async function createUserRecord({ usuario, passwordHash, tipoUsuarioId, activo = true, esAdministrador = false }) {
  const result = await query(
    `
      INSERT INTO usuarios (
        id,
        usuario,
        clave,
        tipo_usuario,
        activo,
        es_administrador,
        fecha_creacion,
        fecha_inicio,
        fecha_expiracion
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW(), NULL)
      RETURNING id, usuario, activo, es_administrador
    `,
    [require('crypto').randomUUID(), usuario, passwordHash, tipoUsuarioId, activo, esAdministrador]
  );

  return result.rows[0];
}

module.exports = { findUserByEmail, findTipoUsuarioIdByDescription, createUserRecord };
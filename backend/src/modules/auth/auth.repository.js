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

module.exports = { findUserByEmail };
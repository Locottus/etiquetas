const { getPool, query } = require('../../config/database');
const { randomUUID } = require('crypto');

async function listUiTextCustomizations({ empresaId, portal, idioma, modulo }) {
  const result = await query(
    `
      SELECT id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion
      FROM personalizacion_texto_ui
      WHERE empresa_id = $1
        AND portal = $2
        AND idioma = $3
        AND modulo = $4
      ORDER BY clave ASC
    `,
    [empresaId, portal, idioma, modulo]
  );

  return result.rows;
}

async function getUiTextCustomizationById(id) {
  const result = await query(
    `SELECT id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion
     FROM personalizacion_texto_ui WHERE id = $1 LIMIT 1`,
    [id]
  );

  return result.rows[0] ?? null;
}

async function findUiTextCustomization({ empresaId, portal, idioma, modulo, clave }) {
  const result = await query(
    `
      SELECT id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion
      FROM personalizacion_texto_ui
      WHERE empresa_id = $1 AND portal = $2 AND idioma = $3 AND modulo = $4 AND clave = $5
      LIMIT 1
    `,
    [empresaId, portal, idioma, modulo, clave]
  );

  return result.rows[0] ?? null;
}

async function createOrUpdateUiTextCustomization({ empresaId, portal, idioma, modulo, clave, texto }) {
  const existing = await findUiTextCustomization({ empresaId, portal, idioma, modulo, clave });

  if (existing) {
    const result = await query(
      `
        UPDATE personalizacion_texto_ui
        SET texto = $1,
            fecha_actualizacion = NOW()
        WHERE id = $2
        RETURNING id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion
      `,
      [texto, existing.id]
    );

    return result.rows[0];
  }

  const result = await query(
    `
      INSERT INTO personalizacion_texto_ui (
        id,
        empresa_id,
        portal,
        idioma,
        modulo,
        clave,
        texto,
        fecha_creacion,
        fecha_actualizacion
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion
    `,
    [randomUUID(), empresaId, portal, idioma, modulo, clave, texto]
  );

  return result.rows[0];
}

async function deleteUiTextCustomization(id) {
  const result = await query(
    `DELETE FROM personalizacion_texto_ui WHERE id = $1 RETURNING id, empresa_id, portal, idioma, modulo, clave`,
    [id]
  );

  return result.rows[0] ?? null;
}

async function cloneUiTextCustomizations({ empresaOrigenId, empresaDestinoId, portal }) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const destinationCheck = await client.query(
      `SELECT 1 FROM personalizacion_texto_ui WHERE empresa_id = $1 AND portal = $2 LIMIT 1`,
      [empresaDestinoId, portal]
    );

    if (destinationCheck.rows.length > 0) {
      const error = new Error('Destination company already has UI customizations');
      error.code = 'CUSTOMIZATIONS_ALREADY_EXIST';
      error.statusCode = 409;
      throw error;
    }

    const sourceRows = await client.query(
      `SELECT empresa_id, portal, idioma, modulo, clave, texto
       FROM personalizacion_texto_ui
       WHERE empresa_id = $1 AND portal = $2`,
      [empresaOrigenId, portal]
    );

    for (const row of sourceRows.rows) {
      await client.query(
        `INSERT INTO personalizacion_texto_ui (id, empresa_id, portal, idioma, modulo, clave, texto, fecha_creacion, fecha_actualizacion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
        [randomUUID(), empresaDestinoId, row.portal, row.idioma, row.modulo, row.clave, row.texto]
      );
    }

    await client.query('COMMIT');

    return {
      created: sourceRows.rowCount ?? 0,
      portal,
      empresaOrigenId,
      empresaDestinoId
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  listUiTextCustomizations,
  getUiTextCustomizationById,
  findUiTextCustomization,
  createOrUpdateUiTextCustomization,
  deleteUiTextCustomization,
  cloneUiTextCustomizations
};

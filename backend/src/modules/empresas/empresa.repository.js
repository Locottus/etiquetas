const { query } = require('../../config/database');

async function findAllEmpresas() {
  const result = await query(`
    SELECT
      e.id, e.nombre, e.direccion, e.telefono, e.pagina_web,
      e.activo, e.fecha_inicio, e.fecha_expiracion, e.fecha_creacion,
      e.zkong_store_id,
      e.external_store_id,
      e.agency_id,
      e.merchant_id,
      e.merchant_name,
      e.contacts,
      e.mailbox,
      e.comment,
      e.zkong_status,
      e.zkong_data_combination,
      e.zkong_source,
      e.fecha_sincronizacion,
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
    `SELECT id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion,
            zkong_store_id, external_store_id, agency_id, merchant_id, merchant_name,
            contacts, mailbox, comment, zkong_status, zkong_data_combination, zkong_source, fecha_sincronizacion
     FROM empresa WHERE id = $1 LIMIT 1`,
    [id]
  );
  return result.rows[0] ?? null;
}

async function findEmpresaByZkongStoreId(zkongStoreId) {
  const result = await query(
    `SELECT id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion,
            zkong_store_id, external_store_id, agency_id, merchant_id, merchant_name,
            contacts, mailbox, comment, zkong_status, zkong_data_combination, zkong_source, fecha_sincronizacion
     FROM empresa
     WHERE zkong_store_id = $1
     LIMIT 1`,
    [zkongStoreId]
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
    `UPDATE empresa SET ${cols.join(', ')} WHERE id = $${i}
     RETURNING id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion,
               zkong_store_id, external_store_id, agency_id, merchant_id, merchant_name,
               contacts, mailbox, comment, zkong_status, zkong_data_combination, zkong_source, fecha_sincronizacion`,
    vals
  );
  return result.rows[0] ?? null;
}

function asNullableText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

async function upsertEmpresaFromZkongStore(store, options = {}) {
  const zkongStoreId = Number(store?.storeId);
  if (!Number.isFinite(zkongStoreId)) {
    throw new Error('Invalid ZKONG storeId for company sync');
  }

  const name = asNullableText(store?.storeName) || `Store ${zkongStoreId}`;
  const status = Number(store?.status);
  const fallbackPhone = asNullableText(store?.phone) || '000000';
  const fallbackAddress = asNullableText(store?.address) || 'N/A';

  const result = await query(
    `INSERT INTO empresa (
        id,
        nombre,
        direccion,
        telefono,
        pagina_web,
        activo,
        fecha_creacion,
        fecha_inicio,
        fecha_expiracion,
        zkong_store_id,
        external_store_id,
        agency_id,
        merchant_id,
        merchant_name,
        contacts,
        mailbox,
        comment,
        zkong_status,
        zkong_data_combination,
        zkong_source,
        fecha_sincronizacion
      )
      VALUES (
        $1, $2, $3, $4, NULL, $5, NOW(), NOW(), NULL,
        $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'zkong', NOW()
      )
      ON CONFLICT (zkong_store_id)
      DO UPDATE SET
        nombre = EXCLUDED.nombre,
        direccion = EXCLUDED.direccion,
        telefono = EXCLUDED.telefono,
        activo = EXCLUDED.activo,
        external_store_id = EXCLUDED.external_store_id,
        agency_id = EXCLUDED.agency_id,
        merchant_id = EXCLUDED.merchant_id,
        merchant_name = EXCLUDED.merchant_name,
        contacts = EXCLUDED.contacts,
        mailbox = EXCLUDED.mailbox,
        comment = EXCLUDED.comment,
        zkong_status = EXCLUDED.zkong_status,
        zkong_data_combination = EXCLUDED.zkong_data_combination,
        zkong_source = EXCLUDED.zkong_source,
        fecha_sincronizacion = NOW()
      RETURNING id, nombre, direccion, telefono, pagina_web, activo, fecha_inicio, fecha_expiracion,
                zkong_store_id, external_store_id, agency_id, merchant_id, merchant_name,
                contacts, mailbox, comment, zkong_status, zkong_data_combination, zkong_source, fecha_sincronizacion`,
    [
      require('crypto').randomUUID(),
      name,
      fallbackAddress,
      fallbackPhone,
      Number.isFinite(status) ? status === 1 : true,
      Math.floor(zkongStoreId),
      asNullableText(store?.externalStoreId),
      Number.isFinite(Number(store?.agencyId)) ? Number(store.agencyId) : null,
      Number.isFinite(Number(store?.merchantId)) ? Number(store.merchantId) : null,
      asNullableText(store?.merchantName),
      asNullableText(store?.contacts),
      asNullableText(store?.mailbox),
      asNullableText(store?.comment),
      Number.isFinite(status) ? Math.floor(status) : 1,
      options?.dataCombination !== undefined ? Number(options.dataCombination) : null
    ]
  );

  return result.rows[0] ?? null;
}

module.exports = {
  findAllEmpresas,
  findEmpresaById,
  findEmpresaByZkongStoreId,
  createEmpresaRecord,
  updateEmpresaRecord,
  upsertEmpresaFromZkongStore
};

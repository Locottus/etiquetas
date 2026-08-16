const { query } = require('../../config/database');
const { randomUUID } = require('crypto');

async function findAllTiendas(empresaId = null) {
  const params = [];
  let whereClause = '';

  if (empresaId) {
    params.push(empresaId);
    whereClause = 'WHERE t.empresa_id = $1';
  }

  const result = await query(`
        SELECT t.id, t.empresa_id, e.nombre AS empresa_nombre, t.nombre, t.codigo, t.direccion, t.activo,
          t.zkong_store_id, t.external_store_id, t.contacts, t.phone, t.mailbox, t.comment, t.zkong_status,
          t.fecha_creacion, t.fecha_actualizacion, t.fecha_sincronizacion
    FROM tienda t
    LEFT JOIN empresa e ON e.id = t.empresa_id
    ${whereClause}
    ORDER BY t.nombre ASC
  `, params);
  return result.rows;
}

async function findTiendaById(id) {
  const result = await query(`
    SELECT t.id, t.empresa_id, e.nombre AS empresa_nombre, t.nombre, t.codigo, t.direccion, t.activo,
           t.zkong_store_id, t.external_store_id, t.contacts, t.phone, t.mailbox, t.comment, t.zkong_status,
           t.fecha_creacion, t.fecha_actualizacion, t.fecha_sincronizacion
    FROM tienda t
    LEFT JOIN empresa e ON e.id = t.empresa_id
    WHERE t.id = $1
    LIMIT 1
  `, [id]);
  return result.rows[0] ?? null;
}

async function createTiendaRecord(data) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO tienda (id, empresa_id, nombre, codigo, direccion, activo, fecha_creacion, fecha_actualizacion)
    VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
    RETURNING id, empresa_id, nombre, codigo, direccion, activo, fecha_creacion, fecha_actualizacion
  `, [id, data.empresaId ?? null, data.nombre, data.codigo ?? null, data.direccion ?? null, data.activo ?? true]);
  return result.rows[0];
}

async function updateTiendaRecord(id, data) {
  const fields = [];
  const values = [];
  let index = 1;

  if (data.empresaId !== undefined) { fields.push(`empresa_id = $${index++}`); values.push(data.empresaId ?? null); }
  if (data.nombre !== undefined) { fields.push(`nombre = $${index++}`); values.push(data.nombre); }
  if (data.codigo !== undefined) { fields.push(`codigo = $${index++}`); values.push(data.codigo ?? null); }
  if (data.direccion !== undefined) { fields.push(`direccion = $${index++}`); values.push(data.direccion ?? null); }
  if (data.activo !== undefined) { fields.push(`activo = $${index++}`); values.push(data.activo); }

  fields.push(`fecha_actualizacion = NOW()`);
  if (fields.length === 0) return null;

  values.push(id);
  const result = await query(`
    UPDATE tienda SET ${fields.join(', ')} WHERE id = $${index} RETURNING id, empresa_id, nombre, codigo, direccion, activo, fecha_creacion, fecha_actualizacion
  `, values);
  return result.rows[0] ?? null;
}

function asNullableText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

async function upsertTiendaFromZkongStore(empresaId, store) {
  const zkongStoreId = Number(store?.storeId);
  if (!empresaId || !Number.isFinite(zkongStoreId)) {
    throw new Error('Invalid company/store mapping for local store sync');
  }

  const status = Number(store?.status);
  const result = await query(
    `INSERT INTO tienda (
        id,
        empresa_id,
        nombre,
        codigo,
        direccion,
        activo,
        zkong_store_id,
        external_store_id,
        contacts,
        phone,
        mailbox,
        comment,
        zkong_status,
        fecha_creacion,
        fecha_actualizacion,
        fecha_sincronizacion
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12, $13,
        NOW(), NOW(), NOW()
      )
      ON CONFLICT (empresa_id, zkong_store_id)
      DO UPDATE SET
        nombre = EXCLUDED.nombre,
        codigo = EXCLUDED.codigo,
        direccion = EXCLUDED.direccion,
        activo = EXCLUDED.activo,
        external_store_id = EXCLUDED.external_store_id,
        contacts = EXCLUDED.contacts,
        phone = EXCLUDED.phone,
        mailbox = EXCLUDED.mailbox,
        comment = EXCLUDED.comment,
        zkong_status = EXCLUDED.zkong_status,
        fecha_actualizacion = NOW(),
        fecha_sincronizacion = NOW()
      RETURNING id, empresa_id, nombre, codigo, direccion, activo,
                zkong_store_id, external_store_id, contacts, phone, mailbox, comment, zkong_status,
                fecha_creacion, fecha_actualizacion, fecha_sincronizacion`,
    [
      randomUUID(),
      empresaId,
      asNullableText(store?.storeName) || `Store ${Math.floor(zkongStoreId)}`,
      asNullableText(store?.externalStoreId),
      asNullableText(store?.address),
      Number.isFinite(status) ? status === 1 : true,
      Math.floor(zkongStoreId),
      asNullableText(store?.externalStoreId),
      asNullableText(store?.contacts),
      asNullableText(store?.phone),
      asNullableText(store?.mailbox),
      asNullableText(store?.comment),
      Number.isFinite(status) ? Math.floor(status) : 1
    ]
  );

  return result.rows[0] ?? null;
}

module.exports = {
  findAllTiendas,
  findTiendaById,
  createTiendaRecord,
  updateTiendaRecord,
  upsertTiendaFromZkongStore
};
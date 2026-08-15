const { query } = require('../../config/database');
const { randomUUID } = require('crypto');

async function findAllLabels(empresaId = null) {
  const params = [];
  let whereClause = '';

  if (empresaId) {
    whereClause = 'WHERE l.empresa_id = $1';
    params.push(empresaId);
  }

  const result = await query(`
    SELECT
      l.id,
      l.empresa_id,
      e.nombre AS empresa_nombre,
      l.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      l.codigo,
      l.codigo_zkong,
      l.nombre,
      l.descripcion,
      l.estado,
      l.item_barcode,
      l.store_id,
      l.metadata,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    ${whereClause}
    ORDER BY l.fecha_creacion DESC
  `, params);

  return result.rows;
}

async function findLabelsByIds(ids = []) {
  if (!Array.isArray(ids) || ids.length === 0) {
    return [];
  }

  const result = await query(`
    SELECT
      l.id,
      l.empresa_id,
      e.nombre AS empresa_nombre,
      l.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      l.codigo,
      l.codigo_zkong,
      l.nombre,
      l.descripcion,
      l.estado,
      l.item_barcode,
      l.store_id,
      l.metadata,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    WHERE l.id = ANY($1::uuid[])
    ORDER BY l.fecha_creacion DESC
  `, [ids]);

  return result.rows;
}

async function findLabelsByCodes(codes = []) {
  if (!Array.isArray(codes) || codes.length === 0) {
    return [];
  }

  const result = await query(`
    SELECT
      l.id,
      l.empresa_id,
      e.nombre AS empresa_nombre,
      l.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      l.codigo,
      l.codigo_zkong,
      l.nombre,
      l.descripcion,
      l.estado,
      l.item_barcode,
      l.store_id,
      l.metadata,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    WHERE l.codigo = ANY($1::text[])
    ORDER BY l.fecha_creacion DESC
  `, [codes]);

  return result.rows;
}

async function findLabelById(id) {
  const result = await query(`
    SELECT
      l.id,
      l.empresa_id,
      e.nombre AS empresa_nombre,
      l.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      l.codigo,
      l.codigo_zkong,
      l.nombre,
      l.descripcion,
      l.estado,
      l.item_barcode,
      l.store_id,
      l.metadata,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    WHERE l.id = $1
    LIMIT 1
  `, [id]);

  return result.rows[0] ?? null;
}

async function createLabelRecord(data) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO etiqueta (
      id,
      empresa_id,
      tienda_id,
      codigo,
      codigo_zkong,
      nombre,
      descripcion,
      estado,
      item_barcode,
      store_id,
      metadata,
      fecha_creacion,
      fecha_actualizacion
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
    RETURNING id, empresa_id, tienda_id, codigo, codigo_zkong, nombre, descripcion, estado, item_barcode, store_id, metadata, fecha_creacion, fecha_actualizacion, fecha_sincronizacion
  `, [
    id,
    data.empresaId,
    data.tiendaId ?? null,
    data.codigo,
    data.codigoZkong ?? null,
    data.nombre ?? null,
    data.descripcion ?? null,
    data.estado ?? 'pendiente',
    data.itemBarcode ?? null,
    data.storeId ?? null,
    JSON.stringify(data.metadata ?? {})
  ]);

  return result.rows[0];
}

async function updateLabelRecord(id, data) {
  const fields = [];
  const values = [];
  let index = 1;

  if (data.empresaId !== undefined) {
    fields.push(`empresa_id = $${index++}`);
    values.push(data.empresaId);
  }

  if (data.tiendaId !== undefined) {
    fields.push(`tienda_id = $${index++}`);
    values.push(data.tiendaId ?? null);
  }

  if (data.codigo !== undefined) {
    fields.push(`codigo = $${index++}`);
    values.push(data.codigo);
  }

  if (data.codigoZkong !== undefined) {
    fields.push(`codigo_zkong = $${index++}`);
    values.push(data.codigoZkong ?? null);
  }

  if (data.nombre !== undefined) {
    fields.push(`nombre = $${index++}`);
    values.push(data.nombre ?? null);
  }

  if (data.descripcion !== undefined) {
    fields.push(`descripcion = $${index++}`);
    values.push(data.descripcion ?? null);
  }

  if (data.estado !== undefined) {
    fields.push(`estado = $${index++}`);
    values.push(data.estado);
  }

  if (data.itemBarcode !== undefined) {
    fields.push(`item_barcode = $${index++}`);
    values.push(data.itemBarcode ?? null);
  }

  if (data.storeId !== undefined) {
    fields.push(`store_id = $${index++}`);
    values.push(data.storeId ?? null);
  }

  if (data.metadata !== undefined) {
    fields.push(`metadata = $${index++}`);
    values.push(JSON.stringify(data.metadata));
  }

  fields.push(`fecha_actualizacion = NOW()`);

  if (fields.length === 0) {
    return null;
  }

  values.push(id);
  const result = await query(`
    UPDATE etiqueta
    SET ${fields.join(', ')}
    WHERE id = $${index}
    RETURNING id, empresa_id, tienda_id, codigo, codigo_zkong, nombre, descripcion, estado, item_barcode, store_id, metadata, fecha_creacion, fecha_actualizacion, fecha_sincronizacion
  `, values);

  return result.rows[0] ?? null;
}

async function deleteLabelRecord(id) {
  const result = await query('DELETE FROM etiqueta WHERE id = $1 RETURNING id', [id]);
  return result.rows[0] ?? null;
}

module.exports = {
  findAllLabels,
  findLabelsByIds,
  findLabelsByCodes,
  findLabelById,
  createLabelRecord,
  updateLabelRecord,
  deleteLabelRecord
};

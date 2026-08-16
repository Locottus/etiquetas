const { randomUUID } = require('crypto');
const { query } = require('../../config/database');

function normalizeMac(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim().toUpperCase().replace(/[^A-F0-9]/g, '');
  return text.length > 0 ? text : null;
}

function toNullableText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

async function findAllAccessPoints(empresaId = null, tiendaId = null) {
  const filters = [];
  const params = [];

  if (empresaId) {
    params.push(empresaId);
    filters.push(`ap.empresa_id = $${params.length}`);
  }

  if (tiendaId) {
    params.push(tiendaId);
    filters.push(`ap.tienda_id = $${params.length}`);
  }

  const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

  const result = await query(
    `SELECT
      ap.id,
      ap.empresa_id,
      e.nombre AS empresa_nombre,
      ap.tienda_id,
      t.nombre AS tienda_nombre,
      ap.zkong_store_id,
      ap.ap_id,
      ap.ap_mac,
      ap.ap_name,
      ap.model,
      ap.sn,
      ap.online,
      ap.operstate,
      ap.comment,
      ap.last_seen_at,
      ap.activo,
      ap.payload,
      ap.fecha_creacion,
      ap.fecha_actualizacion
    FROM zkong_access_point ap
    LEFT JOIN empresa e ON e.id = ap.empresa_id
    LEFT JOIN tienda t ON t.id = ap.tienda_id
    ${whereClause}
    ORDER BY ap.ap_name ASC NULLS LAST, ap.ap_mac ASC`,
    params
  );

  return result.rows;
}

async function findAccessPointById(id) {
  const result = await query(
    `SELECT
      ap.id,
      ap.empresa_id,
      e.nombre AS empresa_nombre,
      ap.tienda_id,
      t.nombre AS tienda_nombre,
      ap.zkong_store_id,
      ap.ap_id,
      ap.ap_mac,
      ap.ap_name,
      ap.model,
      ap.sn,
      ap.online,
      ap.operstate,
      ap.comment,
      ap.last_seen_at,
      ap.activo,
      ap.payload,
      ap.fecha_creacion,
      ap.fecha_actualizacion
    FROM zkong_access_point ap
    LEFT JOIN empresa e ON e.id = ap.empresa_id
    LEFT JOIN tienda t ON t.id = ap.tienda_id
    WHERE ap.id = $1
    LIMIT 1`,
    [id]
  );

  return result.rows[0] ?? null;
}

async function upsertAccessPointFromZkong(empresaId, tiendaId, zkongStoreId, apData = {}) {
  const apMac = normalizeMac(apData.mac ?? apData.Mac);
  if (!apMac) {
    return null;
  }

  const result = await query(
    `INSERT INTO zkong_access_point (
      id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      ap_id,
      ap_mac,
      ap_name,
      model,
      sn,
      online,
      operstate,
      comment,
      last_seen_at,
      activo,
      payload,
      fecha_creacion,
      fecha_actualizacion
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), $13, $14::jsonb, NOW(), NOW()
    )
    ON CONFLICT (tienda_id, ap_mac)
    DO UPDATE SET
      empresa_id = EXCLUDED.empresa_id,
      zkong_store_id = EXCLUDED.zkong_store_id,
      ap_id = EXCLUDED.ap_id,
      ap_name = EXCLUDED.ap_name,
      model = EXCLUDED.model,
      sn = EXCLUDED.sn,
      online = EXCLUDED.online,
      operstate = EXCLUDED.operstate,
      comment = EXCLUDED.comment,
      last_seen_at = NOW(),
      activo = EXCLUDED.activo,
      payload = EXCLUDED.payload,
      fecha_actualizacion = NOW()
    RETURNING *`,
    [
      randomUUID(),
      empresaId,
      tiendaId,
      Number.isFinite(Number(zkongStoreId)) ? Math.floor(Number(zkongStoreId)) : null,
      Number.isFinite(Number(apData.id)) ? Math.floor(Number(apData.id)) : null,
      apMac,
      toNullableText(apData.apName),
      toNullableText(apData.model),
      toNullableText(apData.sn),
      Number.isFinite(Number(apData.online)) ? Math.floor(Number(apData.online)) : null,
      Number.isFinite(Number(apData.operstate)) ? Math.floor(Number(apData.operstate)) : null,
      toNullableText(apData.comment),
      Number(apData.online ?? 0) !== 0,
      JSON.stringify(apData || {})
    ]
  );

  return result.rows[0] ?? null;
}

async function upsertLabelAccessPointAssignment(payload) {
  const result = await query(
    `INSERT INTO etiqueta_access_point (
      id,
      etiqueta_id,
      access_point_id,
      sync_status,
      last_provider_code,
      last_provider_message,
      last_provider_payload,
      fecha_sincronizacion,
      fecha_creacion,
      fecha_actualizacion
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7::jsonb, $8, NOW(), NOW()
    )
    ON CONFLICT (etiqueta_id)
    DO UPDATE SET
      access_point_id = EXCLUDED.access_point_id,
      sync_status = EXCLUDED.sync_status,
      last_provider_code = EXCLUDED.last_provider_code,
      last_provider_message = EXCLUDED.last_provider_message,
      last_provider_payload = EXCLUDED.last_provider_payload,
      fecha_sincronizacion = EXCLUDED.fecha_sincronizacion,
      fecha_actualizacion = NOW()
    RETURNING *`,
    [
      randomUUID(),
      payload.labelId,
      payload.accessPointId,
      payload.syncStatus ?? 'pendiente',
      payload.lastProviderCode ?? null,
      payload.lastProviderMessage ?? null,
      payload.lastProviderPayload ? JSON.stringify(payload.lastProviderPayload) : null,
      payload.fechaSincronizacion ?? null
    ]
  );

  return result.rows[0] ?? null;
}

async function findLabelAccessPointAssignment(labelId) {
  const result = await query(
    `SELECT
      lap.id,
      lap.etiqueta_id,
      lap.access_point_id,
      lap.sync_status,
      lap.last_provider_code,
      lap.last_provider_message,
      lap.last_provider_payload,
      lap.fecha_sincronizacion,
      lap.fecha_creacion,
      lap.fecha_actualizacion,
      ap.ap_mac,
      ap.ap_name,
      ap.online,
      ap.operstate,
      ap.tienda_id,
      ap.empresa_id,
      ap.zkong_store_id
    FROM etiqueta_access_point lap
    LEFT JOIN zkong_access_point ap ON ap.id = lap.access_point_id
    WHERE lap.etiqueta_id = $1
    LIMIT 1`,
    [labelId]
  );

  return result.rows[0] ?? null;
}

module.exports = {
  findAllAccessPoints,
  findAccessPointById,
  upsertAccessPointFromZkong,
  upsertLabelAccessPointAssignment,
  findLabelAccessPointAssignment,
  normalizeMac
};

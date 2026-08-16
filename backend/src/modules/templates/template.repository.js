const { randomUUID } = require('crypto');
const { query } = require('../../config/database');

async function findAllTemplates(empresaId = null, tiendaId = null) {
  const params = [];
  const filters = [];

  if (empresaId) {
    params.push(empresaId);
    filters.push(`zt.empresa_id = $${params.length}`);
  }

  if (tiendaId) {
    params.push(tiendaId);
    filters.push(`zt.tienda_id = $${params.length}`);
  }

  const where = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

  const result = await query(`
    SELECT
      zt.id,
      zt.empresa_id,
      e.nombre AS empresa_nombre,
      zt.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      zt.zkong_store_id,
      zt.template_id,
      zt.template_name,
      zt.scene_number,
      zt.hardware_type,
      zt.template_size,
      zt.resolution,
      zt.attr_category,
      zt.attr_name,
      zt.item_num,
      zt.is_enable,
      zt.payload,
      zt.activo,
      zt.fecha_sincronizacion,
      zt.fecha_creacion,
      zt.fecha_actualizacion
    FROM zkong_template zt
    LEFT JOIN empresa e ON e.id = zt.empresa_id
    LEFT JOIN tienda t ON t.id = zt.tienda_id
    ${where}
    ORDER BY zt.fecha_actualizacion DESC, zt.template_id DESC
  `, params);

  return result.rows;
}

async function findTemplateByTiendaAndTemplateId(tiendaId, templateId) {
  const result = await query(`
    SELECT
      id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      hardware_type,
      template_size,
      resolution,
      attr_category,
      attr_name,
      item_num,
      is_enable,
      payload,
      activo,
      fecha_sincronizacion,
      fecha_creacion,
      fecha_actualizacion
    FROM zkong_template
    WHERE tienda_id = $1
      AND template_id = $2
    LIMIT 1
  `, [tiendaId, templateId]);

  return result.rows[0] ?? null;
}

async function createTemplateRecord(data) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO zkong_template (
      id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      hardware_type,
      template_size,
      resolution,
      attr_category,
      attr_name,
      item_num,
      is_enable,
      payload,
      activo,
      fecha_sincronizacion,
      fecha_creacion,
      fecha_actualizacion
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15,
      $16, $17, NOW(), NOW()
    )
    RETURNING
      id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      hardware_type,
      template_size,
      resolution,
      attr_category,
      attr_name,
      item_num,
      is_enable,
      payload,
      activo,
      fecha_sincronizacion,
      fecha_creacion,
      fecha_actualizacion
  `, [
    id,
    data.empresaId,
    data.tiendaId,
    data.zkongStoreId,
    data.templateId,
    data.templateName ?? null,
    data.sceneNumber ?? null,
    data.hardwareType ?? null,
    data.templateSize ?? null,
    data.resolution ?? null,
    data.attrCategory ?? null,
    data.attrName ?? null,
    data.itemNum ?? null,
    data.isEnable ?? null,
    data.payload ?? {},
    data.activo ?? true,
    data.fechaSincronizacion ?? null
  ]);

  return result.rows[0] ?? null;
}

async function updateTemplateRecord(id, fields = {}) {
  const cols = [];
  const values = [];
  let index = 1;

  if (fields.zkongStoreId !== undefined) { cols.push(`zkong_store_id = $${index++}`); values.push(fields.zkongStoreId ?? null); }
  if (fields.templateName !== undefined) { cols.push(`template_name = $${index++}`); values.push(fields.templateName ?? null); }
  if (fields.sceneNumber !== undefined) { cols.push(`scene_number = $${index++}`); values.push(fields.sceneNumber ?? null); }
  if (fields.hardwareType !== undefined) { cols.push(`hardware_type = $${index++}`); values.push(fields.hardwareType ?? null); }
  if (fields.templateSize !== undefined) { cols.push(`template_size = $${index++}`); values.push(fields.templateSize ?? null); }
  if (fields.resolution !== undefined) { cols.push(`resolution = $${index++}`); values.push(fields.resolution ?? null); }
  if (fields.attrCategory !== undefined) { cols.push(`attr_category = $${index++}`); values.push(fields.attrCategory ?? null); }
  if (fields.attrName !== undefined) { cols.push(`attr_name = $${index++}`); values.push(fields.attrName ?? null); }
  if (fields.itemNum !== undefined) { cols.push(`item_num = $${index++}`); values.push(fields.itemNum ?? null); }
  if (fields.isEnable !== undefined) { cols.push(`is_enable = $${index++}`); values.push(fields.isEnable ?? null); }
  if (fields.payload !== undefined) { cols.push(`payload = $${index++}::jsonb`); values.push(JSON.stringify(fields.payload ?? {})); }
  if (fields.activo !== undefined) { cols.push(`activo = $${index++}`); values.push(Boolean(fields.activo)); }
  if (fields.fechaSincronizacion !== undefined) { cols.push(`fecha_sincronizacion = $${index++}`); values.push(fields.fechaSincronizacion ?? null); }

  if (cols.length === 0) {
    return null;
  }

  cols.push('fecha_actualizacion = NOW()');
  values.push(id);

  const result = await query(`
    UPDATE zkong_template
    SET ${cols.join(', ')}
    WHERE id = $${index}
    RETURNING
      id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      hardware_type,
      template_size,
      resolution,
      attr_category,
      attr_name,
      item_num,
      is_enable,
      payload,
      activo,
      fecha_sincronizacion,
      fecha_creacion,
      fecha_actualizacion
  `, values);

  return result.rows[0] ?? null;
}

async function upsertTemplateByTiendaAndTemplateId(data) {
  const existing = await findTemplateByTiendaAndTemplateId(data.tiendaId, data.templateId);
  if (existing) {
    return updateTemplateRecord(existing.id, data);
  }

  return createTemplateRecord(data);
}

async function createTemplateLabelBindingRecord(data = {}) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO etiqueta_template_binding (
      id,
      etiqueta_id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      operation,
      status,
      price_tag_code,
      item_bar_code,
      product_codes,
      provider_code,
      provider_message,
      provider_payload,
      error_code,
      error_message,
      created_by
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13::jsonb, $14, $15,
      $16::jsonb, $17, $18, $19
    )
    RETURNING
      id,
      etiqueta_id,
      empresa_id,
      tienda_id,
      zkong_store_id,
      template_id,
      template_name,
      scene_number,
      operation,
      status,
      price_tag_code,
      item_bar_code,
      product_codes,
      provider_code,
      provider_message,
      provider_payload,
      error_code,
      error_message,
      created_by,
      fecha_creacion
  `, [
    id,
    data.labelId,
    data.empresaId ?? null,
    data.tiendaId ?? null,
    data.zkongStoreId ?? null,
    data.templateId ?? null,
    data.templateName ?? null,
    data.sceneNumber ?? null,
    data.operation || 'bind_template',
    data.status || 'success',
    data.priceTagCode ?? null,
    data.itemBarCode ?? null,
    JSON.stringify(Array.isArray(data.productCodes) ? data.productCodes : []),
    data.providerCode ?? null,
    data.providerMessage ?? null,
    JSON.stringify(data.providerPayload ?? null),
    data.errorCode ?? null,
    data.errorMessage ?? null,
    data.createdBy ?? null
  ]);

  return result.rows[0] ?? null;
}

async function findTemplateLabelBindingsByLabelId(labelId, limit = 30) {
  const safeLimit = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(100, Math.trunc(Number(limit)))) : 30;
  const result = await query(`
    SELECT
      etb.id,
      etb.etiqueta_id,
      etb.empresa_id,
      etb.tienda_id,
      etb.zkong_store_id,
      etb.template_id,
      etb.template_name,
      etb.scene_number,
      etb.operation,
      etb.status,
      etb.price_tag_code,
      etb.item_bar_code,
      etb.product_codes,
      etb.provider_code,
      etb.provider_message,
      etb.provider_payload,
      etb.error_code,
      etb.error_message,
      etb.created_by,
      etb.fecha_creacion,
      e.nombre AS empresa_nombre,
      t.nombre AS tienda_nombre
    FROM etiqueta_template_binding etb
    LEFT JOIN empresa e ON e.id = etb.empresa_id
    LEFT JOIN tienda t ON t.id = etb.tienda_id
    WHERE etb.etiqueta_id = $1
    ORDER BY etb.fecha_creacion DESC
    LIMIT ${safeLimit}
  `, [labelId]);

  return result.rows;
}

module.exports = {
  findAllTemplates,
  findTemplateByTiendaAndTemplateId,
  upsertTemplateByTiendaAndTemplateId,
  createTemplateLabelBindingRecord,
  findTemplateLabelBindingsByLabelId
};

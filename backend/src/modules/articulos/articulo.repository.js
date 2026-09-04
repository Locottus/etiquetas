const { randomUUID } = require('crypto');
const { query } = require('../../config/database');

async function findAllArticulos(empresaId = null) {
  const params = [];
  let whereClause = '';

  if (empresaId) {
    params.push(empresaId);
    whereClause = 'WHERE a.empresa_id = $1';
  }

  const result = await query(`
    SELECT
      a.id,
      a.empresa_id,
      e.nombre AS empresa_nombre,
      a.product_code,
      a.product_sku,
      a.item_title,
      a.promotion_text,
      a.bar_code,
      a.original_price,
      a.price,
      a.unit_name,
      a.attr_category,
      a.attr_name,
      a.cust_feature1,
      a.cust_feature2,
      a.cust_feature3,
      a.cust_feature4,
      a.cust_feature5,
      a.cust_feature6,
      a.cust_feature7,
      a.cust_feature8,
      a.cust_feature9,
      a.cust_feature10,
      a.cust_feature11,
      a.cust_feature12,
      a.sync_status,
      a.zkong_store_id,
      a.price_tag_bar_code,
      a.zkong_template_id,
      a.zkong_template_name,
      a.source,
      a.fecha_sincronizacion,
      a.activo,
      a.fecha_creacion,
      a.fecha_actualizacion
    FROM articulo a
    LEFT JOIN empresa e ON e.id = a.empresa_id
    ${whereClause}
    ORDER BY a.fecha_creacion DESC
  `, params);

  return result.rows;
}

async function findArticuloById(id) {
  const result = await query(`
    SELECT
      a.id,
      a.empresa_id,
      e.nombre AS empresa_nombre,
      a.product_code,
      a.product_sku,
      a.item_title,
      a.promotion_text,
      a.bar_code,
      a.original_price,
      a.price,
      a.unit_name,
      a.attr_category,
      a.attr_name,
      a.cust_feature1,
      a.cust_feature2,
      a.cust_feature3,
      a.cust_feature4,
      a.cust_feature5,
      a.cust_feature6,
      a.cust_feature7,
      a.cust_feature8,
      a.cust_feature9,
      a.cust_feature10,
      a.cust_feature11,
      a.cust_feature12,
      a.sync_status,
      a.zkong_store_id,
      a.price_tag_bar_code,
      a.zkong_template_id,
      a.zkong_template_name,
      a.source,
      a.fecha_sincronizacion,
      a.activo,
      a.fecha_creacion,
      a.fecha_actualizacion
    FROM articulo a
    LEFT JOIN empresa e ON e.id = a.empresa_id
    WHERE a.id = $1
    LIMIT 1
  `, [id]);

  return result.rows[0] ?? null;
}

async function findArticuloByEmpresaAndProductCode(empresaId, productCode) {
  const result = await query(`
    SELECT id, empresa_id, product_code
    FROM articulo
    WHERE empresa_id = $1
      AND product_code = $2
    LIMIT 1
  `, [empresaId, productCode]);

  return result.rows[0] ?? null;
}

async function createArticuloRecord(data) {
  const id = randomUUID();
  const result = await query(`
    INSERT INTO articulo (
      id,
      empresa_id,
      product_code,
      product_sku,
      item_title,
      promotion_text,
      bar_code,
      original_price,
      price,
      unit_name,
      attr_category,
      attr_name,
      cust_feature1,
      cust_feature2,
      cust_feature3,
      cust_feature4,
      cust_feature5,
      cust_feature6,
      cust_feature7,
      cust_feature8,
      cust_feature9,
      cust_feature10,
      cust_feature11,
      cust_feature12,
      sync_status,
      zkong_store_id,
      price_tag_bar_code,
      zkong_template_id,
      zkong_template_name,
      source,
      fecha_sincronizacion,
      activo,
      fecha_creacion,
      fecha_actualizacion
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, NOW(), NOW())
    RETURNING id, empresa_id, product_code, product_sku, item_title, promotion_text, bar_code, original_price, price, unit_name, attr_category, attr_name, cust_feature1, cust_feature2, cust_feature3, cust_feature4, cust_feature5, cust_feature6, cust_feature7, cust_feature8, cust_feature9, cust_feature10, cust_feature11, cust_feature12, sync_status, zkong_store_id, price_tag_bar_code, zkong_template_id, zkong_template_name, source, fecha_sincronizacion, activo, fecha_creacion, fecha_actualizacion
  `, [
    id,
    data.empresaId,
    data.productCode,
    data.productSku ?? null,
    data.itemTitle ?? null,
    data.promotionText ?? null,
    data.barCode ?? null,
    data.originalPrice ?? null,
    data.price ?? null,
    data.unitName ?? null,
    data.attrCategory ?? null,
    data.attrName ?? null,
    data.custFeature1 ?? null,
    data.custFeature2 ?? null,
    data.custFeature3 ?? null,
    data.custFeature4 ?? null,
    data.custFeature5 ?? null,
    data.custFeature6 ?? null,
    data.custFeature7 ?? null,
    data.custFeature8 ?? null,
    data.custFeature9 ?? null,
    data.custFeature10 ?? null,
    data.custFeature11 ?? null,
    data.custFeature12 ?? null,
    data.syncStatus ?? 'pendiente',
    data.zkongStoreId ?? null,
    data.priceTagBarCode ?? null,
    data.zkongTemplateId ?? null,
    data.zkongTemplateName ?? null,
    data.source ?? 'local',
    data.fechaSincronizacion ?? null,
    data.activo ?? true
  ]);

  return result.rows[0];
}

async function updateArticuloRecord(id, fields) {
  const cols = [];
  const vals = [];
  let i = 1;

  if (fields.empresaId !== undefined) { cols.push(`empresa_id = $${i++}`); vals.push(fields.empresaId ?? null); }
  if (fields.productCode !== undefined) { cols.push(`product_code = $${i++}`); vals.push(fields.productCode ?? null); }
  if (fields.productSku !== undefined) { cols.push(`product_sku = $${i++}`); vals.push(fields.productSku ?? null); }
  if (fields.itemTitle !== undefined) { cols.push(`item_title = $${i++}`); vals.push(fields.itemTitle ?? null); }
  if (fields.promotionText !== undefined) { cols.push(`promotion_text = $${i++}`); vals.push(fields.promotionText ?? null); }
  if (fields.barCode !== undefined) { cols.push(`bar_code = $${i++}`); vals.push(fields.barCode ?? null); }
  if (fields.originalPrice !== undefined) { cols.push(`original_price = $${i++}`); vals.push(fields.originalPrice ?? null); }
  if (fields.price !== undefined) { cols.push(`price = $${i++}`); vals.push(fields.price ?? null); }
  if (fields.unitName !== undefined) { cols.push(`unit_name = $${i++}`); vals.push(fields.unitName ?? null); }
  if (fields.attrCategory !== undefined) { cols.push(`attr_category = $${i++}`); vals.push(fields.attrCategory ?? null); }
  if (fields.attrName !== undefined) { cols.push(`attr_name = $${i++}`); vals.push(fields.attrName ?? null); }
  if (fields.custFeature1 !== undefined) { cols.push(`cust_feature1 = $${i++}`); vals.push(fields.custFeature1 ?? null); }
  if (fields.custFeature2 !== undefined) { cols.push(`cust_feature2 = $${i++}`); vals.push(fields.custFeature2 ?? null); }
  if (fields.custFeature3 !== undefined) { cols.push(`cust_feature3 = $${i++}`); vals.push(fields.custFeature3 ?? null); }
  if (fields.custFeature4 !== undefined) { cols.push(`cust_feature4 = $${i++}`); vals.push(fields.custFeature4 ?? null); }
  if (fields.custFeature5 !== undefined) { cols.push(`cust_feature5 = $${i++}`); vals.push(fields.custFeature5 ?? null); }
  if (fields.custFeature6 !== undefined) { cols.push(`cust_feature6 = $${i++}`); vals.push(fields.custFeature6 ?? null); }
  if (fields.custFeature7 !== undefined) { cols.push(`cust_feature7 = $${i++}`); vals.push(fields.custFeature7 ?? null); }
  if (fields.custFeature8 !== undefined) { cols.push(`cust_feature8 = $${i++}`); vals.push(fields.custFeature8 ?? null); }
  if (fields.custFeature9 !== undefined) { cols.push(`cust_feature9 = $${i++}`); vals.push(fields.custFeature9 ?? null); }
  if (fields.custFeature10 !== undefined) { cols.push(`cust_feature10 = $${i++}`); vals.push(fields.custFeature10 ?? null); }
  if (fields.custFeature11 !== undefined) { cols.push(`cust_feature11 = $${i++}`); vals.push(fields.custFeature11 ?? null); }
  if (fields.custFeature12 !== undefined) { cols.push(`cust_feature12 = $${i++}`); vals.push(fields.custFeature12 ?? null); }
  if (fields.syncStatus !== undefined) { cols.push(`sync_status = $${i++}`); vals.push(fields.syncStatus ?? null); }
  if (fields.zkongStoreId !== undefined) { cols.push(`zkong_store_id = $${i++}`); vals.push(fields.zkongStoreId ?? null); }
  if (fields.priceTagBarCode !== undefined) { cols.push(`price_tag_bar_code = $${i++}`); vals.push(fields.priceTagBarCode ?? null); }
  if (fields.zkongTemplateId !== undefined) { cols.push(`zkong_template_id = $${i++}`); vals.push(fields.zkongTemplateId ?? null); }
  if (fields.zkongTemplateName !== undefined) { cols.push(`zkong_template_name = $${i++}`); vals.push(fields.zkongTemplateName ?? null); }
  if (fields.source !== undefined) { cols.push(`source = $${i++}`); vals.push(fields.source ?? null); }
  if (fields.fechaSincronizacion !== undefined) { cols.push(`fecha_sincronizacion = $${i++}`); vals.push(fields.fechaSincronizacion ?? null); }
  if (fields.activo !== undefined) { cols.push(`activo = $${i++}`); vals.push(fields.activo); }

  if (cols.length === 0) {
    return null;
  }

  cols.push('fecha_actualizacion = NOW()');
  vals.push(id);

  const result = await query(`
    UPDATE articulo
    SET ${cols.join(', ')}
    WHERE id = $${i}
    RETURNING id, empresa_id, product_code, product_sku, item_title, promotion_text, bar_code, original_price, price, unit_name, attr_category, attr_name, cust_feature1, cust_feature2, cust_feature3, cust_feature4, cust_feature5, cust_feature6, cust_feature7, cust_feature8, cust_feature9, cust_feature10, cust_feature11, cust_feature12, sync_status, zkong_store_id, price_tag_bar_code, zkong_template_id, zkong_template_name, source, fecha_sincronizacion, activo, fecha_creacion, fecha_actualizacion
  `, vals);

  return result.rows[0] ?? null;
}

async function upsertArticuloByEmpresaAndProductCode(data) {
  const existing = await findArticuloByEmpresaAndProductCode(data.empresaId, data.productCode);
  if (existing) {
    return updateArticuloRecord(existing.id, data);
  }

  return createArticuloRecord(data);
}

async function deactivateArticuloRecord(id) {
  const result = await query(`
    UPDATE articulo
    SET activo = FALSE,
        fecha_actualizacion = NOW()
    WHERE id = $1
    RETURNING id
  `, [id]);

  return result.rows[0] ?? null;
}

module.exports = {
  findAllArticulos,
  findArticuloById,
  findArticuloByEmpresaAndProductCode,
  createArticuloRecord,
  updateArticuloRecord,
  upsertArticuloByEmpresaAndProductCode,
  deactivateArticuloRecord
};

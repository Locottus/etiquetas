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
      l.articulo_id,
      l.sync_status,
      COALESCE(a.product_code, l.product_code) AS product_code,
      COALESCE(a.product_sku, l.product_sku) AS product_sku,
      COALESCE(a.item_title, l.item_title) AS item_title,
      COALESCE(a.promotion_text, l.promotion_text) AS promotion_text,
      COALESCE(a.bar_code, l.bar_code) AS bar_code,
      COALESCE(a.original_price, l.original_price) AS original_price,
      COALESCE(a.price, l.price) AS price,
      COALESCE(a.unit_name, l.unit_name) AS unit_name,
      COALESCE(a.attr_category, l.attr_category) AS attr_category,
      COALESCE(a.attr_name, l.attr_name) AS attr_name,
      COALESCE(a.cust_feature1, l.cust_feature1) AS cust_feature1,
      COALESCE(a.cust_feature2, l.cust_feature2) AS cust_feature2,
      lap.access_point_id,
      zap.ap_mac AS access_point_mac,
      zap.ap_name AS access_point_name,
      zap.online AS access_point_online,
      lap.sync_status AS access_point_sync_status,
      lap.fecha_sincronizacion AS access_point_fecha_sincronizacion,
      l.zkong_store_id,
      l.price_tag_bar_code,
      l.zkong_template_id,
      l.zkong_template_name,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    LEFT JOIN articulo a ON a.id = l.articulo_id
    LEFT JOIN etiqueta_access_point lap ON lap.etiqueta_id = l.id
    LEFT JOIN zkong_access_point zap ON zap.id = lap.access_point_id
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
      l.articulo_id,
      l.sync_status,
      COALESCE(a.product_code, l.product_code) AS product_code,
      COALESCE(a.product_sku, l.product_sku) AS product_sku,
      COALESCE(a.item_title, l.item_title) AS item_title,
      COALESCE(a.promotion_text, l.promotion_text) AS promotion_text,
      COALESCE(a.bar_code, l.bar_code) AS bar_code,
      COALESCE(a.original_price, l.original_price) AS original_price,
      COALESCE(a.price, l.price) AS price,
      COALESCE(a.unit_name, l.unit_name) AS unit_name,
      COALESCE(a.attr_category, l.attr_category) AS attr_category,
      COALESCE(a.attr_name, l.attr_name) AS attr_name,
      COALESCE(a.cust_feature1, l.cust_feature1) AS cust_feature1,
      COALESCE(a.cust_feature2, l.cust_feature2) AS cust_feature2,
      lap.access_point_id,
      zap.ap_mac AS access_point_mac,
      zap.ap_name AS access_point_name,
      zap.online AS access_point_online,
      lap.sync_status AS access_point_sync_status,
      lap.fecha_sincronizacion AS access_point_fecha_sincronizacion,
      l.zkong_store_id,
      l.price_tag_bar_code,
      l.zkong_template_id,
      l.zkong_template_name,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    LEFT JOIN articulo a ON a.id = l.articulo_id
    LEFT JOIN etiqueta_access_point lap ON lap.etiqueta_id = l.id
    LEFT JOIN zkong_access_point zap ON zap.id = lap.access_point_id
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
      l.articulo_id,
      l.sync_status,
      COALESCE(a.product_code, l.product_code) AS product_code,
      COALESCE(a.product_sku, l.product_sku) AS product_sku,
      COALESCE(a.item_title, l.item_title) AS item_title,
      COALESCE(a.promotion_text, l.promotion_text) AS promotion_text,
      COALESCE(a.bar_code, l.bar_code) AS bar_code,
      COALESCE(a.original_price, l.original_price) AS original_price,
      COALESCE(a.price, l.price) AS price,
      COALESCE(a.unit_name, l.unit_name) AS unit_name,
      COALESCE(a.attr_category, l.attr_category) AS attr_category,
      COALESCE(a.attr_name, l.attr_name) AS attr_name,
      COALESCE(a.cust_feature1, l.cust_feature1) AS cust_feature1,
      COALESCE(a.cust_feature2, l.cust_feature2) AS cust_feature2,
      lap.access_point_id,
      zap.ap_mac AS access_point_mac,
      zap.ap_name AS access_point_name,
      zap.online AS access_point_online,
      lap.sync_status AS access_point_sync_status,
      lap.fecha_sincronizacion AS access_point_fecha_sincronizacion,
      l.zkong_store_id,
      l.price_tag_bar_code,
      l.zkong_template_id,
      l.zkong_template_name,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    LEFT JOIN articulo a ON a.id = l.articulo_id
    LEFT JOIN etiqueta_access_point lap ON lap.etiqueta_id = l.id
    LEFT JOIN zkong_access_point zap ON zap.id = lap.access_point_id
    WHERE COALESCE(a.product_code, l.product_code) = ANY($1::text[])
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
      l.articulo_id,
      l.sync_status,
      COALESCE(a.product_code, l.product_code) AS product_code,
      COALESCE(a.product_sku, l.product_sku) AS product_sku,
      COALESCE(a.item_title, l.item_title) AS item_title,
      COALESCE(a.promotion_text, l.promotion_text) AS promotion_text,
      COALESCE(a.bar_code, l.bar_code) AS bar_code,
      COALESCE(a.original_price, l.original_price) AS original_price,
      COALESCE(a.price, l.price) AS price,
      COALESCE(a.unit_name, l.unit_name) AS unit_name,
      COALESCE(a.attr_category, l.attr_category) AS attr_category,
      COALESCE(a.attr_name, l.attr_name) AS attr_name,
      COALESCE(a.cust_feature1, l.cust_feature1) AS cust_feature1,
      COALESCE(a.cust_feature2, l.cust_feature2) AS cust_feature2,
      lap.access_point_id,
      zap.ap_mac AS access_point_mac,
      zap.ap_name AS access_point_name,
      zap.online AS access_point_online,
      lap.sync_status AS access_point_sync_status,
      lap.fecha_sincronizacion AS access_point_fecha_sincronizacion,
      l.zkong_store_id,
      l.price_tag_bar_code,
      l.zkong_template_id,
      l.zkong_template_name,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    LEFT JOIN articulo a ON a.id = l.articulo_id
    LEFT JOIN etiqueta_access_point lap ON lap.etiqueta_id = l.id
    LEFT JOIN zkong_access_point zap ON zap.id = lap.access_point_id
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
      articulo_id,
      sync_status,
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
      zkong_store_id,
      price_tag_bar_code,
      zkong_template_id,
      zkong_template_name,
      fecha_creacion,
      fecha_actualizacion
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, NOW(), NOW())
    RETURNING id, empresa_id, tienda_id, articulo_id, sync_status, product_code, product_sku, item_title, promotion_text, bar_code, original_price, price, unit_name, attr_category, attr_name, cust_feature1, cust_feature2, zkong_store_id, price_tag_bar_code, zkong_template_id, zkong_template_name, fecha_creacion, fecha_actualizacion, fecha_sincronizacion
  `, [
    id,
    data.empresaId,
    data.tiendaId ?? null,
    data.articuloId ?? null,
    data.syncStatus ?? 'pendiente',
    data.productCode,
    data.productSku ?? null,
    data.itemTitle ?? null,
    data.promotionText ?? null,
    data.barCode ?? null,
    data.originalPrice ?? null,
    data.price ?? data.originalPrice ?? null,
    data.unitName ?? null,
    data.attrCategory ?? null,
    data.attrName ?? null,
    data.custFeature1 ?? null,
    data.custFeature2 ?? null,
    data.zkongStoreId ?? null,
    data.priceTagBarCode ?? null,
    data.zkongTemplateId ?? null,
    data.zkongTemplateName ?? null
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

  if (data.articuloId !== undefined) {
    fields.push(`articulo_id = $${index++}`);
    values.push(data.articuloId ?? null);
  }

  if (data.syncStatus !== undefined) {
    fields.push(`sync_status = $${index++}`);
    values.push(data.syncStatus ?? null);
  }

  if (data.productCode !== undefined) {
    fields.push(`product_code = $${index++}`);
    values.push(data.productCode ?? null);
  }

  if (data.productSku !== undefined) {
    fields.push(`product_sku = $${index++}`);
    values.push(data.productSku ?? null);
  }

  if (data.itemTitle !== undefined) {
    fields.push(`item_title = $${index++}`);
    values.push(data.itemTitle ?? null);
  }

  if (data.promotionText !== undefined) {
    fields.push(`promotion_text = $${index++}`);
    values.push(data.promotionText ?? null);
  }

  if (data.barCode !== undefined) {
    fields.push(`bar_code = $${index++}`);
    values.push(data.barCode ?? null);
  }

  if (data.originalPrice !== undefined) {
    fields.push(`original_price = $${index++}`);
    values.push(data.originalPrice ?? null);
  }

  if (data.price !== undefined) {
    fields.push(`price = $${index++}`);
    values.push(data.price ?? null);
  }

  if (data.unitName !== undefined) {
    fields.push(`unit_name = $${index++}`);
    values.push(data.unitName ?? null);
  }

  if (data.attrCategory !== undefined) {
    fields.push(`attr_category = $${index++}`);
    values.push(data.attrCategory ?? null);
  }

  if (data.attrName !== undefined) {
    fields.push(`attr_name = $${index++}`);
    values.push(data.attrName ?? null);
  }

  if (data.custFeature1 !== undefined) {
    fields.push(`cust_feature1 = $${index++}`);
    values.push(data.custFeature1 ?? null);
  }

  if (data.custFeature2 !== undefined) {
    fields.push(`cust_feature2 = $${index++}`);
    values.push(data.custFeature2 ?? null);
  }

  if (data.zkongStoreId !== undefined) {
    fields.push(`zkong_store_id = $${index++}`);
    values.push(data.zkongStoreId ?? null);
  }

  if (data.priceTagBarCode !== undefined) {
    fields.push(`price_tag_bar_code = $${index++}`);
    values.push(data.priceTagBarCode ?? null);
  }

  if (data.zkongTemplateId !== undefined) {
    fields.push(`zkong_template_id = $${index++}`);
    values.push(data.zkongTemplateId ?? null);
  }

  if (data.zkongTemplateName !== undefined) {
    fields.push(`zkong_template_name = $${index++}`);
    values.push(data.zkongTemplateName ?? null);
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
    RETURNING id, empresa_id, tienda_id, articulo_id, sync_status, product_code, product_sku, item_title, promotion_text, bar_code, original_price, price, unit_name, attr_category, attr_name, cust_feature1, cust_feature2, zkong_store_id, price_tag_bar_code, zkong_template_id, zkong_template_name, fecha_creacion, fecha_actualizacion, fecha_sincronizacion
  `, values);

  return result.rows[0] ?? null;
}

async function deleteLabelRecord(id) {
  const result = await query('DELETE FROM etiqueta WHERE id = $1 RETURNING id', [id]);
  return result.rows[0] ?? null;
}

async function findLabelByEmpresaAndProductCode(empresaId, productCode) {
  if (!empresaId || !productCode) {
    return null;
  }

  const result = await query(`
    SELECT
      l.id,
      l.empresa_id,
      e.nombre AS empresa_nombre,
      l.tienda_id,
      t.nombre AS tienda_nombre,
      t.codigo AS tienda_codigo,
      l.articulo_id,
      l.sync_status,
      COALESCE(a.product_code, l.product_code) AS product_code,
      COALESCE(a.product_sku, l.product_sku) AS product_sku,
      COALESCE(a.item_title, l.item_title) AS item_title,
      COALESCE(a.promotion_text, l.promotion_text) AS promotion_text,
      COALESCE(a.bar_code, l.bar_code) AS bar_code,
      COALESCE(a.original_price, l.original_price) AS original_price,
      COALESCE(a.price, l.price) AS price,
      COALESCE(a.unit_name, l.unit_name) AS unit_name,
      COALESCE(a.attr_category, l.attr_category) AS attr_category,
      COALESCE(a.attr_name, l.attr_name) AS attr_name,
      COALESCE(a.cust_feature1, l.cust_feature1) AS cust_feature1,
      COALESCE(a.cust_feature2, l.cust_feature2) AS cust_feature2,
      lap.access_point_id,
      zap.ap_mac AS access_point_mac,
      zap.ap_name AS access_point_name,
      zap.online AS access_point_online,
      lap.sync_status AS access_point_sync_status,
      lap.fecha_sincronizacion AS access_point_fecha_sincronizacion,
      l.zkong_store_id,
      l.price_tag_bar_code,
      l.zkong_template_id,
      l.zkong_template_name,
      l.fecha_creacion,
      l.fecha_actualizacion,
      l.fecha_sincronizacion
    FROM etiqueta l
    LEFT JOIN empresa e ON e.id = l.empresa_id
    LEFT JOIN tienda t ON t.id = l.tienda_id
    LEFT JOIN articulo a ON a.id = l.articulo_id
    LEFT JOIN etiqueta_access_point lap ON lap.etiqueta_id = l.id
    LEFT JOIN zkong_access_point zap ON zap.id = lap.access_point_id
    WHERE l.empresa_id = $1
      AND (l.product_code = $2 OR a.product_code = $2)
    LIMIT 1
  `, [empresaId, productCode]);

  return result.rows[0] ?? null;
}

async function upsertLabelByEmpresaAndProductCode(data) {
  if (!data?.empresaId || !data?.productCode) {
    return null;
  }

  const existing = await findLabelByEmpresaAndProductCode(data.empresaId, data.productCode);
  if (existing) {
    return updateLabelRecord(existing.id, data);
  }

  return createLabelRecord(data);
}

module.exports = {
  findAllLabels,
  findLabelsByIds,
  findLabelsByCodes,
  findLabelById,
  findLabelByEmpresaAndProductCode,
  createLabelRecord,
  updateLabelRecord,
  upsertLabelByEmpresaAndProductCode,
  deleteLabelRecord
};

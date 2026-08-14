require('dotenv').config();
const db = require('./src/config/database');
const {
  authenticateZkongProvider,
  resolveZkongTenant,
  buildZkongSyncPayload
} = require('./src/modules/providers/provider.service');

function pick(rows, name) {
  const hit = rows.find((row) => row.nombre === name);
  return hit ? hit.valor : '';
}

async function postJson(url, token, language, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
      Language: language || 'en'
    },
    body: JSON.stringify(body)
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return { status: response.status, ok: response.ok, body: json };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function toIntPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '1';
  }

  return String(Math.max(1, Math.round(num)));
}

async function main() {
  const settings = await db.query("SELECT nombre, valor FROM provider_setting WHERE nombre IN ('zkong.account','zkong.password','zkong.baseUrl','zkong.language')");
  const creds = {
    account: pick(settings.rows, 'zkong.account'),
    password: pick(settings.rows, 'zkong.password'),
    baseUrl: pick(settings.rows, 'zkong.baseUrl') || 'https://esl-eu.zkong.com',
    language: pick(settings.rows, 'zkong.language') || 'en'
  };

  const labelResult = await db.query("SELECT id, codigo, codigo_zkong AS \"codigoZkong\", descripcion, estado, item_barcode AS \"itemBarcode\", store_id AS \"storeId\", metadata FROM etiqueta WHERE codigo = '816753723' ORDER BY fecha_actualizacion DESC LIMIT 1");
  if (!labelResult.rows.length) {
    console.log('Label 816753723 not found');
    process.exit(0);
  }

  const label = labelResult.rows[0];
  const auth = await authenticateZkongProvider(creds);
  const token = auth?.data?.token || auth?.token;
  if (!token) {
    throw new Error('Missing ZKONG token');
  }

  const tenant = resolveZkongTenant(auth, creds);
  const storeId = String(label?.metadata?.zkongStoreId || '').trim();
  const base = buildZkongSyncPayload(label, tenant, { storeId });
  const item = base.itemList[0];
  const baseUrl = creds.baseUrl.replace(/\/+$/, '');
  const endpoint = `${baseUrl}/zk/item/batchImportItem`;

  const variants = [];

  variants.push({
    name: 'current',
    payload: clone(base)
  });

  {
    const payload = clone(base);
    payload.itemList[0].attrCategory = 'default';
    payload.itemList[0].attrName = 'default';
    variants.push({ name: 'default_attrs', payload });
  }

  {
    const payload = clone(base);
    payload.itemList[0].barCode = String(label.itemBarcode || label.codigo || '816753723').replace(/\D/g, '');
    payload.itemList[0].productSku = payload.itemList[0].barCode;
    payload.itemList[0].productCode = String(label.codigo || payload.itemList[0].productCode);
    variants.push({ name: 'sku_eq_barcode', payload });
  }

  {
    const payload = clone(base);
    payload.itemList[0].attrCategory = 'default';
    payload.itemList[0].attrName = 'default';
    payload.itemList[0].barCode = '7861090012345';
    payload.itemList[0].productSku = '7861090012345';
    payload.itemList[0].productCode = String(label.codigo || payload.itemList[0].productCode);
    payload.itemList[0].originalPrice = toIntPrice(item.originalPrice);
    payload.itemList[0].price = toIntPrice(item.price);
    payload.itemList[0].promotionText = 'Etiqueta 816753723 actualizada';
    variants.push({ name: 'ean13_default_attrs_int_price', payload });
  }

  {
    const payload = clone(base);
    payload.itemList[0].attrCategory = 'default';
    payload.itemList[0].attrName = 'default';
    payload.itemList[0].barCode = '7861090012345';
    payload.itemList[0].productSku = '7861090012345';
    payload.itemList[0].productCode = '816753723';
    payload.itemList[0].itemTitle = 'Etiqueta 816753723';
    payload.itemList[0].promotionText = 'Cambio desde API';
    payload.itemList[0].custFeature1 = 'Fast-Price.com';
    payload.itemList[0].custFeature2 = 'Aldana';
    payload.itemList[0].originalPrice = '201';
    payload.itemList[0].price = '201';
    variants.push({ name: 'strict_minimal_candidate', payload });
  }

  let success = null;
  for (const variant of variants) {
    const result = await postJson(endpoint, token, creds.language, variant.payload);
    const code = result?.body?.code;
    const successFlag = result?.body?.success;
    const message = result?.body?.message || result?.body?.originalMessage || null;
    const data = result?.body?.data || null;

    console.log(`VARIANT ${variant.name}`);
    console.log(JSON.stringify({
      httpStatus: result.status,
      success: successFlag,
      code,
      message,
      data
    }, null, 2));

    if (successFlag === true && (code === 17002 || code === 10000)) {
      success = { variant, response: result.body };
      break;
    }
  }

  if (!success) {
    console.log('NO_SUCCESS_VARIANT');
    process.exit(0);
  }

  console.log('SUCCESS_VARIANT');
  console.log(JSON.stringify({ name: success.variant.name, payload: success.variant.payload, response: success.response }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
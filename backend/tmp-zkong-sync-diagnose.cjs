require('dotenv').config();
const db = require('./src/config/database');
const svc = require('./src/modules/providers/provider.service');

function pick(rows, name) {
  for (const row of rows) {
    if (row.nombre === name) return row.valor;
  }
  return '';
}

(async function main(){
  const settingsResult = await db.query("SELECT nombre, valor FROM provider_setting WHERE nombre IN ('zkong.account','zkong.password','zkong.baseUrl','zkong.language')");
  const creds = {
    account: pick(settingsResult.rows, 'zkong.account'),
    password: pick(settingsResult.rows, 'zkong.password'),
    baseUrl: pick(settingsResult.rows, 'zkong.baseUrl'),
    language: pick(settingsResult.rows, 'zkong.language')
  };

  const labelResult = await db.query("SELECT id, codigo, codigo_zkong AS \"codigoZkong\", descripcion, estado, item_barcode AS \"itemBarcode\", store_id AS \"storeId\", metadata FROM etiqueta WHERE codigo = '816753723' ORDER BY fecha_actualizacion DESC LIMIT 1");
  if (!labelResult.rows.length) {
    console.log(JSON.stringify({ ok: false, message: 'Label 816753723 not found' }, null, 2));
    process.exit(0);
  }

  const label = labelResult.rows[0];

  const diagnostics = await svc.buildZkongSyncDiagnostics(
    label,
    creds,
    async function(c){ return svc.authenticateZkongProvider(c); }
  );

  let syncOutcome = null;
  try {
    const result = await svc.syncLabelToZkong(
      label,
      creds,
      null,
      async function(c){ return svc.authenticateZkongProvider(c); }
    );
    syncOutcome = { ok: true, result };
  } catch (error) {
    syncOutcome = {
      ok: false,
      message: error && error.message ? error.message : 'unknown error',
      code: error && error.code ? error.code : null,
      details: error && error.details ? error.details : null
    };
  }

  const output = {
    label: {
      id: label.id,
      codigo: label.codigo,
      codigoZkong: label.codigoZkong,
      itemBarcode: label.itemBarcode,
      storeId: label.storeId,
      metadata: label.metadata
    },
    diagnostics: {
      login: diagnostics.login,
      configured: diagnostics.configured,
      effective: diagnostics.effective,
      mismatch: diagnostics.mismatch,
      storeResolution: diagnostics.storeResolution,
      syncPayload: diagnostics.syncPayload
    },
    syncOutcome
  };

  console.log(JSON.stringify(output, null, 2));
  process.exit(0);
})().catch(function(err){
  console.error(err);
  process.exit(1);
});

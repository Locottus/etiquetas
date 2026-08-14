require('dotenv').config();
const fs = require('fs');
const db = require('./src/config/database');
const svc = require('./src/modules/providers/provider.service');

function pick(rows, name) {
  for (const row of rows) {
    if (row.nombre === name) {
      return row.valor;
    }
  }

  return '';
}

async function main() {
  const settingsResult = await db.query("SELECT nombre, valor FROM provider_setting WHERE nombre IN ('zkong.account','zkong.password','zkong.baseUrl','zkong.language')");
  const creds = {
    account: pick(settingsResult.rows, 'zkong.account'),
    password: pick(settingsResult.rows, 'zkong.password'),
    baseUrl: pick(settingsResult.rows, 'zkong.baseUrl'),
    language: pick(settingsResult.rows, 'zkong.language')
  };

  const labelResult = await db.query("SELECT id, codigo, codigo_zkong AS \"codigoZkong\", descripcion, estado, item_barcode AS \"itemBarcode\", store_id AS \"storeId\", metadata FROM etiqueta WHERE codigo = '816753723' ORDER BY fecha_actualizacion DESC LIMIT 1");
  if (!labelResult.rows.length) {
    const report = { ok: false, message: 'Label 816753723 not found' };
    fs.writeFileSync('./tmp-zkong-sync-report.json', JSON.stringify(report, null, 2));
    console.log('REPORT_WRITTEN:not_found');
    return;
  }

  const label = labelResult.rows[0];
  const diagnostics = await svc.buildZkongSyncDiagnostics(
    label,
    creds,
    async (value) => svc.authenticateZkongProvider(value)
  );

  let syncError = null;
  try {
    await svc.syncLabelToZkong(label, creds, null, async (value) => svc.authenticateZkongProvider(value));
  } catch (error) {
    syncError = {
      message: error?.message || null,
      code: error?.code || null,
      details: error?.details || null
    };
  }

  const report = {
    ok: true,
    label: {
      codigo: label.codigo,
      codigoZkong: label.codigoZkong,
      itemBarcode: label.itemBarcode,
      storeId: label.storeId,
      zkongStoreId: label.metadata?.zkongStoreId || null,
      priceTagBarCode: label.metadata?.priceTagBarCode || null
    },
    effective: diagnostics?.effective || null,
    mismatch: diagnostics?.mismatch || null,
    storeResolution: diagnostics?.storeResolution
      ? {
          storeId: diagnostics.storeResolution.storeId,
          source: diagnostics.storeResolution.source,
          availableStoresCount: Array.isArray(diagnostics.storeResolution.availableStores)
            ? diagnostics.storeResolution.availableStores.length
            : 0
        }
      : null,
    syncPayload: diagnostics?.syncPayload || null,
    syncError
  };

  fs.writeFileSync('./tmp-zkong-sync-report.json', JSON.stringify(report, null, 2));
  console.log('REPORT_WRITTEN');
  console.log(`code=${syncError?.code || 'none'}`);
  console.log(`message=${syncError?.message || 'none'}`);
  if (syncError?.details?.providerCode !== undefined && syncError?.details?.providerCode !== null) {
    console.log(`providerCode=${syncError.details.providerCode}`);
  }
}

main().catch((error) => {
  const report = {
    ok: false,
    fatal: {
      message: error?.message || 'unknown',
      stack: error?.stack || null
    }
  };
  fs.writeFileSync('./tmp-zkong-sync-report.json', JSON.stringify(report, null, 2));
  console.error('REPORT_FAILED');
  console.error(error);
  process.exit(1);
});require('dotenv').config();
const fs = require('fs');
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
    console.log('Label not found');
    process.exit(0);
  }

  const label = labelResult.rows[0];
  const diagnostics = await svc.buildZkongSyncDiagnostics(label, creds, async function(c){ return svc.authenticateZkongProvider(c); });

  let syncError = null;
  try {
    await svc.syncLabelToZkong(label, creds, null, async function(c){ return svc.authenticateZkongProvider(c); });
  } catch (error) {
    syncError = {
      message: error && error.message ? error.message : null,
      code: error && error.code ? error.code : null,
      details: error && error.details ? error.details : null
    };
  }

  const report = {
    label: {
      codigo: label.codigo,
      codigoZkong: label.codigoZkong,
      itemBarcode: label.itemBarcode,
      storeId: label.storeId,
      zkongStoreId: label.metadata && label.metadata.zkongStoreId ? label.metadata.zkongStoreId : null,
      priceTagBarCode: label.metadata && label.metadata.priceTagBarCode ? label.metadata.priceTagBarCode : null
    },
    effective: diagnostics.effective,
    mismatch: diagnostics.mismatch,
    storeResolution: diagnostics.storeResolution ? {
      storeId: diagnostics.storeResolution.storeId,
      source: diagnostics.storeResolution.source,
      availableStoresCount: Array.isArray(diagnostics.storeResolution.availableStores) ? diagnostics.storeResolution.availableStores.length : 0
    } : null,
    syncPayload: diagnostics.syncPayload,
    syncError
  };

  fs.writeFileSync('.\\tmp-zkong-sync-report.json', JSON.stringify(report, null, 2));
  console.log('REPORT_OK');
  console.log('code=' + (syncError && syncError.code ? syncError.code : 'none'));
  console.log('message=' + (syncError && syncError.message ? syncError.message : 'none'));
  if (syncError && syncError.details && syncError.details.providerCode !== undefined && syncError.details.providerCode !== null) {
    console.log('providerCode=' + String(syncError.details.providerCode));
  }
  process.exit(0);
})().catch(function(err){
  console.error(err);
  process.exit(1);
});

require('dotenv').config();
const fs = require('fs');
const path = require('path');

const { initializeDatabase, closeDatabase, query } = require('./src/config/database');
const { getLabel, getLabelsByCodes, createLabel, updateLabel } = require('./src/modules/labels/label.service');
const { buildZkongSyncPayload, resolveZkongTenant, syncLabelToZkong } = require('./src/modules/providers/provider.service');

async function main() {
  await initializeDatabase();

  const companyResult = await query('SELECT id, nombre FROM empresa ORDER BY fecha_creacion ASC LIMIT 1');
  if (companyResult.rows.length === 0) {
    throw new Error('No company found in database.');
  }

  const company = companyResult.rows[0];
  const storeResult = await query('SELECT id, nombre, codigo FROM tienda WHERE empresa_id = $1 ORDER BY fecha_creacion ASC LIMIT 1', [company.id]);
  const store = storeResult.rows[0] || null;

  const existing = await getLabelsByCodes(['816753723']);
  let label = existing[0] || null;

  if (!label) {
    label = await createLabel({
      empresaId: company.id,
      tiendaId: store?.id ?? null,
      storeId: store?.nombre ?? 'General',
      productCode: '816753723',
      productSku: '816753723',
      itemTitle: 'ZKONG 2.9 ESL-BWRY',
      promotionText: 'Creada para validacion de reingenieria canónica',
      originalPrice: '157.90',
      price: '157.90',
      barCode: '816753723',
      syncStatus: 'pendiente',
      unitName: 1,
      attrCategory: 'default',
      attrName: 'default',
      custFeature1: company.nombre,
      custFeature2: store?.nombre ?? 'general',
      zkongStoreId: process.env.ZKONG_STORE_ID || '1760015968050',
      priceTagBarCode: '816753723'
    });
  }

  const updated = await updateLabel(label.id, {
    productCode: '816753723',
    productSku: '816753723',
    itemTitle: 'ZKONG 2.9 ESL-BWRY',
    promotionText: `Actualizada por validacion UI/Excel ${new Date().toISOString()}`,
    originalPrice: '157.90',
    price: '157.90',
    barCode: '816753723',
    syncStatus: 'pendiente',
    unitName: 1,
    attrCategory: 'default',
    attrName: 'default',
    custFeature1: company.nombre,
    custFeature2: store?.nombre ?? 'general',
    tiendaId: store?.id ?? null,
    zkongStoreId: process.env.ZKONG_STORE_ID || '1760015968050',
    priceTagBarCode: '816753723'
  });

  if (!updated) {
    throw new Error('Update returned null for etiqueta 816753723.');
  }

  const fresh = await getLabel(updated.id);
  const tenant = resolveZkongTenant({}, {});
  const payload = buildZkongSyncPayload(fresh, tenant, { storeId: fresh?.zkongStoreId || process.env.ZKONG_STORE_ID || '1760015968050' });

  const mockAuth = async () => ({
    success: true,
    data: {
      token: 'mock-token',
      currentUser: {
        agencyId: 'mock-agency',
        merchantId: 'mock-merchant'
      }
    }
  });

  const mockFetcher = async (url) => ({
    ok: true,
    json: async () => {
      if (url.includes('/zk/store/storeList')) {
        return {
          success: true,
          code: 10000,
          data: [
            {
              storeId: Number(process.env.ZKONG_STORE_ID || '1760015968050'),
              storeName: 'Mock Store',
              status: 1
            }
          ]
        };
      }

      return {
        success: true,
        code: 10000,
        data: {}
      };
    }
  });

  const syncResult = await syncLabelToZkong(
    fresh,
    { storeId: fresh?.zkongStoreId || process.env.ZKONG_STORE_ID || '1760015968050' },
    mockFetcher,
    mockAuth
  );

  const report = {
    ok: true,
    company: { id: company.id, nombre: company.nombre },
    store: store ? { id: store.id, nombre: store.nombre, codigo: store.codigo } : null,
    label: {
      id: fresh.id,
      productCode: fresh.productCode,
      productSku: fresh.productSku,
      itemTitle: fresh.itemTitle,
      promotionText: fresh.promotionText,
      price: fresh.price,
      syncStatus: fresh.syncStatus,
      zkongStoreId: fresh.zkongStoreId,
      priceTagBarCode: fresh.priceTagBarCode
    },
    payloadPreview: payload,
    syncWarnings: syncResult.warnings || []
  };

  fs.writeFileSync(path.resolve(__dirname, 'tmp-validate-816753723.result.json'), JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    const errorReport = {
      ok: false,
      message: error?.message || 'Unknown error',
      stack: error?.stack || null
    };

    fs.writeFileSync(path.resolve(__dirname, 'tmp-validate-816753723.result.json'), JSON.stringify(errorReport, null, 2));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });

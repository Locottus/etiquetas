require('dotenv').config();

const db = require('./src/config/database');
const { normalizeImportedLabelRows } = require('./src/modules/labels/label-import');
const { getLabelsByCodes } = require('./src/modules/labels/label.service');

(async () => {
  await db.initializeDatabase();

  const companies = [
    { id: '6a07b75f-0ceb-4b38-9675-5300a3997867', nombre: 'Aldana Store - Empresa' },
    { id: '1bbfab71-675d-45ac-b383-283af8bb32f1', nombre: 'LACTEOS Y DELICATESSEN GERARDO S.R.L' }
  ];

  const stores = [
    {
      id: '2ad5521a-c5c2-441f-b8b2-c5d78779e0ed',
      empresaId: '6a07b75f-0ceb-4b38-9675-5300a3997867',
      nombre: 'Aldana Store - Empresa',
      codigo: 'ALDANA-001'
    }
  ];

  const rows = [
    {
      productCode: '816753723',
      productSku: '816753723',
      empresa: 'Aldana Store - Empresa',
      tienda: 'Aldana Store - Empresa'
    }
  ];

  const normalized = normalizeImportedLabelRows(rows, companies, stores, '6a07b75f-0ceb-4b38-9675-5300a3997867');
  const existing = await getLabelsByCodes(normalized.map((r) => r.productCode));

  const map = new Map(existing.map((label) => [`${label.empresaId || 'null'}|${label.productCode}`, label.id]));
  const key = `${normalized[0].empresaId || 'null'}|${normalized[0].productCode}`;

  console.log(JSON.stringify({
    normalized,
    existing: existing.map((label) => ({
      id: label.id,
      empresaId: label.empresaId,
      tiendaId: label.tiendaId,
      productCode: label.productCode
    })),
    key,
    hit: map.get(key) || null
  }, null, 2));

  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

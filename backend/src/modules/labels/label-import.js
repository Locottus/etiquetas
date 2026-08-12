const { randomUUID } = require('crypto');

function normalizeImportedLabelRows(rows = [], companies = [], fallbackCompanyId = null) {
  const companyLookup = new Map((companies || []).map((company) => [String(company.nombre || '').trim().toLowerCase(), company.id]));

  return (rows || []).map((row) => {
    const codigo = String(row.codigo ?? row.code ?? row.etiqueta ?? '').trim();
    const nombre = String(row.nombre ?? row.name ?? '').trim() || null;
    const estado = String(row.estado ?? row.status ?? 'pendiente').trim().toLowerCase() || 'pendiente';
    const itemBarcode = String(row.sku ?? row.itemBarcode ?? row.barcode ?? row.item_barcode ?? '').trim() || null;
    const empresaName = String(row.empresa ?? row.company ?? row.empresanombre ?? '').trim();
    const tiendaName = String(row.tienda ?? row.store ?? row.tiendaNombre ?? row.storeName ?? '').trim();

    return {
      codigo,
      nombre,
      estado,
      itemBarcode,
      empresaId: companyLookup.get(empresaName.toLowerCase()) || fallbackCompanyId || null,
      tiendaId: null,
      storeId: tiendaName || null,
      metadata: {
        importedFrom: 'excel',
        sourceRow: codigo || null
      }
    };
  }).filter((row) => row.codigo);
}

async function importLabelsFromRows(rows, companies, fallbackCompanyId, createLabelFn) {
  const normalizedRows = normalizeImportedLabelRows(rows, companies, fallbackCompanyId);
  const results = [];

  for (const row of normalizedRows) {
    results.push(await createLabelFn(row));
  }

  return results;
}

module.exports = {
  normalizeImportedLabelRows,
  importLabelsFromRows
};

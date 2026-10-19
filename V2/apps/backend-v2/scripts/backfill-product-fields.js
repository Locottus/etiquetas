'use strict';

// Copies the extended V1 articulo fields (original price, promotion text, unit, attributes, custFeature1..12)
// onto products that were already migrated. Dry-run unless --apply is given. Only fills V2 products that
// match a V1 articulo by store + code; nothing is sent to ZKONG.
//   $env:V1_DATABASE_URL=...; node --env-file=../../.env scripts/backfill-product-fields.js [--apply]
const { Pool } = require('pg');
const { pool: v2 } = require('../src/db/pool');
const { ARTICULO_EXTENDED_COLUMNS, extendedFromArticulo } = require('./articulo-fields');

const apply = process.argv.includes('--apply');
const BATCH = 1000;

async function main() {
  const source = process.env.V1_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!source || !v2) throw new Error('Configure V1_DATABASE_URL/DATABASE_URL and the V2 database.');
  const v1 = new Pool({ connectionString: source, ssl: { rejectUnauthorized: false }, max: 2 });
  const report = [];
  try {
    const mappings = (await v2.query(`
      SELECT m.store_id::text AS store_id, m.company_id::text AS company_id, m.external_id, co.code
      FROM esl_store_mappings m JOIN companies co ON co.id = m.company_id
      WHERE m.status = 'active' AND co.code LIKE 'V1-%'`)).rows;
    for (const mapping of mappings) {
      const articulos = (await v1.query(
        `SELECT bar_code, product_code, ${ARTICULO_EXTENDED_COLUMNS.join(', ')} FROM articulo
         WHERE zkong_store_id = $1 AND activo AND item_title IS NOT NULL ORDER BY id`, [mapping.external_id],
      )).rows;
      // The first articulo per code wins, matching the importer that merges duplicate codes.
      const byCode = new Map();
      for (const row of articulos) {
        const code = row.bar_code || row.product_code;
        if (code && !byCode.has(code)) byCode.set(code, extendedFromArticulo(row));
      }
      const entries = [...byCode.entries()];
      let updated = 0;
      if (apply) {
        for (let i = 0; i < entries.length; i += BATCH) {
          const part = entries.slice(i, i + BATCH);
          const result = await v2.query(
            `UPDATE products p SET original_price = t.original_price, promotion_text = t.promotion_text, unit_name = t.unit_name,
               attr_category = t.attr_category, attr_name = t.attr_name, cust_features = t.cust_features, updated_at = NOW()
             FROM unnest($3::text[], $4::numeric[], $5::text[], $6::int[], $7::text[], $8::text[], $9::jsonb[])
               AS t(gtin, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features)
             WHERE p.company_id = $1::uuid AND p.store_id = $2::uuid AND p.gtin = t.gtin`,
            [mapping.company_id, mapping.store_id, part.map(([code]) => code), part.map(([, f]) => f.originalPrice),
              part.map(([, f]) => f.promotionText), part.map(([, f]) => f.unitName), part.map(([, f]) => f.attrCategory),
              part.map(([, f]) => f.attrName), part.map(([, f]) => JSON.stringify(f.custFeatures))],
          );
          updated += result.rowCount;
        }
      }
      const withFields = entries.filter(([, f]) => f.originalPrice !== null || f.promotionText || f.attrCategory || Object.keys(f.custFeatures).length).length;
      report.push({ company: mapping.code, store: mapping.external_id, v1Codes: entries.length, withExtendedData: withFields, updated });
    }
  } finally {
    await v1.end();
  }
  console.log(apply ? 'APPLIED' : 'DRY RUN (use --apply to write)');
  console.table(report);
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => { await v2?.end(); });

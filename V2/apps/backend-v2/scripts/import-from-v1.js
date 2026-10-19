'use strict';

// One-shot V1 -> V2 migration. Reads the V1 database (V1_DATABASE_URL or DATABASE_URL) and writes to the
// configured V2 database. Dry-run unless --apply is given. Idempotent: existing companies (code V1-<slug>),
// stores, mappings, products (by store + gtin) and labels are reused, never duplicated.
// ZKONG stores already mapped to any V2 connection (e.g. via the onboarding import) are skipped.
//   node --env-file=../../../backend/.env --env-file=../../.env scripts/import-from-v1.js [--apply]
// ZKONG credentials come from V1 provider_setting (or ZKONG_ACCOUNT/ZKONG_PASSWORD) and are stored encrypted
// through the V2 secret store; they are never printed.
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const { createSecretStore } = require('../src/adapters/connection-secrets');
const { pool: v2 } = require('../src/db/pool');
const { getPrisma } = require('../src/db/prisma');
const { ARTICULO_EXTENDED_COLUMNS, extendedFromArticulo } = require('./articulo-fields');

const apply = process.argv.includes('--apply');
const BATCH = 1000;
const slug = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase().slice(0, 60);
const money = (value) => {
  const n = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

async function v1Credentials(v1) {
  const rows = (await v1.query("SELECT nombre, valor FROM provider_setting WHERE nombre LIKE 'zkong.%'")).rows;
  const map = Object.fromEntries(rows.map((row) => [row.nombre.replace('zkong.', ''), row.valor]));
  const account = process.env.ZKONG_ACCOUNT ?? map.account;
  const password = process.env.ZKONG_PASSWORD ?? map.password;
  if (!account || !password) throw new Error('ZKONG credentials not found in V1 provider_setting or environment.');
  return { account, password, baseUrl: map.baseUrl || 'https://esl-eu.zkong.com', language: map.language || 'en' };
}

async function main() {
  const source = process.env.V1_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!source || !v2) throw new Error('Configure V1_DATABASE_URL/DATABASE_URL and the V2 database.');
  const v1 = new Pool({ connectionString: source, ssl: { rejectUnauthorized: false }, max: 2 });
  const report = [];
  const secretStore = apply ? createSecretStore({ prisma: getPrisma() }) : null;

  try {
    const credentials = await v1Credentials(v1);
    const provider = (await v2.query("SELECT id::text FROM esl_providers WHERE code = 'zkong' AND active")).rows[0];
    if (!provider) throw new Error("Provider 'zkong' is not seeded or is inactive in V2.");
    const mapped = new Set((await v2.query("SELECT external_id FROM esl_store_mappings WHERE status = 'active'")).rows.map((row) => row.external_id));

    const empresas = (await v1.query('SELECT id, nombre FROM empresa WHERE activo ORDER BY nombre')).rows;
    for (const empresa of empresas) {
      const tiendas = (await v1.query('SELECT id, nombre, codigo, zkong_store_id FROM tienda WHERE empresa_id = $1 AND activo', [empresa.id])).rows;
      const pending = tiendas.filter((tienda) => tienda.zkong_store_id && !mapped.has(String(tienda.zkong_store_id)));
      const line = { empresa: empresa.nombre, tiendas: tiendas.length, skippedAlreadyMapped: tiendas.length - pending.length, products: 0, labels: 0, bindings: 0 };
      report.push(line);
      if (!pending.length) continue;

      const code = `V1-${slug(empresa.nombre)}`;
      const client = apply ? await v2.connect() : null;
      try {
        if (client) await client.query('BEGIN');
        const run = (text, params) => (client ?? v2).query(text, params);

        let companyId = (await v2.query('SELECT id::text FROM companies WHERE code = $1', [code])).rows[0]?.id;
        if (!companyId && apply) {
          companyId = randomUUID();
          await run('INSERT INTO companies (id, code, name) VALUES ($1, $2, $3)', [companyId, code, empresa.nombre]);
        }
        let connectionId = companyId
          ? (await v2.query('SELECT id::text FROM esl_connections WHERE company_id = $1 AND provider_id = $2 ORDER BY created_at LIMIT 1', [companyId, provider.id])).rows[0]?.id
          : null;
        if (!connectionId && apply) {
          connectionId = randomUUID();
          await run(
            "INSERT INTO esl_connections (id, company_id, provider_id, name, status, config) VALUES ($1, $2, $3, $4, 'pending', $5::jsonb)",
            [connectionId, companyId, provider.id, `ZKONG ${empresa.nombre}`, JSON.stringify({ account: credentials.account, baseUrl: credentials.baseUrl, language: credentials.language })],
          );
        }

        for (const tienda of pending) {
          const articulos = (await v1.query(
            `SELECT id, product_code, product_sku, bar_code, item_title, price, ${ARTICULO_EXTENDED_COLUMNS.join(', ')} FROM articulo WHERE empresa_id = $1 AND zkong_store_id = $2 AND activo`,
            [empresa.id, String(tienda.zkong_store_id)],
          )).rows;
          const etiquetas = (await v1.query(
            'SELECT price_tag_bar_code, articulo_id FROM etiqueta WHERE tienda_id = $1 AND price_tag_bar_code IS NOT NULL', [tienda.id],
          )).rows;
          line.products += articulos.length;
          line.labels += etiquetas.length;
          if (!apply) continue;

          const storeCode = `zkong-${tienda.zkong_store_id}`;
          const store = (await run(
            `INSERT INTO stores (id, company_id, code, name) VALUES ($1, $2, $3, $4)
             ON CONFLICT (company_id, code) DO UPDATE SET updated_at = stores.updated_at RETURNING id::text`,
            [randomUUID(), companyId, storeCode, tienda.nombre],
          )).rows[0];
          await run(
            `INSERT INTO esl_store_mappings (id, company_id, connection_id, store_id, external_id) VALUES ($1, $2, $3, $4, $5)`,
            [randomUUID(), companyId, connectionId, store.id, String(tienda.zkong_store_id)],
          );

          const existing = new Set((await run('SELECT gtin FROM products WHERE company_id = $1 AND store_id = $2', [companyId, store.id])).rows.map((row) => row.gtin));
          const productIdByArticulo = new Map();
          const fresh = [];
          for (const articulo of articulos) {
            const gtin = articulo.bar_code || articulo.product_code;
            if (!gtin || !articulo.item_title || existing.has(gtin)) continue;
            existing.add(gtin);
            const id = randomUUID();
            productIdByArticulo.set(articulo.id, id);
            fresh.push({ id, sku: articulo.product_sku || articulo.product_code, gtin, title: articulo.item_title.slice(0, 260), price: money(articulo.price), ...extendedFromArticulo(articulo) });
          }
          for (let i = 0; i < fresh.length; i += BATCH) {
            const part = fresh.slice(i, i + BATCH);
            await run(
              `INSERT INTO products (id, company_id, store_id, sku, gtin, title, price, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features)
               SELECT id, $1::uuid, $2::uuid, sku, gtin, title, price, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features
               FROM unnest($3::uuid[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::text[], $10::int[], $11::text[], $12::text[], $13::jsonb[])
                 AS t(id, sku, gtin, title, price, original_price, promotion_text, unit_name, attr_category, attr_name, cust_features)`,
              [companyId, store.id, part.map((p) => p.id), part.map((p) => p.sku), part.map((p) => p.gtin), part.map((p) => p.title), part.map((p) => p.price),
                part.map((p) => p.originalPrice), part.map((p) => p.promotionText), part.map((p) => p.unitName), part.map((p) => p.attrCategory),
                part.map((p) => p.attrName), part.map((p) => JSON.stringify(p.custFeatures))],
            );
          }
          for (const etiqueta of etiquetas) {
            const labelId = (await run(
              `INSERT INTO labels (id, company_id, connection_id, store_id, display_code, status) VALUES ($1, $2, $3, $4, $5, 'available')
               ON CONFLICT (connection_id, display_code) DO UPDATE SET updated_at = labels.updated_at RETURNING id::text`,
              [randomUUID(), companyId, connectionId, store.id, etiqueta.price_tag_bar_code],
            )).rows[0].id;
            const articulo = articulos.find((item) => item.id === etiqueta.articulo_id);
            if (!articulo) continue;
            const gtin = articulo.bar_code || articulo.product_code;
            const productId = productIdByArticulo.get(articulo.id)
              ?? (await run('SELECT id::text FROM products WHERE company_id = $1 AND store_id = $2 AND gtin = $3', [companyId, store.id, gtin])).rows[0]?.id;
            const active = (await run("SELECT 1 FROM product_label_bindings WHERE label_id = $1 AND status IN ('pending','active')", [labelId])).rowCount;
            if (!productId || active) continue;
            await run(
              `INSERT INTO product_label_bindings (id, company_id, connection_id, label_id, product_id, status, bound_at, metadata)
               VALUES ($1, $2, $3, $4, $5, 'active', NOW(), $6::jsonb)`,
              [randomUUID(), companyId, connectionId, labelId, productId, JSON.stringify({ imported: true, source: 'v1', displayCode: etiqueta.price_tag_bar_code, externalLabelId: etiqueta.price_tag_bar_code, externalStoreId: String(tienda.zkong_store_id) })],
            );
            await run("UPDATE labels SET status = 'bound', updated_at = NOW() WHERE id = $1", [labelId]);
            line.bindings += 1;
          }
        }
        if (client) {
          await client.query('COMMIT');
          await secretStore.save({ connectionId, companyId, secret: { password: credentials.password } });
        }
      } catch (error) {
        if (client) await client.query('ROLLBACK');
        throw error;
      } finally {
        client?.release();
      }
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

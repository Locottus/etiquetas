'use strict';

const { pool } = require('../src/db/pool');

(async () => {
  try {
    const result = await pool.query(`
      SELECT company.id AS "companyId", company.code AS "companyCode", company.name AS "companyName",
             store.id AS "storeId", store.code AS "storeCode", store.name AS "storeName",
             connection.id AS "connectionId", connection.name AS "connectionName", connection.status AS "connectionStatus",
             provider.code AS "providerCode", mapping.external_id AS "externalStoreId"
      FROM companies AS company
      LEFT JOIN stores AS store ON store.company_id = company.id AND store.status = 'active'
      LEFT JOIN esl_connections AS connection ON connection.company_id = company.id AND connection.status = 'active'
      LEFT JOIN esl_providers AS provider ON provider.id = connection.provider_id
      LEFT JOIN esl_store_mappings AS mapping ON mapping.company_id = company.id AND mapping.store_id = store.id
        AND mapping.connection_id = connection.id AND mapping.status = 'active'
      WHERE company.status = 'active'
      ORDER BY company.name, store.name, connection.name
    `);
    console.log(JSON.stringify(result.rows, null, 2));
  } finally {
    await pool.end();
  }
})().catch((error) => {
  console.error('Read-only target query failed:', error.code || error.name, error.message);
  process.exitCode = 1;
});

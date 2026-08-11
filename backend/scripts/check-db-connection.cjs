const { Client } = require('pg');

function getConfig() {
  const connectionString = process.env.DATABASE_URL;

  if (connectionString) {
    return {
      connectionString,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 10000
    };
  }

  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 10000
  };
}

async function main() {
  const client = new Client(getConfig());

  try {
    await client.connect();
    const result = await client.query('SELECT current_database(), current_user');
    console.log('DB_CONNECT_OK');
    console.log(JSON.stringify(result.rows[0]));
  } catch (error) {
    console.error('DB_CONNECT_FAIL');
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

main();

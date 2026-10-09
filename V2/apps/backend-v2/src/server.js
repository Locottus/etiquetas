'use strict';

const { app } = require('./app');
const { pool } = require('./db/pool');
const { initializeLocalDemoData } = require('./bootstrap/demo-data');

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

let server;

async function start() {
  if (!pool || !app.locals.authService) {
    throw new Error('Database configuration (V2_DB_HOST or DATABASE_URL) and V2_JWT_SECRET are required to start backend-v2.');
  }

  if (process.env.V2_DEMO_MODE === 'true') {
    await initializeLocalDemoData(pool);
  }
  await app.locals.authService.bootstrapUsers();

  server = app.listen(port, () => {
    console.log(`ESL CRM V2 API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('V2 backend startup failed', { name: error.name, message: error.message });
  process.exitCode = 1;
});

async function shutdown() {
  if (!server) {
    if (pool) await pool.end();
    process.exit(0);
  }

  server.close(async () => {
    if (pool) await pool.end();
    process.exit(0);
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
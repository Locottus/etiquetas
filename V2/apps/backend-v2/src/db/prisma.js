'use strict';

const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { pool } = require('./pool');

let client;

// Reuses the verified-TLS pg pool so Prisma and the SQL repositories share one connection policy.
function createPrismaClient({ database = pool, schema = process.env.V2_DB_SCHEMA } = {}) {
  if (!database) throw new Error('Configure V2_DB_HOST or DATABASE_URL before using Prisma.');
  return new PrismaClient({ adapter: new PrismaPg(database, schema ? { schema } : undefined) });
}

function getPrisma() {
  client ??= createPrismaClient();
  return client;
}

module.exports = { createPrismaClient, getPrisma };

'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');

async function runSeed(database, fileName) {
  const seedPath = path.resolve(__dirname, '../../../../infrastructure/db/seeds', fileName);
  const sql = await readFile(seedPath, 'utf8');
  await database.query(sql);
}

async function initializeLocalDemoData(database) {
  await runSeed(database, '002_zkong2_simulator.sql');
  await runSeed(database, '003_multi_provider_demo.sql');
}

module.exports = { initializeLocalDemoData };
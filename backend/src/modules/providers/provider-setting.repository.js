const { query } = require('../../config/database');
const { randomUUID } = require('crypto');

async function listProviderSettings() {
  const result = await query(`SELECT id, nombre, valor FROM provider_setting ORDER BY nombre ASC`);
  return result.rows;
}

async function getProviderSetting(name) {
  const result = await query(`SELECT id, nombre, valor FROM provider_setting WHERE nombre = $1 LIMIT 1`, [name]);
  return result.rows[0] ?? null;
}

async function upsertProviderSetting(name, value) {
  const existing = await getProviderSetting(name);
  if (existing) {
    const result = await query(`UPDATE provider_setting SET valor = $1, fecha_actualizacion = NOW() WHERE nombre = $2 RETURNING id, nombre, valor`, [value, name]);
    return result.rows[0];
  }

  const result = await query(`INSERT INTO provider_setting (id, nombre, valor, fecha_creacion, fecha_actualizacion) VALUES ($1, $2, $3, NOW(), NOW()) RETURNING id, nombre, valor`, [randomUUID(), name, value]);
  return result.rows[0];
}

module.exports = { listProviderSettings, getProviderSetting, upsertProviderSetting };
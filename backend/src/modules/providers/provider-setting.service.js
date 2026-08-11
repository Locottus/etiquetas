const { listProviderSettings, getProviderSetting, upsertProviderSetting } = require('./provider-setting.repository');

function mapProviderSetting(row) {
  return {
    id: row.id,
    name: row.nombre,
    value: row.valor ?? null
  };
}

async function listSettings() {
  const rows = await listProviderSettings();
  return rows.map(mapProviderSetting);
}

async function getSetting(name) {
  const row = await getProviderSetting(name);
  return row ? mapProviderSetting(row) : null;
}

async function saveSetting(name, value) {
  const row = await upsertProviderSetting(name, value);
  return row ? mapProviderSetting(row) : null;
}

module.exports = { listSettings, getSetting, saveSetting };
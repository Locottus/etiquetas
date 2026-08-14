require('dotenv').config();
const { randomUUID } = require('crypto');
const { query } = require('../src/config/database');

async function upsertSetting(name, value) {
  const updated = await query(
    'UPDATE provider_setting SET valor = $1, fecha_actualizacion = NOW() WHERE nombre = $2 RETURNING nombre',
    [value, name]
  );

  if (updated.rowCount > 0) {
    return;
  }

  await query(
    'INSERT INTO provider_setting (id, nombre, valor, fecha_creacion, fecha_actualizacion) VALUES ($1, $2, $3, NOW(), NOW())',
    [randomUUID(), name, value]
  );
}

async function main() {
  await query(`
    CREATE TABLE IF NOT EXISTS provider_setting (
      id UUID PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL UNIQUE,
      valor TEXT,
      fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const settings = [
    ['zkong.account', process.env.ZKONG_ACCOUNT || 'aldana'],
    ['zkong.password', process.env.ZKONG_PASSWORD || 'aldana@0916'],
    ['zkong.baseUrl', process.env.ZKONG_BASE_URL || 'https://esl-eu.zkong.com'],
    ['zkong.language', process.env.ZKONG_LANGUAGE || 'en']
  ];

  for (const [name, value] of settings) {
    await upsertSetting(name, value);
  }

  const check = await query(
    'SELECT nombre, CASE WHEN valor IS NULL THEN 0 ELSE length(valor) END AS length FROM provider_setting WHERE nombre = ANY($1::text[]) ORDER BY nombre',
    [settings.map(([name]) => name)]
  );

  console.log(JSON.stringify(check.rows));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

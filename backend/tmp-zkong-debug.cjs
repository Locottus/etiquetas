const fs = require('fs');
const { app } = require('./src/app');
const { initializeDatabase, query } = require('./src/config/database');

async function req(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }

  return { status: response.status, body };
}

async function main() {
  await initializeDatabase();

  const settings = await query("SELECT nombre, CASE WHEN valor IS NULL OR valor = '' THEN '<empty>' ELSE '<set>' END AS estado FROM provider_setting WHERE nombre LIKE 'zkong.%' ORDER BY nombre ASC");

  const server = app.listen(5061);

  try {
    const login = await req('http://127.0.0.1:5061/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@esl.local', password: 'admin1234' })
    });

    let stores = null;
    if (login.status === 200 && login.body?.data?.token) {
      stores = await req('http://127.0.0.1:5061/api/v1/providers/zkong/stores/list', {
        headers: { Authorization: `Bearer ${login.body.data.token}` }
      });
    }

    const report = {
      settings: settings.rows,
      login,
      stores
    };

    fs.writeFileSync('tmp-zkong-debug-report.json', JSON.stringify(report, null, 2));
  } finally {
    server.close();
  }
}

main().catch((error) => {
  fs.writeFileSync('tmp-zkong-debug-report.json', JSON.stringify({ error: error.message }, null, 2));
  process.exit(1);
});

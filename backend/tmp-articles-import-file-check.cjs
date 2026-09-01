/**
 * Manual smoke check for POST /api/v1/articles/import-file.
 * Runs the dry-run path only (no DB writes, no provider calls) unless --commit is passed.
 * Usage: node tmp-articles-import-file-check.cjs <email> <password> [--commit]
 */
const XLSX = require('xlsx');

const BASE = process.env.SMOKE_BASE_URL || 'http://localhost:5000/api/v1';
const [, , email, password, ...flags] = process.argv;
const commit = flags.includes('--commit');

async function callJson(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

function buildWorkbookBuffer(rows) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Items');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

(async () => {
  const login = await callJson('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });

  const token = login.body?.data?.token;
  if (!token) {
    console.error('Login failed', login.status, JSON.stringify(login.body));
    process.exit(1);
  }
  console.log('1. login OK');

  const auth = { Authorization: `Bearer ${token}` };
  const empresas = await callJson('/empresas', { headers: auth });
  const empresa = empresas.body?.data?.[0];
  console.log(`2. company resolved: ${empresa.nombre} (${empresa.id})`);

  // Uses snake_case aliases on purpose to exercise the server-side column mapping.
  const buffer = buildWorkbookBuffer([
    { product_code: 'SMOKE-ITEM-0001', name: 'Item smoke uno', original_price: '11.00', sku: 'SKU-SMOKE-1' },
    { productCode: 'SMOKE-ITEM-0002', itemTitle: 'Item smoke dos', price: '22.00' },
    { name: 'fila sin product code', price: '33.00' }
  ]);
  console.log(`3. workbook built: ${buffer.length} bytes`);

  const buildForm = (dryRun, syncToZkong) => {
    const form = new FormData();
    form.append('file', new Blob([buffer]), 'smoke-items.xlsx');
    form.append('empresaId', empresa.id);
    form.append('dryRun', String(dryRun));
    form.append('syncToZkong', String(syncToZkong));
    return form;
  };

  const dry = await callJson('/articles/import-file', { method: 'POST', headers: auth, body: buildForm(true, false) });
  console.log(`4. dry-run -> HTTP ${dry.status}`);
  console.log(JSON.stringify(dry.body?.data, null, 2));

  const badType = new FormData();
  badType.append('file', new Blob([Buffer.from('hello')]), 'notes.txt');
  badType.append('empresaId', empresa.id);
  badType.append('dryRun', 'true');
  const rejected = await callJson('/articles/import-file', { method: 'POST', headers: auth, body: badType });
  console.log(`5. rejected extension -> HTTP ${rejected.status} ${rejected.body?.error?.code}`);

  const noColumn = new FormData();
  noColumn.append('file', new Blob([buildWorkbookBuffer([{ etiqueta: 'x', price: '1' }])]), 'bad.xlsx');
  noColumn.append('empresaId', empresa.id);
  noColumn.append('dryRun', 'true');
  const missingColumn = await callJson('/articles/import-file', { method: 'POST', headers: auth, body: noColumn });
  console.log(`6. missing product code column -> HTTP ${missingColumn.status} ${missingColumn.body?.error?.code}`);

  const live = await callJson(`/articles/zkong/live?empresaId=${empresa.id}&size=5&maxPages=1`, { headers: auth });
  const liveCount = Array.isArray(live.body?.data) ? live.body.data.length : 0;
  console.log(`7. provider live read -> HTTP ${live.status}, items=${liveCount}, error=${live.body?.error?.message || 'none'}`);

  if (!commit) {
    console.log('\nSkipping real import (pass --commit to write to DB and push to the provider).');
    return;
  }

  const real = await callJson('/articles/import-file', { method: 'POST', headers: auth, body: buildForm(false, true) });
  console.log(`8. real import -> HTTP ${real.status}`);
  console.log(JSON.stringify(real.body, null, 2));
})().catch((error) => {
  console.error('Smoke check failed:', error);
  process.exit(1);
});

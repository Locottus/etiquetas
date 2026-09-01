/**
 * Dry-run stress check: proves a large spreadsheet no longer has to travel as a JSON body.
 * Usage: node tmp-import-file-large.cjs <email> <password> [rows] [labels|articles]
 */
const XLSX = require('xlsx');

const BASE = process.env.SMOKE_BASE_URL || 'http://localhost:5000/api/v1';
const [, , email, password, rowsArg, moduleArg] = process.argv;
const rowCount = Number(rowsArg || 5000);
const moduleName = moduleArg === 'articles' ? 'articles' : 'labels';

(async () => {
  const login = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  }).then((r) => r.json());

  const token = login?.data?.token;
  const auth = { Authorization: `Bearer ${token}` };

  const empresas = await fetch(`${BASE}/empresas`, { headers: auth }).then((r) => r.json());
  const empresa = empresas?.data?.[0];

  const rows = Array.from({ length: rowCount }, (_, i) => ({
    productCode: `STRESS-${String(i).padStart(6, '0')}`,
    productSku: `SKU-${i}`,
    itemTitle: `Producto de prueba numero ${i} con un titulo largo para inflar el archivo`,
    promotionText: 'Promocion de prueba para medir el tamano del payload',
    price: (10 + (i % 100)).toFixed(2),
    barCode: `77${String(i).padStart(11, '0')}`,
    syncStatus: 'pendiente'
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

  const jsonBytes = Buffer.byteLength(JSON.stringify({ rows, companies: [], stores: [] }), 'utf8');
  console.log(`rows=${rowCount}`);
  console.log(`xlsx upload size : ${(buffer.length / 1024).toFixed(1)} KB`);
  console.log(`old JSON body    : ${(jsonBytes / 1024).toFixed(1)} KB (express.json limit is 1024 KB)`);

  const form = new FormData();
  form.append('file', new Blob([buffer]), 'stress.xlsx');
  form.append('empresaId', empresa.id);
  form.append('dryRun', 'true');

  const started = Date.now();
  const response = await fetch(`${BASE}/${moduleName}/import-file`, { method: 'POST', headers: auth, body: form });
  const body = await response.json();
  const elapsed = Date.now() - started;

  console.log(`module=${moduleName} dry-run -> HTTP ${response.status} in ${elapsed} ms`);
  console.log(`totalRows=${body?.data?.totalRows} validRows=${body?.data?.validRows} invalidRows=${body?.data?.invalidRows}`);
  console.log(`error=${body?.error?.message || 'none'}`);
})().catch((error) => {
  console.error('failed:', error);
  process.exit(1);
});

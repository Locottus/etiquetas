const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://127.0.0.1:5000/api/v1';
const TARGET_STORE_ID = '2ad5521a-c5c2-441f-b8b2-c5d78779e0ed';
const TARGET_EMPRESA_ID = '6a07b75f-0ceb-4b38-9675-5300a3997867';

async function call(method, endpoint, token, body = null, query = null) {
  const url = new URL(`${BASE_URL}${endpoint}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }

  return { ok: res.ok, status: res.status, data };
}

(async () => {
  const login = await call('POST', '/auth/login', null, { email: 'admin@esl.local', password: 'admin1234' });
  if (!login.ok || !login.data?.data?.token) {
    throw new Error('Login failed for diagnostics');
  }

  const token = login.data.data.token;

  const [scene1, scene4, categories, attributes] = await Promise.all([
    call('POST', '/templates/zkong/live', token, {
      empresaId: TARGET_EMPRESA_ID,
      tiendaId: TARGET_STORE_ID,
      sceneNumber: 1,
      size: 50
    }),
    call('POST', '/templates/zkong/live', token, {
      empresaId: TARGET_EMPRESA_ID,
      tiendaId: TARGET_STORE_ID,
      sceneNumber: 4,
      size: 50
    }),
    call('GET', '/templates/zkong/categories', token),
    call('GET', '/templates/zkong/attributes', token)
  ]);

  const summary = {
    checkedAt: new Date().toISOString(),
    scene1: {
      status: scene1.status,
      count: Array.isArray(scene1.data?.data) ? scene1.data.data.length : null,
      message: scene1.data?.error?.message || scene1.data?.message || null,
      ok: scene1.ok
    },
    scene4: {
      status: scene4.status,
      count: Array.isArray(scene4.data?.data) ? scene4.data.data.length : null,
      message: scene4.data?.error?.message || scene4.data?.message || null,
      ok: scene4.ok
    },
    categories: {
      status: categories.status,
      count: Array.isArray(categories.data?.data) ? categories.data.data.length : null,
      message: categories.data?.error?.message || categories.data?.message || null,
      ok: categories.ok
    },
    attributes: {
      status: attributes.status,
      count: Array.isArray(attributes.data?.data) ? attributes.data.data.length : null,
      message: attributes.data?.error?.message || attributes.data?.message || null,
      ok: attributes.ok
    }
  };

  const outPath = path.resolve(__dirname, 'tmp-template-diagnostics-816.result.json');
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ok: true, outPath, summary }, null, 2));
})();

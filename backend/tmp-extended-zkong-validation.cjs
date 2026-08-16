const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://127.0.0.1:5000/api/v1';
const EMPRESA_ID = '6a07b75f-0ceb-4b38-9675-5300a3997867';
const TIENDA_ID = '2ad5521a-c5c2-441f-b8b2-c5d78779e0ed';

async function call(method, endpoint, token, body = null, query = null) {
  const url = new URL(`${BASE_URL}${endpoint}`);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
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
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

function countByScene(templates = []) {
  return templates.reduce((acc, item) => {
    const key = String(item?.sceneNumber ?? 'null');
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

(async () => {
  const report = {
    at: new Date().toISOString(),
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID,
    checks: {}
  };

  const login = await call('POST', '/auth/login', null, { email: 'admin@esl.local', password: 'admin1234' });
  if (!login.ok || !login.data?.data?.token) {
    throw new Error('No se pudo autenticar para validacion extendida');
  }

  const token = login.data.data.token;

  const templatesAll = await call('POST', '/templates/zkong/live', token, {
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID,
    size: 100
  });

  report.checks.templatesLiveAll = {
    ok: templatesAll.ok,
    status: templatesAll.status,
    count: Array.isArray(templatesAll.data?.data) ? templatesAll.data.data.length : null,
    sceneCounts: Array.isArray(templatesAll.data?.data) ? countByScene(templatesAll.data.data) : null,
    error: templatesAll.data?.error?.message || null
  };

  const templatesScene1 = await call('POST', '/templates/zkong/live', token, {
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID,
    sceneNumber: 1,
    size: 50
  });

  report.checks.templatesLiveScene1 = {
    ok: templatesScene1.ok,
    status: templatesScene1.status,
    count: Array.isArray(templatesScene1.data?.data) ? templatesScene1.data.data.length : null,
    error: templatesScene1.data?.error?.message || null
  };

  const templatesScene4 = await call('POST', '/templates/zkong/live', token, {
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID,
    sceneNumber: 4,
    size: 50
  });

  report.checks.templatesLiveScene4 = {
    ok: templatesScene4.ok,
    status: templatesScene4.status,
    count: Array.isArray(templatesScene4.data?.data) ? templatesScene4.data.data.length : null,
    error: templatesScene4.data?.error?.message || null
  };

  const templateCategories = await call('GET', '/templates/zkong/categories', token);
  report.checks.templateCategories = {
    ok: templateCategories.ok,
    status: templateCategories.status,
    count: Array.isArray(templateCategories.data?.data) ? templateCategories.data.data.length : null,
    error: templateCategories.data?.error?.message || null
  };

  const templateAttributes = await call('GET', '/templates/zkong/attributes', token);
  report.checks.templateAttributes = {
    ok: templateAttributes.ok,
    status: templateAttributes.status,
    count: Array.isArray(templateAttributes.data?.data) ? templateAttributes.data.data.length : null,
    error: templateAttributes.data?.error?.message || null
  };

  const articlesLive = await call('GET', '/articles/zkong/live', token, null, {
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID
  });

  report.checks.articlesLive = {
    ok: articlesLive.ok,
    status: articlesLive.status,
    count: Array.isArray(articlesLive.data?.data) ? articlesLive.data.data.length : null,
    error: articlesLive.data?.error?.message || null
  };

  const articlesSync = await call('POST', '/articles/zkong/sync-local', token, {
    empresaId: EMPRESA_ID,
    tiendaId: TIENDA_ID
  });

  report.checks.articlesSyncLocal = {
    ok: articlesSync.ok,
    status: articlesSync.status,
    data: articlesSync.data?.data || null,
    error: articlesSync.data?.error?.message || null
  };

  const outPath = path.resolve(__dirname, 'tmp-extended-zkong-validation.result.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, outPath, checks: report.checks }, null, 2));
})();

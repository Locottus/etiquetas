const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5000/api/v1';

async function requestJson(method, endpoint, { token = null, query = null, body = null } = {}) {
  const url = new URL(`${BASE_URL}${endpoint}`);
  if (query && typeof query === 'object') {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
  }

  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  return {
    ok: response.ok,
    status: response.status,
    data
  };
}

function pickStoreWithZkong(stores = []) {
  return stores.find((store) => store && store.activo !== false && store.zkongStoreId && /^\d+$/.test(String(store.zkongStoreId)));
}

function sampleLabelShape(row = {}) {
  return {
    id: row.id ?? null,
    productCode: row.productCode ?? null,
    priceTagBarCode: row.priceTagBarCode ?? null,
    source: row.source ?? null,
    tiendaId: row.tiendaId ?? null,
    zkongStoreId: row.zkongStoreId ?? null
  };
}

function sampleArticleShape(row = {}) {
  return {
    id: row.id ?? null,
    productCode: row.productCode ?? null,
    priceTagBarCode: row.priceTagBarCode ?? null,
    source: row.source ?? null,
    zkongStoreId: row.zkongStoreId ?? null,
    activo: row.activo ?? null
  };
}

(async () => {
  const report = {
    at: new Date().toISOString(),
    baseUrl: BASE_URL,
    context: null,
    checks: {}
  };

  const loginCandidates = [
    { email: 'admin@esl.local', password: 'admin1234' },
    { email: 'herlich@gmail.com', password: 'password1' }
  ];

  let token = null;
  let loginUser = null;
  for (const candidate of loginCandidates) {
    const login = await requestJson('POST', '/auth/login', { body: candidate });
    if (login.ok && login.data?.success && login.data?.data?.token) {
      token = login.data.data.token;
      loginUser = candidate.email;
      break;
    }
  }

  if (!token) {
    throw new Error('No se pudo autenticar en backend para validacion E2E');
  }

  const empresas = await requestJson('GET', '/empresas', { token });
  const stores = await requestJson('GET', '/stores', { token });
  if (!empresas.ok || !empresas.data?.success) {
    throw new Error('No se pudo listar empresas');
  }
  if (!stores.ok || !stores.data?.success) {
    throw new Error('No se pudo listar tiendas');
  }

  const empresasRows = Array.isArray(empresas.data.data) ? empresas.data.data : [];
  const storeRows = Array.isArray(stores.data.data) ? stores.data.data : [];
  const tienda = pickStoreWithZkong(storeRows);
  if (!tienda) {
    throw new Error('No hay tienda activa con zkongStoreId numerico');
  }

  const empresa = empresasRows.find((row) => row.id === tienda.empresaId) || empresasRows[0] || null;
  if (!empresa) {
    throw new Error('No hay empresa para validar');
  }

  report.context = {
    loginUser,
    empresaId: empresa.id,
    empresaNombre: empresa.nombre,
    tiendaId: tienda.id,
    tiendaNombre: tienda.nombre,
    zkongStoreId: tienda.zkongStoreId
  };

  const labelsLive = await requestJson('GET', '/labels/zkong/live', {
    token,
    query: { empresaId: empresa.id, tiendaId: tienda.id, size: 200, maxPages: 2 }
  });
  const labelsSync = await requestJson('POST', '/labels/zkong/sync-local', {
    token,
    body: { empresaId: empresa.id, tiendaId: tienda.id }
  });
  const labelsLocal = await requestJson('GET', '/labels', {
    token,
    query: { empresaId: empresa.id }
  });

  const labelsLiveRows = Array.isArray(labelsLive.data?.data) ? labelsLive.data.data : [];
  const labelsLocalRows = Array.isArray(labelsLocal.data?.data) ? labelsLocal.data.data : [];
  const labelsLocalScoped = labelsLocalRows.filter((row) => String(row.tiendaId || '') === String(tienda.id));

  report.checks.labels = {
    live: {
      ok: labelsLive.ok,
      status: labelsLive.status,
      count: labelsLiveRows.length,
      sample: sampleLabelShape(labelsLiveRows[0] || {})
    },
    syncLocal: {
      ok: labelsSync.ok,
      status: labelsSync.status,
      data: labelsSync.data?.data || null,
      error: labelsSync.data?.error || null
    },
    localForFrontend: {
      ok: labelsLocal.ok,
      status: labelsLocal.status,
      countEmpresa: labelsLocalRows.length,
      countTienda: labelsLocalScoped.length,
      sample: sampleLabelShape(labelsLocalScoped[0] || labelsLocalRows[0] || {})
    }
  };

  const articlesLive = await requestJson('GET', '/articles/zkong/live', {
    token,
    query: { empresaId: empresa.id, tiendaId: tienda.id, size: 200, maxPages: 2 }
  });
  const articlesSync = await requestJson('POST', '/articles/zkong/sync-local', {
    token,
    body: { empresaId: empresa.id, tiendaId: tienda.id }
  });
  const articlesLocal = await requestJson('GET', '/articles', {
    token,
    query: { empresaId: empresa.id }
  });

  const articlesLiveRows = Array.isArray(articlesLive.data?.data) ? articlesLive.data.data : [];
  const articlesLocalRows = Array.isArray(articlesLocal.data?.data) ? articlesLocal.data.data : [];
  const articlesLocalScoped = articlesLocalRows.filter((row) => String(row.zkongStoreId || '') === String(tienda.zkongStoreId || ''));

  report.checks.articles = {
    live: {
      ok: articlesLive.ok,
      status: articlesLive.status,
      count: articlesLiveRows.length,
      sample: sampleArticleShape(articlesLiveRows[0] || {})
    },
    syncLocal: {
      ok: articlesSync.ok,
      status: articlesSync.status,
      data: articlesSync.data?.data || null,
      error: articlesSync.data?.error || null
    },
    localForFrontend: {
      ok: articlesLocal.ok,
      status: articlesLocal.status,
      countEmpresa: articlesLocalRows.length,
      countStore: articlesLocalScoped.length,
      sample: sampleArticleShape(articlesLocalScoped[0] || articlesLocalRows[0] || {})
    }
  };

  const output = {
    ok: true,
    success:
      report.checks.labels.live.ok &&
      report.checks.labels.syncLocal.ok &&
      report.checks.labels.localForFrontend.ok &&
      report.checks.articles.live.ok &&
      report.checks.articles.syncLocal.ok &&
      report.checks.articles.localForFrontend.ok,
    report
  };

  const outPath = path.resolve(__dirname, 'tmp-zkong-full-sync-check.result.json');
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(JSON.stringify({ ok: true, outPath, success: output.success, context: report.context, checks: report.checks }, null, 2));
})().catch((error) => {
  const outPath = path.resolve(__dirname, 'tmp-zkong-full-sync-check.result.json');
  const payload = {
    ok: false,
    at: new Date().toISOString(),
    error: {
      message: error.message,
      stack: error.stack
    }
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.error(JSON.stringify({ ok: false, outPath, message: error.message }, null, 2));
  process.exit(1);
});

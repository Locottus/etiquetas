const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5000/api/v1';
const TARGET_CODE = '816753723';

function nowIso() {
  return new Date().toISOString();
}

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
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return {
    ok: response.ok,
    status: response.status,
    data: json
  };
}

function pickStoreWithZkong(stores = []) {
  return stores.find((store) => store && store.zkongStoreId && /^\d+$/.test(String(store.zkongStoreId)) && store.activo);
}

(async () => {
  const report = {
    startedAt: nowIso(),
    baseUrl: BASE_URL,
    targetLabel: TARGET_CODE,
    steps: [],
    summary: {
      ok: 0,
      failed: 0,
      blocked: 0
    }
  };

  const pushStep = (name, status, details = {}) => {
    report.steps.push({
      name,
      status,
      at: nowIso(),
      ...details
    });

    if (status === 'ok') report.summary.ok += 1;
    if (status === 'failed') report.summary.failed += 1;
    if (status === 'blocked') report.summary.blocked += 1;
  };

  let token = null;
  let empresa = null;
  let tienda = null;
  let label = null;

  const loginCandidates = [
    { email: 'admin@esl.local', password: 'admin1234' },
    { email: 'herlich@gmail.com', password: 'password1' }
  ];

  let loginSuccess = false;
  for (const candidate of loginCandidates) {
    const loginResult = await requestJson('POST', '/auth/login', { body: candidate });
    if (loginResult.ok && loginResult.data?.success && loginResult.data?.data?.token) {
      token = loginResult.data.data.token;
      loginSuccess = true;
      pushStep('auth.login', 'ok', { credential: candidate.email, statusCode: loginResult.status });
      break;
    }

    pushStep('auth.login.attempt', 'failed', {
      credential: candidate.email,
      statusCode: loginResult.status,
      response: loginResult.data
    });
  }

  if (!loginSuccess) {
    pushStep('auth.login.final', 'blocked', { reason: 'No se pudo autenticar para pruebas de endpoints' });
    throw new Error('No se pudo autenticar');
  }

  const empresasResult = await requestJson('GET', '/empresas', { token });
  if (!empresasResult.ok || !empresasResult.data?.success) {
    pushStep('empresas.list', 'failed', { statusCode: empresasResult.status, response: empresasResult.data });
    throw new Error('No se pudo listar empresas');
  }

  const storesResult = await requestJson('GET', '/stores', { token });
  if (!storesResult.ok || !storesResult.data?.success) {
    pushStep('stores.list', 'failed', { statusCode: storesResult.status, response: storesResult.data });
    throw new Error('No se pudo listar tiendas');
  }

  const empresas = Array.isArray(empresasResult.data?.data) ? empresasResult.data.data : [];
  const stores = Array.isArray(storesResult.data?.data) ? storesResult.data.data : [];
  tienda = pickStoreWithZkong(stores);

  if (!tienda) {
    pushStep('context.store', 'blocked', {
      reason: 'No hay tienda activa con zkongStoreId numerico para ejecutar sync/templates'
    });
    throw new Error('No hay tienda apta');
  }

  empresa = empresas.find((e) => e.id === tienda.empresaId) || empresas[0] || null;
  if (!empresa) {
    pushStep('context.company', 'blocked', { reason: 'No hay empresa disponible para la tienda seleccionada' });
    throw new Error('No hay empresa disponible');
  }

  pushStep('context.selection', 'ok', {
    empresaId: empresa.id,
    empresaNombre: empresa.nombre,
    tiendaId: tienda.id,
    tiendaNombre: tienda.nombre,
    zkongStoreId: tienda.zkongStoreId
  });

  const labelsList = await requestJson('GET', '/labels', {
    token,
    query: { empresaId: empresa.id }
  });

  if (!labelsList.ok || !labelsList.data?.success) {
    pushStep('labels.list', 'failed', { statusCode: labelsList.status, response: labelsList.data });
    throw new Error('No se pudo listar etiquetas');
  }

  const labels = Array.isArray(labelsList.data?.data) ? labelsList.data.data : [];
  label = labels.find((item) => String(item.productCode) === TARGET_CODE && String(item.tiendaId) === String(tienda.id)) || null;

  if (!label) {
    const createPayload = {
      empresaId: empresa.id,
      tiendaId: tienda.id,
      productCode: TARGET_CODE,
      productSku: TARGET_CODE,
      itemTitle: 'Etiqueta 816753723 E2E',
      promotionText: 'Aprovisionamiento inicial E2E',
      barCode: TARGET_CODE,
      originalPrice: '159.90',
      price: '149.90',
      syncStatus: 'pendiente',
      zkongStoreId: String(tienda.zkongStoreId),
      priceTagBarCode: TARGET_CODE,
      attrCategory: 'default',
      attrName: 'default'
    };

    const created = await requestJson('POST', '/labels', { token, body: createPayload });
    if (!created.ok || !created.data?.success || !created.data?.data?.id) {
      pushStep('labels.create.816753723', 'failed', { statusCode: created.status, response: created.data });
      throw new Error('No se pudo crear etiqueta 816753723');
    }

    label = created.data.data;
    pushStep('labels.create.816753723', 'ok', { labelId: label.id, syncStatus: label.syncStatus });
  } else {
    pushStep('labels.find.816753723', 'ok', { labelId: label.id, syncStatus: label.syncStatus });
  }

  const patchPayload = {
    promotionText: `Modificacion E2E ${nowIso()}`,
    price: '139.90',
    originalPrice: '149.90',
    itemTitle: 'Etiqueta 816753723 Actualizada E2E'
  };
  const patched = await requestJson('PATCH', `/labels/${label.id}`, { token, body: patchPayload });
  if (!patched.ok || !patched.data?.success) {
    pushStep('labels.patch.816753723', 'failed', { statusCode: patched.status, response: patched.data });
  } else {
    label = patched.data.data;
    pushStep('labels.patch.816753723', 'ok', { labelId: label.id, price: label.price, promotionText: label.promotionText });
  }

  const syncLabel = await requestJson('POST', '/providers/zkong/sync-label', {
    token,
    body: {
      label,
      credentials: {}
    }
  });

  if (!syncLabel.ok || !syncLabel.data?.success) {
    pushStep('providers.sync-label.816753723', 'failed', {
      statusCode: syncLabel.status,
      response: syncLabel.data
    });
  } else {
    pushStep('providers.sync-label.816753723', 'ok', {
      statusCode: syncLabel.status,
      warnings: syncLabel.data?.data?.warnings || []
    });
  }

  const liveLabels = await requestJson('GET', '/labels/zkong/live', {
    token,
    query: { empresaId: empresa.id, tiendaId: tienda.id }
  });

  if (!liveLabels.ok || !liveLabels.data?.success) {
    pushStep('labels.zkong.live', 'failed', { statusCode: liveLabels.status, response: liveLabels.data });
  } else {
    const count = Array.isArray(liveLabels.data?.data) ? liveLabels.data.data.length : 0;
    pushStep('labels.zkong.live', 'ok', { count });
  }

  const syncLocalLabels = await requestJson('POST', '/labels/zkong/sync-local', {
    token,
    body: { empresaId: empresa.id, tiendaId: tienda.id }
  });

  if (!syncLocalLabels.ok || !syncLocalLabels.data?.success) {
    pushStep('labels.zkong.sync-local', 'failed', { statusCode: syncLocalLabels.status, response: syncLocalLabels.data });
  } else {
    pushStep('labels.zkong.sync-local', 'ok', syncLocalLabels.data?.data || {});
  }

  const importLabels = await requestJson('POST', '/labels/import', {
    token,
    body: {
      rows: [
        {
          productCode: TARGET_CODE,
          productSku: TARGET_CODE,
          itemTitle: 'Etiqueta 816753723 Import E2E',
          promotionText: 'Import E2E',
          barCode: TARGET_CODE,
          originalPrice: '149.90',
          price: '129.90',
          syncStatus: 'pendiente',
          zkongStoreId: String(tienda.zkongStoreId),
          priceTagBarCode: TARGET_CODE,
          empresa: empresa.nombre,
          tienda: tienda.nombre
        }
      ],
      companies: empresas.map((e) => ({ id: e.id, nombre: e.nombre })),
      stores: stores.map((s) => ({ id: s.id, empresaId: s.empresaId, nombre: s.nombre, codigo: s.codigo })),
      fallbackCompanyId: empresa.id
    }
  });

  if (!importLabels.ok || !importLabels.data?.success) {
    pushStep('labels.import.816753723', 'failed', { statusCode: importLabels.status, response: importLabels.data });
  } else {
    const importedCount = Array.isArray(importLabels.data?.data) ? importLabels.data.data.length : 0;
    pushStep('labels.import.816753723', 'ok', { importedCount });
  }

  const syncTemplates = await requestJson('POST', '/templates/zkong/sync-local', {
    token,
    body: {
      empresaId: empresa.id,
      tiendaId: tienda.id,
      size: 50
    }
  });

  if (!syncTemplates.ok || !syncTemplates.data?.success) {
    pushStep('templates.zkong.sync-local', 'failed', { statusCode: syncTemplates.status, response: syncTemplates.data });
  } else {
    pushStep('templates.zkong.sync-local', 'ok', syncTemplates.data?.data || {});
  }

  const listTemplates = await requestJson('GET', '/templates', {
    token,
    query: { empresaId: empresa.id, tiendaId: tienda.id }
  });

  let selectedTemplate = null;
  if (!listTemplates.ok || !listTemplates.data?.success) {
    pushStep('templates.local.list', 'failed', { statusCode: listTemplates.status, response: listTemplates.data });
  } else {
    const templates = Array.isArray(listTemplates.data?.data) ? listTemplates.data.data : [];
    selectedTemplate = templates.find((item) => Number(item.sceneNumber) === 4)
      || templates.find((item) => Number(item.sceneNumber) === 1)
      || null;
    pushStep('templates.local.list', 'ok', {
      total: templates.length,
      scene4: templates.filter((item) => Number(item.sceneNumber) === 4).length,
      scene1: templates.filter((item) => Number(item.sceneNumber) === 1).length,
      selectedTemplateId: selectedTemplate?.templateId || null,
      selectedSceneNumber: selectedTemplate?.sceneNumber || null
    });
  }

  if (selectedTemplate) {
    const bindMulti = await requestJson('POST', '/templates/zkong/bind-multi', {
      token,
      body: {
        labelId: label.id,
        templateId: Number(selectedTemplate.templateId),
        templateName: selectedTemplate.templateName,
        productCodes: [TARGET_CODE],
        priceTagCode: TARGET_CODE
      }
    });

    if (!bindMulti.ok || !bindMulti.data?.success) {
      pushStep('templates.bind-multi.816753723', 'failed', { statusCode: bindMulti.status, response: bindMulti.data });
    } else {
      pushStep('templates.bind-multi.816753723', 'ok', { statusCode: bindMulti.status });
    }
  } else {
    pushStep('templates.bind-multi.816753723', 'blocked', {
      reason: 'No hay template sceneNumber=4 o sceneNumber=1 local para bind'
    });
  }

  const articleImport = await requestJson('POST', '/articles/import', {
    token,
    body: {
      empresaId: empresa.id,
      syncToZkong: false,
      rows: [
        {
          productCode: TARGET_CODE,
          productSku: TARGET_CODE,
          itemTitle: 'Articulo 816753723 Import E2E',
          promotionText: 'Articulo importado E2E',
          barCode: TARGET_CODE,
          originalPrice: '149.90',
          price: '129.90',
          zkongStoreId: String(tienda.zkongStoreId),
          priceTagBarCode: TARGET_CODE,
          attrCategory: 'default',
          attrName: 'default'
        }
      ]
    }
  });

  if (!articleImport.ok || !articleImport.data?.success) {
    pushStep('articles.import.816753723', 'failed', { statusCode: articleImport.status, response: articleImport.data });
  } else {
    pushStep('articles.import.816753723', 'ok', articleImport.data?.data || {});
  }

  const outPath = path.resolve(__dirname, 'tmp-e2e-816753723.report.json');
  report.finishedAt = nowIso();
  report.success = report.summary.failed === 0;

  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, reportPath: outPath, summary: report.summary }, null, 2));
})().catch((error) => {
  const outPath = path.resolve(__dirname, 'tmp-e2e-816753723.report.json');
  const failReport = {
    startedAt: nowIso(),
    finishedAt: nowIso(),
    success: false,
    error: {
      message: error.message,
      stack: error.stack
    }
  };
  fs.writeFileSync(outPath, JSON.stringify(failReport, null, 2));
  console.error(JSON.stringify({ ok: false, message: error.message, reportPath: outPath }, null, 2));
  process.exit(1);
});

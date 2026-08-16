(async () => {
  const base = 'http://localhost:5000/api/v1';
  async function call(path, options = {}) {
    const res = await fetch(base + path, options);
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  }

  const login = await call('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'herlich@gmail.com', password: 'password1' })
  });

  if (!login.ok) {
    console.log('LOGIN_FAIL', login.status, JSON.stringify(login.body));
    process.exit(1);
  }

  const token = login.body?.data?.token;
  const headers = { Authorization: `Bearer ${token}` };

  const empresasResp = await call('/empresas', { headers });
  if (!empresasResp.ok) {
    console.log('EMPRESAS_FAIL', empresasResp.status, JSON.stringify(empresasResp.body));
    process.exit(1);
  }

  const empresas = Array.isArray(empresasResp.body?.data) ? empresasResp.body.data : [];
  console.log('EMPRESAS_TOTAL', empresas.length);

  for (const empresa of empresas.slice(0, 5)) {
    const id = empresa.id;
    const nombre = empresa.nombre;

    const local = await call(`/labels?empresaId=${encodeURIComponent(id)}`, { headers });
    const live = await call(`/labels/zkong/live?empresaId=${encodeURIComponent(id)}&maxPages=1&size=100`, { headers });

    const localRows = Array.isArray(local.body?.data) ? local.body.data : [];
    const liveRows = Array.isArray(live.body?.data) ? live.body.data : [];

    const cocaLocal = localRows.filter((r) => String(r?.itemTitle || '').toLowerCase() === 'cocacola 20oz').length;
    const cocaLive = liveRows.filter((r) => String(r?.itemTitle || '').toLowerCase() === 'cocacola 20oz').length;

    console.log('---');
    console.log('EMPRESA', nombre, id);
    console.log('LOCAL_COUNT', localRows.length, 'COCA_LOCAL', cocaLocal);
    console.log('LIVE_COUNT', liveRows.length, 'COCA_LIVE', cocaLive, 'LIVE_OK', live.ok, 'LIVE_STATUS', live.status);
    if (!live.ok) {
      console.log('LIVE_ERR', JSON.stringify(live.body));
    }
  }

  process.exit(0);
})();

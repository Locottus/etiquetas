const {
  findAllAccessPoints,
  findAccessPointById,
  upsertAccessPointFromZkong,
  upsertLabelAccessPointAssignment,
  findLabelAccessPointAssignment
} = require('./access-point.repository');
const { getEmpresa } = require('../empresas/empresa.service');
const { getTienda } = require('../tiendas/tienda.service');
const { getLabel, updateLabel } = require('../labels/label.service');

function mapAccessPoint(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    empresaNombre: row.empresa_nombre ?? null,
    tiendaId: row.tienda_id,
    tiendaNombre: row.tienda_nombre ?? null,
    zkongStoreId: row.zkong_store_id !== null && row.zkong_store_id !== undefined ? String(row.zkong_store_id) : null,
    apId: row.ap_id ?? null,
    apMac: row.ap_mac,
    apName: row.ap_name ?? null,
    model: row.model ?? null,
    sn: row.sn ?? null,
    online: row.online ?? null,
    operstate: row.operstate ?? null,
    comment: row.comment ?? null,
    activo: Boolean(row.activo),
    payload: row.payload ?? null,
    lastSeenAt: row.last_seen_at ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion
  };
}

function mapAssignment(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    labelId: row.etiqueta_id,
    accessPointId: row.access_point_id,
    syncStatus: row.sync_status,
    lastProviderCode: row.last_provider_code ?? null,
    lastProviderMessage: row.last_provider_message ?? null,
    lastProviderPayload: row.last_provider_payload ?? null,
    fechaSincronizacion: row.fecha_sincronizacion ?? null,
    fechaCreacion: row.fecha_creacion,
    fechaActualizacion: row.fecha_actualizacion,
    accessPoint: row.access_point_id
      ? {
          id: row.access_point_id,
          apMac: row.ap_mac ?? null,
          apName: row.ap_name ?? null,
          online: row.online ?? null,
          operstate: row.operstate ?? null,
          tiendaId: row.tienda_id ?? null,
          empresaId: row.empresa_id ?? null,
          zkongStoreId: row.zkong_store_id !== null && row.zkong_store_id !== undefined ? String(row.zkong_store_id) : null
        }
      : null
  };
}

async function listAccessPoints(empresaId = null, tiendaId = null) {
  const rows = await findAllAccessPoints(empresaId, tiendaId);
  return rows.map(mapAccessPoint);
}

async function getAccessPoint(id) {
  const row = await findAccessPointById(id);
  return row ? mapAccessPoint(row) : null;
}

async function syncAccessPointsFromZkong({ empresaId, tiendaId, listFn }) {
  const [empresa, tienda] = await Promise.all([
    getEmpresa(empresaId),
    getTienda(tiendaId)
  ]);

  if (!empresa) {
    throw new Error('Store(company) not found');
  }

  if (!tienda) {
    throw new Error('Local store not found');
  }

  if (tienda.empresaId !== empresaId) {
    throw new Error('Local store does not belong to selected store(company)');
  }

  const zkongStoreId = tienda.zkongStoreId ?? empresa.zkongStoreId ?? null;
  if (!zkongStoreId) {
    throw new Error('Selected local store does not have zkongStoreId. Sync stores first.');
  }

  const remoteAccessPoints = await listFn(String(zkongStoreId));

  for (const ap of remoteAccessPoints) {
    await upsertAccessPointFromZkong(empresaId, tiendaId, zkongStoreId, ap);
  }

  return listAccessPoints(empresaId, tiendaId);
}

async function assignLabelToAccessPoint({ labelId, accessPointId, syncResult }) {
  const [label, accessPoint] = await Promise.all([
    getLabel(labelId),
    findAccessPointById(accessPointId)
  ]);

  if (!label) {
    throw new Error('Label not found');
  }

  if (!accessPoint) {
    throw new Error('Access point not found');
  }

  if (label.tiendaId !== accessPoint.tienda_id || label.empresaId !== accessPoint.empresa_id) {
    throw new Error('Access point does not belong to label local store/company');
  }

  const wasSuccessful = Boolean(syncResult?.success);
  const assignment = await upsertLabelAccessPointAssignment({
    labelId,
    accessPointId,
    syncStatus: wasSuccessful ? 'sincronizado' : (syncResult ? 'error' : 'pendiente'),
    lastProviderCode: syncResult?.providerCode ?? null,
    lastProviderMessage: syncResult?.message ?? null,
    lastProviderPayload: syncResult?.payload ?? null,
    fechaSincronizacion: syncResult ? new Date().toISOString() : null
  });

  await updateLabel(labelId, {
    zkongStoreId: accessPoint.zkong_store_id !== null && accessPoint.zkong_store_id !== undefined ? String(accessPoint.zkong_store_id) : null,
    syncStatus: wasSuccessful ? 'sincronizado' : 'error'
  });

  return mapAssignment({
    ...assignment,
    ap_mac: accessPoint.ap_mac,
    ap_name: accessPoint.ap_name,
    online: accessPoint.online,
    operstate: accessPoint.operstate,
    tienda_id: accessPoint.tienda_id,
    empresa_id: accessPoint.empresa_id,
    zkong_store_id: accessPoint.zkong_store_id
  });
}

async function getLabelAccessPointAssignment(labelId) {
  const row = await findLabelAccessPointAssignment(labelId);
  return mapAssignment(row);
}

module.exports = {
  mapAccessPoint,
  mapAssignment,
  listAccessPoints,
  getAccessPoint,
  syncAccessPointsFromZkong,
  assignLabelToAccessPoint,
  getLabelAccessPointAssignment
};

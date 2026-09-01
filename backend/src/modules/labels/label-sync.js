const { authenticateZkongProvider, syncLabelToZkong } = require('../providers/provider.service');
const { updateLabel } = require('./label.service');

async function syncLabelRecordWithZkong(record, credentials) {
  if (!record?.id) {
    return {
      data: record,
      sync: {
        attempted: false,
        success: false,
        message: 'Local label has no id; sync was skipped.',
        errorCode: 'LABEL_ID_MISSING'
      }
    };
  }

  try {
    await syncLabelToZkong(
      record,
      credentials,
      null,
      async (innerCredentials) => authenticateZkongProvider(innerCredentials)
    );

    const synced = await updateLabel(record.id, {
      syncStatus: 'sincronizado',
      fechaSincronizacion: new Date().toISOString()
    });

    return {
      data: synced || record,
      sync: {
        attempted: true,
        success: true,
        message: 'Label synced to provider.',
        errorCode: null
      }
    };
  } catch (syncError) {
    const failedSync = await updateLabel(record.id, {
      syncStatus: 'error',
      fechaSincronizacion: null
    });

    return {
      data: failedSync || record,
      sync: {
        attempted: true,
        success: false,
        message: syncError?.message || 'Local label was saved but sync to provider failed.',
        errorCode: syncError?.code || 'LABEL_SYNC_FAILED'
      }
    };
  }
}

module.exports = { syncLabelRecordWithZkong };

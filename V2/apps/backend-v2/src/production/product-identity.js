'use strict';

const { randomUUID } = require('node:crypto');

function identityError(code) {
  return Object.assign(new Error(code), { code, retryable: false, outcomeUnknown: false });
}

async function reserveProductIdentity(database, { companyId, connectionId, externalStoreId, product, adapter }) {
  const externalId = adapter.externalProductId?.(product, { companyId, connectionId, externalStoreId });
  if (typeof externalId !== 'string' || !externalId.trim() || externalId.length > 180) throw identityError('PRODUCT_IDENTITY_UNAVAILABLE');
  try {
    const result = await database.query(`
      INSERT INTO esl_resource_mappings (id, company_id, connection_id, resource_type, local_id, external_id, external_store_id, metadata)
      VALUES ($1::uuid, $2::uuid, $3::uuid, 'product', $4::uuid, $5, $6, '{"publicationStatus":"reserved"}')
      ON CONFLICT (connection_id, resource_type, local_id, external_store_id) DO UPDATE
        SET updated_at = esl_resource_mappings.updated_at
        WHERE esl_resource_mappings.external_id = EXCLUDED.external_id AND esl_resource_mappings.company_id = EXCLUDED.company_id
      RETURNING id
    `, [randomUUID(), companyId, connectionId, product.id, externalId, externalStoreId]);
    if (!result.rowCount) throw identityError('PRODUCT_IDENTITY_CHANGED');
    return externalId;
  } catch (error) {
    if (error.code === '23505') throw identityError('PRODUCT_IDENTITY_CONFLICT');
    throw error;
  }
}

function validateProductReceipt(receipt, { externalId, connectionId }) {
  if (receipt?.externalId !== externalId || (receipt.connectionId !== undefined && receipt.connectionId !== connectionId) || receipt.simulated === true) {
    throw identityError('INVALID_PROVIDER_RECEIPT');
  }
}

module.exports = { reserveProductIdentity, validateProductReceipt };
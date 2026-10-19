'use strict';

const { decryptSecret, encryptSecret, needsRotation } = require('../security/secret-box');

const SECRET_REF = 'db:aes-256-gcm:v1';

// Provider secrets live in esl_connections.secret_ciphertext, encrypted with AES-256-GCM and bound
// to the connection id. The ORM client is injected so tests can use an in-memory double.
function createSecretStore({ prisma, environment = process.env }) {
  if (!prisma?.eslConnections) throw new TypeError('createSecretStore requires a Prisma client.');
  const scope = (connectionId, companyId) => ({ id_company_id: { id: connectionId, company_id: companyId } });

  return Object.freeze({
    async save({ connectionId, companyId, secret, updatedBy = null }) {
      const ciphertext = encryptSecret(secret, connectionId, environment);
      try {
        const row = await prisma.eslConnections.update({
          where: scope(connectionId, companyId),
          data: {
            secret_ciphertext: ciphertext,
            secret_ref: SECRET_REF,
            secret_version: { increment: 1 },
            updated_by: updatedBy,
            updated_at: new Date(),
          },
          select: { secret_version: true },
        });
        return { secretVersion: row.secret_version };
      } catch (error) {
        if (error?.code === 'P2025') throw new Error('Connection not found for company.');
        throw error;
      }
    },
    async load({ connectionId, companyId }) {
      const row = await prisma.eslConnections.findUnique({
        where: scope(connectionId, companyId),
        select: { secret_ciphertext: true },
      });
      return row?.secret_ciphertext ? decryptSecret(row.secret_ciphertext, connectionId, environment) : null;
    },
    // Re-encrypts every secret under the current key; the old key must be in V2_SECRET_ENCRYPTION_KEY_PREVIOUS.
    async reencryptAll() {
      const rows = await prisma.eslConnections.findMany({
        where: { secret_ciphertext: { not: null } },
        select: { id: true, company_id: true, secret_ciphertext: true },
      });
      const result = { rotated: 0, current: 0 };
      for (const row of rows) {
        if (!needsRotation(row.secret_ciphertext, row.id, environment)) { result.current += 1; continue; }
        const secret = decryptSecret(row.secret_ciphertext, row.id, environment);
        await prisma.eslConnections.update({
          where: scope(row.id, row.company_id),
          data: { secret_ciphertext: encryptSecret(secret, row.id, environment), updated_at: new Date() },
        });
        result.rotated += 1;
      }
      return result;
    },
  });
}

module.exports = { SECRET_REF, createSecretStore };

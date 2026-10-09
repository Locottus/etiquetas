'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');

function getPoolConfig(environment = process.env) {
  const host = environment.V2_DB_HOST;
  const connectionString = environment.DATABASE_URL;
  if (!host && !connectionString) return null;
  if (host && connectionString) {
    throw new Error('Configure either V2_DB_HOST or DATABASE_URL, not both.');
  }

  const sslMode = environment.V2_DB_SSL_MODE ?? 'disable';
  if (!['disable', 'verify-full'].includes(sslMode)) {
    throw new Error('V2_DB_SSL_MODE must be disable or verify-full.');
  }

  const config = {
    max: 10,
    connectionTimeoutMillis: 10000,
    application_name: 'fast-price-v2',
  };

  if (host) {
    for (const key of ['V2_DB_NAME', 'V2_DB_USER', 'V2_DB_PASSWORD']) {
      if (!environment[key]) throw new Error(`${key} is required when V2_DB_HOST is configured.`);
    }
    const port = environment.V2_DB_PORT ?? '5432';
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      throw new Error('V2_DB_PORT must be an integer between 1 and 65535.');
    }
    Object.assign(config, {
      host,
      port: Number(port),
      database: environment.V2_DB_NAME,
      user: environment.V2_DB_USER,
      password: environment.V2_DB_PASSWORD,
    });
  } else {
    config.connectionString = connectionString;
  }

  if (environment.V2_DB_SCHEMA) {
    if (!/^[a-z_][a-z0-9_]{0,62}$/.test(environment.V2_DB_SCHEMA)) {
      throw new Error('V2_DB_SCHEMA must be a lowercase PostgreSQL identifier of at most 63 characters.');
    }
    config.options = `-c search_path=${environment.V2_DB_SCHEMA}`;
  }

  if (sslMode === 'verify-full') {
    if (!environment.V2_DB_SSL_CA) {
      throw new Error('V2_DB_SSL_CA is required for verify-full TLS.');
    }
    if (connectionString) {
      const url = new URL(connectionString);
      for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
        if (url.searchParams.has(key)) {
          throw new Error('Remove SSL parameters from DATABASE_URL when configuring V2_DB_SSL_MODE.');
        }
      }
    }
    const certificatePath = path.resolve(__dirname, '../../../../', environment.V2_DB_SSL_CA);
    config.ssl = { rejectUnauthorized: true, ca: readFileSync(certificatePath, 'utf8') };
  }

  return config;
}

module.exports = { getPoolConfig };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { getPoolConfig } = require('../src/db/config');

const environment = {
  V2_DB_HOST: 'database.example.test',
  V2_DB_NAME: 'postgres',
  V2_DB_USER: 'test-user',
  V2_DB_PASSWORD: 'test-password-with-@:#/characters',
};

test('unconfigured database returns null; existing DATABASE_URL remains supported', () => {
  assert.equal(getPoolConfig({}), null);
  const url = 'postgresql://test-user:password@localhost:5432/fast-price';
  const config = getPoolConfig({ DATABASE_URL: url });
  assert.equal(config.connectionString, url);
  assert.equal(config.ssl, undefined);
  assert.equal(config.options, undefined);
});

test('separate database fields preserve special password characters', () => {
  const config = getPoolConfig(environment);
  assert.equal(config.host, environment.V2_DB_HOST);
  assert.equal(config.port, 5432);
  assert.equal(config.database, 'postgres');
  assert.equal(config.password, environment.V2_DB_PASSWORD);
  assert.equal(config.connectionString, undefined);
});

test('database configuration rejects competing sources and missing credentials', () => {
  assert.throws(() => getPoolConfig({ ...environment, DATABASE_URL: 'postgresql://localhost/test' }), /not both/);
  for (const key of ['V2_DB_NAME', 'V2_DB_USER', 'V2_DB_PASSWORD']) {
    assert.throws(() => getPoolConfig({ ...environment, [key]: '' }), new RegExp(key));
  }
});

test('database ports are validated without truncation', () => {
  for (const port of ['0', '65536', '5432invalid', '-1', '']) {
    assert.throws(() => getPoolConfig({ ...environment, V2_DB_PORT: port }), /V2_DB_PORT/);
  }
  assert.equal(getPoolConfig({ ...environment, V2_DB_PORT: '5433' }).port, 5433);
});

test('schema isolates V2 queries and rejects SQL or startup-option injection', () => {
  assert.equal(getPoolConfig({ ...environment, V2_DB_SCHEMA: 'esl_v2' }).options, '-c search_path=esl_v2');
  for (const schema of ['public,esl_v2', 'esl_v2 -c ssl=off', '"; DROP SCHEMA public;', 'A', 'a'.repeat(64)]) {
    assert.throws(() => getPoolConfig({ ...environment, V2_DB_SCHEMA: schema }), /V2_DB_SCHEMA/);
  }
});

test('verify-full loads CA and enforces server certificate validation', () => {
  const config = getPoolConfig({
    ...environment,
    V2_DB_SSL_MODE: 'verify-full',
    V2_DB_SSL_CA: __filename,
  });
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.ca, readFileSync(__filename, 'utf8'));
});

test('invalid TLS settings and missing CA fail explicitly', () => {
  assert.throws(() => getPoolConfig({ ...environment, V2_DB_SSL_MODE: 'require' }), /V2_DB_SSL_MODE/);
  assert.throws(() => getPoolConfig({ ...environment, V2_DB_SSL_MODE: 'verify-full' }), /V2_DB_SSL_CA/);
  assert.throws(() => getPoolConfig({
    ...environment,
    V2_DB_SSL_MODE: 'verify-full',
    V2_DB_SSL_CA: 'missing-ca-bundle.pem',
  }), { code: 'ENOENT' });
});

test('URL SSL options cannot override verify-full certificate validation', () => {
  for (const option of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    assert.throws(() => getPoolConfig({
      DATABASE_URL: `postgresql://localhost/test?${option}=test`,
      V2_DB_SSL_MODE: 'verify-full',
      V2_DB_SSL_CA: __filename,
    }), /Remove SSL parameters/);
  }
});

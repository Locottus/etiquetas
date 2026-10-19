'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createCors } = require('../src/security/cors');

function run(environment, { origin, method = 'GET' } = {}) {
  const headers = {};
  let status = null;
  let nextCalled = false;
  const request = { method, get: (name) => (name.toLowerCase() === 'origin' ? origin : undefined) };
  const response = {
    set(values) { Object.assign(headers, values); },
    status(code) { status = code; return this; },
    end() {},
  };
  createCors(environment)(request, response, () => { nextCalled = true; });
  return { headers, status, nextCalled };
}

test('CORS is open to every origin by default', () => {
  const result = run({}, { origin: 'https://anything.example' });
  assert.equal(result.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(result.nextCalled, true);
});

test('CORS preflight is answered with 204', () => {
  const result = run({}, { origin: 'https://anything.example', method: 'OPTIONS' });
  assert.equal(result.status, 204);
  assert.equal(result.nextCalled, false);
});

test('V2_CORS_ORIGINS restricts to an exact allowlist', () => {
  const env = { V2_CORS_ORIGINS: 'https://admin.example.com' };
  assert.equal(run(env, { origin: 'https://admin.example.com' }).headers['Access-Control-Allow-Origin'], 'https://admin.example.com');
  assert.equal(run(env, { origin: 'https://evil.example' }).headers['Access-Control-Allow-Origin'], undefined);
});

test('requests without an Origin header get no CORS headers', () => {
  assert.deepEqual(run({}).headers, {});
});

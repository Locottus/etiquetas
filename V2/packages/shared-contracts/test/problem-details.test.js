'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createProblemDetails } = require('../src');

test('creates RFC 9457 problem details with canonical provider type and correlation', () => {
  const problem = createProblemDetails({
    status: 503,
    code: 'PROVIDER_UNAVAILABLE',
    title: 'Provider unavailable',
    correlationId: 'corr-123',
  });

  assert.deepEqual(problem, {
    type: 'https://errors.fast-price.com/provider-unavailable',
    title: 'Provider unavailable',
    status: 503,
    code: 'PROVIDER_UNAVAILABLE',
    correlationId: 'corr-123',
  });
});

test('rejects non-error HTTP status values', () => {
  assert.throws(() => createProblemDetails({ status: 200, code: 'OK' }), TypeError);
});
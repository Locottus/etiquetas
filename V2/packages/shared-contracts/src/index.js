'use strict';

const problemTypes = Object.freeze({
  PROVIDER_CONNECTION_INACTIVE: 'https://errors.fast-price.com/provider-connection-inactive',
  PROVIDER_CONNECTION_NAME_CONFLICT: 'https://errors.fast-price.com/provider-connection-name-conflict',
  PROVIDER_NOT_ENABLED: 'https://errors.fast-price.com/provider-not-enabled',
  CAPABILITY_NOT_SUPPORTED: 'https://errors.fast-price.com/capability-not-supported',
  LABEL_CONNECTION_MISMATCH: 'https://errors.fast-price.com/label-connection-mismatch',
  STORE_MAPPING_MISSING: 'https://errors.fast-price.com/store-mapping-missing',
  PRODUCT_PUBLICATION_FAILED: 'https://errors.fast-price.com/product-publication-failed',
  PROVIDER_AUTH_FAILED: 'https://errors.fast-price.com/provider-auth-failed',
  PROVIDER_RATE_LIMITED: 'https://errors.fast-price.com/provider-rate-limited',
  PROVIDER_UNAVAILABLE: 'https://errors.fast-price.com/provider-unavailable',
});

function createProblemDetails({
  status,
  code,
  title,
  detail,
  instance,
  correlationId,
}) {
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    throw new TypeError('Problem status must be an HTTP error status.');
  }

  if (typeof code !== 'string' || code.length === 0) {
    throw new TypeError('Problem code is required.');
  }

  const problem = {
    type: problemTypes[code] ?? 'about:blank',
    title: title ?? 'Request failed',
    status,
    code,
  };

  if (detail) problem.detail = detail;
  if (instance) problem.instance = instance;
  if (correlationId) problem.correlationId = correlationId;

  return problem;
}

module.exports = { createProblemDetails, problemTypes };
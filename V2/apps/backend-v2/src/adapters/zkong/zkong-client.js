'use strict';

const { normalizeBaseUrl } = require('./zkong-auth');

const AUTH_CODES = new Set([401, 403, 14018]);
const ALREADY_BOUND_CODES = new Set([13026, 13027]);
const NOT_FOUND_CODES = new Set([13040, 17001, 17004, 17052]);

class ZkongApiError extends Error {
  constructor(code, message, { providerCode = null, status = null, outcomeUnknown = false, retryable = false } = {}) {
    super(message);
    this.name = 'ZkongApiError';
    this.code = code;
    this.providerCode = providerCode;
    this.status = status;
    this.outcomeUnknown = outcomeUnknown;
    this.retryable = retryable;
  }
}

function classifyProviderFailure(payload) {
  const providerCode = payload?.code ?? null;
  const message = payload?.message || 'ZKONG rejected the operation.';
  if (AUTH_CODES.has(providerCode)) return new ZkongApiError('ZKONG_AUTH_EXPIRED', message, { providerCode });
  if (ALREADY_BOUND_CODES.has(providerCode)) return new ZkongApiError('ZKONG_ALREADY_BOUND', message, { providerCode });
  if (NOT_FOUND_CODES.has(providerCode)) return new ZkongApiError('ZKONG_NOT_FOUND', message, { providerCode });
  return new ZkongApiError('ZKONG_OPERATION_REJECTED', message, { providerCode });
}

// ZKONG signals success with success:true or code 10000/17002 (V1 parity); anything else is a rejection.
function isSuccess(payload) {
  if (!payload) return false;
  if (payload.success === true) return true;
  if (payload.success === false) return false;
  return payload.code === 10000 || payload.code === 17002;
}

async function send(session, method, path, { body, query, multipart, timeoutMs, fetcher }) {
  const url = new URL(`${normalizeBaseUrl(session.baseUrl)}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));

  let payloadBody = body === undefined ? undefined : JSON.stringify(body);
  if (multipart) {
    const form = new FormData();
    form.append(multipart.fieldName, new Blob([multipart.buffer], { type: multipart.contentType }), multipart.filename);
    payloadBody = form;
  }

  let response;
  try {
    response = await fetcher(url.toString(), {
      method,
      headers: {
        Authorization: session.token,
        Language: session.language,
        ...(body === undefined || multipart ? {} : { 'Content-Type': 'application/json' }),
      },
      body: payloadBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // The request may have reached ZKONG, so mutations must not be assumed to have failed.
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new ZkongApiError(timedOut ? 'ZKONG_TIMEOUT' : 'ZKONG_NETWORK_ERROR',
      timedOut ? 'ZKONG request timed out.' : 'ZKONG is unreachable.', { outcomeUnknown: true, retryable: true });
  }

  if (response.status === 401 || response.status === 403) {
    throw new ZkongApiError('ZKONG_AUTH_EXPIRED', `ZKONG responded with HTTP ${response.status}.`, { status: response.status });
  }
  if (!response.ok) {
    const serverSide = response.status >= 500;
    const throttled = response.status === 429; // rejected before processing: safe to retry
    throw new ZkongApiError('ZKONG_HTTP_ERROR', `ZKONG responded with HTTP ${response.status}.`,
      { status: response.status, outcomeUnknown: serverSide, retryable: serverSide || throttled });
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ZkongApiError('ZKONG_INVALID_RESPONSE', 'ZKONG returned a non-JSON response.', { outcomeUnknown: true });
  }
  if (!isSuccess(payload)) throw classifyProviderFailure(payload);
  return payload;
}

// Calls ZKONG with the connection's session, re-authenticating once if the token was revoked early.
async function zkongRequest({ authenticate, connection, fetcher, timeoutMs }, method, path, options = {}) {
  const run = async (force) => {
    const session = await authenticate(connection, { force });
    return send(session, method, path, { ...options, timeoutMs, fetcher });
  };
  try {
    return await run(false);
  } catch (error) {
    if (error?.code !== 'ZKONG_AUTH_EXPIRED') throw error;
    return run(true);
  }
}

module.exports = { ZkongApiError, classifyProviderFailure, isSuccess, zkongRequest };

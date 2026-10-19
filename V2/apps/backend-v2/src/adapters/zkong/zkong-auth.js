'use strict';

const { constants, createPublicKey, publicEncrypt } = require('node:crypto');

const DEFAULT_BASE_URL = 'https://esl-eu.zkong.com';
const ALLOWED_HOST = /^(?:[a-z0-9-]+\.)*zkong\.com$/i;
const LOGIN_TYPE_ERP = 3;

class ZkongAuthError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ZkongAuthError';
    this.code = code;
    this.details = details;
  }
}

function normalizeBaseUrl(baseUrl = DEFAULT_BASE_URL) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ZkongAuthError('ZKONG_INVALID_BASE_URL', 'ZKONG baseUrl is not a valid URL.');
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOST.test(url.hostname) || url.username || url.password) {
    throw new ZkongAuthError('ZKONG_HOST_NOT_ALLOWED', 'ZKONG baseUrl must be an https zkong.com host.');
  }
  return url.origin;
}

function encryptPassword(publicKeyBase64, password) {
  const key = createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' });
  return publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(password, 'utf8')).toString('base64');
}

async function requestJson(fetcher, url, options, timeoutMs) {
  let response;
  try {
    response = await fetcher(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new ZkongAuthError(timedOut ? 'ZKONG_TIMEOUT' : 'ZKONG_NETWORK_ERROR',
      timedOut ? 'ZKONG request timed out.' : 'ZKONG is unreachable.');
  }
  if (!response.ok) {
    throw new ZkongAuthError('ZKONG_HTTP_ERROR', `ZKONG responded with HTTP ${response.status}.`, { status: response.status });
  }
  try {
    return await response.json();
  } catch {
    throw new ZkongAuthError('ZKONG_INVALID_RESPONSE', 'ZKONG returned a non-JSON response.');
  }
}

// Replaces backend/encriptar/encrypt.py: RSA-encrypts the password and logs in as an ERP user.
async function login({ account, password, baseUrl, language = 'en', timeoutMs = 25000, fetcher = fetch }) {
  if (!account || !password) throw new ZkongAuthError('ZKONG_CREDENTIALS_MISSING', 'ZKONG account and password are required.');
  const origin = normalizeBaseUrl(baseUrl);

  const keyPayload = await requestJson(fetcher, `${origin}/zk/user/getErpPublicKey`, { headers: { Language: language } }, timeoutMs);
  if (!keyPayload?.success || typeof keyPayload.data !== 'string') {
    throw new ZkongAuthError('ZKONG_PUBLIC_KEY_FAILED', keyPayload?.message || 'Unable to obtain the ZKONG public key.');
  }

  let encrypted;
  try {
    encrypted = encryptPassword(keyPayload.data, password);
  } catch {
    throw new ZkongAuthError('ZKONG_PUBLIC_KEY_INVALID', 'ZKONG returned an unusable public key.');
  }

  const payload = await requestJson(fetcher, `${origin}/zk/user/login`, {
    method: 'POST',
    headers: { Language: language, 'Content-Type': 'application/json' },
    body: JSON.stringify({ account, loginType: LOGIN_TYPE_ERP, password: encrypted }),
  }, timeoutMs);

  const token = payload?.data?.token;
  if (!payload?.success || !token) {
    throw new ZkongAuthError('ZKONG_LOGIN_REJECTED', payload?.message || 'ZKONG rejected the credentials.', { providerCode: payload?.code ?? null });
  }

  const user = payload.data.currentUser ?? {};
  return {
    token,
    baseUrl: origin,
    language,
    agencyId: user.agencyId ?? null,
    merchantId: user.merchantId ?? null,
  };
}

// Token cache keyed by connection; callers pass a stable key, never the password.
function createTokenCache({ now = Date.now } = {}) {
  const entries = new Map();
  return {
    async get(key, ttlMs, loader) {
      const hit = entries.get(key);
      if (hit && hit.expiresAt > now()) return hit.session;
      const session = await loader();
      if (ttlMs > 0) entries.set(key, { session, expiresAt: now() + ttlMs });
      return session;
    },
    invalidate(key) {
      entries.delete(key);
    },
  };
}

module.exports = { DEFAULT_BASE_URL, ZkongAuthError, createTokenCache, encryptPassword, login, normalizeBaseUrl };

'use strict';

const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');

const PREFIX = 'v1';

function parseKey(raw, name) {
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes encoded as base64.`);
  return key;
}

function loadKey(environment = process.env) {
  const raw = environment.V2_SECRET_ENCRYPTION_KEY;
  if (!raw) throw new Error('V2_SECRET_ENCRYPTION_KEY is required to store provider secrets.');
  return parseKey(raw, 'V2_SECRET_ENCRYPTION_KEY');
}

// During a rotation the previous key stays readable so rows can be re-encrypted without downtime.
function readableKeys(environment) {
  const keys = [loadKey(environment)];
  if (environment.V2_SECRET_ENCRYPTION_KEY_PREVIOUS) {
    keys.push(parseKey(environment.V2_SECRET_ENCRYPTION_KEY_PREVIOUS, 'V2_SECRET_ENCRYPTION_KEY_PREVIOUS'));
  }
  return keys;
}

// aad binds a ciphertext to its owner (connection id) so it cannot be replayed on another row.
function encryptSecret(value, aad, environment = process.env) {
  const key = loadKey(environment);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(String(aad), 'utf8'));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [PREFIX, iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
}

function decryptSecret(ciphertext, aad, environment = process.env) {
  const [version, iv, tag, body] = String(ciphertext ?? '').split(':');
  if (version !== PREFIX || !iv || !tag || !body) throw new Error('Unsupported secret ciphertext format.');
  const aadBuffer = Buffer.from(String(aad), 'utf8');
  let lastError;
  for (const key of readableKeys(environment)) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
      decipher.setAAD(aadBuffer);
      decipher.setAuthTag(Buffer.from(tag, 'base64'));
      const plain = Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]);
      return JSON.parse(plain.toString('utf8'));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

// True when the ciphertext only opens with the previous key and should be re-encrypted.
function needsRotation(ciphertext, aad, environment = process.env) {
  try {
    const [version, iv, tag, body] = String(ciphertext ?? '').split(':');
    const decipher = createDecipheriv('aes-256-gcm', loadKey(environment), Buffer.from(iv, 'base64'));
    decipher.setAAD(Buffer.from(String(aad), 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    decipher.update(Buffer.from(body, 'base64'));
    decipher.final();
    return version !== PREFIX;
  } catch {
    return true;
  }
}

module.exports = { encryptSecret, decryptSecret, needsRotation, loadKey };

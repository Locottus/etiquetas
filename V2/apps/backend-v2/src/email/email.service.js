'use strict';

const { randomUUID, createHash } = require('node:crypto');
const isEmail = require('validator/lib/isEmail');
const { createSendgridTransport } = require('./sendgrid-transport');
const { createSesTransport } = require('./ses-transport');
const { transaction } = require('../demo/simulator-bindings');
const { encryptSecret, decryptSecret, loadKey, needsRotation } = require('../security/secret-box');

class EmailError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

const address = (value) => typeof value === 'string' && value.length <= 254 && !/[\r\n]/.test(value)
  && isEmail(value, { allow_display_name: false, allow_utf8_local_part: false });

function normalizeEmail(input, sender) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => !['from', 'to', 'cc', 'bcc', 'replyTo', 'subject', 'html', 'text', 'attachments', 'companyId'].includes(key))) throw new EmailError(400, 'EMAIL_INVALID_REQUEST');
  if (!address(sender) || (input.from !== undefined && input.from !== sender)) throw new EmailError(400, 'EMAIL_SENDER_NOT_ALLOWED');
  const message = { from: sender };
  let recipientCount = 0;
  const recipients = new Set();
  for (const field of ['to', 'cc', 'bcc']) {
    if (input[field] === undefined && field !== 'to') continue;
    const values = Array.isArray(input[field]) ? input[field] : [input[field]];
    if (!values.length || values.length > 25 || values.some((value) => !address(value))) throw new EmailError(400, 'EMAIL_INVALID_RECIPIENTS');
    for (const value of values) {
      const key = value.toLowerCase();
      if (recipients.has(key)) throw new EmailError(400, 'EMAIL_DUPLICATE_RECIPIENT');
      recipients.add(key);
    }
    recipientCount += values.length;
    message[field] = values;
  }
  if (recipientCount > 25) throw new EmailError(400, 'EMAIL_TOO_MANY_RECIPIENTS');
  if (typeof input.subject !== 'string' || !input.subject.trim() || input.subject.length > 200 || /[\r\n]/.test(input.subject)) throw new EmailError(400, 'EMAIL_INVALID_SUBJECT');
  message.subject = input.subject.trim();
  for (const field of ['html', 'text']) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || Buffer.byteLength(input[field]) > 128 * 1024) throw new EmailError(400, 'EMAIL_CONTENT_TOO_LARGE');
    message[field] = input[field];
  }
  if (!message.html?.trim() && !message.text?.trim()) throw new EmailError(400, 'EMAIL_CONTENT_REQUIRED');
  if (input.replyTo !== undefined) {
    if (!address(input.replyTo)) throw new EmailError(400, 'EMAIL_INVALID_REPLY_TO');
    message.replyTo = input.replyTo;
  }
  if (input.attachments !== undefined) {
    if (!Array.isArray(input.attachments) || input.attachments.length > 5) throw new EmailError(400, 'EMAIL_INVALID_ATTACHMENTS');
    let bytes = 0;
    message.attachments = input.attachments.map((file) => {
      if (!file || typeof file.filename !== 'string' || !file.filename.trim() || file.filename.length > 128 || /[\\/\x00-\x1f]/.test(file.filename)
        || typeof file.content !== 'string' || !file.content || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.content)) throw new EmailError(400, 'EMAIL_INVALID_ATTACHMENT');
      const decoded = Buffer.from(file.content, 'base64');
      bytes += decoded.length;
      if (decoded.toString('base64') !== file.content || bytes > 512 * 1024) throw new EmailError(400, 'EMAIL_ATTACHMENT_LIMIT');
      const type = file.type ?? 'application/octet-stream';
      if (typeof type !== 'string' || type.length > 100 || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(type)) throw new EmailError(400, 'EMAIL_INVALID_ATTACHMENT');
      return { filename: file.filename, content: file.content, type, disposition: 'attachment' };
    });
  }
  return message;
}

function createEmailService({ database, environment = process.env, transport = null, logger = console, onDeliveryFailure = null }) {
  const enabled = environment.V2_EMAIL_ENABLED === 'true';
  const provider = environment.V2_EMAIL_PROVIDER ?? 'sendgrid';
  const configured = address(environment.V2_EMAIL_FROM) && (
    (provider === 'sendgrid' && Boolean(environment.V2_SENDGRID_API_KEY))
    || (provider === 'ses' && Boolean(environment.AWS_REGION ?? 'us-east-1'))
  );
  let sender = transport;
  if (enabled && configured && !sender && provider === 'sendgrid') {
    sender = createSendgridTransport({ apiKey: environment.V2_SENDGRID_API_KEY });
  }
  if (enabled && configured && !sender && provider === 'ses') {
    sender = createSesTransport({ region: environment.AWS_REGION ?? 'us-east-1' });
  }
  const health = () => ({ enabled, configured: Boolean(configured && sender), provider });
  let nextPurgeAt = 0;
  const requireEnabled = () => {
    if (!enabled) throw new EmailError(503, 'EMAIL_DISABLED');
    if (!configured || !sender) throw new EmailError(503, 'EMAIL_NOT_CONFIGURED');
    loadKey(environment);
  };

  async function enqueue({
    input, requestedBy, idempotencyKey, correlationId,
    notificationType = null, recipientUserId = null, notificationEventId = null,
  }) {
    requireEnabled();
    if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) throw new EmailError(400, 'EMAIL_IDEMPOTENCY_REQUIRED');
    if (notificationType !== null && (!/^[a-z][a-z0-9.]{1,79}$/.test(notificationType)
      || typeof recipientUserId !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipientUserId))) {
      throw new EmailError(400, 'EMAIL_INVALID_NOTIFICATION');
    }
    const message = normalizeEmail(input, environment.V2_EMAIL_FROM);
    const companyId = input.companyId ?? null;
    if (companyId !== null && (typeof companyId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId))) throw new EmailError(400, 'EMAIL_INVALID_COMPANY');
    const hash = createHash('sha256').update(JSON.stringify({ message, companyId })).digest('hex');
    const id = randomUUID();
    const encrypted = encryptSecret(message, `email:${id}`, environment);
    return transaction(database, async (client) => {
      if (companyId && !(await client.query("SELECT 1 FROM companies WHERE id = $1::uuid AND status = 'active'", [companyId])).rowCount) throw new EmailError(404, 'COMPANY_NOT_FOUND');
      const result = await client.query(`INSERT INTO esl_email_jobs
        (id, requested_by, company_id, idempotency_key, request_hash, payload_ciphertext, correlation_id,
          notification_type, recipient_user_id, notification_event_id, provider)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9::uuid,$10,$11)
        ON CONFLICT (requested_by,idempotency_key) DO NOTHING RETURNING id,status`,
      [id, requestedBy, companyId, idempotencyKey, hash, encrypted, correlationId, notificationType, recipientUserId,
        notificationEventId, provider]);
      if (result.rows[0]) return { ...result.rows[0], replayed: false };
      const previous = (await client.query('SELECT id,status,request_hash FROM esl_email_jobs WHERE requested_by = $1::uuid AND idempotency_key = $2', [requestedBy, idempotencyKey])).rows[0];
      if (!previous || previous.request_hash !== hash) throw new EmailError(409, 'EMAIL_IDEMPOTENCY_CONFLICT');
      return { id: previous.id, status: previous.status, replayed: true };
    });
  }

  async function status(id) {
    const result = await database.query(`SELECT id, company_id AS "companyId", status, attempts, provider_message_id AS "providerMessageId",
      error_code AS "errorCode", correlation_id AS "correlationId", notification_type AS "notificationType",
      provider, created_at AS "createdAt", accepted_at AS "acceptedAt"
      FROM esl_email_jobs WHERE id = $1::uuid`, [id]);
    if (!result.rows[0]) throw new EmailError(404, 'EMAIL_NOT_FOUND');
    return result.rows[0];
  }

  async function retry(id) {
    requireEnabled();
    const result = await database.query(`UPDATE esl_email_jobs SET status = 'queued', attempts = 0, error_code = NULL,
      next_attempt_at = NOW(), updated_at = NOW() WHERE id = $1::uuid AND status = 'failed' AND payload_ciphertext IS NOT NULL RETURNING id,status`, [id]);
    if (!result.rows[0]) throw new EmailError(409, 'EMAIL_NOT_RETRYABLE');
    return result.rows[0];
  }

  async function rotatePayloads() {
    return transaction(database, async (client) => {
      const available = (await client.query("SELECT to_regclass('esl_email_jobs') IS NOT NULL AS present")).rows[0].present;
      if (!available) return { rotated: 0 };
      const rows = (await client.query('SELECT id,payload_ciphertext FROM esl_email_jobs WHERE payload_ciphertext IS NOT NULL FOR UPDATE')).rows;
      let rotated = 0;
      for (const row of rows) {
        if (!needsRotation(row.payload_ciphertext, `email:${row.id}`, environment)) continue;
        const plaintext = decryptSecret(row.payload_ciphertext, `email:${row.id}`, environment);
        await client.query('UPDATE esl_email_jobs SET payload_ciphertext = $2, updated_at = NOW() WHERE id = $1::uuid',
          [row.id, encryptSecret(plaintext, `email:${row.id}`, environment)]);
        rotated++;
      }
      return { rotated };
    });
  }

  async function purgeExpired() {
    const raw = Number(environment.V2_EMAIL_RETENTION_DAYS ?? 7);
    const days = Number.isInteger(raw) && raw >= 1 && raw <= 90 ? raw : 7;
    const result = await database.query(`UPDATE esl_email_jobs SET payload_ciphertext = NULL, updated_at = NOW(),
      status = CASE WHEN status = 'queued' THEN 'failed' ELSE status END, error_code = 'EMAIL_RETENTION_EXPIRED'
      WHERE payload_ciphertext IS NOT NULL AND status IN ('queued','failed','unknown')
        AND created_at < NOW() - ($1::int * INTERVAL '1 day')`, [days]);
    return { purged: result.rowCount };
  }

  async function processBatch() {
    requireEnabled();
    if (Date.now() >= nextPurgeAt) { await purgeExpired(); nextPurgeAt = Date.now() + 3600000; }
    await database.query(`UPDATE esl_email_jobs SET status = 'unknown', error_code = 'EMAIL_LEASE_EXPIRED', lease_token = NULL, updated_at = NOW()
      WHERE status = 'sending' AND lease_until < NOW()`);
    const token = randomUUID();
    const job = (await database.query(`UPDATE esl_email_jobs SET status = 'sending', lease_token = $1::uuid,
      lease_until = NOW() + INTERVAL '2 minutes', attempts = attempts + 1, updated_at = NOW()
      WHERE id = (SELECT id FROM esl_email_jobs WHERE status = 'queued' AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`, [token])).rows[0];
    if (!job) return 0;
    let submitted = false;
    try {
      const permitted = await database.query(`SELECT 1
        WHERE ($1::text IS NOT NULL OR EXISTS (
          SELECT 1 FROM app_users AS actor
          WHERE actor.id = $2::uuid AND actor.role = 'platform_admin' AND actor.active AND actor.valid_from <= NOW()
            AND (actor.valid_until IS NULL OR actor.valid_until >= NOW())
        )) AND ($3::uuid IS NULL OR EXISTS (
          SELECT 1 FROM companies AS company WHERE company.id = $3::uuid AND company.status = 'active'
        ))`, [job.notification_type, job.requested_by, job.company_id]);
      if (!permitted.rowCount) throw new EmailError(403, 'EMAIL_REQUESTOR_INACTIVE');
      const message = decryptSecret(job.payload_ciphertext, `email:${job.id}`, environment);
      normalizeEmail(message, environment.V2_EMAIL_FROM);
      submitted = true;
      const [receipt] = await sender.send(message, false);
      if (receipt?.statusCode !== 202) throw new Error('Unconfirmed email acceptance');
      const messageId = receipt.headers?.['x-message-id'];
      await database.query(`UPDATE esl_email_jobs SET status = 'accepted', accepted_at = NOW(), updated_at = NOW(),
        payload_ciphertext = NULL, provider_message_id = $3, error_code = NULL, lease_token = NULL, lease_until = NULL
        WHERE id = $1::uuid AND lease_token = $2::uuid AND status = 'sending'`, [job.id, token, typeof messageId === 'string' ? messageId.slice(0, 255) : null]);
    } catch (error) {
      const code = Number(error.response?.statusCode ?? error.code);
      const rejected = submitted && Number.isInteger(code) && code >= 400 && code < 500 && code !== 408;
      const throttled = rejected && code === 429 && job.attempts < 5;
      const state = throttled ? 'queued' : !submitted || rejected ? 'failed' : 'unknown';
      const normalized = !submitted ? error instanceof EmailError ? error.code : 'EMAIL_PAYLOAD_UNAVAILABLE' : throttled ? 'EMAIL_RATE_LIMITED' : rejected ? 'EMAIL_PROVIDER_REJECTED' : 'EMAIL_OUTCOME_UNKNOWN';
      await database.query(`UPDATE esl_email_jobs SET status = $3, error_code = $4, updated_at = NOW(), lease_token = NULL, lease_until = NULL,
        next_attempt_at = NOW() + ($5::int * INTERVAL '1 second') WHERE id = $1::uuid AND lease_token = $2::uuid AND status = 'sending'`,
      [job.id, token, state, normalized, Math.min(300, 2 ** job.attempts)]);
      logger.error('Email delivery requires attention', { jobId: job.id, correlationId: job.correlation_id, code: normalized });
      if (state === 'failed' || state === 'unknown') {
        try {
          await onDeliveryFailure?.({
            jobId: job.id,
            correlationId: job.correlation_id,
            errorCode: normalized,
            state,
          });
        } catch (notificationError) {
          logger.error('Email delivery failure notification could not be published', {
            jobId: job.id,
            code: notificationError.code ?? notificationError.name,
          });
        }
      }
    }
    return 1;
  }

  return Object.freeze({
    health,
    enqueue,
    enqueueNotification: (args) => enqueue(args),
    status,
    retry,
    rotatePayloads,
    purgeExpired,
    processBatch,
  });
}

module.exports = { createEmailService, normalizeEmail, EmailError };
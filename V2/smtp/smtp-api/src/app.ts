import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHash, timingSafeEqual } from 'node:crypto';
import pino from 'pino';
import type { Config } from './config.js';
import { prepareEmail, type PreparedMail } from './email.js';
import { Store, type RecordRow } from './store.js';

export interface MailTransport {
  send(mail: PreparedMail): Promise<{ rejectedCount: number }>;
  verify(): Promise<void>;
}
const logger = pino();
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const publicRecord = (record: RecordRow) => ({
  messageId: record.id, status: record.status, createdAt: record.createdAt, updatedAt: record.updatedAt
});

export function createApp(config: Config, store: Store, transport: MailTransport) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/smtp', rateLimit({
    windowMs: config.SMTP_RATE_WINDOW_MS, limit: config.SMTP_RATE_MAX,
    standardHeaders: 'draft-7', legacyHeaders: false,
    skip: req => req.path === '/health',
    handler: (_req, res) => res.status(429).json({ success: false, error: 'Rate limit exceeded' })
  }));
  app.use('/smtp', (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
    const left = createHash('sha256').update(supplied).digest();
    const right = createHash('sha256').update(config.SMTP_API_TOKEN).digest();
    if (!supplied || !timingSafeEqual(left, right)) {
      res.status(401).json({ success: false, error: 'Unauthorized' }); return;
    }
    next();
  });
  app.use('/smtp', express.json({ limit: config.SMTP_JSON_LIMIT }));
  app.get('/smtp/health', (_req, res) => res.json({ success: true, status: 'ok' }));
  app.get('/smtp/api/v1/status', async (_req, res) => {
    try { await transport.verify(); res.json({ success: true, smtp: 'available' }); }
    catch { res.status(503).json({ success: false, smtp: 'unavailable' }); }
  });
  app.get('/smtp/api/v1/emails/:id', (req, res) => {
    const record = store.get(req.params.id);
    if (!record) { res.status(404).json({ success: false, error: 'Not found' }); return; }
    res.json({ success: true, data: publicRecord(record) });
  });

  const keyFrom = (req: Request): string | undefined => {
    const key = req.get('idempotency-key');
    return key && /^[A-Za-z0-9._:-]{1,128}$/.test(key) ? key : undefined;
  };
  const send = async (raw: unknown, key: string): Promise<{ statusCode: number; body: object }> => {
    let prepared: Awaited<ReturnType<typeof prepareEmail>>;
    try { prepared = await prepareEmail(raw, config); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid email';
      return { statusCode: 400, body: { success: false, error: message } };
    }
    const reservation = store.reserve(key, digest(prepared.input));
    if (!reservation.created) {
      if (reservation.record.digest !== digest(prepared.input)) return { statusCode: 409, body: { success: false, error: 'Idempotency key already used with different content' } };
      return { statusCode: reservation.record.status === 'SENT_TO_SMTP' ? 202 : 409, body: { success: reservation.record.status === 'SENT_TO_SMTP', data: publicRecord(reservation.record) } };
    }
    const start = Date.now();
    let result: { rejectedCount: number };
    try {
      result = await transport.send(prepared.mail);
    } catch (error) {
      store.update(reservation.record.id, 'UNKNOWN');
      const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code) ? error.code : 'UNKNOWN';
      const responseCode = error && typeof error === 'object' && 'responseCode' in error && typeof error.responseCode === 'number' ? error.responseCode : undefined;
      logger.error({ messageId: reservation.record.id, status: 'UNKNOWN', code, responseCode, durationMs: Date.now() - start }, 'SMTP submission failed or is uncertain');
      return { statusCode: 502, body: { success: false, error: 'SMTP submission failed or is uncertain', data: { messageId: reservation.record.id, status: 'UNKNOWN' } } };
    }
    if (result.rejectedCount) {
      store.update(reservation.record.id, 'UNKNOWN');
      logger.warn({ messageId: reservation.record.id, status: 'UNKNOWN', rejectedCount: result.rejectedCount }, 'SMTP partially rejected recipients');
      return { statusCode: 502, body: { success: false, error: 'SMTP partially rejected recipients; do not retry without checking', data: { messageId: reservation.record.id, status: 'UNKNOWN' } } };
    }
    store.update(reservation.record.id, 'SENT_TO_SMTP');
    logger.info({ messageId: reservation.record.id, to: prepared.mail.to, subject: prepared.mail.subject, status: 'SENT_TO_SMTP', durationMs: Date.now() - start }, 'SMTP accepted message');
    return { statusCode: 202, body: { success: true, message: 'Email accepted by SMTP, not confirmed delivered', data: { messageId: reservation.record.id, status: 'SENT_TO_SMTP' } } };
  };

  app.post('/smtp/api/v1/emails/send', async (req, res) => {
    const key = keyFrom(req);
    if (!key) { res.status(400).json({ success: false, error: 'Valid Idempotency-Key required' }); return; }
    const result = await send(req.body, `single:${key}`);
    res.status(result.statusCode).json(result.body);
  });
  app.post('/smtp/api/v1/emails/send-bulk', async (req, res) => {
    const key = keyFrom(req);
    if (!key) { res.status(400).json({ success: false, error: 'Valid Idempotency-Key required' }); return; }
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || !('messages' in body) || Object.keys(body).length !== 1 ||
        !Array.isArray(body.messages) || !body.messages.length || body.messages.length > config.SMTP_MAX_BULK_MESSAGES) {
      res.status(400).json({ success: false, error: 'messages must be a non-empty bounded array' }); return;
    }
    const batch = store.reserve(`batch:${key}`, digest(body));
    if (!batch.created) {
      res.status(409).json({ success: false, error: batch.record.digest === digest(body) ? 'Batch already submitted; check status' : 'Idempotency key already used with different content', data: publicRecord(batch.record) }); return;
    }
    const results: object[] = [];
    let allAccepted = true;
    for (const [index, raw] of body.messages.entries()) {
      if (!raw || typeof raw !== 'object' || !('to' in raw) ||
          !(typeof raw.to === 'string' || (Array.isArray(raw.to) && raw.to.length === 1))) {
        allAccepted = false;
        results.push({ index, success: false, error: 'Each message must have exactly one To recipient' });
        continue;
      }
      const result = await send(raw, `batch-item:${key}:${index}`);
      if (result.statusCode !== 202) allAccepted = false;
      results.push({ index, ...result.body });
    }
    store.update(batch.record.id, allAccepted ? 'SENT_TO_SMTP' : 'UNKNOWN');
    res.status(207).json({ success: allAccepted, data: { messageId: batch.record.id, results } });
  });
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) { res.status(400).json({ success: false, error: 'Invalid JSON' }); return; }
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') { res.status(413).json({ success: false, error: 'Request too large' }); return; }
    logger.error({ errorType: error instanceof Error ? error.name : 'unknown' }, 'Request failed');
    res.status(500).json({ success: false, error: 'Internal error' });
  };
  app.use(errorHandler);
  return app;
}

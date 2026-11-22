'use strict';

const { randomUUID } = require('node:crypto');
const { withTransaction } = require('../prices/transaction');
const { encryptSecret, decryptSecret, needsRotation } = require('../security/secret-box');
const { AiError } = require('./errors');
const { micros } = require('./money');
const { messageAad } = require('./message-secret');

const MODELS = new Set(['deepseek-flash', 'deepseek-v4-pro']);
const PROVIDER_AAD = 'ai-provider:deepseek';
const validId = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function createAiAdminService({ database, environment = process.env, transport, logger = console }) {
  async function provider() {
    const result = await database.query(`SELECT provider, enabled, model, max_output_tokens AS "maxOutputTokens",
      timeout_ms AS "timeoutMs", secret_ciphertext IS NOT NULL AS configured, secret_version AS "secretVersion",
      updated_at AS "updatedAt" FROM ai_provider_configs WHERE provider = 'deepseek'`);
    return result.rows[0] ?? { provider: 'deepseek', enabled: false, configured: false };
  }

  async function saveProvider({ input, actorId, correlationId }) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !['enabled', 'model', 'maxOutputTokens', 'timeoutMs', 'apiKey'].includes(key)) ||
      typeof input.enabled !== 'boolean' || !MODELS.has(input.model) ||
      !Number.isInteger(input.maxOutputTokens) || input.maxOutputTokens < 128 || input.maxOutputTokens > 8192 ||
      !Number.isInteger(input.timeoutMs) || input.timeoutMs < 1000 || input.timeoutMs > 120000 ||
      (input.apiKey !== undefined && (typeof input.apiKey !== 'string' || input.apiKey.length < 1 || input.apiKey.length > 500 || /[\r\n]/.test(input.apiKey)))) {
      throw new AiError(400, 'AI_INVALID_REQUEST');
    }
    const ciphertext = input.apiKey === undefined ? null : encryptSecret(input.apiKey, PROVIDER_AAD, environment);
    await withTransaction(database, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('ai-provider:deepseek', 0))");
      const previous = (await client.query("SELECT secret_ciphertext IS NOT NULL AS configured FROM ai_provider_configs WHERE provider = 'deepseek'")).rows[0];
      if (input.enabled && !ciphertext && !previous?.configured) throw new AiError(400, 'AI_KEY_REQUIRED');
      await client.query(`INSERT INTO ai_provider_configs
        (provider, enabled, model, max_output_tokens, timeout_ms, secret_ciphertext, secret_version, updated_by)
        VALUES ('deepseek', $1, $2, $3, $4, $5, CASE WHEN $5::text IS NULL THEN 0 ELSE 1 END, $6::uuid)
        ON CONFLICT (provider) DO UPDATE SET enabled = EXCLUDED.enabled, model = EXCLUDED.model,
          max_output_tokens = EXCLUDED.max_output_tokens, timeout_ms = EXCLUDED.timeout_ms,
          secret_ciphertext = COALESCE(EXCLUDED.secret_ciphertext, ai_provider_configs.secret_ciphertext),
          secret_version = ai_provider_configs.secret_version + CASE WHEN EXCLUDED.secret_ciphertext IS NULL THEN 0 ELSE 1 END,
          updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [input.enabled, input.model, input.maxOutputTokens, input.timeoutMs, ciphertext, actorId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id, actor_user_id, event_type, details, correlation_id)
        VALUES ($1::uuid, $2::uuid, 'provider_updated', $3::jsonb, $4)`,
      [randomUUID(), actorId, JSON.stringify({ enabled: input.enabled, model: input.model, secretUpdated: Boolean(ciphertext) }), correlationId]);
    });
    return provider();
  }

  async function testProvider({ actorId, correlationId }) {
    if (!validId(actorId) || typeof correlationId !== 'string' || !correlationId || correlationId.length > 120) throw new AiError(400, 'AI_INVALID_REQUEST');
    const { createAiChatService } = require('./ai-chat.service');
    const chat = createAiChatService({ database, environment, transport, logger });
    const scope = { companyId: null, userId: actorId };
    const conversation = await chat.createConversation(scope);
    const started = Date.now();
    let failure;
    try {
      await database.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,'provider_test_requested','{}'::jsonb,$3)`, [randomUUID(), actorId, correlationId]);
      const prepared = await chat.prepare({ ...scope, conversationId: conversation.id,
        input: { message: 'Reply OK.', context: { view: 'overview' } }, idempotencyKey: randomUUID(), correlationId });
      prepared.allowedTools = [];
      prepared.messages = [{ role: 'user', content: 'Reply OK.' }];
      const result = await chat.generate(prepared, { onDelta: () => {} });
      return { ok: true, latencyMs: Date.now() - started, providerMicros: result.providerMicros };
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      try {
        await chat.deleteConversation({ ...scope, conversationId: conversation.id });
      } catch (error) {
        if (!(failure && error instanceof AiError && error.code === 'AI_REQUEST_IN_PROGRESS')) throw error;
        logger.error('AI provider test cleanup deferred because request is still reserved', { correlationId, conversationId: conversation.id });
      }
    }
  }

  async function companies({ search = '', offset = 0 }) {
    if (typeof search !== 'string' || search.length > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1000000) throw new AiError(400, 'AI_INVALID_REQUEST');
    const result = await database.query(`SELECT c.id::text, c.name, c.status, COALESCE(e.enabled, FALSE) AS enabled,
      e.monthly_limit_micros::text AS "monthlyLimitMicros", p.spent_micros::text AS "spentMicros",
      p.reserved_micros::text AS "reservedMicros", p.topup_micros::text AS "topupMicros"
      FROM companies c LEFT JOIN ai_company_entitlements e ON e.company_id = c.id
      LEFT JOIN ai_budget_periods p ON p.company_id = c.id AND p.period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date
      WHERE c.name ILIKE $1 OR c.code ILIKE $1 ORDER BY c.name, c.id LIMIT 50 OFFSET $2`, [`%${search.trim()}%`, offset]);
    return { companies: result.rows };
  }

  async function entitlement(companyId) {
    if (!validId(companyId)) throw new AiError(400, 'AI_INVALID_REQUEST');
    const row = (await database.query(`SELECT c.id::text AS "companyId", c.name, c.status AS "companyStatus",
      COALESCE(e.enabled, FALSE) AS enabled, e.monthly_limit_micros::text AS "monthlyLimitMicros",
      COALESCE(p.spent_micros, 0)::text AS "spentMicros", COALESCE(p.reserved_micros, 0)::text AS "reservedMicros",
      COALESCE(p.topup_micros, 0)::text AS "topupMicros", COALESCE(u.total_tokens, 0)::text AS "totalTokens",
      e.support_contact AS "supportContact", e.updated_at AS "updatedAt"
      FROM companies c LEFT JOIN ai_company_entitlements e ON e.company_id = c.id
      LEFT JOIN ai_budget_periods p ON p.company_id = c.id AND p.period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date
      LEFT JOIN LATERAL (
        SELECT SUM(COALESCE(r.prompt_tokens, 0)::bigint + COALESCE(r.completion_tokens, 0)::bigint) AS total_tokens
        FROM ai_requests r WHERE r.company_id = c.id AND r.period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date
      ) u ON TRUE
      WHERE c.id = $1::uuid`, [companyId])).rows[0];
    if (!row) throw new AiError(404, 'COMPANY_NOT_FOUND');
    return row;
  }

  async function saveEntitlement({ companyId, actorId, correlationId, input }) {
    if (!validId(companyId) || !input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !['enabled', 'monthlyLimitMicros', 'supportContact'].includes(key)) ||
      typeof input.enabled !== 'boolean' ||
      typeof input.supportContact !== 'string' || !input.supportContact.trim() || input.supportContact.length > 300) {
      throw new AiError(400, 'AI_INVALID_REQUEST');
    }
    const limit = micros(input.monthlyLimitMicros);
    await withTransaction(database, async (client) => {
      if (!(await client.query('SELECT 1 FROM companies WHERE id = $1::uuid FOR UPDATE', [companyId])).rowCount) throw new AiError(404, 'COMPANY_NOT_FOUND');
      const old = (await client.query(`SELECT enabled, monthly_limit_micros::text AS "monthlyLimitMicros",
        support_contact AS "supportContact" FROM ai_company_entitlements WHERE company_id = $1::uuid FOR UPDATE`, [companyId])).rows[0] ?? null;
      const period = (await client.query(`SELECT spent_micros::text AS spent, reserved_micros::text AS reserved, topup_micros::text AS topup
        FROM ai_budget_periods WHERE company_id = $1::uuid AND period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date FOR UPDATE`, [companyId])).rows[0];
      if (period && limit + BigInt(period.topup) < BigInt(period.spent) + BigInt(period.reserved)) {
        throw new AiError(409, 'AI_LIMIT_BELOW_COMMITTED_USAGE');
      }
      await client.query(`INSERT INTO ai_company_entitlements (company_id, enabled, monthly_limit_micros, support_contact, updated_by)
        VALUES ($1::uuid, $2, $3::bigint, $4, $5::uuid)
        ON CONFLICT (company_id) DO UPDATE SET enabled = EXCLUDED.enabled, monthly_limit_micros = EXCLUDED.monthly_limit_micros,
          support_contact = EXCLUDED.support_contact,
          updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [companyId, input.enabled, limit.toString(), input.supportContact.trim(), actorId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id, actor_user_id, company_id, event_type, details, correlation_id)
        VALUES ($1::uuid, $2::uuid, $3::uuid, 'entitlement_updated', $4::jsonb, $5)`,
      [randomUUID(), actorId, companyId, JSON.stringify({ previous: old, current: { enabled: input.enabled, monthlyLimitMicros: limit.toString(), supportContact: input.supportContact.trim() } }), correlationId]);
      await client.query(`INSERT INTO ai_usage_ledger (id, company_id, user_id, event_type, commercial_micros, details)
        VALUES ($1::uuid, $2::uuid, $3::uuid, 'adjustment', $4::bigint, $5::jsonb)`,
      [randomUUID(), companyId, actorId, (limit - BigInt(old?.monthlyLimitMicros ?? 0)).toString(), JSON.stringify({ newLimit: limit.toString() })]);
    });
    return entitlement(companyId);
  }

  async function usage(companyId) {
    if (!validId(companyId)) throw new AiError(400, 'AI_INVALID_REQUEST');
    await entitlement(companyId);
    const result = await database.query(`SELECT status, COUNT(*)::int AS requests,
      COALESCE(SUM(prompt_tokens), 0)::text AS "promptTokens",
      COALESCE(SUM(completion_tokens), 0)::text AS "completionTokens"
      FROM ai_requests WHERE company_id = $1::uuid GROUP BY status ORDER BY status`, [companyId]);
    return { usage: result.rows };
  }

  async function uncertainRequests() {
    const result = await database.query(`SELECT r.id::text, r.company_id::text AS "companyId",
      r.status, r.error_code AS "errorCode", r.period_start::text AS "periodStart",
      r.reserved_provider_micros::text AS "reservedProviderMicros",
      r.reserved_commercial_micros::text AS "reservedCommercialMicros",
      r.provider_request_id AS "providerRequestId", r.created_at AS "createdAt", r.updated_at AS "updatedAt"
      FROM ai_requests r WHERE r.status IN ('reserved','unknown') ORDER BY r.updated_at, r.id LIMIT 100`);
    return { requests: result.rows };
  }

  async function reconcileRequest(args) {
    const { createAiQuotaService } = require('./ai-quota.service');
    return createAiQuotaService({ database }).reconcile(args);
  }

  async function budget() {
    const row = (await database.query(`SELECT e.enabled, e.monthly_limit_micros::text AS "monthlyLimitMicros",
      COALESCE(p.spent_micros,0)::text AS "spentMicros", COALESCE(p.reserved_micros,0)::text AS "reservedMicros"
      FROM ai_platform_entitlement e LEFT JOIN ai_budget_periods p ON p.company_id IS NULL
      AND p.period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date WHERE e.id = TRUE`)).rows[0];
    return row ?? { enabled: false, monthlyLimitMicros: null, spentMicros: '0', reservedMicros: '0' };
  }

  async function saveBudget({ input, actorId, correlationId }) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !['enabled', 'monthlyLimitMicros'].includes(key)) || typeof input.enabled !== 'boolean') {
      throw new AiError(400, 'AI_INVALID_REQUEST');
    }
    const limit = micros(input.monthlyLimitMicros);
    await withTransaction(database, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('ai-platform-budget', 0))");
      const previous = (await client.query('SELECT enabled, monthly_limit_micros::text AS "monthlyLimitMicros" FROM ai_platform_entitlement WHERE id = TRUE FOR UPDATE')).rows[0] ?? null;
      const period = (await client.query(`SELECT spent_micros::text AS spent, reserved_micros::text AS reserved
        FROM ai_budget_periods WHERE company_id IS NULL AND period_start = date_trunc('month', NOW() AT TIME ZONE 'UTC')::date FOR UPDATE`)).rows[0];
      if (period && limit < BigInt(period.spent) + BigInt(period.reserved)) throw new AiError(409, 'AI_LIMIT_BELOW_COMMITTED_USAGE');
      await client.query(`INSERT INTO ai_platform_entitlement (id,enabled,monthly_limit_micros,updated_by)
        VALUES (TRUE,$1,$2::bigint,$3::uuid) ON CONFLICT(id) DO UPDATE SET enabled = EXCLUDED.enabled,
        monthly_limit_micros = EXCLUDED.monthly_limit_micros, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [input.enabled, limit.toString(), actorId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,'global_budget_updated',$3::jsonb,$4)`,
      [randomUUID(), actorId, JSON.stringify({ previous, current: { enabled: input.enabled, monthlyLimitMicros: limit.toString() } }), correlationId]);
    });
    return budget();
  }

  async function pricing(model) {
    if (!MODELS.has(model)) throw new AiError(400, 'AI_INVALID_REQUEST');
    const row = (await database.query(`SELECT id::text,model,provider_input_micros::text AS "providerInputMicros",
      provider_cached_input_micros::text AS "providerCachedInputMicros", provider_output_micros::text AS "providerOutputMicros",
      commercial_input_micros::text AS "commercialInputMicros", commercial_cached_input_micros::text AS "commercialCachedInputMicros",
      commercial_output_micros::text AS "commercialOutputMicros", created_at AS "createdAt"
      FROM ai_model_prices WHERE model = $1 AND active = TRUE`, [model])).rows[0];
    return row ?? { model, configured: false };
  }

  async function savePricing({ model, input, actorId, correlationId }) {
    const names = ['providerInputMicros', 'providerCachedInputMicros', 'providerOutputMicros',
      'commercialInputMicros', 'commercialCachedInputMicros', 'commercialOutputMicros'];
    if (!MODELS.has(model) || !input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !names.includes(key)) || names.some((key) => !Object.hasOwn(input, key))) throw new AiError(400, 'AI_INVALID_REQUEST');
    const amounts = names.map((key) => micros(input[key]));
    if (amounts.some((amount) => amount <= 0n) || amounts[1] > amounts[0] || amounts[4] > amounts[3]) throw new AiError(400, 'AI_INVALID_PRICING');
    await withTransaction(database, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`ai-price:${model}`]);
      await client.query('UPDATE ai_model_prices SET active = FALSE WHERE model = $1 AND active = TRUE', [model]);
      await client.query(`INSERT INTO ai_model_prices (id,model,provider_input_micros,provider_cached_input_micros,
        provider_output_micros,commercial_input_micros,commercial_cached_input_micros,commercial_output_micros,created_by)
        VALUES ($1::uuid,$2,$3::bigint,$4::bigint,$5::bigint,$6::bigint,$7::bigint,$8::bigint,$9::uuid)`,
      [randomUUID(), model, ...amounts.map(String), actorId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,'pricing_updated',$3::jsonb,$4)`,
      [randomUUID(), actorId, JSON.stringify({ model, prices: Object.fromEntries(names.map((name, i) => [name, amounts[i].toString()])) }), correlationId]);
    });
    return pricing(model);
  }

  async function topup({ companyId, input, actorId, correlationId, idempotencyKey }) {
    if (!validId(companyId) || !input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => key !== 'amountMicros') ||
      typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) throw new AiError(400, 'AI_INVALID_REQUEST');
    const amount = micros(input.amountMicros);
    if (amount <= 0n) throw new AiError(400, 'AI_INVALID_AMOUNT');
    return withTransaction(database, async (client) => {
      const entitlement = await client.query('SELECT company_id FROM ai_company_entitlements WHERE company_id = $1::uuid FOR UPDATE', [companyId]);
      if (!entitlement.rowCount) throw new AiError(404, 'AI_ENTITLEMENT_NOT_FOUND');
      const previous = (await client.query(`SELECT id::text, amount_micros::text AS amount, period_start::text AS period
        FROM ai_company_topups WHERE company_id = $1::uuid AND idempotency_key = $2`, [companyId, idempotencyKey])).rows[0];
      if (previous) {
        if (BigInt(previous.amount) !== amount) throw new AiError(409, 'IDEMPOTENCY_CONFLICT');
        return { id: previous.id, periodStart: previous.period, replayed: true };
      }
      const period = (await client.query("SELECT to_char(date_trunc('month', NOW() AT TIME ZONE 'UTC'),'YYYY-MM-DD') AS period")).rows[0].period;
      await client.query(`INSERT INTO ai_budget_periods (company_id, period_start) VALUES ($1::uuid,$2::date)
        ON CONFLICT (scope_id,period_start) DO NOTHING`, [companyId, period]);
      await client.query('UPDATE ai_budget_periods SET topup_micros = topup_micros + $3::bigint WHERE company_id = $1::uuid AND period_start = $2::date', [companyId, period, amount.toString()]);
      const id = randomUUID();
      await client.query(`INSERT INTO ai_company_topups (id,company_id,period_start,idempotency_key,amount_micros,created_by)
        VALUES ($1::uuid,$2::uuid,$3::date,$4,$5::bigint,$6::uuid)`, [id, companyId, period, idempotencyKey, amount.toString(), actorId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,company_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'company_topup',$4::jsonb,$5)`,
      [randomUUID(), actorId, companyId, JSON.stringify({ periodStart: period, amountMicros: amount.toString() }), correlationId]);
      return { id, periodStart: period, replayed: false };
    });
  }

  async function rotateSecrets() {
    return withTransaction(database, async (client) => {
      const present = (await client.query("SELECT to_regclass('ai_provider_configs') IS NOT NULL AS present")).rows[0].present;
      if (!present) return { rotated: 0 };
      const row = (await client.query("SELECT secret_ciphertext FROM ai_provider_configs WHERE provider = 'deepseek' FOR UPDATE")).rows[0];
      if (!row?.secret_ciphertext || !needsRotation(row.secret_ciphertext, PROVIDER_AAD, environment)) return { rotated: 0 };
      const key = decryptSecret(row.secret_ciphertext, PROVIDER_AAD, environment);
      await client.query("UPDATE ai_provider_configs SET secret_ciphertext = $1 WHERE provider = 'deepseek'", [encryptSecret(key, PROVIDER_AAD, environment)]);
      return { rotated: 1 };
    });
  }

  async function rotateMessages() {
    return withTransaction(database, async (client) => {
      const present = (await client.query("SELECT to_regclass('ai_messages') IS NOT NULL AS present")).rows[0].present;
      if (!present) return { rotated: 0 };
      const rows = (await client.query('SELECT id::text,request_id::text,role,content_ciphertext FROM ai_messages FOR UPDATE')).rows;
      let rotated = 0;
      for (const row of rows) {
        const aad = messageAad(row.request_id, row.role);
        if (!needsRotation(row.content_ciphertext, aad, environment)) continue;
        const content = decryptSecret(row.content_ciphertext, aad, environment);
        await client.query('UPDATE ai_messages SET content_ciphertext = $2 WHERE id = $1::uuid', [row.id, encryptSecret(content, aad, environment)]);
        rotated += 1;
      }
      return { rotated };
    });
  }

  return { provider, saveProvider, testProvider, companies, entitlement, saveEntitlement, usage, budget, saveBudget, pricing, savePricing, topup, rotateSecrets, rotateMessages, uncertainRequests, reconcileRequest };
}

module.exports = { createAiAdminService, AiError, MODELS, PROVIDER_AAD, validId };

'use strict';

const { randomUUID } = require('node:crypto');
const { withTransaction } = require('../prices/transaction');
const { validId, MODELS } = require('./ai-admin.service');
const { AiError } = require('./errors');
const { costMicros } = require('./money');

const GLOBAL_SCOPE = '00000000-0000-0000-0000-000000000000';
const validScope = (companyId) => companyId === null || (validId(companyId) && companyId !== GLOBAL_SCOPE);
const rates = (row, prefix) => ({
  input: row[`${prefix}_input_micros`],
  cachedInput: row[`${prefix}_cached_input_micros`],
  output: row[`${prefix}_output_micros`],
});

function createAiQuotaService({ database }) {
  async function reserve({ requestId, companyId, userId, conversationId, idempotencyKey, requestHash, model,
    maxPromptTokens, maxCompletionTokens, correlationId, messageCiphertext }) {
    if (!validScope(companyId) || ![requestId, userId, conversationId].every(validId) || !MODELS.has(model) ||
      typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey) ||
      typeof requestHash !== 'string' || !/^[a-f0-9]{64}$/.test(requestHash) ||
      ![maxPromptTokens, maxCompletionTokens].every((n) => Number.isInteger(n) && n > 0 && n <= 1000000) ||
      typeof messageCiphertext !== 'string' || !messageCiphertext) throw new AiError(400, 'AI_INVALID_REQUEST');
    return withTransaction(database, async (client) => {
      const owner = await client.query(`SELECT id FROM ai_conversations
        WHERE id = $1::uuid AND company_id IS NOT DISTINCT FROM $2::uuid AND user_id = $3::uuid AND deleted_at IS NULL FOR UPDATE`,
      [conversationId, companyId, userId]);
      if (!owner.rowCount) throw new AiError(404, 'AI_CONVERSATION_NOT_FOUND');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`ai-request:${companyId ?? 'platform'}:${userId}:${idempotencyKey}`]);
      const previous = (await client.query(`SELECT id::text, conversation_id::text AS "conversationId", request_hash AS "requestHash", status
        FROM ai_requests WHERE company_id IS NOT DISTINCT FROM $1::uuid AND user_id = $2::uuid AND idempotency_key = $3`,
      [companyId, userId, idempotencyKey])).rows[0];
      if (previous) {
        if (previous.requestHash !== requestHash || previous.conversationId !== conversationId) throw new AiError(409, 'IDEMPOTENCY_CONFLICT');
        return { id: previous.id, status: previous.status, replayed: true };
      }
      const global = (await client.query(`SELECT enabled, monthly_limit_micros::text AS limit FROM ai_platform_entitlement
        WHERE id = TRUE FOR UPDATE`)).rows[0];
      if (!global?.enabled) throw new AiError(403, 'AI_GLOBAL_NOT_ENABLED');
      let company;
      if (companyId !== null) {
        company = (await client.query(`SELECT e.enabled, e.monthly_limit_micros::text AS limit, c.status
          FROM ai_company_entitlements e JOIN companies c ON c.id = e.company_id
          WHERE e.company_id = $1::uuid FOR UPDATE OF e`, [companyId])).rows[0];
        if (!company?.enabled || company.status !== 'active') throw new AiError(403, 'AI_NOT_ENABLED');
      }
      const price = (await client.query(`SELECT * FROM ai_model_prices WHERE model = $1 AND active = TRUE`, [model])).rows[0];
      if (!price) throw new AiError(503, 'AI_PRICING_NOT_CONFIGURED');
      const providerReserve = costMicros(maxPromptTokens, 0, maxCompletionTokens, rates(price, 'provider'));
      const commercialReserve = companyId === null ? 0n : costMicros(maxPromptTokens, 0, maxCompletionTokens, rates(price, 'commercial'));
      const periodStart = (await client.query("SELECT to_char(date_trunc('month', NOW() AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS period")).rows[0].period;
      await client.query(`INSERT INTO ai_budget_periods (company_id, period_start) VALUES (NULL,$1::date)
        ON CONFLICT (scope_id,period_start) DO NOTHING`, [periodStart]);
      if (companyId !== null) await client.query(`INSERT INTO ai_budget_periods (company_id, period_start) VALUES ($1::uuid,$2::date)
        ON CONFLICT (scope_id,period_start) DO NOTHING`, [companyId, periodStart]);
      const periods = (await client.query(`SELECT scope_id::text AS scope, spent_micros::text AS spent,
        reserved_micros::text AS reserved, topup_micros::text AS topup FROM ai_budget_periods
        WHERE period_start = $1::date AND scope_id = ANY($2::uuid[]) ORDER BY scope_id FOR UPDATE`,
      [periodStart, companyId === null ? [GLOBAL_SCOPE] : [GLOBAL_SCOPE, companyId]])).rows;
      const available = (scope, limit) => {
        const period = periods.find((row) => row.scope === scope);
        if (!period) throw new AiError(503, 'AI_BUDGET_UNAVAILABLE');
        return BigInt(limit) + BigInt(period.topup) - BigInt(period.spent) - BigInt(period.reserved);
      };
      if (available(GLOBAL_SCOPE, global.limit) < providerReserve) throw new AiError(429, 'AI_GLOBAL_QUOTA_EXCEEDED');
      if (company && available(companyId, company.limit) < commercialReserve) throw new AiError(429, 'AI_QUOTA_EXCEEDED');
      await client.query('UPDATE ai_budget_periods SET reserved_micros = reserved_micros + $3::bigint WHERE scope_id = $1::uuid AND period_start = $2::date',
        [GLOBAL_SCOPE, periodStart, providerReserve.toString()]);
      if (company) await client.query('UPDATE ai_budget_periods SET reserved_micros = reserved_micros + $3::bigint WHERE scope_id = $1::uuid AND period_start = $2::date',
        [companyId, periodStart, commercialReserve.toString()]);
      await client.query(`INSERT INTO ai_requests (id, company_id, user_id, conversation_id, idempotency_key, request_hash,
        status, period_start, reserved_provider_micros, reserved_commercial_micros, price_id, correlation_id)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,'reserved',$7::date,$8::bigint,$9::bigint,$10::uuid,$11)`,
      [requestId, companyId, userId, conversationId, idempotencyKey, requestHash, periodStart,
        providerReserve.toString(), commercialReserve.toString(), price.id, correlationId]);
      await client.query(`INSERT INTO ai_messages (id, company_id, user_id, conversation_id, request_id, role, content_ciphertext)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'user',$6)`,
      [randomUUID(), companyId, userId, conversationId, requestId, messageCiphertext]);
      await client.query(`INSERT INTO ai_usage_ledger (id, company_id, user_id, request_id, event_type, provider_micros, commercial_micros)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'reservation',$5::bigint,$6::bigint)`,
      [randomUUID(), companyId, userId, requestId, providerReserve.toString(), commercialReserve.toString()]);
      return { id: requestId, status: 'reserved', replayed: false, periodStart };
    });
  }

  async function finish({ requestId, companyId, outcome, promptTokens = 0, cachedPromptTokens = 0,
    completionTokens = 0, responseCiphertext, providerRequestId, code }) {
    if (!validId(requestId) || !validScope(companyId) || !['completed', 'failed'].includes(outcome)) throw new AiError(400, 'AI_INVALID_REQUEST');
    if (outcome === 'completed' && (typeof responseCiphertext !== 'string' || !responseCiphertext ||
      (providerRequestId != null && (typeof providerRequestId !== 'string' || providerRequestId.length > 255)))) throw new AiError(400, 'AI_INVALID_REQUEST');
    if (outcome === 'failed' && (typeof code !== 'string' || !/^AI_[A-Z_]{1,75}$/.test(code))) throw new AiError(400, 'AI_INVALID_REQUEST');
    return withTransaction(database, async (client) => {
      const request = (await client.query(`SELECT r.*, to_char(r.period_start,'YYYY-MM-DD') AS period,
        p.provider_input_micros, p.provider_cached_input_micros, p.provider_output_micros,
        p.commercial_input_micros, p.commercial_cached_input_micros, p.commercial_output_micros
        FROM ai_requests r JOIN ai_model_prices p ON p.id = r.price_id
        WHERE r.id = $1::uuid AND r.company_id IS NOT DISTINCT FROM $2::uuid FOR UPDATE OF r`, [requestId, companyId])).rows[0];
      if (!request) throw new AiError(404, 'AI_REQUEST_NOT_FOUND');
      if (request.status === outcome) return { status: outcome, replayed: true };
      if (request.status !== 'reserved') throw new AiError(409, 'AI_REQUEST_NOT_SETTLEABLE');
      const providerCost = outcome === 'completed' ? costMicros(promptTokens, cachedPromptTokens, completionTokens, rates(request, 'provider')) : 0n;
      const commercialCost = outcome === 'completed' && companyId !== null ? costMicros(promptTokens, cachedPromptTokens, completionTokens, rates(request, 'commercial')) : 0n;
      await client.query(`SELECT scope_id FROM ai_budget_periods WHERE period_start = $1::date AND scope_id = ANY($2::uuid[])
        ORDER BY scope_id FOR UPDATE`, [request.period, companyId === null ? [GLOBAL_SCOPE] : [GLOBAL_SCOPE, companyId]]);
      await client.query(`UPDATE ai_budget_periods SET reserved_micros = reserved_micros - $3::bigint,
        spent_micros = spent_micros + $4::bigint WHERE scope_id = $1::uuid AND period_start = $2::date`,
      [GLOBAL_SCOPE, request.period, request.reserved_provider_micros, providerCost.toString()]);
      if (companyId !== null) await client.query(`UPDATE ai_budget_periods SET reserved_micros = reserved_micros - $3::bigint,
        spent_micros = spent_micros + $4::bigint WHERE scope_id = $1::uuid AND period_start = $2::date`,
      [companyId, request.period, request.reserved_commercial_micros, commercialCost.toString()]);
      await client.query(`UPDATE ai_requests SET status = $2, prompt_tokens = $3, cached_prompt_tokens = $4, completion_tokens = $5,
        provider_request_id = $6, error_code = $7, updated_at = NOW() WHERE id = $1::uuid`,
      [requestId, outcome, outcome === 'completed' ? promptTokens : null, outcome === 'completed' ? cachedPromptTokens : null,
        outcome === 'completed' ? completionTokens : null, providerRequestId ?? null, code ?? null]);
      if (outcome === 'completed') {
        await client.query(`INSERT INTO ai_messages (id, company_id, user_id, conversation_id, request_id, role, content_ciphertext)
          VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'assistant',$6)`,
        [randomUUID(), companyId, request.user_id, request.conversation_id, requestId, responseCiphertext]);
        await client.query('UPDATE ai_conversations SET updated_at = NOW() WHERE id = $1::uuid', [request.conversation_id]);
      }
      const exceeded = providerCost > BigInt(request.reserved_provider_micros) || commercialCost > BigInt(request.reserved_commercial_micros);
      await client.query(`INSERT INTO ai_usage_ledger (id, company_id, user_id, request_id, event_type, provider_micros, commercial_micros, details)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6::bigint,$7::bigint,$8::jsonb)`,
      [randomUUID(), companyId, request.user_id, requestId, outcome === 'completed' ? 'settlement' : 'release',
        providerCost.toString(), commercialCost.toString(), JSON.stringify({ exceededReservation: exceeded, code: code ?? null })]);
      return { status: outcome, providerMicros: providerCost.toString(), commercialMicros: commercialCost.toString(), exceededReservation: exceeded, replayed: false };
    });
  }

  async function markUnknown({ requestId, companyId, code }) {
    if (!validId(requestId) || !validScope(companyId) || typeof code !== 'string' || !/^AI_[A-Z_]{1,75}$/.test(code)) throw new AiError(400, 'AI_INVALID_REQUEST');
    const result = await database.query(`UPDATE ai_requests SET status = 'unknown', error_code = $3, updated_at = NOW()
      WHERE id = $1::uuid AND company_id IS NOT DISTINCT FROM $2::uuid AND status = 'reserved' RETURNING id::text`, [requestId, companyId, code]);
    if (!result.rowCount) throw new AiError(409, 'AI_REQUEST_NOT_PENDING');
    return { status: 'unknown' };
  }

  async function recoverReserved({ requestId, actorId, reason, correlationId, quiescentConfirmed }) {
    if (!validId(requestId) || !validId(actorId) || quiescentConfirmed !== true ||
      typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 500 ||
      typeof correlationId !== 'string' || !correlationId || correlationId.length > 120) {
      throw new AiError(400, 'AI_INVALID_REQUEST');
    }
    return withTransaction(database, async (client) => {
      const sessions = await client.query(`SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()
          AND (application_name = 'fast-price-v2' OR application_name IS NULL) LIMIT 1`);
      if (sessions.rowCount) throw new AiError(409, 'AI_RECOVERY_ACTIVE_SESSIONS');
      const actor = await client.query(`SELECT 1 FROM app_users WHERE id = $1::uuid
        AND role = 'platform_admin' AND active = TRUE AND valid_from <= NOW()
        AND (valid_until IS NULL OR valid_until > NOW())`, [actorId]);
      if (!actor.rowCount) throw new AiError(403, 'AI_FORBIDDEN');
      const request = (await client.query(`SELECT company_id::text AS "companyId", status
        FROM ai_requests WHERE id = $1::uuid FOR UPDATE`, [requestId])).rows[0];
      if (!request) throw new AiError(404, 'AI_REQUEST_NOT_FOUND');
      if (request.status !== 'reserved') throw new AiError(409, 'AI_REQUEST_NOT_PENDING');
      await client.query(`UPDATE ai_requests SET status = 'unknown', error_code = 'AI_RECOVERY_REQUIRED',
        updated_at = NOW() WHERE id = $1::uuid`, [requestId]);
      await client.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,company_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'reserved_request_recovered',$4::jsonb,$5)`,
      [randomUUID(), actorId, request.companyId, JSON.stringify({ requestId, reason: reason.trim() }), correlationId]);
      return { status: 'unknown', requestId };
    });
  }

  async function reconcile({ requestId, actorId, input, correlationId }) {
    const fields = ['promptTokens', 'cachedPromptTokens', 'completionTokens', 'reason'];
    if (!validId(requestId) || !validId(actorId) || !input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !fields.includes(key)) ||
      ![input.promptTokens, input.cachedPromptTokens, input.completionTokens].every((value) => Number.isInteger(value) && value >= 0 && value <= 2147483647) ||
      input.cachedPromptTokens > input.promptTokens || typeof input.reason !== 'string' || input.reason.trim().length < 10 || input.reason.length > 500 ||
      typeof correlationId !== 'string' || !correlationId || correlationId.length > 120) throw new AiError(400, 'AI_INVALID_REQUEST');
    const details = { promptTokens: input.promptTokens, cachedPromptTokens: input.cachedPromptTokens,
      completionTokens: input.completionTokens, reason: input.reason.trim() };
    return withTransaction(database, async (client) => {
      const request = (await client.query(`SELECT r.*, to_char(r.period_start,'YYYY-MM-DD') AS period,
        p.provider_input_micros, p.provider_cached_input_micros, p.provider_output_micros,
        p.commercial_input_micros, p.commercial_cached_input_micros, p.commercial_output_micros
        FROM ai_requests r JOIN ai_model_prices p ON p.id = r.price_id
        WHERE r.id = $1::uuid FOR UPDATE OF r`, [requestId])).rows[0];
      if (!request) throw new AiError(404, 'AI_REQUEST_NOT_FOUND');
      if (request.status !== 'unknown') throw new AiError(409, 'AI_REQUEST_NOT_RECONCILABLE');
      const providerCost = costMicros(details.promptTokens, details.cachedPromptTokens, details.completionTokens, rates(request, 'provider'));
      const commercialCost = request.company_id === null ? 0n :
        costMicros(details.promptTokens, details.cachedPromptTokens, details.completionTokens, rates(request, 'commercial'));
      const scopes = request.company_id === null ? [GLOBAL_SCOPE] : [GLOBAL_SCOPE, request.company_id];
      const locked = await client.query(`SELECT scope_id FROM ai_budget_periods
        WHERE period_start = $1::date AND scope_id = ANY($2::uuid[]) ORDER BY scope_id FOR UPDATE`, [request.period, scopes]);
      if (locked.rowCount !== scopes.length) throw new AiError(503, 'AI_BUDGET_UNAVAILABLE');
      await client.query(`UPDATE ai_budget_periods SET reserved_micros = reserved_micros - $3::bigint,
        spent_micros = spent_micros + $4::bigint WHERE scope_id = $1::uuid AND period_start = $2::date`,
      [GLOBAL_SCOPE, request.period, request.reserved_provider_micros, providerCost.toString()]);
      if (request.company_id !== null) await client.query(`UPDATE ai_budget_periods SET reserved_micros = reserved_micros - $3::bigint,
        spent_micros = spent_micros + $4::bigint WHERE scope_id = $1::uuid AND period_start = $2::date`,
      [request.company_id, request.period, request.reserved_commercial_micros, commercialCost.toString()]);
      await client.query(`UPDATE ai_requests SET status = 'failed', error_code = 'AI_RECONCILED',
        prompt_tokens = $2, cached_prompt_tokens = $3, completion_tokens = $4, updated_at = NOW() WHERE id = $1::uuid`,
      [requestId, details.promptTokens, details.cachedPromptTokens, details.completionTokens]);
      await client.query(`INSERT INTO ai_usage_ledger (id,company_id,user_id,request_id,event_type,provider_micros,commercial_micros,details)
        VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'reconciliation',$5::bigint,$6::bigint,$7::jsonb)`,
      [randomUUID(), request.company_id, request.user_id, requestId, providerCost.toString(), commercialCost.toString(), JSON.stringify(details)]);
      await client.query(`INSERT INTO ai_admin_audit_log (id,actor_user_id,company_id,event_type,details,correlation_id)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'request_reconciled',$4::jsonb,$5)`,
      [randomUUID(), actorId, request.company_id, JSON.stringify({ requestId, ...details, providerMicros: providerCost.toString(), commercialMicros: commercialCost.toString() }), correlationId]);
      return { status: 'failed', providerMicros: providerCost.toString(), commercialMicros: commercialCost.toString() };
    });
  }

  return { reserve, finish, markUnknown, recoverReserved, reconcile };
}

module.exports = { createAiQuotaService, GLOBAL_SCOPE };

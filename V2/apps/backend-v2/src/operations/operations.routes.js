'use strict';

const { Router } = require('express');
const { createProblemDetails } = require('@esl-v2/shared-contracts');

const OPERATION_LIMIT = 50;
const MAX_LIMIT = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SORT_COLUMNS = Object.freeze({
  startedAt: 'operation.started_at',
  company: 'company.name',
  provider: 'provider.display_name',
  operation: 'operation.operation_type',
  status: 'operation.status',
});

function sendProblem(request, response, status, code, title) {
  const problem = createProblemDetails({
    status, code, title, instance: request.originalUrl, correlationId: request.correlationId,
  });
  response.status(status).type('application/problem+json').json(problem);
}

function parseDate(value, upperBound = false) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return null;
  const day = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  const date = new Date(upperBound && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59.999Z` : value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function createOperationsRouter({ database, authenticate, authorizeAdmin, reconciliation, queue, queueHealth }) {
  const router = Router();
  router.use(authenticate, authorizeAdmin);

  router.get('/filters', async (request, response, next) => {
    try {
      const [companies, providers] = await Promise.all([
        database.query("SELECT id::text AS id, name FROM companies WHERE status = 'active' ORDER BY name LIMIT 1000"),
        database.query(`
          SELECT DISTINCT provider.code, provider.display_name AS "displayName"
          FROM esl_operation_logs AS operation
          JOIN esl_connections AS connection ON connection.id = operation.connection_id AND connection.company_id = operation.company_id
          JOIN esl_providers AS provider ON provider.id = connection.provider_id
          ORDER BY provider.display_name
          LIMIT 200
        `),
      ]);
      response.json({ companies: companies.rows, providers: providers.rows });
    } catch (error) {
      next(error);
    }
  });

  router.get('/queue-health', async (request, response, next) => {
    try {
      if (!queue) return response.json({
        enabled: false, workerRunning: false, reconciliationEnabled: Boolean(reconciliation), counts: {},
        intervalMs: null, lastRunAt: null, lastSuccessAt: null, lastErrorCode: null, checkedAt: new Date().toISOString(),
      });
      response.json({
        enabled: true,
        workerRunning: queueHealth?.workerRunning ?? false,
        reconciliationEnabled: Boolean(reconciliation),
        counts: await queue.stats(),
        intervalMs: queueHealth?.intervalMs ?? null,
        lastRunAt: queueHealth?.lastRunAt ?? null,
        lastSuccessAt: queueHealth?.lastSuccessAt ?? null,
        lastErrorCode: queueHealth?.lastErrorCode ?? null,
        checkedAt: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/', async (request, response, next) => {
    try {
      const { status, companyId, providerCode, from, to, q } = request.query;
      const limit = request.query.limit === undefined ? OPERATION_LIMIT : Number(request.query.limit);
      let offset = request.query.offset === undefined ? 0 : Number(request.query.offset);
      const sort = request.query.sort === undefined ? 'startedAt' : request.query.sort;
      const direction = request.query.direction === undefined ? 'desc' : request.query.direction;
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT ||
          !Number.isInteger(offset) || offset < 0 || offset > 1_000_000 ||
          !Object.hasOwn(SORT_COLUMNS, sort) || !['asc', 'desc'].includes(direction) ||
          (status !== undefined && !['pending', 'succeeded', 'failed'].includes(status)) ||
          (companyId !== undefined && !UUID.test(companyId)) ||
          (providerCode !== undefined && (typeof providerCode !== 'string' || providerCode.length > 60)) ||
          (q !== undefined && (typeof q !== 'string' || q.trim().length > 120)) ||
          (from !== undefined && !parseDate(from)) || (to !== undefined && !parseDate(to)) ||
          (from !== undefined && to !== undefined && parseDate(from) > parseDate(to, true))) {
        return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid operation query');
      }

      const filters = [];
      const parameters = [];
      const addFilter = (sql, value) => {
        parameters.push(value);
        filters.push(sql.replace('?', `$${parameters.length}`));
      };
      if (status) addFilter('operation.status = ?', status);
      if (companyId) addFilter('operation.company_id = ?::uuid', companyId);
      if (providerCode) addFilter('provider.code = ?', providerCode);
      if (from) addFilter('operation.started_at >= ?::timestamptz', parseDate(from));
      if (to) addFilter('operation.started_at <= ?::timestamptz', parseDate(to, true));
      if (q?.trim()) {
        parameters.push(`%${q.trim()}%`);
        const parameter = `$${parameters.length}`;
        filters.push(`(
          company.name ILIKE ${parameter} OR provider.display_name ILIKE ${parameter}
          OR connection.name ILIKE ${parameter} OR operation.operation_type ILIKE ${parameter}
          OR operation.resource_type ILIKE ${parameter} OR operation.normalized_code ILIKE ${parameter}
          OR operation.provider_code ILIKE ${parameter} OR operation.correlation_id ILIKE ${parameter}
          OR operation.id::text ILIKE ${parameter}
        )`);
      }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const joins = `
        FROM esl_operation_logs AS operation
        JOIN companies AS company ON company.id = operation.company_id
        JOIN esl_connections AS connection
          ON connection.id = operation.connection_id AND connection.company_id = operation.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
      `;
      const count = await database.query(`SELECT COUNT(*)::int AS total ${joins} ${where}`, parameters);
      const total = count.rows[0].total;
      offset = total === 0 ? 0 : Math.min(offset, Math.floor((total - 1) / limit) * limit);
      const listParameters = [...parameters, limit, offset];
      const result = await database.query(`
        SELECT operation.id::text AS id,
               company.name AS "companyName",
               provider.display_name AS "providerName",
               connection.name AS "connectionName",
               operation.operation_type AS "operationType",
               operation.resource_type AS "resourceType",
               operation.status,
               operation.attempt,
               operation.duration_ms AS "durationMs",
               operation.correlation_id AS "correlationId",
               operation.provider_code AS "providerCode",
               operation.normalized_code AS "normalizedCode",
               operation.started_at AS "startedAt",
               operation.completed_at AS "completedAt",
               operation.next_retry_at AS "nextRetryAt"
        ${joins} ${where}
        ORDER BY ${SORT_COLUMNS[sort]} ${direction.toUpperCase()}, operation.id ${direction.toUpperCase()}
        LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}
      `, listParameters);

      response.json({ operations: result.rows, total, limit, offset, sort, direction });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:operationId', async (request, response, next) => {
    try {
      if (!UUID.test(request.params.operationId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid operation ID');
      const result = await database.query(`
        SELECT operation.id::text AS id,
               company.name AS "companyName",
               provider.display_name AS "providerName",
               connection.name AS "connectionName",
               operation.operation_type AS "operationType",
               operation.resource_type AS "resourceType",
               operation.status,
               operation.attempt,
               operation.duration_ms AS "durationMs",
               operation.correlation_id AS "correlationId",
               operation.provider_code AS "providerCode",
               operation.normalized_code AS "normalizedCode",
               operation.started_at AS "startedAt",
               operation.completed_at AS "completedAt",
               operation.next_retry_at AS "nextRetryAt"
        FROM esl_operation_logs AS operation
        JOIN companies AS company ON company.id = operation.company_id
        JOIN esl_connections AS connection
          ON connection.id = operation.connection_id AND connection.company_id = operation.company_id
        JOIN esl_providers AS provider ON provider.id = connection.provider_id
        WHERE operation.id = $1::uuid
      `, [request.params.operationId]);
      if (!result.rows[0]) return sendProblem(request, response, 404, 'OPERATION_NOT_FOUND', 'Operation not found');
      response.json({ operation: result.rows[0] });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:operationId/reconcile', async (request, response, next) => {
    try {
      if (!UUID.test(request.params.operationId)) return sendProblem(request, response, 400, 'INVALID_REQUEST', 'Invalid operation ID');
      if (!reconciliation) return sendProblem(request, response, 501, 'NOT_IMPLEMENTED', 'Reconciliation is not configured');
      const operation = await database.query(`
        SELECT company_id::text AS "companyId"
        FROM esl_operation_logs
        WHERE id = $1::uuid AND status = 'pending' AND (normalized_code = 'OPERATION_OUTCOME_UNKNOWN' OR normalized_code IS NULL)
          AND operation_type IN ('bind', 'unbind')
      `, [request.params.operationId]);
      if (!operation.rows[0]) return sendProblem(request, response, 409, 'OPERATION_NOT_RECONCILABLE', 'Operation is not eligible for reconciliation');
      const result = await reconciliation.reconcile({
        companyId: operation.rows[0].companyId,
        operationId: request.params.operationId,
      });
      if (!result.checked) return sendProblem(request, response, 409, 'RECONCILIATION_NOT_READY', 'Operation is not ready to reconcile');
      response.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createOperationsRouter, OPERATION_LIMIT, MAX_LIMIT };

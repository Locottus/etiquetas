'use strict';

const { transaction } = require('../demo/simulator-bindings');

class LifecycleError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const statusOf = (active) => (active ? 'active' : 'inactive');

function createLifecycleService({ database, notifications = null, logger = console }) {
  async function audit(client, { entityType, entityId, companyId = null, active, reason, before, after, actor, context }) {
    await client.query(`INSERT INTO admin_entity_audit_logs
      (entity_type, entity_id, company_id, event_type, reason, actor_user_id, actor_role, before_snapshot, after_snapshot, ip_address, user_agent, correlation_id)
      VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6::uuid, $7, $8::jsonb, $9::jsonb, $10, $11, $12)`, [
      entityType, entityId, companyId, `${entityType}_${active ? 'reactivated' : 'deactivated'}`, reason, actor.id, actor.role,
      JSON.stringify(before), JSON.stringify(after), context.ip?.slice(0, 80) ?? null, context.userAgent?.slice(0, 300) ?? null,
      context.correlationId ?? 'lifecycle',
    ]);
  }

  // In-flight work would be orphaned (queued binds become unknown, imports fail mid-way), so it blocks deactivation.
  async function assertNoWorkInFlight(client, { companyId, storeId = null, productId = null }) {
    const work = (await client.query(`SELECT
      (SELECT COUNT(*)::int FROM esl_import_jobs WHERE company_id = $1::uuid AND ($2::uuid IS NULL OR store_id = $2::uuid)
        AND status IN ('queued','running')) AS imports,
      (SELECT COUNT(*)::int FROM product_label_bindings AS binding JOIN labels AS label ON label.id = binding.label_id
        WHERE binding.company_id = $1::uuid AND ($2::uuid IS NULL OR label.store_id = $2::uuid)
          AND ($3::uuid IS NULL OR binding.product_id = $3::uuid)
          AND (binding.status = 'pending' OR COALESCE(binding.metadata ? 'pendingUnbindId', FALSE))) AS "pendingBindings",
      (SELECT COUNT(*)::int FROM product_label_bindings
        WHERE company_id = $1::uuid AND $3::uuid IS NOT NULL AND product_id = $3::uuid AND status = 'active') AS "activeBindings"`,
    [companyId, storeId, productId])).rows[0];
    if (work.imports || work.pendingBindings || work.activeBindings) {
      throw new LifecycleError(409, 'ENTITY_HAS_ACTIVE_WORK', 'Finish or cancel in-flight work before deactivating', work);
    }
  }

  async function setCompanyStatus({ companyId, active, reason, actor, context }) {
    return transaction(database, async (client) => {
      const company = (await client.query('SELECT id::text, code, name, status FROM companies WHERE id = $1::uuid FOR UPDATE', [companyId])).rows[0];
      if (!company) throw new LifecycleError(404, 'COMPANY_NOT_FOUND', 'Company not found');
      if (company.status === statusOf(active)) return { ...company, changed: false };
      if (!active) await assertNoWorkInFlight(client, { companyId });
      const after = (await client.query(`UPDATE companies SET status = $2, updated_at = NOW() WHERE id = $1::uuid
        RETURNING id::text, code, name, status`, [companyId, statusOf(active)])).rows[0];
      await audit(client, { entityType: 'company', entityId: companyId, companyId, active, reason, before: { status: company.status }, after: { status: after.status }, actor, context });
      return { ...after, changed: true };
    });
  }

  async function setStoreStatus({ companyId, storeId, active, reason, actor, context }) {
    return transaction(database, async (client) => {
      const store = (await client.query(`SELECT store.id::text, store.code, store.name, store.status, company.status AS "companyStatus"
        FROM stores AS store JOIN companies AS company ON company.id = store.company_id
        WHERE store.id = $1::uuid AND store.company_id = $2::uuid FOR UPDATE OF store`, [storeId, companyId])).rows[0];
      if (!store) throw new LifecycleError(404, 'STORE_NOT_FOUND', 'Store not found');
      const { companyStatus, ...current } = store;
      if (current.status === statusOf(active)) return { ...current, changed: false };
      if (active && companyStatus !== 'active') throw new LifecycleError(409, 'COMPANY_INACTIVE', 'Reactivate the company first');
      if (!active) await assertNoWorkInFlight(client, { companyId, storeId });
      const after = (await client.query(`UPDATE stores SET status = $3, updated_at = NOW() WHERE id = $1::uuid AND company_id = $2::uuid
        RETURNING id::text, code, name, status`, [storeId, companyId, statusOf(active)])).rows[0];
      await audit(client, { entityType: 'store', entityId: storeId, companyId, active, reason, before: { status: current.status }, after: { status: after.status }, actor, context });
      return { ...after, changed: true };
    });
  }

  async function setProductStatus({ companyId, productId, active, reason, actor, context }) {
    return transaction(database, async (client) => {
      const product = (await client.query(`SELECT product.id::text, product.sku, product.gtin, product.title, product.status,
          company.status AS "companyStatus", store.status AS "storeStatus"
        FROM products AS product JOIN companies AS company ON company.id = product.company_id
        LEFT JOIN stores AS store ON store.id = product.store_id
        WHERE product.id = $1::uuid AND product.company_id = $2::uuid FOR UPDATE OF product`, [productId, companyId])).rows[0];
      if (!product) throw new LifecycleError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      const { companyStatus, storeStatus, ...current } = product;
      if (current.status === statusOf(active)) return { ...current, changed: false };
      if (active && (companyStatus !== 'active' || (storeStatus && storeStatus !== 'active'))) {
        throw new LifecycleError(409, 'PARENT_INACTIVE', 'Reactivate the company and store first');
      }
      if (!active) await assertNoWorkInFlight(client, { companyId, productId });
      const after = (await client.query(`UPDATE products SET status = $3, updated_at = NOW() WHERE id = $1::uuid AND company_id = $2::uuid
        RETURNING id::text, sku, gtin, title, status`, [productId, companyId, statusOf(active)])).rows[0];
      await audit(client, { entityType: 'product', entityId: productId, companyId, active, reason, before: { status: current.status }, after: { status: after.status }, actor, context });
      return { ...after, changed: true };
    });
  }

  async function setUserStatus({ userId, active, reason, actor, context }) {
    if (userId === actor.id) throw new LifecycleError(409, 'SELF_STATUS_CHANGE_FORBIDDEN', 'You cannot change the status of your own account');
    const result = await transaction(database, async (client) => {
      // Serializes concurrent admin deactivations so the last-admin guard cannot be raced.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended(current_schema() || ':admin-user-status', 0))");
      const user = (await client.query(`SELECT user_account.id::text, user_account.email, user_account.role, user_account.active,
          user_account.company_id::text AS "companyId", company.status AS "companyStatus"
        FROM app_users AS user_account LEFT JOIN companies AS company ON company.id = user_account.company_id
        WHERE user_account.id = $1::uuid FOR UPDATE OF user_account`, [userId])).rows[0];
      if (!user) throw new LifecycleError(404, 'USER_NOT_FOUND', 'User not found');
      const { companyStatus, ...current } = user;
      if (current.active === active) return { ...current, changed: false };
      if (active && current.role === 'customer' && companyStatus !== 'active') throw new LifecycleError(409, 'COMPANY_INACTIVE', 'Reactivate the company first');
      if (!active && current.role === 'platform_admin') {
        const admins = (await client.query("SELECT COUNT(*)::int AS count FROM app_users WHERE role = 'platform_admin' AND active = TRUE")).rows[0].count;
        if (admins <= 1) throw new LifecycleError(409, 'LAST_PLATFORM_ADMIN', 'At least one active platform administrator is required');
      }
      // Deactivation also bumps token_version so tokens issued before it never work again after reactivation.
      const after = (await client.query(`UPDATE app_users SET active = $2, token_version = token_version + CASE WHEN $2 THEN 0 ELSE 1 END, updated_at = NOW()
        WHERE id = $1::uuid RETURNING id::text, email, role, active, company_id::text AS "companyId"`, [userId, active])).rows[0];
      await audit(client, { entityType: 'user', entityId: userId, companyId: current.companyId, active, reason, before: { active: current.active }, after: { active }, actor, context });
      return { ...after, changed: true };
    });
    if (result.changed && notifications) {
      try {
        await notifications.notify({
          type: result.active ? 'account.activated' : 'user.disabled',
          companyId: result.companyId,
          recipientUserId: result.id,
          requestedBy: actor.id,
          eventId: context.correlationId,
          correlationId: context.correlationId,
        });
      } catch (error) {
        logger.error('Account lifecycle notification could not be queued', { userId, code: error.code ?? error.name });
      }
    }
    return result;
  }

  async function listProducts({ companyId, search = '', status = 'all', storeId = null, offset = 0, pageSize = 50 }) {
    const rows = (await database.query(`SELECT product.id::text, product.store_id::text AS "storeId", store.name AS "storeName",
        product.sku, product.gtin, product.title, product.price::float8 AS price, product.currency, product.status,
        EXISTS (SELECT 1 FROM product_label_bindings AS binding WHERE binding.product_id = product.id AND binding.status IN ('pending','active')) AS bound
      FROM products AS product LEFT JOIN stores AS store ON store.id = product.store_id
      WHERE product.company_id = $1::uuid AND ($2 = 'all' OR product.status = $2)
        AND ($3::uuid IS NULL OR product.store_id = $3::uuid)
        AND ($4 = '' OR product.title ILIKE $5 OR product.sku ILIKE $5 OR product.gtin ILIKE $5)
      ORDER BY product.title, product.id LIMIT $6 OFFSET $7`,
    [companyId, status, storeId, search, `%${search.replace(/[\\%_]/g, '\\$&')}%`, pageSize + 1, offset])).rows;
    return { products: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
  }

  async function history({ entityType, entityId }) {
    return (await database.query(`SELECT log.event_type AS "eventType", log.reason, log.created_at AS "createdAt",
        log.actor_user_id::text AS "actorId", actor.email AS "actorEmail"
      FROM admin_entity_audit_logs AS log LEFT JOIN app_users AS actor ON actor.id = log.actor_user_id
      WHERE log.entity_type = $1 AND log.entity_id = $2::uuid ORDER BY log.created_at DESC LIMIT 20`, [entityType, entityId])).rows;
  }

  return { setCompanyStatus, setStoreStatus, setProductStatus, setUserStatus, listProducts, history };
}

module.exports = { createLifecycleService, LifecycleError };

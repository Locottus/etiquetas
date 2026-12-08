'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { renderTemplate } = require('./templates');

const SECURITY_TYPES = new Set(['password.reset', 'password.changed', 'account.activated', 'user.disabled']);
const SNS_TYPES = new Set([
  'user.invited', 'account.activated', 'user.disabled', 'password.reset', 'password.changed',
  'provisioning.started', 'provisioning.completed', 'provisioning.failed',
  'auth.login_rate_limited', 'auth.recovery_rate_limited', 'email.delivery_failed', 'admin.alert',
]);

function createNotificationService({ database, emailService, snsPublisher, environment = process.env, logger = console }) {
  const enabled = environment.AWS_NOTIFICATION_ENABLED === 'true';
  const health = () => ({
    enabled,
    emailProvider: emailService.health().provider,
    sns: snsPublisher.health(),
  });

  async function publishOperational({ type, eventId = null, correlationId = null, data = {} }) {
    if (!SNS_TYPES.has(type)) {
      throw Object.assign(new Error('Unsupported operational notification type.'), { code: 'SNS_EVENT_TYPE_UNSUPPORTED' });
    }
    if (!enabled || !snsPublisher.health().enabled) return { published: false, reason: 'disabled' };
    const safeErrorCode = typeof data.errorCode === 'string' && /^[A-Z0-9_]{1,100}$/.test(data.errorCode)
      ? data.errorCode
      : null;
    try {
      return await snsPublisher.publish({
        eventId: eventId ?? correlationId ?? randomUUID(),
        type,
        occurredAt: new Date().toISOString(),
        operationId: data.operationId ?? null,
        operationStatus: data.operationStatus ?? null,
        successfulItems: data.successfulItems ?? null,
        failedItems: data.failedItems ?? null,
        errorCode: safeErrorCode,
      });
    } catch (error) {
      logger.error('SNS event publication failed', { type, code: error.code ?? error.name });
      return { published: false, errorCode: error.code ?? 'SNS_PUBLISH_FAILED' };
    }
  }

  async function notify({ type, companyId = null, recipientUserId = null, requestedBy = null, eventId = null, correlationId = null, data = {} }) {
    if (!enabled) return { queued: 0, disabled: true };
    const occurredAt = new Date().toISOString();
    const stableEventId = eventId ?? correlationId ?? randomUUID();
    const emailEnabled = emailService.health().enabled;
    const recipients = !emailEnabled ? [] : recipientUserId
      ? (await database.query(`SELECT id::text, email, display_name AS "displayName", company_id::text AS "companyId",
          NULL::text AS "companyName"
        FROM app_users WHERE id = $1::uuid AND company_id IS NOT DISTINCT FROM $2::uuid`, [recipientUserId, companyId])).rows
      : (await database.query(`SELECT user_account.id::text, user_account.email, user_account.display_name AS "displayName",
          user_account.company_id::text AS "companyId", company.name AS "companyName"
        FROM app_users AS user_account
        LEFT JOIN companies AS company ON company.id = user_account.company_id
        LEFT JOIN app_user_notification_preferences AS preference ON preference.user_id = user_account.id
        WHERE user_account.active AND user_account.valid_from <= NOW()
          AND (user_account.valid_until IS NULL OR user_account.valid_until >= NOW())
          AND (($1::uuid IS NOT NULL AND user_account.company_id = $1::uuid AND user_account.role = 'customer' AND company.status = 'active')
            OR ($1::uuid IS NULL AND user_account.role = 'platform_admin'))
          AND ($2::boolean OR COALESCE(preference.informational_enabled, TRUE))`, [companyId, SECURITY_TYPES.has(type)])).rows;

    const queued = [];
    let failed = 0;
    for (const recipient of recipients) {
      const templateData = {
        userName: recipient.displayName,
        companyName: recipient.companyName ?? data.companyName ?? 'Fast Price V2',
        eventDate: occurredAt,
        ...data,
      };
      const rendered = renderTemplate(type, templateData);
      const message = { to: recipient.email, ...rendered, companyId: recipient.companyId };
      const idempotencyKey = `notification-${createHash('sha256')
        .update(`${stableEventId}:${type}:${recipient.id}`).digest('hex')}`;
      try {
        queued.push(await emailService.enqueueNotification({
          input: message,
          notificationType: type,
          recipientUserId: recipient.id,
          notificationEventId: stableEventId,
          requestedBy: requestedBy ?? recipient.id,
          idempotencyKey,
          correlationId: correlationId ?? stableEventId,
        }));
      } catch (error) {
        failed++;
        logger.error('Notification email could not be queued', { eventId: stableEventId, type, recipientUserId: recipient.id, code: error.code ?? error.name });
      }
    }

    let sns = { published: false, reason: 'not-applicable' };
    if (SNS_TYPES.has(type)) {
      sns = await publishOperational({ type, eventId: stableEventId, correlationId, data });
    }
    if (failed && type !== 'email.delivery_failed') {
      await publishOperational({
        type: 'email.delivery_failed',
        data: { operationStatus: 'queue_failed', errorCode: 'NOTIFICATION_EMAIL_QUEUE_FAILED' },
      });
    }
    return { queued: queued.length, failed, sns };
  }

  async function getPreferences(userId) {
    const result = await database.query(`SELECT COALESCE(informational_enabled, TRUE) AS "informationalEnabled"
      FROM app_user_notification_preferences WHERE user_id = $1::uuid`, [userId]);
    return { informationalEnabled: result.rows[0]?.informationalEnabled ?? true };
  }

  async function setPreferences(userId, informationalEnabled) {
    await database.query(`INSERT INTO app_user_notification_preferences (user_id, informational_enabled)
      VALUES ($1::uuid, $2) ON CONFLICT (user_id) DO UPDATE SET informational_enabled = EXCLUDED.informational_enabled,
      updated_at = NOW()`, [userId, informationalEnabled]);
    return { informationalEnabled };
  }

  return Object.freeze({ health, notify, publishOperational, getPreferences, setPreferences });
}

module.exports = { createNotificationService, SECURITY_TYPES, SNS_TYPES };

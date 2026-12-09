'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createNotificationService } = require('../src/notifications/notification.service');
const { createSnsPublisher } = require('../src/notifications/sns-publisher');
const { createSesTransport } = require('../src/email/ses-transport');
const { renderTemplate } = require('../src/notifications/templates');

test('personal notifications require an exact user and company match', async () => {
  const companyId = '10000000-0000-4000-8000-000000000001';
  const userId = '11111111-1111-4111-8111-111111111111';
  let recipientQuery;
  const database = {
    async query(sql, values) {
      recipientQuery = { sql, values };
      return { rows: [{ id: userId, email: 'customer@example.com', displayName: 'Customer', companyId, companyName: 'Company' }] };
    },
  };
  const queued = [];
  const published = [];
  const service = createNotificationService({
    database,
    emailService: {
      health: () => ({ enabled: true, provider: 'ses' }),
      enqueueNotification: async (item) => { queued.push(item); return { id: 'queued' }; },
    },
    snsPublisher: {
      health: () => ({ enabled: true }),
      publish: async (event) => { published.push(event); return { published: true, messageId: 'message-id' }; },
    },
    environment: { AWS_NOTIFICATION_ENABLED: 'true' },
  });

  const result = await service.notify({
    type: 'password.changed',
    companyId,
    recipientUserId: userId,
  });

  assert.match(recipientQuery.sql, /company_id IS NOT DISTINCT FROM \$2::uuid/);
  assert.deepEqual(recipientQuery.values, [userId, companyId]);
  assert.equal(result.queued, 1);
  assert.equal(result.sns.published, true);
  assert.equal(published[0].type, 'password.changed');
  assert.equal(JSON.stringify(published[0]).includes('customer@example.com'), false);
  assert.equal(queued[0].input.to, 'customer@example.com');
  assert.equal(queued[0].input.companyId, companyId);
});

test('email queue failures publish sanitized SNS events without retrying the email alert', async () => {
  const published = [];
  const service = createNotificationService({
    database: {
      async query() {
        return { rows: [{ id: '11111111-1111-4111-8111-111111111111', email: 'customer@example.com', displayName: 'Customer', companyId: null }] };
      },
    },
    emailService: {
      health: () => ({ enabled: true, provider: 'ses' }),
      enqueueNotification: async () => { throw Object.assign(new Error('SES unavailable'), { code: 'EMAIL_NOT_CONFIGURED' }); },
    },
    snsPublisher: {
      health: () => ({ enabled: true }),
      publish: async (event) => { published.push(event); return { published: true, messageId: 'message-id' }; },
    },
    environment: { AWS_NOTIFICATION_ENABLED: 'true' },
    logger: { error() {} },
  });

  const result = await service.notify({ type: 'password.changed', recipientUserId: '11111111-1111-4111-8111-111111111111' });

  assert.equal(result.failed, 1);
  assert.deepEqual(published.map((event) => event.type), ['password.changed', 'email.delivery_failed']);
  assert.equal(published[1].errorCode, 'NOTIFICATION_EMAIL_QUEUE_FAILED');
  assert.equal(JSON.stringify(published).includes('customer@example.com'), false);
});

test('SNS security events still publish when personalized email is intentionally disabled', async () => {
  const published = [];
  const service = createNotificationService({
    database: { async query() { throw new Error('recipient lookup should be skipped'); } },
    emailService: {
      health: () => ({ enabled: false, provider: 'ses' }),
      enqueueNotification: async () => { throw new Error('email must remain disabled'); },
    },
    snsPublisher: {
      health: () => ({ enabled: true }),
      publish: async (event) => { published.push(event); return { published: true, messageId: 'message-id' }; },
    },
    environment: { AWS_NOTIFICATION_ENABLED: 'true' },
  });

  const result = await service.notify({
    type: 'password.changed',
    recipientUserId: '11111111-1111-4111-8111-111111111111',
    data: { password: 'must-not-be-published' },
  });

  assert.equal(result.queued, 0);
  assert.equal(result.failed, 0);
  assert.equal(published.length, 1);
  assert.equal(published[0].type, 'password.changed');
  assert.equal(JSON.stringify(published[0]).includes('must-not-be-published'), false);
});

test('SNS publishes only sanitized operational metadata and returns its MessageId', async () => {
  let command;
  const publisher = createSnsPublisher({
    environment: {
      AWS_NOTIFICATION_ENABLED: 'true',
      AWS_REGION: 'us-east-1',
      AWS_SNS_TOPIC_ARN: 'arn:aws:sns:us-east-1:123456789012:fast-price-v2-notifications',
    },
    client: { send: async (value) => { command = value; return { MessageId: 'message-id' }; } },
  });

  const receipt = await publisher.publish({
    eventId: 'event-id',
    type: 'provisioning.completed',
    occurredAt: '2026-12-01T00:00:00.000Z',
    operationId: 'operation-id',
    operationStatus: 'completed',
    successfulItems: 7,
    failedItems: 0,
    recipientEmail: 'not-included@example.com',
  });

  assert.equal(receipt.published, true);
  assert.equal(receipt.messageId, 'message-id');
  assert.equal(command.input.TopicArn, 'arn:aws:sns:us-east-1:123456789012:fast-price-v2-notifications');
  assert.equal(JSON.parse(command.input.Message).recipientEmail, undefined);
  await assert.rejects(publisher.publish({
    eventId: 'invalid-count',
    type: 'provisioning.completed',
    occurredAt: '2026-12-01T00:00:00.000Z',
    successfulItems: -1,
  }), { code: 'SNS_EVENT_INVALID' });
});

test('personalized email notifications can run with SNS explicitly disabled', async () => {
  const publisher = createSnsPublisher({
    environment: { AWS_NOTIFICATION_ENABLED: 'true', AWS_SNS_ENABLED: 'false' },
    client: { send: async () => { throw new Error('SNS must not be called'); } },
  });
  const queued = [];
  const service = createNotificationService({
    database: { async query() { return { rows: [{ id: 'user-id', email: 'customer@example.com', displayName: 'Customer', companyId: null }] }; } },
    emailService: {
      health: () => ({ enabled: true, provider: 'ses' }),
      enqueueNotification: async (item) => { queued.push(item); return { id: 'queued' }; },
    },
    snsPublisher: publisher,
    environment: { AWS_NOTIFICATION_ENABLED: 'true' },
  });

  const result = await service.notify({ type: 'password.changed', recipientUserId: 'user-id' });
  assert.equal(result.queued, 1);
  assert.equal(result.sns.reason, 'disabled');
  assert.equal(queued[0].input.to, 'customer@example.com');
});

test('SES transport submits personalized content and templates escape dynamic HTML', async () => {
  let command;
  const transport = createSesTransport({
    region: 'us-east-1',
    client: { send: async (value) => { command = value; return { MessageId: 'ses-message-id' }; } },
  });
  const receipt = await transport.send({
    from: 'verified@example.com',
    to: ['customer@example.com'],
    subject: 'Fast Price V2',
    text: 'Notification',
    html: '<p>Notification</p>',
  });
  assert.equal(receipt[0].headers['x-message-id'], 'ses-message-id');
  assert.deepEqual(command.input.Destination.ToAddresses, ['customer@example.com']);

  const rendered = renderTemplate('user.invited', { userName: '<img src=x>', companyName: 'Company' });
  assert.ok(rendered.html.includes('&lt;img src=x&gt;'));
});

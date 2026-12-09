'use strict';

const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

function createSnsPublisher({ environment = process.env, client = null } = {}) {
  const region = environment.AWS_REGION ?? 'us-east-1';
  const topicArn = environment.AWS_SNS_TOPIC_ARN ?? '';
  const sns = client ?? new SNSClient({ region });

  function health() {
    return {
      enabled: (environment.AWS_SNS_ENABLED || environment.AWS_NOTIFICATION_ENABLED) === 'true',
      configured: Boolean(topicArn && /^arn:aws:sns:us-east-1:\d{12}:[A-Za-z0-9_-]{1,256}$/.test(topicArn)),
      region,
    };
  }

  async function publish({
    eventId, type, occurredAt, operationId = null, operationStatus = null,
    successfulItems = null, failedItems = null, errorCode = null,
  }) {
    const state = health();
    if (!state.enabled) return { published: false, reason: 'disabled' };
    if (!state.configured) throw Object.assign(new Error('SNS topic is not configured in us-east-1.'), { code: 'SNS_NOT_CONFIGURED' });
    if (typeof eventId !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(eventId)
      || typeof type !== 'string' || !/^[a-z][a-z0-9.]{1,79}$/.test(type)
      || typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) {
      throw Object.assign(new Error('SNS event metadata is invalid.'), { code: 'SNS_EVENT_INVALID' });
    }
    if (operationId !== null && (typeof operationId !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(operationId))) {
      throw Object.assign(new Error('SNS operation ID is invalid.'), { code: 'SNS_EVENT_INVALID' });
    }
    if (operationStatus !== null && (typeof operationStatus !== 'string' || !/^[a-z][a-z0-9_]{1,49}$/.test(operationStatus))) {
      throw Object.assign(new Error('SNS operation status is invalid.'), { code: 'SNS_EVENT_INVALID' });
    }
    if (errorCode !== null && (typeof errorCode !== 'string' || !/^[A-Z0-9_]{1,100}$/.test(errorCode))) {
      throw Object.assign(new Error('SNS error code is invalid.'), { code: 'SNS_EVENT_INVALID' });
    }
    for (const count of [successfulItems, failedItems]) {
      if (count !== null && (!Number.isInteger(count) || count < 0)) {
        throw Object.assign(new Error('SNS operation count is invalid.'), { code: 'SNS_EVENT_INVALID' });
      }
    }
    const message = {
      source: 'fast-price-v2',
      eventId,
      type,
      occurredAt,
      ...(operationId ? { operationId } : {}),
      ...(operationStatus ? { operationStatus } : {}),
      ...(Number.isInteger(successfulItems) ? { successfulItems } : {}),
      ...(Number.isInteger(failedItems) ? { failedItems } : {}),
      ...(errorCode ? { errorCode } : {}),
    };
    const result = await sns.send(new PublishCommand({
      TopicArn: topicArn,
      Subject: `Fast Price V2: ${type}`,
      Message: JSON.stringify(message),
    }));
    if (!result.MessageId) throw Object.assign(new Error('SNS did not return a message ID.'), { code: 'SNS_NO_MESSAGE_ID' });
    return { published: true, messageId: result.MessageId };
  }

  return Object.freeze({ health, publish });
}

module.exports = { createSnsPublisher };

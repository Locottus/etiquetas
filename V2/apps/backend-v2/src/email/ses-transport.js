'use strict';

const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');

function createSesTransport({ region = process.env.AWS_REGION ?? 'us-east-1', client = null } = {}) {
  const ses = client ?? new SESv2Client({ region });
  return Object.freeze({
    async send(message) {
      const body = {};
      if (message.text) body.Text = { Data: message.text, Charset: 'UTF-8' };
      if (message.html) body.Html = { Data: message.html, Charset: 'UTF-8' };
      const content = {
        Simple: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: body,
          ...(message.attachments?.length ? {
            Attachments: message.attachments.map((file) => ({
              FileName: file.filename,
              ContentType: file.type,
              ContentDisposition: 'ATTACHMENT',
              RawContent: Buffer.from(file.content, 'base64'),
            })),
          } : {}),
        },
      };
      const result = await ses.send(new SendEmailCommand({
        FromEmailAddress: message.from,
        Destination: {
          ToAddresses: message.to,
          ...(message.cc ? { CcAddresses: message.cc } : {}),
          ...(message.bcc ? { BccAddresses: message.bcc } : {}),
        },
        Content: content,
        ...(message.replyTo ? { ReplyToAddresses: [message.replyTo] } : {}),
      }));
      if (!result.MessageId) throw Object.assign(new Error('SES did not return a message ID'), { code: 'SES_NO_MESSAGE_ID' });
      return [{ statusCode: 202, headers: { 'x-message-id': result.MessageId } }];
    },
  });
}

module.exports = { createSesTransport };

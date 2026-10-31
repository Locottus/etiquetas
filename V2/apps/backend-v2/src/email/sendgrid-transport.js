'use strict';

function createSendgridTransport({ apiKey, fetcher = fetch }) {
  return Object.freeze({
    async send(message) {
      const addresses = (values) => values?.map((email) => ({ email }));
      const content = [];
      if (message.text) content.push({ type: 'text/plain', value: message.text });
      if (message.html) content.push({ type: 'text/html', value: message.html });
      const response = await fetcher('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: { email: message.from }, subject: message.subject, content,
          personalizations: [{ to: addresses(message.to), ...(message.cc ? { cc: addresses(message.cc) } : {}), ...(message.bcc ? { bcc: addresses(message.bcc) } : {}) }],
          ...(message.replyTo ? { reply_to: { email: message.replyTo } } : {}),
          ...(message.attachments?.length ? { attachments: message.attachments } : {}),
        }),
      });
      if (response.status !== 202) throw Object.assign(new Error('SendGrid did not confirm acceptance'), { code: response.status });
      return [{ statusCode: 202, headers: { 'x-message-id': response.headers.get('x-message-id') } }];
    },
  });
}

module.exports = { createSendgridTransport };
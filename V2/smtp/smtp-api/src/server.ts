import nodemailer from 'nodemailer';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { Store } from './store.js';

const config = loadConfig(process.env);
const store = new Store(config.SMTP_DB_PATH);
const smtp = nodemailer.createTransport({
  host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE,
  connectionTimeout: config.SMTP_CONNECTION_TIMEOUT, greetingTimeout: config.SMTP_GREETING_TIMEOUT,
  socketTimeout: config.SMTP_SOCKET_TIMEOUT, disableFileAccess: true, disableUrlAccess: true
});
const app = createApp(config, store, {
  async send(mail) {
    const result = await smtp.sendMail({ from: { name: config.SMTP_FROM_NAME, address: config.SMTP_FROM_EMAIL }, ...mail });
    return { rejectedCount: result.rejected.length };
  },
  async verify() { await smtp.verify(); }
});
const server = app.listen(3000, '0.0.0.0', () => console.log('SMTP API listening on port 3000'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => { smtp.close(); store.close(); }));
}

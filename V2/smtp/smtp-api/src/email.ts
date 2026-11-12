import { fileTypeFromBuffer } from 'file-type';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Config } from './config.js';

const address = z.email().max(254);
const addresses = z.union([address, z.array(address).min(1)]).transform(value => Array.isArray(value) ? value : [value]);
const attachment = z.object({
  filename: z.string().min(1).max(180).regex(/^[a-zA-Z0-9_.-]+$/),
  contentType: z.string().max(100),
  contentBase64: z.string().min(4).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
}).strict();
const templateNames = ['welcome', 'password-reset', 'account-verification', 'notification', 'invoice', 'system-alert'] as const;
const common = {
  to: addresses,
  cc: addresses.optional(),
  bcc: addresses.optional(),
  attachments: z.array(attachment).max(20).optional()
};
const schema = z.union([
  z.object({ ...common, subject: z.string().min(1).max(998).regex(/^[^\r\n]+$/), bodyHtml: z.string().min(1).max(1000000), text: z.string().max(1000000).optional() }).strict(),
  z.object({ ...common, subject: z.string().min(1).max(998).regex(/^[^\r\n]+$/).optional(), template: z.enum(templateNames), data: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), z.string().max(10000)) }).strict()
]);
export type MailInput = z.infer<typeof schema>;
export type Attachment = { filename: string; contentType: string; content: Buffer };
export type PreparedMail = { to: string[]; cc?: string[]; bcc?: string[]; subject: string; html: string; text?: string; attachments: Attachment[] };

const allowed: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const subjects: Record<typeof templateNames[number], string> = {
  welcome: 'Bienvenido', 'password-reset': 'Restablecimiento de contraseña',
  'account-verification': 'Verificación de cuenta', notification: 'Notificación',
  invoice: 'Factura', 'system-alert': 'Alerta del sistema'
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

export async function prepareEmail(raw: unknown, config: Config): Promise<{ input: MailInput; mail: PreparedMail }> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error('Invalid email fields');
  const input = parsed.data;
  if (input.to.length + (input.cc?.length ?? 0) + (input.bcc?.length ?? 0) > config.SMTP_MAX_RECIPIENTS) throw new Error('Too many recipients');
  const attachments: Attachment[] = [];
  let total = 0;
  for (const item of input.attachments ?? []) {
    const extension = item.filename.split('.').pop()?.toLowerCase() ?? '';
    const content = Buffer.from(item.contentBase64, 'base64');
    total += content.length;
    if (content.toString('base64') !== item.contentBase64 || !allowed[extension] || allowed[extension] !== item.contentType ||
        content.length > config.SMTP_MAX_ATTACHMENT_BYTES || total > config.SMTP_MAX_TOTAL_ATTACHMENT_BYTES) {
      throw new Error('Invalid attachment or attachment size');
    }
    const detected = await fileTypeFromBuffer(content);
    if (!detected || detected.mime !== item.contentType) throw new Error('Attachment content does not match its type');
    attachments.push({ filename: item.filename, contentType: item.contentType, content });
  }
  let html: string;
  let subject: string;
  let text: string | undefined;
  if ('template' in input) {
    const template = await readFile(new URL(`./templates/${input.template}.html`, import.meta.url), 'utf8');
    html = template.replace(/{{([A-Za-z][A-Za-z0-9_]*)}}/g, (_match, key: string) => {
      if (!Object.hasOwn(input.data, key)) throw new Error(`Missing template field: ${key}`);
      return escapeHtml(input.data[key]);
    });
    subject = input.subject ?? subjects[input.template];
  } else {
    html = input.bodyHtml;
    subject = input.subject;
    text = input.text;
  }
  return { input, mail: { to: input.to, cc: input.cc, bcc: input.bcc, subject, html, text, attachments } };
}

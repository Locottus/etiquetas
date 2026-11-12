import { z } from 'zod';

const positiveInt = (fallback: number) => z.coerce.number().int().positive().max(100_000_000).default(fallback);
const envSchema = z.object({
  SMTP_API_TOKEN: z.string().min(32).max(1024),
  SMTP_PUBLIC_BASE_URL: z.string().regex(/^[a-zA-Z0-9.-]+$/),
  SMTP_HOST: z.string().min(1).default('smtp-server'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(25),
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
  SMTP_SENDER_DOMAIN: z.string().regex(/^[a-zA-Z0-9.-]+$/),
  SMTP_FROM_EMAIL: z.email(),
  SMTP_FROM_NAME: z.string().min(1).max(200).regex(/^[^\r\n]+$/),
  SMTP_CONNECTION_TIMEOUT: positiveInt(10000),
  SMTP_GREETING_TIMEOUT: positiveInt(10000),
  SMTP_SOCKET_TIMEOUT: positiveInt(30000),
  SMTP_MAX_RECIPIENTS: positiveInt(50),
  SMTP_MAX_BULK_MESSAGES: positiveInt(50),
  SMTP_MAX_ATTACHMENT_BYTES: positiveInt(5242880),
  SMTP_MAX_TOTAL_ATTACHMENT_BYTES: positiveInt(10485760),
  SMTP_JSON_LIMIT: z.string().regex(/^\d+(kb|mb)$/i).default('16mb'),
  SMTP_RATE_WINDOW_MS: positiveInt(60000),
  SMTP_RATE_MAX: positiveInt(60),
  SMTP_DB_PATH: z.string().min(1).default('/data/mail.sqlite')
}).superRefine((env, ctx) => {
  if (env.SMTP_FROM_EMAIL.split('@')[1].toLowerCase() !== env.SMTP_SENDER_DOMAIN.toLowerCase()) {
    ctx.addIssue({ code: 'custom', message: 'Sender domain does not match SMTP_FROM_EMAIL' });
  }
});

export type Config = z.infer<typeof envSchema>;
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid configuration: ${parsed.error.issues.map(i => i.path.join('.') || i.message).join(', ')}`);
  return parsed.data;
}

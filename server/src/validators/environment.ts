import { z } from 'zod';

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const booleanString = (defaultValue: 'true' | 'false') =>
  z.enum(['true', 'false']).default(defaultValue).transform((value) => value === 'true');

export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().trim().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  WEB_ORIGIN: z.url().refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: 'WEB_ORIGIN must be an origin without a path or trailing slash.',
  }).default('http://localhost:5173'),
  DATABASE_URL: optionalString.refine((value) => !value || value.startsWith('sqlserver://'), {
    message: 'DATABASE_URL must use the SQL Server connector.',
  }),
  DB_SERVER: z.string().trim().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
  DB_NAME: z.string().trim().min(1).max(128).default('MaisonDoreeDB'),
  DB_USER: optionalString,
  DB_PASSWORD: optionalString,
  DB_ENCRYPT: booleanString('true'),
  DB_TRUST_SERVER_CERTIFICATE: booleanString('true'),
  AUTH_OUTBOX_WORKER_ENABLED: booleanString('false'),
  AUTH_OUTBOX_POLL_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
}).superRefine((config, context) => {
  if (config.NODE_ENV === 'production') {
    const origin = URL.canParse(config.WEB_ORIGIN) ? new URL(config.WEB_ORIGIN) : null;
    if (!origin || origin.protocol !== 'https:' || origin.hostname === 'localhost' || origin.hostname.endsWith('.localhost') || origin.hostname === '0.0.0.0' || /^127\./.test(origin.hostname) || origin.hostname === '[::1]') {
      context.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: 'Production requires an explicit public HTTPS frontend origin.' });
    }
  }
  if (config.NODE_ENV === 'production' && !config.DB_ENCRYPT) {
    context.addIssue({ code: 'custom', path: ['DB_ENCRYPT'], message: 'Production requires encrypted SQL connections.' });
  }
  if (config.NODE_ENV === 'production' && config.DB_TRUST_SERVER_CERTIFICATE) {
    context.addIssue({ code: 'custom', path: ['DB_TRUST_SERVER_CERTIFICATE'], message: 'Production requires certificate validation.' });
  }
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(source: Record<string, string | undefined>): Environment {
  const result = environmentSchema.safeParse({ ...source,
    API_PORT: source.PORT ?? source.API_PORT,
    API_HOST: source.NODE_ENV === 'production' ? '0.0.0.0' : source.API_HOST,
  });
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    // Only field names are safe to expose; Zod issue/input dumps can contain secrets.
    throw new Error(`Cấu hình môi trường không hợp lệ: ${fields.join(', ')}.`);
  }
  return result.data;
}

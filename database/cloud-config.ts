import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../server/src/generated/prisma/client.js';
import { resolveDatabaseUrl } from './connection-url.js';

export const cloudTarget = { server: 'sql8010.site4now.net', database: 'db_ad1e64_maisondoreedb' } as const;
export const cloudRoot = fileURLToPath(new URL('../', import.meta.url));
export const cloudEnvFile = fileURLToPath(new URL('../.env.cloud', import.meta.url));
export const cloudConfirmation = `${cloudTarget.server}/${cloudTarget.database}`;
export class CloudError extends Error {
  constructor(readonly code: string, readonly details: Record<string, unknown> = {}) { super(code); }
}
export function validateCloudSource(source: Record<string,string|undefined>) {
  const missing = ['DB_SERVER','DB_NAME','DB_USER','DB_PASSWORD','DB_PORT','DB_ENCRYPT','DB_TRUST_SERVER_CERTIFICATE'].filter(k => !source[k]);
  if (missing.length) throw new CloudError('CLOUD_CONFIG_MISSING', { missingVariables: missing });
  if (source.DB_SERVER !== cloudTarget.server || source.DB_NAME !== cloudTarget.database) throw new CloudError('CLOUD_TARGET_MISMATCH');
  if (source.DATABASE_URL || source.SHADOW_DATABASE_URL) throw new CloudError('CLOUD_URL_OVERRIDE_FORBIDDEN');
  if (source.DB_ENCRYPT !== 'true' || source.DB_TRUST_SERVER_CERTIFICATE !== 'false') throw new CloudError('CLOUD_VERIFIED_TLS_REQUIRED');
  const port = Number(source.DB_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new CloudError('CLOUD_PORT_INVALID');
  let url: string | undefined;
  try { url = resolveDatabaseUrl(source); } catch { throw new CloudError('CLOUD_CREDENTIAL_FORMAT_UNSUPPORTED'); }
  if (!url) throw new CloudError('CLOUD_CONFIG_MISSING');
  return { server: cloudTarget.server, database: cloudTarget.database, port, user: source.DB_USER!, password: source.DB_PASSWORD!, url };
}
export function loadCloudConfiguration() {
  if (!fs.existsSync(cloudEnvFile)) throw new CloudError('CLOUD_CONFIG_FILE_MISSING', { file: '.env.cloud' });
  const local = fileURLToPath(new URL('../.env', import.meta.url));
  if (fs.existsSync(local) && fs.realpathSync(cloudEnvFile) === fs.realpathSync(local)) throw new CloudError('LOCAL_ENV_CANNOT_BE_CLOUD_ENV');
  if (process.env.MAISON_CLOUD_CONFIG_SHA256) {
    const hash = createHash('sha256').update(fs.readFileSync(cloudEnvFile)).digest('hex');
    if (hash !== process.env.MAISON_CLOUD_CONFIG_SHA256) throw new CloudError('CLOUD_CONFIG_CHANGED_DURING_OPERATION');
  }
  // Parse only this file; do not load/merge .env or inherited DB variables into process.env.
  return parseCloudContents(fs.readFileSync(cloudEnvFile,'utf8'));
}
export function parseCloudContents(contents: string) {
  const passwordLine = contents.split(/\r?\n/).find(line => /^\s*(?:export\s+)?DB_PASSWORD\s*=/.test(line));
  const rawPassword = passwordLine?.replace(/^[^=]*=/,'').trimStart();
  if (rawPassword?.includes('#') && !['\'', '"', '`'].includes(rawPassword[0]!)) throw new CloudError('CLOUD_PASSWORD_REQUIRES_QUOTES',{variable:'DB_PASSWORD',file:'.env.cloud'});
  return validateCloudSource(parse(contents));
}
export type CloudConfiguration = ReturnType<typeof validateCloudSource>;
export function createCloudClient(config: CloudConfiguration) {
  return new PrismaClient({ adapter: new PrismaMssql({ server:config.server,port:config.port,database:config.database,user:config.user,password:config.password,
    connectionTimeout:15000,requestTimeout:30000,pool:{min:0,max:3},options:{encrypt:true,trustServerCertificate:false} }),log:[] });
}
export function redactCloud(text: string, config?: CloudConfiguration) {
  let safe = text.replace(/sqlserver:\/\/[^\r\n]+/gi,'[REDACTED SQL URL]');
  if (config) for (const secret of [config.url,config.password,config.user]) {
    if (secret) for (const variant of [secret,encodeURIComponent(secret)]) safe = safe.replaceAll(variant,'[REDACTED]');
  }
  return safe;
}
export function safeCloudFailure(error: unknown, config?: CloudConfiguration) {
  if (error instanceof CloudError) return { code:error.code,...error.details };
  const codes = new Set<string>(), messages = new Set<string>(), visited = new Set<object>(), queue:unknown[]=[error];
  while (queue.length && visited.size < 50) {
    const current = queue.shift(); if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current); if (Array.isArray(current)) {queue.push(...current);continue;}
    const r = current as Record<string,unknown>;
    if (r.kind === 'AuthenticationFailed') codes.add('AUTHENTICATION_FAILED');
    if (r.kind === 'DatabaseDoesNotExist') codes.add('DATABASE_NOT_ACCESSIBLE');
    for (const key of ['code','number','originalCode']) if (typeof r[key] === 'number' || typeof r[key] === 'string') codes.add(String(r[key]));
    // Leaf driver diagnostics only; never serialize connection objects/Prisma arguments.
    if (typeof r.originalMessage === 'string') messages.add(redactCloud(r.originalMessage,config).slice(0,800));
    if (typeof r.message === 'string' && !r.meta && !r.cause && !r.clientVersion) messages.add(redactCloud(r.message,config).slice(0,800));
    for (const key of ['cause','originalError','info','meta','driverAdapterError','errors','precedingErrors']) if (r[key]) queue.push(r[key]);
  }
  return { code:'CLOUD_DATABASE_ERROR',driverCodes:[...codes].filter(c=>/^[A-Z0-9_-]{1,100}$/.test(c)),driverMessages:[...messages] };
}

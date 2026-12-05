export function resolveDatabaseUrl(source: Record<string, string | undefined>): string | undefined {
  const explicit = source.DATABASE_URL?.trim();
  if (explicit) {
    if (!explicit.startsWith('sqlserver://')) throw new Error('DATABASE_URL must use sqlserver.');
    return explicit;
  }
  const user = source.DB_USER;
  const password = source.DB_PASSWORD;
  if (!user || !password) return undefined;
  const server = source.DB_SERVER || 'localhost';
  const database = source.DB_NAME || 'MaisonDoreeDB';
  const port = Number(source.DB_PORT || '1433');
  if (!/^[\w.-]+$/.test(server) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid DB_SERVER or DB_PORT for Prisma CLI. Configure DATABASE_URL explicitly if required.');
  }
  // JDBC braced values protect semicolons and other delimiters. Embedded braces
  // need an explicitly configured URL instead of guessing how to escape a secret.
  for (const value of [database, user, password]) {
    if (/[{}\r\n]/.test(value)) throw new Error('Configure DATABASE_URL explicitly for credentials containing braces or newlines.');
  }
  const encrypt = source.DB_ENCRYPT || 'true';
  const trust = source.DB_TRUST_SERVER_CERTIFICATE || 'true';
  if (![encrypt, trust].every(value => ['true', 'false'].includes(value))) throw new Error('Invalid database TLS flags.');
  return `sqlserver://${server}:${port};database={${database}};user={${user}};password={${password}};encrypt=${encrypt};trustServerCertificate=${trust};schema=dbo`;
}

import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'prisma/config';
import { resolveDatabaseUrl } from './database/connection-url.ts';

// Resolve from this file so CLI commands work independently of the current cwd.
loadDotenv({ path: fileURLToPath(new URL('./.env', import.meta.url)), quiet: true });

const databaseUrl = resolveDatabaseUrl(process.env);
const shadowDatabaseUrl = process.env.SHADOW_DATABASE_URL?.trim();

if (databaseUrl && shadowDatabaseUrl && databaseUrl === shadowDatabaseUrl) {
  throw new Error('DATABASE_URL and SHADOW_DATABASE_URL must target separate databases.');
}

export default defineConfig({
  schema: 'database/schema.prisma',
  migrations: {
    path: 'database/migrations',
    seed: 'tsx database/seed.ts',
  },
  // Generating the client does not require credentials or a database connection.
  // Commands that access SQL Server still require a real DATABASE_URL.
  ...(databaseUrl
    ? {
        datasource: {
          url: databaseUrl,
          ...(shadowDatabaseUrl ? { shadowDatabaseUrl } : {}),
        },
      }
    : {}),
});

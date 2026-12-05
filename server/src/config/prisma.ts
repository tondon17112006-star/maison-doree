import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../middlewares/error-handler.js';
import { env } from './env.js';
import { missingDatabaseVariables } from '../validators/database.js';

const globalDatabase = globalThis as typeof globalThis & { maisonDoreePrisma?: PrismaClient };

export function getPrismaClient(): PrismaClient {
  const missingVariables = missingDatabaseVariables(env);
  if (missingVariables.length > 0) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', `Thiếu biến môi trường: ${missingVariables.join(', ')}. Bổ sung trong file .env ở root rồi khởi động lại backend.`, { missingVariables });
  }

  if (!globalDatabase.maisonDoreePrisma) {
    const adapter = new PrismaMssql({
      server: env.DB_SERVER,
      port: env.DB_PORT,
      database: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      connectionTimeout: 5000,
      requestTimeout: 5000,
      pool: { min: 0, max: 5, idleTimeoutMillis: 30000 },
      options: {
        encrypt: env.DB_ENCRYPT,
        trustServerCertificate: env.DB_TRUST_SERVER_CERTIFICATE,
      },
    });
    globalDatabase.maisonDoreePrisma = new PrismaClient({ adapter, log: [] });
  }

  return globalDatabase.maisonDoreePrisma;
}

export async function disconnectDatabase(): Promise<void> {
  const client = globalDatabase.maisonDoreePrisma;
  if (client) {
    delete globalDatabase.maisonDoreePrisma;
    await client.$disconnect();
  }
}

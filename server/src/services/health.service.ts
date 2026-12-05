import { getPrismaClient } from '../config/prisma.js';
import { AppError } from '../middlewares/error-handler.js';
import { databaseUnavailableError } from './database-error.js';

export type ReadinessProbe = () => Promise<void>;

export const probeDatabase: ReadinessProbe = async () => {
  try {
    const database = getPrismaClient();
    const result = await database.$queryRaw<Array<{ value: number }>>`SELECT CAST(1 AS int) AS value`;
    if (result[0]?.value !== 1) {
      throw new Error('Unexpected readiness response');
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    // Database error messages can contain server names, connection settings or SQL.
    throw databaseUnavailableError(error);
  }
};

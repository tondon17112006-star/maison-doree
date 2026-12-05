import { z } from 'zod';
import { apiClient } from './api';

const meta = z.object({ requestId: z.string().min(1) });
export const healthResponse = z.object({
  data: z.object({ status: z.literal('ok'), service: z.literal('maison-doree-api'), timestamp: z.iso.datetime(), uptimeSeconds: z.number().finite().nonnegative() }),
  meta,
});
export const readinessResponse = z.object({
  data: z.object({ status: z.literal('ready'), database: z.literal('connected') }),
  meta,
});

export async function fetchHealth() {
  const response = await apiClient.get<unknown>('/health');
  return healthResponse.parse(response.data);
}

export async function fetchReadiness() {
  const response = await apiClient.get<unknown>('/health/ready');
  return readinessResponse.parse(response.data);
}

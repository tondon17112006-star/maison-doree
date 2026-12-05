import { z } from 'zod';

const apiUrlSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol)
    && !url.username && !url.password && !url.search && !url.hash;
});

export function normalizeApiUrl(value: string | undefined): string {
  const result = apiUrlSchema.safeParse(value || 'http://localhost:3000/api/v1');
  if (!result.success) {
    throw new Error('VITE_API_URL phải là URL HTTP/HTTPS công khai, không chứa credential, query hoặc fragment.');
  }
  return result.data.replace(/\/+$/, '');
}

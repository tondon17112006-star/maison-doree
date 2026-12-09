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

export function validateStagingApi(source: Record<string, string | undefined>) {
  if (source.VITE_STAGING_DEMO && !['true', 'false'].includes(source.VITE_STAGING_DEMO)) throw new Error('VITE_STAGING_DEMO phải là true hoặc false.');
  if (source.VITE_STAGING_DEMO !== 'true') return;
  if (!source.VITE_API_URL) throw new Error('Bản demo online cần VITE_API_URL thực tế của Render.');
  const url = new URL(normalizeApiUrl(source.VITE_API_URL));
  if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.pathname !== '/api/v1') throw new Error('Bản demo online cần HTTPS API /api/v1 công khai, không dùng localhost.');
}

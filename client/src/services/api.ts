import axios from 'axios';
import { z } from 'zod';
import { normalizeApiUrl } from '../config/api-url';

export const API_URL = normalizeApiUrl(import.meta.env.VITE_API_URL);
export const apiClient = axios.create({ baseURL: API_URL, timeout: 12_000, headers: { Accept: 'application/json' } });

const errorEnvelope = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
  meta: z.object({ requestId: z.string() }).optional(),
});

export function describeApiError(error: unknown): { code: string; message: string; requestId?: string } {
  if (axios.isAxiosError(error)) {
    const parsed = errorEnvelope.safeParse(error.response?.data);
    if (parsed.success) return { ...parsed.data.error, requestId: parsed.data.meta?.requestId };
    return { code: 'API_UNREACHABLE', message: 'Chưa kết nối được máy chủ. Kiểm tra backend đang chạy và thử lại.' };
  }
  if (error instanceof z.ZodError) return { code: 'INVALID_API_RESPONSE', message: 'Máy chủ trả dữ liệu không đúng định dạng. Vui lòng thử lại.' };
  return { code: 'UNEXPECTED_ERROR', message: 'Không thể kiểm tra kết nối lúc này. Vui lòng thử lại.' };
}

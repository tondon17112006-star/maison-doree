import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { apiClient, describeApiError } from './api';
import { fetchHealth, fetchReadiness } from './health';

describe('Health response contract (isolated unit fixtures, not integration evidence)', () => {
  it('rejects a 200 response that incorrectly claims an unavailable database is ready', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: { status: 'ready', database: 'disconnected' }, meta: { requestId: 'unit-test' } } });
    await expect(fetchReadiness()).rejects.toThrow();
  });

  it('rejects malformed health data instead of showing a false success', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: { status: 'ok', service: 'another-service', timestamp: 'not-a-date', uptimeSeconds: -1 }, meta: { requestId: 'unit-test' } } });
    await expect(fetchHealth()).rejects.toThrow();
  });

  it('preserves the configured-database blocker returned by the real API contract', () => {
    const error = new AxiosError('Service unavailable');
    Object.assign(error, { response: { status: 503, data: { error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Cơ sở dữ liệu chưa được cấu hình.' }, meta: { requestId: 'unit-test' } } } });
    expect(describeApiError(error)).toEqual({ code: 'DATABASE_NOT_CONFIGURED', message: 'Cơ sở dữ liệu chưa được cấu hình.', requestId: 'unit-test' });
  });
});

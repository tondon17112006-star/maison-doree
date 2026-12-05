import { z } from 'zod';
import { authenticatedApi, csrfHeaders } from './session';

export const staffSchema = z.object({ id: z.uuid(), fullName: z.string(), email: z.string().nullable(), phone: z.string().nullable(), roleCode: z.enum(['STAFF', 'CUSTOMER']), status: z.enum(['ACTIVE', 'SUSPENDED']), emailVerified: z.boolean(), hasPassword: z.boolean(), isDemo: z.boolean(), version: z.number().int(), invitation: z.object({ deliveryStatus: z.enum(['QUEUED', 'SENT', 'FAILED', 'EXPIRED']).nullable(), expiresAt: z.string(), resendAfter: z.string() }).nullable() });
export type StaffAccount = z.infer<typeof staffSchema>;
export async function listStaff(params: { q: string; roleCode: string; status: string; page: number }, signal?: AbortSignal) {
  const query = { ...params, status: params.status || undefined, q: params.q || undefined, pageSize: 20 };
  return z.object({ data: z.object({ data: z.array(staffSchema), total: z.number(), page: z.number(), pageSize: z.number() }) }).parse((await authenticatedApi.get('/admin/staff', { params: query, ...(signal ? { signal } : {}) })).data).data;
}
export async function inviteStaff(input: { fullName: string; email: string; adminPassword: string }) { return authenticatedApi.post('/admin/staff/invitations', input, { headers: await csrfHeaders() }); }
export async function resendStaffInvitation(id: string, version: number, adminPassword: string) { return authenticatedApi.post(`/admin/staff/${id}/invitation`, { version, adminPassword }, { headers: await csrfHeaders() }); }
export async function updateStaff(id: string, input: { version: number; fullName: string; roleCode: 'STAFF' | 'CUSTOMER'; status: 'ACTIVE' | 'SUSPENDED'; reason: string; adminPassword: string }) { return authenticatedApi.patch(`/admin/staff/${id}`, input, { headers: await csrfHeaders() }); }
export async function acceptStaffInvitation(input: { challengeId: string; verificationToken: string; code: string; password: string; confirmPassword: string }) { return authenticatedApi.post('/auth/staff-invitation/accept', input, { headers: await csrfHeaders() }); }

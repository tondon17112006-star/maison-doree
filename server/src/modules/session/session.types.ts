import type { PrismaClient, User } from '../../generated/prisma/client.js';
import type { AuthContext, AuthDatabase } from '../auth/auth.types.js';
import type { OtpMessaging } from '../messaging/otp-outbox.js';
import type { SessionSource } from './session.config.js';

export type SessionDatabase = AuthDatabase & Pick<PrismaClient, 'user' | 'refreshToken' | 'passwordResetGrant' | 'oTPVerification' | 'oAuthFlow'>;
export type SessionContext = AuthContext & { userAgent?: string };
export type RoleCode = 'CUSTOMER' | 'STAFF' | 'ADMIN';
export type PublicUser = Pick<User, 'id' | 'fullName' | 'email' | 'phone'> & { roleCode: RoleCode; emailVerified: boolean; phoneVerified: boolean; googleLinked: boolean; hasPassword: boolean };
export interface SessionActor { user: PublicUser; familyId: string }
export interface SessionResult { user: PublicUser; accessToken: string; expiresAt: string; refreshToken: string; refreshExpiresAt: Date }
export interface SessionOptions { db?: SessionDatabase; source?: SessionSource; now?: () => Date; messaging?: OtpMessaging }
export interface ResetReceipt { challengeId: string; verificationToken: string; expiresAt: string; resendAfter: string; message: string }

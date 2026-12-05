import { getPrismaClient, disconnectDatabase } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
if (env.NODE_ENV === 'production') throw new Error('DEVELOPMENT_CONFIGURATION_FORBIDDEN');
// Explicitly approved by user on 2026-11-29. Do not replace existing settings.
const approved = { pendingMinutes:15, minAdvanceMinutes:60, maxAdvanceDays:30, changeCutoffMinutes:120, maxPartySize:20, idempotencyHours:48 };
try {
  await getPrismaClient().$transaction(async tx => { for (const [key,value] of Object.entries(approved)) await tx.restaurantSetting.upsert({ where:{key:`booking.${key}`}, update:{}, create:{key:`booking.${key}`,value:JSON.stringify({value,source:'USER_APPROVED_DEVELOPMENT_2026_11_29'}),isDemo:true} }); });
  console.log('RESERVATION_DEVELOPMENT_SETTINGS_SAVED: existing values preserved; production policy not approved.');
} finally { await disconnectDatabase(); }

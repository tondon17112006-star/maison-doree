import { getPrismaClient,disconnectDatabase } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
if(env.NODE_ENV==='production')throw new Error('DEVELOPMENT_CONFIGURATION_FORBIDDEN');
if(!process.argv.includes('--user-approved'))throw new Error('EXPLICIT_LOCAL_POLICY_APPROVAL_REQUIRED');
const values={taxBasisPoints:0,serviceFeeBasisPoints:0,maxQuantity:20,maxLines:30,minLeadMinutes:30,maxAdvanceDays:7,idempotencyHours:48,promotionHoldMinutes:15,customerCancelStatus:'PENDING',deliveryZones:[{id:'hcm-q1',name:'TP. Hồ Chí Minh — Quận 1 (development)'},{id:'hcm-q3',name:'TP. Hồ Chí Minh — Quận 3 (development)'}]};
try{await getPrismaClient().$transaction(async tx=>{for(const[key,value]of Object.entries(values))await tx.restaurantSetting.upsert({where:{key:`order.${key}`},update:{},create:{key:`order.${key}`,value:JSON.stringify({value,source:'USER_APPROVED_DEVELOPMENT_PROMPT_07'}),isDemo:true}});});console.log('ORDER_DEVELOPMENT_SETTINGS_SAVED: existing values preserved; no production policy approval.');}finally{await disconnectDatabase();}

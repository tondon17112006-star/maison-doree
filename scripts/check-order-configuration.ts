import { getPrismaClient,disconnectDatabase } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
import { readOrderPolicy } from '../server/src/modules/orders/order.rules.js';
import { AppError } from '../server/src/middlewares/error-handler.js';
const required=['taxBasisPoints','serviceFeeBasisPoints','maxQuantity','maxLines','minLeadMinutes','maxAdvanceDays','idempotencyHours','promotionHoldMinutes','customerCancelStatus','deliveryZones'].map(k=>`order.${k}`).concat('delivery.baseFeeVnd');
try{const rows=await getPrismaClient().restaurantSetting.findMany({where:{key:{in:required}}});try{readOrderPolicy(rows,env.NODE_ENV==='production');console.log(JSON.stringify({status:'PASS',check:'order-configuration',settings:required.length,secretsPrinted:false}));}catch(error){if(!(error instanceof AppError))throw error;console.log(JSON.stringify({status:'BLOCKED_CONFIGURATION',code:error.code,missingSettings:required.filter(key=>!rows.some(r=>r.key===key)),message:error.message,secretsPrinted:false}));process.exitCode=2;}}finally{await disconnectDatabase();}

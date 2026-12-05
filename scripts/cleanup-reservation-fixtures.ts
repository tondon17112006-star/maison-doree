import { getPrismaClient,disconnectDatabase } from '../server/src/config/prisma.js';
import { env } from '../server/src/config/env.js';
if(env.NODE_ENV==='production')throw new Error('PRODUCTION_FORBIDDEN');
const db=getPrismaClient();
// Only archive abandoned, synthetic QA6 fixtures. Never delete immutable history.
try{const areas=await db.diningArea.findMany({where:{isDemo:true,name:{startsWith:'QA6-'},deletedAt:null}});
for(const area of areas){if(await db.reservation.count({where:{areaId:area.id,status:{in:['PENDING','CONFIRMED','SEATED']}}}))throw new Error('ACTIVE_QA_FIXTURE_REQUIRES_DOMAIN_CANCELLATION');const users=await db.user.findMany({where:{isDemo:true,fullName:area.name}});await db.$transaction(async tx=>{await tx.refreshToken.updateMany({where:{userId:{in:users.map(v=>v.id)}},data:{revokedAt:new Date()}});await tx.user.updateMany({where:{id:{in:users.map(v=>v.id)}},data:{deletedAt:new Date(),status:'SUSPENDED'}});await tx.restaurantTable.updateMany({where:{areaId:area.id},data:{deletedAt:new Date()}});await tx.diningArea.update({where:{id:area.id},data:{deletedAt:new Date(),isActive:false}});});}
console.log(JSON.stringify({abandonedSyntheticAreasArchived:areas.length,realDataDeleted:false}));}finally{await disconnectDatabase();}

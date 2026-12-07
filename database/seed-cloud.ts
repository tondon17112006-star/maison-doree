import fs from 'node:fs';
import { Prisma, type PrismaClient } from '../server/src/generated/prisma/client.js';
import { cloudRoot, CloudError } from './cloud-config.js';
import { demoAreas,demoCategories,demoHours,demoId,demoMenuItems,demoRoles,demoSettings,demoTables } from './seed-data.js';

// Previously approved development defaults, explicitly labelled DEMO; never production approval.
export const cloudDemoPolicy = {
  'booking.pendingMinutes':15,'booking.minAdvanceMinutes':60,'booking.maxAdvanceDays':30,'booking.changeCutoffMinutes':120,'booking.maxPartySize':20,'booking.idempotencyHours':48,
  'order.taxBasisPoints':0,'order.serviceFeeBasisPoints':0,'order.maxQuantity':20,'order.maxLines':30,'order.minLeadMinutes':30,'order.maxAdvanceDays':7,'order.idempotencyHours':48,
  'order.promotionHoldMinutes':15,'order.customerCancelStatus':'PENDING',
  'order.deliveryZones':[{id:'hcm-q1',name:'TP. Hồ Chí Minh — Quận 1 (development)'},{id:'hcm-q3',name:'TP. Hồ Chí Minh — Quận 3 (development)'}],
};
export const cloudSeedSettings = [...demoSettings,...Object.entries(cloudDemoPolicy).map(([key,value])=>({key,value:JSON.stringify({value,source:'CLOUD_DEMO_ONLY_NOT_PRODUCTION_APPROVED'})}))];
export async function seedCloud(db: PrismaClient) {
  for (const item of demoMenuItems) if (!fs.existsSync(`${cloudRoot}/client/public/images/demo-images/${item.slug}-1280.webp`)) throw new CloudError('CLOUD_DEMO_IMAGE_MISSING',{slug:item.slug});
  return db.$transaction(async tx => {
    const [lock]=await tx.$queryRaw<Array<{result:number}>>`DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource='MaisonDoree:Cloud:SafeSeed',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=10000; SELECT @r AS result;`;
    if (!lock || lock.result<0) throw new CloudError('CLOUD_SEED_LOCK_UNAVAILABLE');
    const owned=(row:{id:string;isDemo:boolean}|null,id:string)=>{if(row&&(row.id.toLowerCase()!==id.toLowerCase()||!row.isDemo))throw new CloudError('CLOUD_SEED_RECORD_CONFLICT');};
    for(const r of demoRoles) if(!await tx.role.findUnique({where:{code:r.code}}))await tx.role.create({data:r});
    for(const [i,c] of demoCategories.entries()){
      const id=demoId('category',c.slug);owned(await tx.category.findUnique({where:{slug:c.slug}}),id);owned(await tx.category.findUnique({where:{id}}),id);
      if(!await tx.category.findUnique({where:{id}}))await tx.category.create({data:{id,...c,description:'Danh mục minh họa Maison Dorée — DEMO.',sortOrder:i+1,isDemo:true}});
    }
    for(const [i,item]of demoMenuItems.entries()){
      const id=demoId('menu-item',item.slug),imageUrl=`/images/demo-images/${item.slug}-1280.webp`;
      owned(await tx.menuItem.findUnique({where:{slug:item.slug}}),id);owned(await tx.menuItem.findUnique({where:{id}}),id);
      const current=await tx.menuItem.findUnique({where:{id}});
      if(!current)await tx.menuItem.create({data:{id,categoryId:demoId('category',item.categorySlug),name:item.name,slug:item.slug,description:item.description,ingredients:item.ingredients,cuisineType:item.cuisineType,price:new Prisma.Decimal(item.price),imageUrl,isAvailable:true,isFeatured:i%5===0,isDemo:true}});
      if(!await tx.menuItemImage.findFirst({where:{menuItemId:id,sortOrder:0}}))await tx.menuItemImage.create({data:{id:demoId('menu-image',item.slug),menuItemId:id,url:current?.imageUrl??imageUrl,altText:`Ảnh minh họa DEMO cho ${item.name}`,sortOrder:0,isPrimary:true}});
    }
    for(const a of demoAreas){const id=demoId('area',a.code);owned(await tx.diningArea.findUnique({where:{code:a.code}}),id);owned(await tx.diningArea.findUnique({where:{id}}),id);if(!await tx.diningArea.findUnique({where:{id}}))await tx.diningArea.create({data:{id,...a,isDemo:true}});}
    for(const t of demoTables){const id=demoId('table',t.code);owned(await tx.restaurantTable.findUnique({where:{code:t.code}}),id);owned(await tx.restaurantTable.findUnique({where:{id}}),id);if(!await tx.restaurantTable.findUnique({where:{id}}))await tx.restaurantTable.create({data:{id,code:t.code,areaId:demoId('area',t.areaCode),capacity:t.capacity,minPartySize:t.minPartySize,status:'ACTIVE',isDemo:true}});}
    for(const h of demoHours)if(!await tx.restaurantHour.findUnique({where:{dayOfWeek:h.dayOfWeek}}))await tx.restaurantHour.create({data:{id:demoId('hours',String(h.dayOfWeek)),...h,isDemo:true}});
    for(const s of cloudSeedSettings)if(!await tx.restaurantSetting.findUnique({where:{key:s.key}}))await tx.restaurantSetting.create({data:{...s,isDemo:true}});
    // No Users/passwords, OTP, session, OAuth, outbox or transaction entities are imported or created.
    return {roles:await tx.role.count(),categories:await tx.category.count(),menuItems:await tx.menuItem.count(),images:await tx.menuItemImage.count(),areas:await tx.diningArea.count(),tables:await tx.restaurantTable.count(),hours:await tx.restaurantHour.count(),settings:await tx.restaurantSetting.count()};
  },{isolationLevel:'Serializable',maxWait:15000,timeout:180000});
}

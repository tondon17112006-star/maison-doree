import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomBytes,randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import type { AuthDatabase } from '../server/src/modules/auth/auth.types.js';
import type { SessionDatabase } from '../server/src/modules/session/session.types.js';
const local=parse(await fs.readFile(new URL('../.env',import.meta.url)));
if(local.NODE_ENV==='production'||process.env.NODE_ENV==='production')throw new Error('PRODUCTION_FORBIDDEN');
process.env.NODE_ENV='test';
const {getPrismaClient,disconnectDatabase}=await import('../server/src/config/prisma.js');
const {createOrderService}=await import('../server/src/modules/orders/order.service.js');
const {createSessionService}=await import('../server/src/modules/session/session.service.js');
const {readOrderPolicy}=await import('../server/src/modules/orders/order.rules.js');
const {exactPrices}=await import('../server/src/modules/catalog/catalog.money.js');
const {createApp}=await import('../server/src/app.js');
const {default:request}=await import('supertest');
const {hash}=await import('bcryptjs');
const db=getPrismaClient(),checks:Array<{name:string;result:string}>=[];
let stage='setup',failed=0;
async function check(name:string,work:()=>Promise<void>){stage=name;await work();checks.push({name,result:'PASS'});console.log(JSON.stringify({check:name,result:'PASS'}));}
const tables=['Users','Orders','OrderItems','OrderStatusHistories','Reservations','ReservationTables','DiningAreas','RestaurantTables','Payments','RefreshTokens','IdempotencyRecords','AuditLogs','OutboxEvents','AuthAttempts'] as const;
async function inventory(){const result:Record<string,number>={};for(const name of tables)result[name]=(await db.$queryRawUnsafe<Array<{n:number}>>(`SELECT COUNT(*) AS n FROM dbo.[${name}]`))[0]!.n;return result;}
try{
  const settingsBefore=await db.restaurantSetting.findMany({orderBy:{key:'asc'}}),countsBefore=await inventory();
  const policies=settingsBefore.filter(r=>r.key.startsWith('order.')||r.key==='delivery.baseFeeVnd');
  await check('Default OrderService reads approved SQL policies, no fixture namespace',async()=>{
    const result=await createOrderService().options(),p=result.policy;
    assert.equal(p.taxBasisPoints,0);assert.equal(p.serviceFeeBasisPoints,0);assert.equal(p.deliveryFeeVnd,'0');
    assert.equal(p.maxQuantity,20);assert.equal(p.maxLines,30);assert.equal(p.minLeadMinutes,30);assert.equal(p.maxAdvanceDays,7);
    assert.equal(p.idempotencyHours,48);assert.equal(p.promotionHoldMinutes,15);assert.equal(p.customerCancelStatus,'PENDING');
    assert.deepEqual(p.deliveryZones.map(z=>z.id),['hcm-q1','hcm-q3']);
  });
  await check('Demo policies remain blocked for production',async()=>assert.throws(()=>readOrderPolicy(policies,true)));
  await check('Running backend readiness and frontend return HTTP 200',async()=>{
    const ready=await fetch('http://127.0.0.1:3000/api/v1/health/ready');assert.equal(ready.status,200);
    const web=await fetch(`${local.WEB_ORIGIN??'http://localhost:5173'}/dat-mon`);assert.equal(web.status,200);
  });
  const rollback=new Error('POLICY_ACCEPTANCE_ROLLBACK');
  try{await db.$transaction(async tx=>{
    let save=0;const sql:AuthDatabase={$transaction:async work=>{const name=`policy07_${++save}`;await tx.$executeRawUnsafe(`SAVE TRANSACTION ${name}`);try{return await work(tx);}catch(e){await tx.$executeRawUnsafe(`ROLLBACK TRANSACTION ${name}`);throw e;}}};
    const password=`A7!${randomBytes(16).toString('hex')}`;
    const user=await tx.user.create({data:{fullName:'QA7 approved-policy rollback fixture',email:`qa7-policy-${randomUUID()}@example.invalid`,passwordHash:await hash(password,12),roleCode:'CUSTOMER',emailVerifiedAt:new Date(),isDemo:true}});
    const sessions:SessionDatabase={...sql,user:tx.user,refreshToken:tx.refreshToken,passwordResetGrant:tx.passwordResetGrant,oTPVerification:tx.oTPVerification,oAuthFlow:tx.oAuthFlow};
    const session=createSessionService({db:sessions}),token=(await session.login({identifier:user.email,password},{ip:randomUUID(),requestId:randomUUID()})).accessToken;
    let clock=new Date();const service=createOrderService({db:sql,now:()=>clock}); // Actual order.* SQL settings, no settingsNamespace override.
    const app=createApp({logging:false,sessionService:session,orderService:service}),client=request.agent(app);
    const csrf=(await client.get('/api/v1/auth/csrf')).body.data.csrfToken as string;
    const headers={Authorization:`Bearer ${token}`,Origin:local.WEB_ORIGIN??'http://localhost:5173','X-CSRF-Token':csrf};
    const item=await tx.menuItem.findFirstOrThrow({where:{isAvailable:true,deletedAt:null,category:{isActive:true,deletedAt:null}},orderBy:{id:'asc'}});
    const price=(await exactPrices(tx,[item.id])).get(item.id.toLowerCase())!;
    const items=[{menuItemId:item.id,quantity:1}],day=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
    const base={type:'TAKEAWAY',items,requestedReadyAt:`${day}T18:00:00+07:00`},contact={contactName:user.fullName,contactPhone:'0901234567'};
    await check('Authenticated HTTP options expose approved real SQL zones and zero rates',async()=>{
      const response=await client.get('/api/v1/orders/options').set(headers);assert.equal(response.status,200);
      assert.equal(response.body.data.policy.taxBasisPoints,0);assert.equal(response.body.data.policy.deliveryFeeVnd,'0');
      assert.deepEqual(response.body.data.policy.deliveryZones.map((z:{id:string})=>z.id),['hcm-q1','hcm-q3']);
    });
    await check('Authenticated cart prices actual existing SQL menu',async()=>{const response=await client.post('/api/v1/cart/quote').set(headers).send({items});assert.equal(response.status,200);assert.equal(response.body.data.subtotal,price);});
    let takeawayId='';
    await check('TAKEAWAY quote/create uses approved zero fees; retries return one UNPAID order',async()=>{
      const quote=await client.post('/api/v1/orders/quote').set(headers).send(base);assert.equal(quote.status,200);assert.equal(quote.body.data.totalAmount,price);
      for(const key of ['taxAmount','serviceFeeAmount','deliveryFeeAmount'])assert.equal(quote.body.data[key],'0');
      const key=randomUUID(),body={...base,...contact,quoteHash:quote.body.data.quoteHash};
      const created=await client.post('/api/v1/orders').set(headers).set('Idempotency-Key',key).send(body);assert.equal(created.status,201);takeawayId=created.body.data.id;
      assert.equal(created.body.data.paymentStatus,'UNPAID');assert.equal(created.body.data.totalAmount,price);
      const replay=await client.post('/api/v1/orders').set(headers).set('Idempotency-Key',key).send(body);assert.equal(replay.status,201);assert.equal(replay.body.data.id,takeawayId);
    });
    await check('DELIVERY accepts approved HCM zone, rejects unknown zone, and snapshots real policy',async()=>{
      const input={...base,type:'DELIVERY',deliveryAddress:{zoneId:'hcm-q1',ward:'QA rollback ward',line:'123 QA rollback street'}};
      const quote=await client.post('/api/v1/orders/quote').set(headers).send(input);assert.equal(quote.status,200);assert.equal(quote.body.data.deliveryFeeAmount,'0');
      const created=await client.post('/api/v1/orders').set(headers).set('Idempotency-Key',randomUUID()).send({...input,...contact,quoteHash:quote.body.data.quoteHash});assert.equal(created.status,201);assert.equal(created.body.data.paymentStatus,'UNPAID');assert.equal(created.body.data.totalAmount,price);
      assert.equal(JSON.parse(created.body.data.deliveryAddress).zoneId,'hcm-q1');
      const invalid=await client.post('/api/v1/orders/quote').set(headers).send({...input,deliveryAddress:{...input.deliveryAddress,zoneId:'unsupported'}});assert.equal(invalid.status,400);assert.equal(invalid.body.error.code,'DELIVERY_ZONE_INVALID');
    });
    await check('DINE_IN uses approved policies with isolated own SEATED allocation in SQL',async()=>{
      clock=new Date(`${day}T12:00:00+07:00`); // Controlled clock only for this rollback SEATED fixture.
      const suffix=randomBytes(6).toString('hex'),area=await tx.diningArea.create({data:{name:`QA7 policy rollback ${suffix}`,code:`Q7P${suffix}`,isDemo:true}});
      const table=await tx.restaurantTable.create({data:{areaId:area.id,code:`Q7P${suffix}`,capacity:4,isDemo:true}});
      const startsAt=new Date(+clock-30*60000),endsAt=new Date(+clock+90*60000);
      const reservation=await tx.reservation.create({data:{code:`Q7P-${suffix}`,customerId:user.id,createdById:user.id,areaId:area.id,startsAt,endsAt,occupiedFrom:startsAt,occupiedUntil:endsAt,partySize:2,status:'SEATED',contactName:user.fullName,contactPhone:'+84901234567',tables:{create:{tableId:table.id,occupiedFrom:startsAt,occupiedUntil:endsAt}}}});
      const input={type:'DINE_IN',items,reservationId:reservation.id};
      const quote=await client.post('/api/v1/orders/quote').set(headers).send(input);assert.equal(quote.status,200);
      const created=await client.post('/api/v1/orders').set(headers).set('Idempotency-Key',randomUUID()).send({...input,...contact,quoteHash:quote.body.data.quoteHash});assert.equal(created.status,201);assert.equal(created.body.data.tableId,table.id);assert.equal(created.body.data.totalAmount,price);assert.equal(created.body.data.paymentStatus,'UNPAID');
    });
    await check('Owner history/detail reflect three SQL orders; no Payment row created',async()=>{
      const list=await client.get('/api/v1/me/orders').set(headers);assert.equal(list.status,200);assert.equal(list.body.total,3);
      assert.equal((await client.get(`/api/v1/orders/${takeawayId}`).set(headers)).body.data.totalAmount,price);
      assert.equal(await tx.order.count({where:{customerId:user.id}}),3);assert.equal(await tx.payment.count({where:{order:{customerId:user.id}}}),0);
    });
    throw rollback;
  },{isolationLevel:'Serializable',timeout:60000,maxWait:10000});}catch(e){if(e!==rollback)throw e;}
  await check('All acceptance fixture writes rolled back; approved SQL settings unchanged',async()=>{assert.deepEqual(await inventory(),countsBefore);assert.deepEqual(await db.restaurantSetting.findMany({orderBy:{key:'asc'}}),settingsBefore);});
}catch(error){failed++;checks.push({name:stage,result:'FAIL'});const e=error as{code?:unknown;actual?:unknown;expected?:unknown};console.error(JSON.stringify({check:stage,result:'FAIL',code:typeof e.code==='string'&&/^[A-Z0-9_]+$/.test(e.code)?e.code:'CHECK_FAILED',actual:typeof e.actual==='number'?e.actual:undefined,expected:typeof e.expected==='number'?e.expected:undefined}));}
finally{await fs.mkdir('artifacts/prompt07',{recursive:true});await fs.writeFile('artifacts/prompt07/policy-acceptance.json',JSON.stringify({completedAt:new Date().toISOString(),passed:checks.filter(c=>c.result==='PASS').length,failed,checks,policy:'USER_APPROVED_DEVELOPMENT_REAL_SQL_ORDER_SETTINGS',namespaceOverride:false,fixtureWrites:'ROLLBACK_ONLY',dineInClock:'CONTROLLED_FOR_SEATED_FIXTURE',realPaymentsVerified:false,secretsPrinted:false},null,2));await disconnectDatabase();process.exitCode=failed?1:0;}

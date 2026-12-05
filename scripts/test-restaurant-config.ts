import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';
import type { Prisma, User } from '../server/src/generated/prisma/client.js';
import type { SessionActor, SessionDatabase } from '../server/src/modules/session/session.types.js';
const local = parse(readFileSync(new URL('../.env',import.meta.url)));
if (local.NODE_ENV === 'production' || process.env.NODE_ENV === 'production') throw new Error('CONFIG_QA_PRODUCTION_FORBIDDEN');
process.env.NODE_ENV = 'test';
const { getPrismaClient,disconnectDatabase } = await import('../server/src/config/prisma.js');
const { createRestaurantConfigService } = await import('../server/src/modules/restaurant-config/config.service.js');
const { createReservationService } = await import('../server/src/modules/reservations/reservation.service.js');
const { createSessionService,publicUser } = await import('../server/src/modules/session/session.service.js');
const { createApp } = await import('../server/src/app.js');
const { default:request } = await import('supertest');
const { hash } = await import('bcryptjs');
const db=getPrismaClient(), root='artifacts/prompt15', checks:Array<{name:string;status:string;code?:string}>=[], rollback=new Error('CONFIG_QA_ROLLBACK');
let evidence:unknown, stage='setup';
const context=()=>({ip:'config-qa-local',requestId:randomUUID()});
const actor=(u:User):SessionActor=>({user:publicUser(u,false),familyId:randomUUID()});
async function check(name:string,work:()=>Promise<void>){stage=name;await work();checks.push({name,status:'PASS'});console.log(JSON.stringify(checks.at(-1)));}
async function rejects(work:()=>Promise<unknown>,code:string){await assert.rejects(work,e=>typeof e==='object'&&e!==null&&'code'in e&&e.code===code);}
async function snapshot(){return {areas:await db.diningArea.findMany({orderBy:{id:'asc'}}),tables:await db.restaurantTable.findMany({orderBy:{id:'asc'}}),hours:await db.restaurantHour.findMany({orderBy:{id:'asc'}}),closures:await db.restaurantClosure.findMany({orderBy:{id:'asc'}}),settings:await db.restaurantSetting.findMany({orderBy:{key:'asc'}}),bookings:await db.reservation.findMany({orderBy:{id:'asc'}}),links:await db.reservationTable.findMany({orderBy:[{reservationId:'asc'},{tableId:'asc'}]}),orders:await db.$queryRaw`SELECT id,tableId,status,version,CONVERT(varchar(40),totalAmount) AS total FROM dbo.Orders ORDER BY id`,history:await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`};}
const original=await snapshot();
try{
  await mkdir(root,{recursive:true});
  const realAdmin=await db.user.findFirstOrThrow({where:{roleCode:'ADMIN',status:'ACTIVE',emailVerifiedAt:{not:null},deletedAt:null}});
  await check('Current SQL config read is non-mutating and exposes only booking policies',async()=>{
    const s=await createRestaurantConfigService().get(actor(realAdmin));assert.equal(s.hours.length,7);assert.equal(Object.keys(s.policy).length,9);assert.ok(s.areas.length>=3&&s.tables.length>=20);
    evidence={database:'MaisonDoreeDB',areas:s.areas.length,tables:s.tables.length,hours:s.hours.length,closures:s.closures.length,currentPolicy:s.policy,developmentPolicy:s.developmentPolicy,migrations:(original.history as unknown[]).length,fixtures:'Outer SQL transaction, every fixture and policy/hour change rolled back'};
  });
  try{await db.$transaction(async tx=>{
    stage='SQL transaction setup';
    let unit=0, auditFailure=false;
    const proxy=new Proxy(tx,{get(target,key){if(key==='auditLog'&&auditFailure)return new Proxy(tx.auditLog,{get(delegate,method){if(method==='create')return async()=>{throw new Error('QA_AUDIT_FAILURE');};return Reflect.get(delegate,method);}});return Reflect.get(target,key);}});
    const facade:SessionDatabase={$transaction:async<T>(work:(t:Prisma.TransactionClient)=>Promise<T>)=>{const save=`config_qa_${++unit}`;await tx.$executeRawUnsafe(`SAVE TRANSACTION ${save}`);try{return await work(proxy);}catch(e){await tx.$executeRawUnsafe(`ROLLBACK TRANSACTION ${save}`);throw e;}},user:tx.user,refreshToken:tx.refreshToken,passwordResetGrant:tx.passwordResetGrant,oTPVerification:tx.oTPVerification,oAuthFlow:tx.oAuthFlow};
    const config=createRestaurantConfigService({db:facade}),booking=createReservationService({db:facade}),session=createSessionService({db:facade});
    const password=`QA15-${randomBytes(18).toString('base64url')}aA1`,passwordHash=await hash(password,4);
    async function user(roleCode:string){return tx.user.create({data:{fullName:'QA15 rollback fixture',email:`qa15-${randomUUID()}@example.invalid`,roleCode,isDemo:true,emailVerifiedAt:new Date(),passwordHash}});}
    const admin=await user('ADMIN'),staff=await user('STAFF'),customer=await user('CUSTOMER'), adminActor=actor(admin);
    stage='Initial SQL fixture config read';let s=await config.get(adminActor);
    type Kind=Parameters<typeof config.mutate>[1];
    async function write(kind:Kind,values:unknown,id?:string,version?:number){s=await config.mutate({revision:s.revision,confirmed:true,reason:'QA15 rollback verification',...(kind==='remove'?{}:{values}),...(version?{version}:{})},kind,adminActor,context(),id);return s;}
    const areaValues={code:`QA15-${randomBytes(5).toString('hex')}`.toUpperCase(),name:'QA15 Không gian thử nghiệm',description:'Chỉ tồn tại trong rollback',isActive:true,sortOrder:99};
    let areaId='',tableId='';
    const areaInput=()=>{const a=s.areas.find(a=>a.id===areaId)!;return {code:a.code,name:a.name,description:a.description,isActive:a.isActive,sortOrder:a.sortOrder};};
    const tableInput=()=>{const t=s.tables.find(t=>t.id===tableId)!;return {code:t.code,areaId:t.areaId,capacity:t.capacity,minPartySize:t.minPartySize,status:t.status};};
    await check('SQL ADMIN creates/updates area; duplicate code rejected; version and audit stored',async()=>{
      await write('area',areaValues);const a=s.areas.find(a=>a.code===areaValues.code)!;areaId=a.id;assert.equal(a.version,1);
      await rejects(()=>write('area',areaValues),'AREA_CODE_EXISTS');
      await write('area',{...areaInput(),name:'QA15 Khu vực đã sửa'},areaId,1);assert.equal(s.areas.find(a=>a.id===areaId)!.version,2);
      assert.ok(await tx.auditLog.findFirst({where:{entityId:areaId,actorId:admin.id,reason:'QA15 rollback verification'}}));
    });
    await check('SQL table CRUD, unique codes, stale revision/version and minimum capacity guards',async()=>{
      await write('table',{code:`QA15-T-${randomBytes(4).toString('hex')}`.toUpperCase(),areaId,capacity:4,minPartySize:1,status:'ACTIVE'});tableId=s.tables.find(t=>t.areaId===areaId)!.id;
      await rejects(()=>write('table',tableInput()),'TABLE_CODE_EXISTS');
      await rejects(()=>write('table',{...tableInput(),capacity:6},tableId,99),'CONFIG_CHANGED');
      const previous=s.revision;await write('table',{...tableInput(),capacity:6},tableId,1);
      await rejects(()=>config.mutate({revision:previous,confirmed:true,reason:'Stale administrator',values:areaInput(),version:2},'area',adminActor,context(),areaId),'CONFIG_CHANGED');
      assert.equal((await tx.restaurantTable.findUniqueOrThrow({where:{id:tableId}})).capacity,6);
    });
    await check('SQL independent connection cannot cross Booking coordinator held by config transaction',async()=>{
      const inside=await tx.$queryRaw<Array<{spid:number}>>`SELECT @@SPID AS spid`;
      const outside=await db.$queryRaw<Array<{spid:number;result:number}>>`DECLARE @result int; EXEC @result=sys.sp_getapplock @Resource='reservation:write',@LockMode='Exclusive',@LockOwner='Session',@LockTimeout=100; IF @result>=0 EXEC sys.sp_releaseapplock @Resource='reservation:write',@LockOwner='Session'; SELECT @@SPID AS spid,@result AS result;`;
      assert.notEqual(inside[0]!.spid,outside[0]!.spid);assert.ok(outside[0]!.result<0);
    });
    await check('SQL failed audit rolls back configuration, version and revision atomically',async()=>{
      const prior=s.revision; auditFailure=true;
      try{await assert.rejects(()=>write('area',{...areaInput(),name:'MUST ROLLBACK'},areaId,s.areas.find(a=>a.id===areaId)!.version));}finally{auditFailure=false;}
      s=await config.get(adminActor);assert.equal(s.revision,prior);assert.notEqual(s.areas.find(a=>a.id===areaId)!.name,'MUST ROLLBACK');
    });
    // Select an actual allowed start using the current SQL policy/hours, without changing them.
    const options=await booking.options();let startsAt='';
    for(let day=1;day<Math.min(options.policy.maxAdvanceDays,14)&&!startsAt;day++)for(let hour=10;hour<21&&!startsAt;hour++){
      const date=new Date(Date.now()+day*86400000+7*3600000).toISOString().slice(0,10),candidate=`${date}T${String(hour).padStart(2,'0')}:00:00+07:00`;
      try{const free=await booking.availability({startsAt:candidate,partySize:4,areaId});if(free.data[0]?.available)startsAt=candidate;}catch{/* Try next real service window. */}
    }
    assert.ok(startsAt,'No eligible booking slot for targeted config test');
    let reservation=await booking.create({startsAt,partySize:4,areaId,contactName:'QA15 Booking',contactPhone:'0901234567'},actor(customer),randomUUID());
    reservation=await booking.status(reservation.id,{version:reservation.version,expectedStatus:'PENDING',status:'CONFIRMED',reason:'QA15 preserve commitment'},actor(staff));
    const stored=await tx.reservation.findUniqueOrThrow({where:{id:reservation.id}});
    await check('SQL CONFIRMED booking prevents table disable/move/capacity change and area hide',async()=>{
      for(const change of [{status:'INACTIVE'},{capacity:8},{areaId:original.areas[0]!.id}])await rejects(()=>write('table',{...tableInput(),...change},tableId,s.tables.find(t=>t.id===tableId)!.version),'CONFIG_IN_USE');
      await rejects(()=>write('area',{...areaInput(),isActive:false},areaId,s.areas.find(a=>a.id===areaId)!.version),'CONFIG_IN_USE');
      assert.deepEqual(await tx.reservation.findUniqueOrThrow({where:{id:reservation.id}}),stored);
    });
    await check('SQL hours/closure/policy cannot invalidate confirmed booking including buffers/cancellation rights',async()=>{
      await rejects(()=>write('hours',s.hours.map(h=>({...h,isClosed:true}))),'CONFIG_IN_USE');
      const local=(d:Date)=>new Date(+d+7*3600000).toISOString().replace('Z','+07:00');
      await rejects(()=>write('closure',{areaId,startsAt:local(stored.occupiedFrom),endsAt:local(stored.occupiedUntil),reason:'QA15 protected booking'}),'CONFIG_IN_USE');
      await rejects(()=>write('policy',{...s.policy,maxPartySize:3}),'CONFIG_IN_USE');
      await rejects(()=>write('policy',{...s.policy,changeCutoffMinutes:s.policy.changeCutoffMinutes+1}),'CONFIG_IN_USE');
    });
    await check('SQL new policy changes only new defaults, existing booking snapshots and metadata preserved',async()=>{
      const old=s.policy.durationMinutes, next=old===120?135:120;
      await write('policy',{...s.policy,durationMinutes:next});assert.equal((await booking.options()).policy.durationMinutes,next);
      assert.equal(Date.parse((await booking.availability({startsAt,partySize:4,areaId})).endsAt)-Date.parse(startsAt),next*60000);
      assert.deepEqual(await tx.reservation.findUniqueOrThrow({where:{id:reservation.id}}),stored);
      const oldRow=original.settings.find(r=>r.key==='booking.durationMinutes')!,newRow=await tx.restaurantSetting.findUniqueOrThrow({where:{key:oldRow.key}});
      assert.equal(newRow.isDemo,oldRow.isDemo);const meta=(v:string)=>Object.fromEntries(Object.entries(JSON.parse(v) as object).filter(([k])=>k!=='value'));assert.deepEqual(meta(newRow.value),meta(oldRow.value));
      await write('policy',{...s.policy,durationMinutes:old});
    });
    reservation=await booking.cancel(reservation.id,{version:reservation.version,reason:'QA15 rollback fixture'},actor(staff));
    await check('SQL area/table activation and capacity immediately affect existing Availability API',async()=>{
      await write('table',{...tableInput(),status:'MAINTENANCE'},tableId,s.tables.find(t=>t.id===tableId)!.version);assert.equal((await booking.availability({startsAt,partySize:4,areaId})).data[0]!.available,false);
      await write('table',{...tableInput(),status:'ACTIVE',capacity:2},tableId,s.tables.find(t=>t.id===tableId)!.version);assert.equal((await booking.availability({startsAt,partySize:4,areaId})).data[0]!.available,false);
      await write('table',{...tableInput(),capacity:6},tableId,s.tables.find(t=>t.id===tableId)!.version);assert.equal((await booking.availability({startsAt,partySize:4,areaId})).data[0]!.available,true);
      await rejects(()=>write('table',{...tableInput(),code:'RENAMED-HISTORY'},tableId,s.tables.find(t=>t.id===tableId)!.version),'CONFIG_IN_USE');
      await write('area',{...areaInput(),isActive:false},areaId,s.areas.find(a=>a.id===areaId)!.version);assert.equal((await booking.options()).areas.some(a=>a.id===areaId),false);
      await write('area',{...areaInput(),isActive:true},areaId,s.areas.find(a=>a.id===areaId)!.version);
    });
    const vn=(d:Date)=>new Date(+d+7*3600000).toISOString().replace('Z','+07:00');
    await check('SQL future closure create/edit/remove applies to Availability; audit keeps removal',async()=>{
      await write('closure',{areaId,startsAt:vn(stored.occupiedFrom),endsAt:vn(stored.occupiedUntil),reason:'QA15 future closure'});const closure=s.closures.find(c=>c.reason==='QA15 future closure')!;
      assert.equal((await booking.availability({startsAt,partySize:4,areaId})).data[0]!.available,false);
      await write('closure',{areaId:closure.areaId,startsAt:vn(stored.occupiedFrom),endsAt:vn(stored.occupiedUntil),reason:'QA15 updated closure'},closure.id);
      await write('remove',null,closure.id);assert.equal((await booking.availability({startsAt,partySize:4,areaId})).data[0]!.available,true);
      assert.ok(await tx.auditLog.findFirst({where:{entityId:closure.id,action:'CONFIG.REMOVE.REMOVE'}}));
    });
    await check('SQL saved hours change real Availability window; outside hours rejected after restore',async()=>{
      const before=s.hours;const wider=before.map(h=>({...h,opensAtLocal:'00:00',closesAtLocal:'00:00',closesNextDay:true,isClosed:false}));
      await write('hours',wider);assert.deepEqual((await booking.options()).hours.map(h=>({dayOfWeek:h.dayOfWeek,opensAtLocal:h.opensAtLocal,closesAtLocal:h.closesAtLocal,closesNextDay:h.closesNextDay,isClosed:h.isClosed})),wider);
      const early=startsAt.replace(/T\d\d:/,'T01:');assert.equal((await booking.availability({startsAt:early,partySize:4,areaId})).data[0]!.available,true);
      await write('hours',before);assert.equal(await tx.restaurantHour.count(),7);await rejects(()=>booking.availability({startsAt:early,partySize:4,areaId}),'OUTSIDE_OPENING_HOURS');
    });
    await check('SQL open table orders protect table/area; scheduled orders protect global hours/closures',async()=>{
      const order=await tx.order.create({data:{code:`QA15-${randomBytes(9).toString('hex')}`,createdById:customer.id,customerId:customer.id,type:'DINE_IN',contactName:'QA15',contactPhone:'0901234567',tableId,subtotal:0,totalAmount:0}});
      await rejects(()=>write('table',{...tableInput(),status:'INACTIVE'},tableId,s.tables.find(t=>t.id===tableId)!.version),'CONFIG_IN_USE');
      await rejects(()=>write('area',{...areaInput(),isActive:false},areaId,s.areas.find(a=>a.id===areaId)!.version),'CONFIG_IN_USE');
      await rejects(()=>write('closure',{areaId,startsAt:vn(new Date(Date.now()+90*86400000)),endsAt:vn(new Date(Date.now()+91*86400000)),reason:'QA15 protect overrunning dine-in'}),'CONFIG_IN_USE');
      await tx.order.update({where:{id:order.id},data:{status:'CANCELLED',version:{increment:1}}});
      const scheduled=await tx.order.create({data:{code:`QA15-${randomBytes(9).toString('hex')}`,createdById:customer.id,customerId:customer.id,type:'TAKEAWAY',contactName:'QA15',contactPhone:'0901234567',requestedReadyAt:new Date(startsAt),subtotal:0,totalAmount:0}});
      await rejects(()=>write('hours',s.hours.map(h=>({...h,isClosed:true}))),'CONFIG_IN_USE');
      await rejects(()=>write('closure',{areaId:null,startsAt:vn(new Date(+new Date(startsAt)-60000)),endsAt:vn(new Date(+new Date(startsAt)+60000)),reason:'QA15 protect pickup'}),'CONFIG_IN_USE');
      await tx.order.update({where:{id:scheduled.id},data:{status:'CANCELLED',version:{increment:1}}});
    });
    const app=createApp({logging:false,sessionService:session,restaurantConfigService:config,reservationService:booking});
    await check('Real JWT HTTP RBAC 401/403, STAFF read only, SQL role recheck prevents forged ADMIN',async()=>{
      const endpoint='/api/v1/restaurant-config';assert.equal((await request(app).get(endpoint)).status,401);
      for(const u of [admin,staff,customer]){const signed=await session.login({identifier:u.email!,password},context()),header={Authorization:`Bearer ${signed.accessToken}`};assert.equal((await request(app).get(endpoint).set(header)).status,u.roleCode==='CUSTOMER'?403:200);if(u!==admin)assert.equal((await request(app).post(`${endpoint}/areas`).set(header).send({})).status,403);}
      await rejects(()=>config.mutate({revision:s.revision,confirmed:true,reason:'Forged ADMIN claim',values:areaValues},'area',{...actor(customer),user:{...actor(customer).user,roleCode:'ADMIN'}},context()),'ROLE_FORBIDDEN');
    });
    await check('HTTP ADMIN writes require CSRF, strict body, valid hours and explicit approval',async()=>{
      const signed=await session.login({identifier:admin.email!,password},context()),agent=request.agent(app);
      assert.equal((await agent.post('/api/v1/restaurant-config/areas').set('Authorization',`Bearer ${signed.accessToken}`).send({})).status,403);
      const csrf=await agent.get('/api/v1/auth/csrf'),headers={Authorization:`Bearer ${signed.accessToken}`,Origin:local.WEB_ORIGIN??'http://localhost:5173','X-CSRF-Token':csrf.body.data.csrfToken};
      const body={revision:s.revision,confirmed:true,reason:'HTTP validation test',values:areaValues};
      assert.equal((await agent.post('/api/v1/restaurant-config/areas').set(headers).send({...body,confirmed:false})).status,400);
      assert.equal((await agent.put('/api/v1/restaurant-config/hours').set(headers).send({...body,values:s.hours.map(h=>({...h,closesAtLocal:'25:00'}))})).status,400);
      assert.equal((await agent.post('/api/v1/restaurant-config/areas').set(headers).send({...body,values:{...areaValues,code:`QA15-HTTP-${randomBytes(4).toString('hex')}`}})).status,201);s=await config.get(adminActor);
    });
    if(process.argv.includes('--browser')){const {restaurantConfigBrowser}=await import('./restaurant-config-browser.js');await restaurantConfigBrowser({app,origin:local.WEB_ORIGIN??'http://localhost:5173',apiUrl:local.VITE_API_URL??'http://localhost:3000/api/v1',adminEmail:admin.email!,customerEmail:customer.email!,password,areaCode:areaValues.code,check,read:()=>config.get(adminActor)});}
    throw rollback;
  },{isolationLevel:'Serializable',timeout:300000,maxWait:10000});}catch(e){if(e!==rollback)throw e;}
}catch(e){const code=typeof e==='object'&&e!==null&&'code'in e?String(e.code):'ASSERTION_FAILED';checks.push({name:stage,status:'FAIL',code});console.log(e instanceof assert.AssertionError?e.message:e instanceof Error?e.message:code);if(typeof e==='object'&&e!==null&&'diagnostics'in e)console.log(JSON.stringify(e.diagnostics));}
finally{
  try{await check('Rollback preserves every original config, booking/order and migration row; no QA15 users remain',async()=>{assert.deepEqual(await snapshot(),original);assert.equal(await db.user.count({where:{email:{startsWith:'qa15-'}}}),0);});}catch{checks.push({name:'Original preservation',status:'FAIL'});}
  await disconnectDatabase();await mkdir(root,{recursive:true});const report={finishedAt:new Date().toISOString(),pass:checks.filter(c=>c.status==='PASS').length,fail:checks.filter(c=>c.status==='FAIL').length,evidence,checks};await writeFile(`${root}/${process.argv.includes('--browser')?'config-report':'config-db-report'}.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({pass:report.pass,fail:report.fail}));if(report.fail)process.exitCode=1;
}

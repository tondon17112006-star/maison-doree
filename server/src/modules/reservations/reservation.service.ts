import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { requiresLivePolicies } from '../../deployment/staging.js';
import { getPrismaClient } from '../../config/prisma.js';
import { Prisma, type Reservation } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks, authTransaction } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import type { SessionActor } from '../session/session.types.js';
import { allocate, allowedTransition, blocking, cancelSchema, changeSchema, createSchema, dayLocks, interval, listSchema, readPolicy, slotSchema, staffCreateSchema, statusSchema, tableSchema, validateSlot, vnDay } from './reservation.rules.js';
import { z } from 'zod';

const missing = () => new AppError(404, 'RESERVATION_NOT_FOUND', 'Không tìm thấy đặt bàn.');
const stale = () => new AppError(409, 'RESERVATION_STALE', 'Đặt bàn đã thay đổi. Vui lòng tải lại.');
const full = () => new AppError(409, 'NO_TABLE_AVAILABLE', 'Không còn bàn phù hợp vào thời gian này. Vui lòng chọn khung giờ khác.');
const include = { area: { select: { id:true,name:true } }, tables:{ include:{table:{select:{id:true,code:true,capacity:true}}} }, histories:{orderBy:{createdAt:'asc' as const}} };
type Tx = Prisma.TransactionClient;
type Detail = Prisma.ReservationGetPayload<{include:typeof include}>;
function dto(row: Detail) { return { id:row.id,code:row.code,area:row.area,source:row.source,startsAt:row.startsAt.toISOString(),endsAt:row.endsAt.toISOString(),partySize:row.partySize,status:row.status,holdExpiresAt:row.holdExpiresAt?.toISOString() ?? null,contactName:row.contactName,contactPhone:row.contactPhone,note:row.note,version:row.version,cancellationReason:row.cancellationReason,tables:row.tables.map(v=>v.table),histories:row.histories.map(h=>({fromStatus:h.fromStatus,toStatus:h.toStatus,reason:h.reason,createdAt:h.createdAt.toISOString()})) }; }
export type ReservationDto = ReturnType<typeof dto>;
export function createReservationService(options: { db?:AuthDatabase; now?:()=>Date } = {}) {
  if ((options.db || options.now) && env.NODE_ENV !== 'test') throw new Error('Reservation injection requires NODE_ENV=test.');
  const database = () => options.db ?? getPrismaClient();
  const now = () => options.now?.() ?? new Date();
  // All supported writers acquire the coordinator BEFORE reading, then stable area/day locks.
  // This deliberately serializes a small restaurant's allocations across API/worker processes.
  const run = <T>(work:(tx:Tx)=>Promise<T>) => authTransaction(database(), async tx => { await acquireAuthLocks(tx,['reservation:write']); return work(tx); });
  const policy = async (tx:Tx) => readPolicy(await tx.restaurantSetting.findMany({where:{key:{startsWith:'booking.'}}}),requiresLivePolicies({ ...process.env, NODE_ENV: env.NODE_ENV }));
  async function identity(tx:Tx, actor:SessionActor, staff = false) {
    const user = await tx.user.findUnique({where:{id:actor.user.id}});
    if (!user || user.deletedAt || user.status !== 'ACTIVE' || (!user.emailVerifiedAt && !user.phoneVerifiedAt)) throw new AppError(403,'VERIFICATION_REQUIRED','Vui lòng xác minh tài khoản trước khi đặt bàn.');
    if (!['CUSTOMER','STAFF','ADMIN'].includes(user.roleCode) || (staff && user.roleCode==='CUSTOMER')) throw new AppError(403,'ROLE_FORBIDDEN','Bạn không có quyền thực hiện thao tác này.');
    return user;
  }
  async function load(tx:Tx,id:string,actor:SessionActor,version?:number) {
    const user = await identity(tx,actor); const row=await tx.reservation.findUnique({where:{id}});
    if (!row || (user.roleCode==='CUSTOMER' && row.customerId!==user.id)) throw missing();
    if (version!==undefined && row.version!==version) throw stale();
    await acquireAuthLocks(tx,dayLocks(row.areaId,row.occupiedFrom,row.occupiedUntil)); return row;
  }
  async function event(tx:Tx,row:Reservation,from:string|null,reason:string,actorId:string|null) {
    await tx.reservationStatusHistory.create({data:{reservationId:row.id,actorId,fromStatus:from,toStatus:row.status,reason}});
    await tx.auditLog.create({data:{actorId,action:'RESERVATION.CHANGE',entityType:'Reservation',entityId:row.id,beforeJson:JSON.stringify({status:from}),afterJson:JSON.stringify({status:row.status,version:row.version,startsAt:row.startsAt,endsAt:row.endsAt,areaId:row.areaId,partySize:row.partySize}),reason,correlationId:randomUUID()}});
    await tx.outboxEvent.create({data:{aggregateType:'Reservation',aggregateId:row.id,eventType:'RESERVATION_CHANGED',payload:JSON.stringify({reservationId:row.id,status:row.status,version:row.version}),availableAt:now()}});
  }
  async function expire(tx:Tx, id?:string) {
    const rows=await tx.reservation.findMany({where:{...(id?{id}:{}),status:'PENDING',holdExpiresAt:{lte:now()},orders:{none:{status:{not:'CANCELLED'}}}},orderBy:{id:'asc'},take:100});
    for(const row of rows) {
      await acquireAuthLocks(tx,dayLocks(row.areaId,row.occupiedFrom,row.occupiedUntil));
      const changed=await tx.reservation.updateMany({where:{id:row.id,version:row.version,status:'PENDING',holdExpiresAt:{lte:now()}},data:{status:'CANCELLED',cancellationReason:'HOLD_EXPIRED',version:{increment:1}}});
      if(changed.count) await event(tx,{...row,status:'CANCELLED',version:row.version+1},'PENDING','HOLD_EXPIRED',null);
    }
    return rows.length;
  }
  async function free(tx:Tx,areaId:string,window:ReturnType<typeof interval>,exclude?:string) {
    const area=await tx.diningArea.findFirst({where:{id:areaId,isActive:true,deletedAt:null}}); if(!area) throw new AppError(400,'AREA_UNAVAILABLE','Khu vực chưa sẵn sàng nhận đặt bàn.');
    const closure=await tx.restaurantClosure.findFirst({where:{OR:[{areaId:null},{areaId}],startsAt:{lt:window.occupiedUntil},endsAt:{gt:window.occupiedFrom}}}); if(closure) return [];
    const used=await tx.reservationTable.findMany({where:{occupiedFrom:{lt:window.occupiedUntil},occupiedUntil:{gt:window.occupiedFrom},reservation:{status:{in:blocking},...(exclude?{id:{not:exclude}}:{})}},select:{tableId:true}});
    return tx.restaurantTable.findMany({where:{areaId,status:'ACTIVE',deletedAt:null,id:{notIn:used.map(v=>v.tableId)}},orderBy:[{capacity:'asc'},{code:'asc'}]});
  }
  const detail = async(tx:Tx,id:string) => dto(await tx.reservation.findUniqueOrThrow({where:{id},include}));
  async function create(raw:unknown,actor:SessionActor,key:string,staff:boolean) {
    const input=staff?staffCreateSchema.parse(raw):{...createSchema.parse(raw),source:'WEB' as const,customerId:actor.user.id}; const idempotency=z.uuid().parse(key).toLowerCase();
    const normalized={...input,areaId:input.areaId.toLowerCase(),startsAt:new Date(input.startsAt).toISOString()};
    const requestHash=createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
    const result=await run(async tx=>{
      const user=await identity(tx,actor,staff); if(!staff && user.roleCode!=='CUSTOMER') throw new AppError(403,'ROLE_FORBIDDEN','Chức năng này dành cho khách hàng.');
      await expire(tx); const p=await policy(tx); const scope=staff?'reservation:staff:create':'reservation:create'; const actorKey=user.id.toLowerCase();
      const old=await tx.idempotencyRecord.findUnique({where:{scope_actorKey_key:{scope,actorKey,key:idempotency}}});
      if(old) { if(old.requestHash!==requestHash) return new AppError(409,'IDEMPOTENCY_CONFLICT','Mã thao tác đã dùng cho nội dung khác.'); if(old.expiresAt<=now()) return new AppError(409,'IDEMPOTENCY_EXPIRED','Mã thao tác đã hết hạn. Vui lòng tải lại trước khi tạo yêu cầu mới.'); return JSON.parse(old.responseBody!) as ReservationDto; }
      const window=interval(new Date(input.startsAt),p); const source=input.source;
      validateSlot(window.startsAt,window.endsAt,input.partySize,p,now(),await tx.restaurantHour.findMany(),source==='WALK_IN');
      await acquireAuthLocks(tx,dayLocks(input.areaId,window.occupiedFrom,window.occupiedUntil));
      const tables=allocate(await free(tx,input.areaId,window),input.partySize); if(!tables.length) return full();
      const customerId=staff?(input.customerId ?? null):user.id;
      if(customerId) { const customer=await tx.user.findFirst({where:{id:customerId,roleCode:'CUSTOMER',status:'ACTIVE',deletedAt:null}}); if(!customer) throw new AppError(400,'CUSTOMER_INVALID','Khách hàng chưa hợp lệ.'); }
      const row=await tx.reservation.create({data:{code:`MD-${vnDay(window.startsAt).replaceAll('-','')}-${randomBytes(5).toString('hex').toUpperCase()}`,customerId,createdById:user.id,areaId:input.areaId,source,...window,partySize:input.partySize,contactName:input.contactName,contactPhone:input.contactPhone,note:input.note??null,status:'PENDING',holdExpiresAt:new Date(+now()+p.pendingMinutes*60000),tables:{create:tables.map(t=>({tableId:t.id,occupiedFrom:window.occupiedFrom,occupiedUntil:window.occupiedUntil}))}}});
      await event(tx,row,null,'CREATED',user.id); const response=await detail(tx,row.id);
      await tx.idempotencyRecord.create({data:{actorId:user.id,actorKey,scope,key:idempotency,requestHash,status:'COMPLETED',responseStatus:201,responseBody:JSON.stringify(response),expiresAt:new Date(+now()+p.idempotencyHours*3600000)}}); return response;
    }); if(result instanceof AppError) throw result; return result;
  }
  async function mutation(id:string,actor:SessionActor,version:number,work:(tx:Tx,row:Reservation)=>Promise<void>) {
    const result=await run(async tx=> { await load(tx,id,actor); await expire(tx,id); const row=await load(tx,id,actor); if(row.version!==version) return stale(); if(row.status==='PENDING'&&row.holdExpiresAt&&row.holdExpiresAt<=now())return new AppError(409,'HOLD_EXPIRED','Yêu cầu đã hết thời gian giữ chỗ; cần xử lý đơn liên quan.'); await work(tx,row); return detail(tx,id); });
    if(result instanceof AppError) throw result; return result;
  }
  async function canChange(tx:Tx,row:Reservation,actor:SessionActor,reason?:string) {
    if(!['PENDING','CONFIRMED'].includes(row.status)) throw new AppError(409,'RESERVATION_STATE_INVALID','Không thể sửa hoặc hủy đặt bàn ở trạng thái này.');
    const user=await identity(tx,actor); const p=await policy(tx);
    if(user.roleCode==='CUSTOMER' && +row.startsAt-+now()<p.changeCutoffMinutes*60000) throw new AppError(409,'CHANGE_CUTOFF','Đã quá thời hạn thay đổi hoặc hủy đặt bàn.');
    if(user.roleCode!=='CUSTOMER' && !reason) throw new AppError(400,'REASON_REQUIRED','Nhân viên cần ghi lý do điều chỉnh.');
    if(await tx.order.count({where:{reservationId:row.id,status:{not:'CANCELLED'}}})) throw new AppError(409,'RESERVATION_HAS_ORDER','Cần xử lý đơn món liên quan trước khi thay đổi đặt bàn.');
  }
  return {
    expire:()=>run(tx=>expire(tx)),
    options:()=>run(async tx=>({policy:await policy(tx),hours:await tx.restaurantHour.findMany({orderBy:{dayOfWeek:'asc'}}),areas:await tx.diningArea.findMany({where:{isActive:true,deletedAt:null},select:{id:true,name:true,description:true},orderBy:{sortOrder:'asc'}})})),
    async availability(raw:unknown) { const q=slotSchema.parse(raw); return run(async tx=>{ await expire(tx); const p=await policy(tx); const window=interval(new Date(q.startsAt),p); validateSlot(window.startsAt,window.endsAt,q.partySize,p,now(),await tx.restaurantHour.findMany()); const areas=await tx.diningArea.findMany({where:{isActive:true,deletedAt:null,...(q.areaId?{id:q.areaId}:{})},orderBy:{sortOrder:'asc'}}); const data=[]; for(const a of areas){ await acquireAuthLocks(tx,dayLocks(a.id,window.occupiedFrom,window.occupiedUntil)); const tables=allocate(await free(tx,a.id,window),q.partySize); data.push({areaId:a.id,name:a.name,available:tables.length>0,tableCount:tables.length}); } return {data,startsAt:window.startsAt.toISOString(),endsAt:window.endsAt.toISOString(),advisory:true}; }); },
    create:(raw:unknown,actor:SessionActor,key:string)=>create(raw,actor,key,false),
    staffCreate:(raw:unknown,actor:SessionActor,key:string)=>create(raw,actor,key,true),
    async detail(id:string,actor:SessionActor) { return run(async tx=>{ await load(tx,id,actor); await expire(tx,id); return detail(tx,id); }); },
    async list(raw:unknown,actor:SessionActor,staff=false) { const q=listSchema.parse(raw); return run(async tx=>{ const user=await identity(tx,actor,staff); await expire(tx); const from=q.date??q.from,to=q.date??q.to; const where:Prisma.ReservationWhereInput={...(!staff?{customerId:user.id}:{}),...(q.status?{status:q.status}:{}),...(q.areaId?{areaId:q.areaId}:{}),...(from||to?{startsAt:{...(from?{gte:new Date(`${from}T00:00:00+07:00`)}:{}),...(to?{lt:new Date(+new Date(`${to}T00:00:00+07:00`)+86400000)}:{})}}:{}),...(q.q?{OR:[{code:{contains:q.q}},{contactName:{contains:q.q}},{contactPhone:{contains:q.q}}]}:{})}; return {data:(await tx.reservation.findMany({where,include,orderBy:[{startsAt:'desc'},{id:'asc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize})).map(dto),total:await tx.reservation.count({where}),page:q.page,pageSize:q.pageSize}; }); },
    async cancel(id:string,raw:unknown,actor:SessionActor) {const input=cancelSchema.parse(raw);return mutation(id,actor,input.version,async(tx,row)=>{await canChange(tx,row,actor,input.reason);const updated=await tx.reservation.update({where:{id},data:{status:'CANCELLED',cancellationReason:input.reason,version:{increment:1}}});await event(tx,updated,row.status,input.reason,actor.user.id);});},
    async change(id:string,raw:unknown,actor:SessionActor) {const input=changeSchema.parse(raw);return mutation(id,actor,input.version,async(tx,row)=>{await canChange(tx,row,actor,input.reason);const p=await policy(tx),areaId=input.areaId??row.areaId,partySize=input.partySize??row.partySize,window=interval(input.startsAt?new Date(input.startsAt):row.startsAt,p);validateSlot(window.startsAt,window.endsAt,partySize,p,now(),await tx.restaurantHour.findMany());await acquireAuthLocks(tx,dayLocks(areaId,window.occupiedFrom,window.occupiedUntil));const tables=allocate(await free(tx,areaId,window,id),partySize);if(!tables.length)throw full();await tx.reservationTable.deleteMany({where:{reservationId:id}});const updated=await tx.reservation.update({where:{id},data:{...window,areaId,partySize,...(input.note!==undefined?{note:input.note}:{}),version:{increment:1},tables:{create:tables.map(t=>({tableId:t.id,occupiedFrom:window.occupiedFrom,occupiedUntil:window.occupiedUntil}))}}});await event(tx,updated,row.status,input.reason??'RESCHEDULED',actor.user.id);});},
    async status(id:string,raw:unknown,actor:SessionActor) {const input=statusSchema.parse(raw);return mutation(id,actor,input.version,async(tx,row)=>{await identity(tx,actor,true);if(row.status!==input.expectedStatus)throw stale();if(!allowedTransition(row.status,input.status))throw new AppError(409,'RESERVATION_STATE_INVALID','Không thể chuyển trạng thái này.');if(input.status==='COMPLETED'&&await tx.order.count({where:{reservationId:id,status:{notIn:['COMPLETED','CANCELLED']}}}))throw new AppError(409,'RESERVATION_HAS_OPEN_ORDER','Cần xử lý các đơn tại bàn trước khi kết thúc lượt.');if(['CANCELLED','NO_SHOW'].includes(input.status)&&!input.reason)throw new AppError(400,'REASON_REQUIRED','Cần ghi lý do từ chối, hủy hoặc vắng mặt.');if(input.status==='CANCELLED')await canChange(tx,row,actor,input.reason);if((input.status==='SEATED'||input.status==='NO_SHOW')&&+now()<+row.startsAt)throw new AppError(409,'TOO_EARLY','Chưa đến giờ nhận bàn.');if(input.status==='SEATED'&&+now()>=+row.endsAt)throw new AppError(409,'RESERVATION_ENDED','Đã hết thời gian nhận bàn.');const updated=await tx.reservation.update({where:{id},data:{status:input.status,...(input.status==='CANCELLED'?{cancellationReason:input.reason!}:{}),version:{increment:1}}});await event(tx,updated,row.status,input.reason??input.status,actor.user.id);});},
    async table(id:string,raw:unknown,actor:SessionActor) {const input=tableSchema.parse(raw);return mutation(id,actor,input.version,async(tx,row)=>{await identity(tx,actor,true);await canChange(tx,row,actor,input.reason);const tables=await free(tx,row.areaId,row,id);const table=tables.find(t=>t.id.toLowerCase()===input.tableId.toLowerCase());if(!table||table.capacity<row.partySize||table.minPartySize>row.partySize)throw full();await tx.reservationTable.deleteMany({where:{reservationId:id}});const updated=await tx.reservation.update({where:{id},data:{version:{increment:1},tables:{create:{tableId:table.id,occupiedFrom:row.occupiedFrom,occupiedUntil:row.occupiedUntil}}}});await event(tx,updated,row.status,input.reason,actor.user.id);});},
  };
}
export type ReservationService=ReturnType<typeof createReservationService>;

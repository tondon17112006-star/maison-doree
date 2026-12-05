import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import type { SessionActor } from '../session/session.types.js';
import { exactMoney } from '../orders/order.repository.js';
import { cashEvent,createCashIntent,financialTransaction } from './cash.domain.js';
import { createGateway,paymentDigest } from './payment.providers.js';
const amountSchema=z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const confirmCashSchema=z.object({version:z.number().int().positive(),amountReceived:amountSchema,collected:z.literal(true),note:z.string().trim().min(8).max(1000).refine(v=>!/[<>]/.test(v)),collectionContext:z.enum(['RESTAURANT','HANDOVER'])}).strict();
const requestSchema=z.object({method:z.enum(['CASH','VNPAY','MOMO'])}).strict();
const missing=()=>new AppError(404,'PAYMENT_NOT_FOUND','Không tìm thấy thanh toán.');
export function createCashService(options:{db?:AuthDatabase}={}){
 if(options.db&&env.NODE_ENV!=='test')throw new Error('Cash test database injection requires NODE_ENV=test.');
 const run=<T>(work:(tx:Prisma.TransactionClient)=>Promise<T>)=>financialTransaction(options.db??getPrismaClient(),work);
 async function authorize(tx:Prisma.TransactionClient,orderId:string,actor:SessionActor,staff=false){const user=await tx.user.findUnique({where:{id:actor.user.id}});if(!user||user.deletedAt||user.status!=='ACTIVE'||(!user.emailVerifiedAt&&!user.phoneVerifiedAt))throw new AppError(401,'UNAUTHORIZED','Phiên tài khoản không còn hợp lệ.');if(!['CUSTOMER','STAFF','ADMIN'].includes(user.roleCode)||(staff&&!['STAFF','ADMIN'].includes(user.roleCode)))throw new AppError(403,'ROLE_FORBIDDEN','Chỉ STAFF/ADMIN được xác nhận thu tiền.');const order=await tx.order.findUnique({where:{id:orderId}});if(!order||(user.roleCode==='CUSTOMER'&&order.customerId?.toLowerCase()!==user.id.toLowerCase()))throw missing();return order;}
 async function dto(tx:Prisma.TransactionClient,id:string){const r=await tx.payment.findUniqueOrThrow({where:{id},include:{evidence:{include:{confirmedBy:{select:{id:true,fullName:true}}},orderBy:{confirmedAt:'asc'}},events:{select:{id:true,resultCode:true,processedAt:true},orderBy:{receivedAt:'asc'}}}});return{id:r.id,orderId:r.orderId,method:r.method,status:r.status,amount:(await exactMoney(tx,'Payments',[id])).get(id.toLowerCase())!.amount!,currency:r.currency,merchantReference:r.merchantReference,paidAt:r.paidAt?.toISOString()??null,createdAt:r.createdAt.toISOString(),version:r.version,failureCode:r.failureCode,evidence:r.evidence.map(e=>({id:e.id,confirmedBy:e.confirmedBy,confirmedAt:e.confirmedAt.toISOString(),note:e.note})),events:r.events.map(e=>({id:e.id,code:e.resultCode,at:e.processedAt?.toISOString()??null}))};}
 async function idempotency(tx:Prisma.TransactionClient,actor:SessionActor,scope:string,key:string,hash:string){const record=await tx.idempotencyRecord.findUnique({where:{scope_actorKey_key:{scope,actorKey:actor.user.id.toLowerCase(),key}}});if(!record)return null;if(record.requestHash!==hash)throw new AppError(409,'IDEMPOTENCY_CONFLICT','Mã thao tác đã dùng cho nội dung khác.');if(record.expiresAt<=new Date())throw new AppError(409,'IDEMPOTENCY_EXPIRED','Mã thao tác đã hết hạn. Vui lòng kiểm tra lịch sử thanh toán.');return JSON.parse(record.responseBody!) as {id:string};}
 async function remember(tx:Prisma.TransactionClient,actor:SessionActor,scope:string,key:string,hash:string,id:string){await tx.idempotencyRecord.create({data:{actorId:actor.user.id,actorKey:actor.user.id.toLowerCase(),scope,key,requestHash:hash,status:'COMPLETED',responseStatus:200,responseBody:JSON.stringify({id}),expiresAt:new Date(Date.now()+48*3600000)}});}
 return{
  methods:()=>[{method:'CASH',enabled:true,status:'AVAILABLE',missingVariables:[]},...createGateway().status().map(m=>({...m,enabled:false,status:m.enabled?'BLOCKED_SANDBOX_NOT_VERIFIED':m.status}))],
  async list(orderId:string,actor:SessionActor){return run(async tx=>{await authorize(tx,orderId,actor);const rows=await tx.payment.findMany({where:{orderId},orderBy:[{createdAt:'desc'},{id:'asc'}]});const data=[];for(const row of rows)data.push(await dto(tx,row.id));return data;});},
  async detail(id:string,actor:SessionActor){return run(async tx=>{const p=await tx.payment.findUnique({where:{id}});if(!p)throw missing();await authorize(tx,p.orderId,actor);return dto(tx,id);});},
  async request(orderId:string,raw:unknown,actor:SessionActor,keyRaw:string){const input=requestSchema.parse(raw),key=z.uuid().parse(keyRaw).toLowerCase();if(input.method!=='CASH'){const provider=createGateway().status().find(m=>m.method===input.method)!;throw new AppError(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','Phương thức online đang chờ cấu hình và nghiệm thu sandbox.',{missingVariables:provider.missingVariables});}const hash=paymentDigest({orderId:orderId.toLowerCase(),method:input.method}),scope='payment:cash-request';return run(async tx=>{const order=await authorize(tx,orderId,actor),old=await idempotency(tx,actor,scope,key,hash);if(old)return dto(tx,old.id);const payment=await createCashIntent(tx,order,actor.user.id);if(!payment)throw new AppError(409,'PAYMENT_NOT_REQUIRED','Đơn không phát sinh tiền phải thanh toán.');await remember(tx,actor,scope,key,hash,payment.id);return dto(tx,payment.id);});},
  async confirm(id:string,raw:unknown,actor:SessionActor,keyRaw:string){const input=confirmCashSchema.parse(raw),key=z.uuid().parse(keyRaw).toLowerCase(),scope='payment:cash-confirm',hash=paymentDigest({id:id.toLowerCase(),...input});return run(async tx=>{
    const payment=await tx.payment.findUnique({where:{id}});if(!payment)throw missing();const order=await authorize(tx,payment.orderId,actor,true),old=await idempotency(tx,actor,scope,key,hash);if(old)return dto(tx,old.id);
    if(payment.method!=='CASH')throw new AppError(409,'CASH_ONLY','Không được xác nhận thủ công thanh toán online.');
    if(payment.status!=='PENDING'||payment.version!==input.version)throw new AppError(409,'PAYMENT_STALE','Thanh toán đã được xử lý hoặc thay đổi. Vui lòng tải lại.');
    if(['CANCELLED','COMPLETED'].includes(order.status))throw new AppError(409,'ORDER_NOT_PAYABLE','Đơn không còn nhận thu tiền.');
    const amount=(await exactMoney(tx,'Payments',[id])).get(id.toLowerCase())!.amount!,total=(await exactMoney(tx,'Orders',[order.id])).get(order.id.toLowerCase())!.totalAmount!;
    if(amount!==total||input.amountReceived!==amount||BigInt(amount)<=0n)throw new AppError(400,'CASH_AMOUNT_MISMATCH','Tiền thực thu phải đúng số tiền của đơn do máy chủ xác định.');
    if(input.collectionContext!==(order.type==='DELIVERY'?'HANDOVER':'RESTAURANT'))throw new AppError(400,'CASH_CONTEXT_INVALID','Nơi thu tiền chưa phù hợp hình thức nhận món.');
    if(await tx.payment.count({where:{orderId:order.id,id:{not:id},OR:[{status:{in:['SUCCEEDED','REFUNDED','PROCESSING']}},{status:'PENDING',method:{not:'CASH'}}]}}))throw new AppError(409,'PAYMENT_RECONCILIATION_REQUIRED','Đơn đã có khoản thu hoặc giao dịch cần đối soát.');
    const redemption=await tx.promotionRedemption.findUnique({where:{orderId:order.id}});
    if(redemption&&(redemption.state==='RELEASED'||(order.status==='PENDING'&&redemption.expiresAt&&redemption.expiresAt<=new Date())))throw new AppError(409,'PROMOTION_HOLD_EXPIRED','Ưu đãi của đơn không còn được giữ. Kiểm tra lại đơn trước khi thu tiền.');
    const paidAt=new Date(),receipt=`CASH-${randomUUID()}`;
    const changed=await tx.payment.updateMany({where:{id,method:'CASH',status:'PENDING',version:input.version},data:{status:'SUCCEEDED',paidAt,providerTransactionId:receipt,version:{increment:1}}});if(changed.count!==1)throw new AppError(409,'PAYMENT_STALE','Thanh toán đã được xử lý.');
    await tx.manualPaymentEvidence.create({data:{paymentId:id,confirmedById:actor.user.id,confirmedAt:paidAt,note:`${input.collectionContext} | ${receipt} | ${input.note}`}});
    if(redemption?.state==='RESERVED'){await tx.promotionRedemption.update({where:{id:redemption.id},data:{state:'REDEEMED',redeemedAt:paidAt,expiresAt:null}});await tx.promotion.update({where:{id:redemption.promotionId},data:{reservedCount:{decrement:1},redeemedCount:{increment:1},version:{increment:1}}});}
    const row=await tx.payment.findUniqueOrThrow({where:{id}});await cashEvent(tx,row,actor.user.id,'CASH_COLLECTED',amount,input.note);await remember(tx,actor,scope,key,hash,id);return dto(tx,id);
  });},
 };
}
export type CashService=ReturnType<typeof createCashService>;

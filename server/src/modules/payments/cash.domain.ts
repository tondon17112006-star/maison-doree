import { randomUUID } from 'node:crypto';
import { Prisma,type Order,type Payment } from '../../generated/prisma/client.js';
import { AppError } from '../../middlewares/error-handler.js';
import { acquireAuthLocks,authTransaction } from '../auth/auth.repository.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { exactMoney } from '../orders/order.repository.js';
import { paymentDigest } from './payment.providers.js';
export const financialTransaction=<T>(db:AuthDatabase,work:(tx:Prisma.TransactionClient)=>Promise<T>)=>authTransaction(db,async tx=>{await acquireAuthLocks(tx,['reservation:write']);await acquireAuthLocks(tx,['order:write']);return work(tx);});
export async function cashEvent(tx:Prisma.TransactionClient,row:Payment,actorId:string|null,action:string,amount:string,reason:string){
  const payload={paymentId:row.id,orderId:row.orderId,status:row.status,amount};
  await tx.paymentEvent.create({data:{paymentId:row.id,provider:'CASH',externalEventKey:`${action}:${row.id}`,payloadHash:paymentDigest(payload),safePayload:JSON.stringify(payload),verificationStatus:'PROCESSED',processedAt:new Date(),resultCode:action}});
  await tx.auditLog.create({data:{actorId,action:`PAYMENT.${action}`,entityType:'Payment',entityId:row.id,afterJson:JSON.stringify(payload),reason,correlationId:randomUUID()}});
  await tx.outboxEvent.create({data:{aggregateType:'Payment',aggregateId:row.id,eventType:'PAYMENT_CHANGED',payload:JSON.stringify({paymentId:row.id,orderId:row.orderId,status:row.status,version:row.version})}});
}
export async function createCashIntent(tx:Prisma.TransactionClient,order:Order,actorId:string){
  const amount=(await exactMoney(tx,'Orders',[order.id])).get(order.id.toLowerCase())!.totalAmount!;
  if(BigInt(amount)===0n)return null;
  if(['CANCELLED','COMPLETED'].includes(order.status))throw new AppError(409,'ORDER_NOT_PAYABLE','Đơn không còn nhận thanh toán.');
  const rows=await tx.payment.findMany({where:{orderId:order.id}});
  if(rows.some(r=>r.status==='SUCCEEDED'||r.status==='REFUNDED'))throw new AppError(409,'PAYMENT_ALREADY_COLLECTED','Đơn đã có khoản thu; cần kiểm tra lịch sử thanh toán.');
  if(rows.some(r=>r.status==='PROCESSING'||(r.status==='PENDING'&&r.method!=='CASH')))throw new AppError(409,'PAYMENT_RECONCILIATION_REQUIRED','Đơn có giao dịch cần đối soát trước khi đổi phương thức.');
  const existing=rows.find(r=>r.method==='CASH'&&r.status==='PENDING');if(existing)return existing;
  const id=randomUUID();await tx.$executeRaw`INSERT INTO dbo.Payments(id,orderId,method,status,amount,merchantReference,updatedAt) VALUES(${id},${order.id},N'CASH',N'PENDING',CAST(${amount} AS decimal(18,0)),${`CASH-${randomUUID()}`},SYSUTCDATETIME())`;
  const row=await tx.payment.findUniqueOrThrow({where:{id}});await cashEvent(tx,row,actorId,'CASH_REQUESTED',amount,'Khách chọn thanh toán tiền mặt; chưa thu tiền.');return row;
}
export async function cancelPendingCash(tx:Prisma.TransactionClient,orderId:string,actorId:string|null,reason:string){
  const rows=await tx.payment.findMany({where:{orderId,method:'CASH',status:'PENDING'}}),amounts=await exactMoney(tx,'Payments',rows.map(r=>r.id));
  for(const row of rows){const changed=await tx.payment.update({where:{id:row.id},data:{status:'CANCELLED',failureCode:'ORDER_CANCELLED',version:{increment:1}}});await cashEvent(tx,changed,actorId,'CASH_CANCELLED',amounts.get(row.id.toLowerCase())!.amount!,reason);}
}

import { Prisma } from '../../generated/prisma/client.js';
const columns={Orders:['subtotal','discountAmount','taxAmount','serviceFeeAmount','deliveryFeeAmount','totalAmount'],OrderItems:['unitPrice','lineSubtotal','lineDiscount','lineTax','lineTotal'],Promotions:['discountValue','maxDiscountAmount','minimumOrderAmount'],Payments:['amount']} as const;
export async function exactMoney(tx:Prisma.TransactionClient,table:keyof typeof columns,ids:string[]){
  if(!ids.length)return new Map<string,Record<string,string|null>>();
  const select=Prisma.raw(columns[table].map(c=>`CONVERT(varchar(32),[${c}]) AS [${c}]`).join(','));
  const rows=await tx.$queryRaw<Array<{id:string}&Record<string,string|null>>>(Prisma.sql`SELECT id,${select} FROM ${Prisma.raw(`dbo.[${table}]`)} WHERE id IN (${Prisma.join(ids)})`);
  return new Map(rows.map(r=>[r.id.toLowerCase(),r]));
}
export async function insertOrder(tx:Prisma.TransactionClient,o:{id:string;code:string;customerId:string;createdById:string;type:string;reservationId:string|null;tableId:string|null;contactName:string;contactPhone:string;deliveryAddress:string|null;deliveryNote:string|null;requestedReadyAt:Date|null;subtotal:string;discountAmount:string;taxAmount:string;serviceFeeAmount:string;deliveryFeeAmount:string;totalAmount:string;taxBasisPoints:number;serviceFeeBasisPoints:number}){
  await tx.$executeRaw`INSERT INTO dbo.Orders (id,code,customerId,createdById,type,reservationId,tableId,contactName,contactPhone,deliveryAddress,deliveryNote,requestedReadyAt,subtotal,discountAmount,taxAmount,serviceFeeAmount,deliveryFeeAmount,totalAmount,taxBasisPoints,serviceFeeBasisPoints,updatedAt)
  VALUES (${o.id},${o.code},${o.customerId},${o.createdById},${o.type},${o.reservationId},${o.tableId},${o.contactName},${o.contactPhone},${o.deliveryAddress},${o.deliveryNote},${o.requestedReadyAt},CAST(${o.subtotal} AS decimal(18,0)),CAST(${o.discountAmount} AS decimal(18,0)),CAST(${o.taxAmount} AS decimal(18,0)),CAST(${o.serviceFeeAmount} AS decimal(18,0)),CAST(${o.deliveryFeeAmount} AS decimal(18,0)),CAST(${o.totalAmount} AS decimal(18,0)),${o.taxBasisPoints},${o.serviceFeeBasisPoints},SYSUTCDATETIME())`;
}
export async function insertLine(tx:Prisma.TransactionClient,o:{id:string;orderId:string;menuItemId:string;name:string;quantity:number;note:string|null;unitPrice:string;lineSubtotal:string;lineDiscount:string;lineTax:string;lineTotal:string}){
  await tx.$executeRaw`INSERT INTO dbo.OrderItems(id,orderId,menuItemId,itemNameSnapshot,quantity,note,unitPrice,lineSubtotal,lineDiscount,lineTax,lineTotal) VALUES(${o.id},${o.orderId},${o.menuItemId},${o.name},${o.quantity},${o.note},CAST(${o.unitPrice} AS decimal(18,0)),CAST(${o.lineSubtotal} AS decimal(18,0)),CAST(${o.lineDiscount} AS decimal(18,0)),CAST(${o.lineTax} AS decimal(18,0)),CAST(${o.lineTotal} AS decimal(18,0)))`;
}

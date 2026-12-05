import { z } from 'zod';
import { authenticatedApi } from './session';
import { orderRequest } from './orders';
const payment=z.object({id:z.uuid(),orderId:z.uuid(),method:z.string(),status:z.string(),amount:z.string().regex(/^\d{1,18}$/),currency:z.string(),merchantReference:z.string(),paidAt:z.string().nullable(),createdAt:z.string(),version:z.number(),failureCode:z.string().nullable(),evidence:z.array(z.object({id:z.uuid(),confirmedBy:z.object({id:z.uuid(),fullName:z.string()}),confirmedAt:z.string(),note:z.string()})),events:z.array(z.object({id:z.uuid(),code:z.string().nullable(),at:z.string().nullable()}))});
export type CashPayment=z.infer<typeof payment>;
export const getPaymentMethods=async()=>z.object({data:z.array(z.object({method:z.string(),enabled:z.boolean(),status:z.string(),missingVariables:z.array(z.string())}))}).parse((await authenticatedApi.get('/payments/methods')).data).data;
export const getOrderPayments=async(orderId:string)=>z.object({data:z.array(payment)}).parse((await authenticatedApi.get(`/orders/${orderId}/payments`)).data).data;
export const requestCash=async(orderId:string,key:string)=>payment.parse((await orderRequest(`/orders/${orderId}/payments`,{method:'CASH'},{'Idempotency-Key':key})).data.data);
export const confirmCash=async(row:CashPayment,values:{amountReceived:string;note:string;collected:true;collectionContext:'RESTAURANT'|'HANDOVER'},key:string)=>payment.parse((await orderRequest(`/staff/payments/${row.id}/confirm`,{...values,version:row.version},{'Idempotency-Key':key})).data.data);

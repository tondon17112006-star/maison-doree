import { z } from 'zod';
import axios from 'axios';
import { authenticatedApi,csrfHeaders } from './session';
import type { CartLine } from './cart';
const amount=z.string().regex(/^\d{1,18}$/);
export const orderTypes=['DINE_IN','TAKEAWAY','DELIVERY'] as const;
export type OrderType=typeof orderTypes[number];
export const typeLabels={DINE_IN:'Tại bàn',TAKEAWAY:'Mang đi',DELIVERY:'Giao hàng'};
export const statusLabels:Record<string,string>={PENDING:'Chờ xác nhận',CONFIRMED:'Đã xác nhận',PREPARING:'Đang chế biến',READY:'Sẵn sàng',SERVED:'Đã phục vụ',OUT_FOR_DELIVERY:'Đang giao hàng',COMPLETED:'Hoàn tất',CANCELLED:'Đã hủy'};
export const paymentLabels:Record<string,string>={UNPAID:'Chưa thanh toán',PENDING:'Chờ đối soát thanh toán',PARTIALLY_PAID:'Chưa thanh toán đủ',PAID:'Đã thanh toán',REFUNDED:'Đã hoàn tiền',NOT_REQUIRED:'Không phát sinh tiền thanh toán'};
const item=z.object({menuItemId:z.uuid(),name:z.string(),quantity:z.number(),note:z.string().nullable(),unitPrice:amount,lineSubtotal:amount,lineDiscount:amount.optional(),lineTax:amount.optional(),lineTotal:amount.optional(),available:z.boolean().optional()});
const totals={subtotal:amount,discountAmount:amount,taxAmount:amount,serviceFeeAmount:amount,deliveryFeeAmount:amount,totalAmount:amount};
const quoteSchema=z.object({...totals,type:z.enum(orderTypes),items:z.array(item),quoteHash:z.string().length(64),currency:z.literal('VND')});
export type OrderQuote=z.infer<typeof quoteSchema>;
const orderSchema=z.object({...totals,id:z.uuid(),code:z.string(),type:z.enum(orderTypes),status:z.string(),paymentStatus:z.string(),contactName:z.string(),contactPhone:z.string(),deliveryAddress:z.string().nullable(),deliveryNote:z.string().nullable(),requestedReadyAt:z.string().nullable(),reservationId:z.string().nullable(),tableId:z.string().nullable(),promotionCode:z.string().nullable(),version:z.number(),createdAt:z.string(),currency:z.string(),items:z.array(item),histories:z.array(z.object({fromStatus:z.string().nullable(),toStatus:z.string(),reason:z.string().nullable(),createdAt:z.string()}))});
export type FoodOrder=z.infer<typeof orderSchema>;
export type QuoteInput={type:OrderType;items:CartLine[];requestedReadyAt?:string;reservationId?:string;tableId?:string;promotionCode?:string;deliveryAddress?:{zoneId:string;ward:string;line:string};deliveryNote?:string};
export const cleanCartItems=(items:CartLine[])=>items.map(i=>({menuItemId:i.menuItemId,quantity:i.quantity,...(i.note?.trim()?{note:i.note.trim()}:{})}));
const optionsSchema=z.object({data:z.object({policy:z.object({taxBasisPoints:z.number(),serviceFeeBasisPoints:z.number(),deliveryFeeVnd:amount,maxQuantity:z.number(),maxLines:z.number(),minLeadMinutes:z.number(),maxAdvanceDays:z.number(),promotionHoldMinutes:z.number(),deliveryZones:z.array(z.object({id:z.string(),name:z.string()}))}),hours:z.array(z.object({dayOfWeek:z.number(),opensAtLocal:z.string(),closesAtLocal:z.string(),closesNextDay:z.boolean(),isClosed:z.boolean()}))})});
let csrfFlight:Promise<Record<string,string>>|null=null,csrfUntil=0;
async function orderCsrf(){if(!csrfFlight||Date.now()>=csrfUntil){csrfUntil=Date.now()+300000;csrfFlight=csrfHeaders().catch(e=>{csrfFlight=null;throw e;});}return csrfFlight;}
async function post(path:string,body:unknown,headers:Record<string,string>={},method:'POST'|'PATCH'='POST'){
  for(let attempt=0;;attempt++){try{return await authenticatedApi.request({url:path,method,data:body,headers:{...await orderCsrf(),...headers}});}catch(e){if(attempt===0&&axios.isAxiosError(e)&&e.response?.status===403&&(e.response.data as {error?:{code?:string}})?.error?.code==='CSRF_INVALID'){csrfFlight=null;continue;}throw e;}}
}
export const getOrderOptions=async()=>optionsSchema.parse((await authenticatedApi.get('/orders/options')).data).data;
export const quoteCart=async(items:CartLine[])=>z.object({data:z.object({items:z.array(item),subtotal:amount,valid:z.boolean()})}).parse((await post('/cart/quote',{items:cleanCartItems(items)})).data).data;
export const quoteOrder=async(input:QuoteInput)=>quoteSchema.parse((await post('/orders/quote',input)).data.data);
export const createFoodOrder=async(input:QuoteInput&{quoteHash:string;contactName:string;contactPhone:string;paymentMethod?:'CASH'},key:string)=>orderSchema.parse((await post('/orders',input,{'Idempotency-Key':key})).data.data);
export const getFoodOrder=async(id:string)=>orderSchema.parse((await authenticatedApi.get(`/orders/${id}`)).data.data);
export const listFoodOrders=async(query:Record<string,string|number>,staff=false)=>z.object({data:z.array(orderSchema),total:z.number(),page:z.number(),pageSize:z.number()}).parse((await authenticatedApi.get(staff?'/staff/orders':'/me/orders',{params:query})).data);
export const cancelFoodOrder=async(row:FoodOrder,reason:string)=>orderSchema.parse((await post(`/orders/${row.id}/cancel`,{reason,version:row.version})).data.data);
export const changeFoodOrderStatus=async(row:FoodOrder,status:string,reason?:string)=>orderSchema.parse((await post(`/staff/orders/${row.id}/status`,{status,expectedStatus:row.status,version:row.version,...(reason?{reason}:{})},{},'PATCH')).data.data);
export { post as orderRequest };

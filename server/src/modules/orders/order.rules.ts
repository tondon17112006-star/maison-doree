import { z } from 'zod';
import { AppError } from '../../middlewares/error-handler.js';
import { localInstant } from '../reservations/reservation.rules.js';

export const orderTypes=['DINE_IN','TAKEAWAY','DELIVERY'] as const;
export const orderStatuses=['PENDING','CONFIRMED','PREPARING','READY','SERVED','OUT_FOR_DELIVERY','COMPLETED','CANCELLED'] as const;
const text=(min:number,max:number)=>z.string().trim().min(min).max(max).refine(v=>!/[<>]/.test(v)&&![...v].some(c=>c.charCodeAt(0)<32&&!['\n','\r','\t'].includes(c)),'Không dùng thẻ HTML hoặc ký tự điều khiển.');
export const itemSchema=z.object({menuItemId:z.uuid().transform(v=>v.toLowerCase()),quantity:z.number().int().min(1).max(100),note:text(1,1000).optional()}).strict();
export const cartSchema=z.object({items:z.array(itemSchema).min(1).max(100)}).strict().refine(v=>new Set(v.items.map(i=>i.menuItemId)).size===v.items.length,'Mỗi món chỉ xuất hiện một lần.');
const fields=z.object({type:z.enum(orderTypes),items:z.array(itemSchema).min(1).max(100),promotionCode:z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,50}$/).optional(),reservationId:z.uuid().transform(v=>v.toLowerCase()).optional(),tableId:z.uuid().transform(v=>v.toLowerCase()).optional(),requestedReadyAt:localInstant.optional(),deliveryAddress:z.object({zoneId:text(1,80),ward:text(2,100),line:text(8,300)}).strict().optional(),deliveryNote:text(1,1000).optional()}).strict();
export const quoteSchema=fields.refine(v=>new Set(v.items.map(i=>i.menuItemId)).size===v.items.length,'Mỗi món chỉ xuất hiện một lần.');
export const checkoutSchema=fields.extend({paymentMethod:z.literal('CASH').optional(),quoteHash:z.string().regex(/^[a-f0-9]{64}$/),contactName:text(2,150),contactPhone:z.string().trim().transform(v=>v.replace(/[ .()-]/g,'').replace(/^0/,'+84')).pipe(z.string().regex(/^\+[1-9]\d{8,14}$/))}).strict().refine(v=>new Set(v.items.map(i=>i.menuItemId)).size===v.items.length,'Mỗi món chỉ xuất hiện một lần.');
export const listSchema=z.object({type:z.enum(orderTypes).optional(),status:z.enum(orderStatuses).optional(),q:text(1,100).optional(),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),page:z.coerce.number().int().positive().max(10000).default(1),pageSize:z.coerce.number().int().positive().max(50).default(10)}).strict().refine(v=>[v.from,v.to].every(d=>!d||(!Number.isNaN(Date.parse(d))&&new Date(d).toISOString().startsWith(d))),'Ngày chưa hợp lệ.');
export const statusSchema=z.object({status:z.enum(orderStatuses),expectedStatus:z.enum(orderStatuses),version:z.number().int().positive(),reason:text(1,500).optional()}).strict();
export const cancelSchema=z.object({version:z.number().int().positive(),reason:text(1,500)}).strict();
export const zoneSchema=z.object({id:text(1,80),name:text(2,150)}).strict();
const policySchema=z.object({taxBasisPoints:z.number().int().min(0).max(10000),serviceFeeBasisPoints:z.number().int().min(0).max(10000),maxQuantity:z.number().int().min(1).max(100),maxLines:z.number().int().min(1).max(100),minLeadMinutes:z.number().int().min(0).max(1440),maxAdvanceDays:z.number().int().min(1).max(90),idempotencyHours:z.number().int().min(1).max(168),promotionHoldMinutes:z.number().int().min(1).max(120),customerCancelStatus:z.literal('PENDING'),deliveryZones:z.array(zoneSchema).min(1).max(100),deliveryFeeVnd:z.string().regex(/^\d{1,18}$/)});
export type OrderPolicy=z.infer<typeof policySchema>;
export function readOrderPolicy(rows:Array<{key:string;value:string;isDemo:boolean}>,production=false):OrderPolicy{
  const data:Record<string,unknown>={};
  for(const key of Object.keys(policySchema.shape)){
    const setting=key==='deliveryFeeVnd'?'delivery.baseFeeVnd':`order.${key}`;
    const row=rows.find(v=>v.key===setting);let value:unknown;
    try{value=row?(JSON.parse(row.value) as {value:unknown}).value:undefined;}catch{/* reject invalid config */}
    if(key==='deliveryFeeVnd'&&typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)value=String(value);
    if(!row||(production&&row.isDemo))throw new AppError(503,'ORDER_POLICY_NOT_CONFIGURED',`Chưa cấu hình chính sách hợp lệ: ${setting}.`);
    data[key]=value;
  }
  const result=policySchema.safeParse(data);
  if(!result.success)throw new AppError(503,'ORDER_POLICY_NOT_CONFIGURED',`Chính sách chưa hợp lệ: order.${String(result.error.issues[0]?.path[0]??'settings')}.`);
  if(new Set(result.data.deliveryZones.map(v=>v.id)).size!==result.data.deliveryZones.length)throw new AppError(503,'ORDER_POLICY_NOT_CONFIGURED','Mã vùng giao hàng bị trùng.');
  return result.data;
}
export const maxVnd=999999999999999999n;
export function money(value:bigint){if(value<0n||value>maxVnd)throw new AppError(400,'ORDER_TOTAL_TOO_LARGE','Giá trị đơn vượt giới hạn VND.');return value.toString();}
export const roundBps=(base:bigint,bps:bigint)=>(base*bps+5000n)/10000n;
export function distribute(amount:bigint,bases:bigint[]):bigint[]{const total=bases.reduce((a,b)=>a+b,0n);if(amount===0n)return bases.map(()=>0n);if(total<=0n||amount>total)throw new Error('Invalid discount allocation');const parts=bases.map(base=>amount*base/total);let remainder=amount-parts.reduce((a,b)=>a+b,0n);const ranks=bases.map((base,i)=>({i,r:amount*base%total})).sort((a,b)=>a.r===b.r?a.i-b.i:a.r>b.r?-1:1);for(const {i}of ranks){if(remainder===0n)break;parts[i]=parts[i]!+1n;remainder--;}return parts;}
export function orderTransition(type:string,from:string,to:string){const path=type==='DINE_IN'?['PENDING','CONFIRMED','PREPARING','READY','SERVED','COMPLETED']:type==='DELIVERY'?['PENDING','CONFIRMED','PREPARING','READY','OUT_FOR_DELIVERY','COMPLETED']:['PENDING','CONFIRMED','PREPARING','READY','COMPLETED'];return to==='CANCELLED'?['PENDING','CONFIRMED','PREPARING','READY'].includes(from):path.indexOf(from)>=0&&path[path.indexOf(from)+1]===to;}

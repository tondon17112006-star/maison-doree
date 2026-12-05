import { z } from 'zod';
import { authenticatedApi } from './session';
import { orderRequest } from './orders';
const amount=z.string().regex(/^\d{1,18}$/);
const schema=z.object({id:z.uuid(),code:z.string(),name:z.string(),description:z.string().nullable(),discountType:z.enum(['FIXED','PERCENT']),discountValue:amount,maxDiscountAmount:amount.nullable(),minimumOrderAmount:amount,startsAt:z.string(),endsAt:z.string(),totalUsageLimit:z.number().nullable(),perCustomerLimit:z.number().nullable(),reservedCount:z.number(),redeemedCount:z.number(),isActive:z.boolean(),version:z.number(),deletedAt:z.string().nullable(),categories:z.array(z.object({id:z.uuid(),name:z.string()}))});
export type Promotion=z.infer<typeof schema>;
export interface PromotionInput{code:string;name:string;description:string|null;discountType:'FIXED'|'PERCENT';discountValue:string;maxDiscountAmount:string|null;minimumOrderAmount:string;startsAt:string;endsAt:string;totalUsageLimit:number|null;perCustomerLimit:number|null;isActive:boolean;categoryIds:string[]}
export const listPromotions=async(query:Record<string,string|number>)=>z.object({data:z.array(schema),total:z.number(),page:z.number(),pageSize:z.number()}).parse((await authenticatedApi.get('/admin/promotions',{params:query})).data);
export const savePromotion=async(input:PromotionInput,existing?:Promotion)=>schema.parse((await orderRequest(existing?`/admin/promotions/${existing.id}`:'/admin/promotions',existing?{...input,version:existing.version}:input,{},existing?'PATCH':'POST')).data.data);
export const archivePromotion=async(row:Promotion,reason:string)=>schema.parse((await orderRequest(`/admin/promotions/${row.id}/archive`,{version:row.version,reason})).data.data);
export function percentToBasisPoints(value:string){if(!/^\d{1,3}(\.\d{1,2})?$/.test(value))throw new Error('Nhập phần trăm từ 0,01 đến 100, tối đa 2 số thập phân.');const[a,b='']=value.split('.');const points=BigInt(a!)*100n+BigInt(b.padEnd(2,'0'));if(points<1n||points>10000n)throw new Error('Phần trăm phải từ 0,01 đến 100.');return points.toString();}
export const basisPointsToPercent=(value:string)=>`${BigInt(value)/100n}.${(BigInt(value)%100n).toString().padStart(2,'0')}`.replace(/\.?0+$/,'');

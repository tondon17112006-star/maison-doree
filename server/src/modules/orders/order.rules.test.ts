import { describe,it,expect } from 'vitest';
import { cartSchema,checkoutSchema,distribute,maxVnd,money,orderTransition,quoteSchema,readOrderPolicy,roundBps } from './order.rules.js';
const id='723936b4-febd-4da4-841e-8c3c3e21f540',item={menuItemId:id,quantity:1};
const policy={taxBasisPoints:0,serviceFeeBasisPoints:0,maxQuantity:20,maxLines:30,minLeadMinutes:30,maxAdvanceDays:7,idempotencyHours:48,promotionHoldMinutes:15,customerCancelStatus:'PENDING',deliveryZones:[{id:'qa-zone',name:'Test zone'}]};
const rows=Object.entries(policy).map(([key,value])=>({key:`order.${key}`,value:JSON.stringify({value}),isDemo:true})).concat([{key:'delivery.baseFeeVnd',value:JSON.stringify({value:0}),isDemo:true}]);
describe('order money and policy rules',()=>{
 it('preserves all 18 VND digits',()=>expect(money(maxVnd)).toBe('999999999999999999'));
 it('rejects negative amounts and overflow',()=>{expect(()=>money(-1n)).toThrow();expect(()=>money(maxVnd+1n)).toThrow();});
 it('rounds VND half up using integer basis points',()=>{expect(roundBps(500005n,1000n)).toBe(50001n);expect(roundBps(1n,5000n)).toBe(1n);expect(roundBps(1n,4999n)).toBe(0n);});
 it('allocates exact discount with deterministic largest remainders',()=>{const parts=distribute(50001n,[300002n,200003n,0n]);expect(parts).toEqual([30000n,20001n,0n]);expect(parts.reduce((a,b)=>a+b,0n)).toBe(50001n);});
 it('never allocates a discount to ineligible categories',()=>expect(distribute(3n,[0n,10n,0n])).toEqual([0n,3n,0n]));
 it('allocates zero and full discount without division errors',()=>{expect(distribute(0n,[0n,0n])).toEqual([0n,0n]);expect(distribute(3n,[1n,2n])).toEqual([1n,2n]);});
 it('rejects allocation above eligible subtotal',()=>expect(()=>distribute(4n,[1n,2n])).toThrow());
 it('reads existing SQL policy including numeric zero delivery fee',()=>expect(readOrderPolicy(rows).deliveryFeeVnd).toBe('0'));
 it('blocks missing, invalid and demo production policy',()=>{expect(()=>readOrderPolicy(rows.slice(1))).toThrow();expect(()=>readOrderPolicy(rows,true)).toThrow();expect(()=>readOrderPolicy(rows.map(r=>r.key==='order.taxBasisPoints'?{...r,value:'bad JSON'}:r))).toThrow();});
 it('rejects duplicate zone identifiers',()=>expect(()=>readOrderPolicy(rows.map(r=>r.key==='order.deliveryZones'?{...r,value:JSON.stringify({value:[{id:'a',name:'Zone A'},{id:'a',name:'Zone B'}]})}:r))).toThrow());
});
describe('order validation and fulfillment',()=>{
 it('requires integer positive quantities and unique lines',()=>{for(const quantity of [0,-1,1.5,101])expect(cartSchema.safeParse({items:[{...item,quantity}]}).success).toBe(false);expect(cartSchema.safeParse({items:[item,item]}).success).toBe(false);expect(cartSchema.safeParse({items:[]}).success).toBe(false);});
 it('rejects prices/discounts/role/account/payment supplied by client',()=>{const base={type:'TAKEAWAY',items:[item],requestedReadyAt:'2026-12-03T18:00:00+07:00',contactName:'Customer',contactPhone:'0901234567',quoteHash:'a'.repeat(64)};expect(checkoutSchema.safeParse(base).success).toBe(true);for(const extra of [{totalAmount:'0'},{discountAmount:'1'},{role:'ADMIN'},{customerId:id},{paymentStatus:'PAID'},{unitPrice:'1'}])expect(checkoutSchema.safeParse({...base,...extra}).success).toBe(false);});
 it('rejects markup, invalid addresses and unzoned times',()=>{expect(quoteSchema.safeParse({type:'DELIVERY',items:[item],deliveryAddress:{zoneId:'a',ward:'x',line:'x'}}).success).toBe(false);expect(quoteSchema.safeParse({type:'TAKEAWAY',items:[{...item,note:'<script>'}],requestedReadyAt:'2026-12-03T18:00'}).success).toBe(false);});
 it('normalizes promotion code and Vietnamese phone',()=>{const base={type:'TAKEAWAY',items:[item],promotionCode:' welcome ',contactName:'Customer',contactPhone:'0901234567',quoteHash:'a'.repeat(64)};const parsed=checkoutSchema.parse(base);expect(parsed.contactPhone).toBe('+84901234567');expect(parsed.promotionCode).toBe('WELCOME');});
 it.each(['DINE_IN','TAKEAWAY','DELIVERY'])('requires forward transitions for %s',type=>{expect(orderTransition(type,'PENDING','CONFIRMED')).toBe(true);expect(orderTransition(type,'CONFIRMED','PENDING')).toBe(false);expect(orderTransition(type,'CANCELLED','CONFIRMED')).toBe(false);expect(orderTransition(type,'PENDING','READY')).toBe(false);});
 it('keeps dine-in, takeaway and delivery final steps distinct',()=>{expect(orderTransition('DINE_IN','READY','SERVED')).toBe(true);expect(orderTransition('TAKEAWAY','READY','COMPLETED')).toBe(true);expect(orderTransition('DELIVERY','READY','OUT_FOR_DELIVERY')).toBe(true);expect(orderTransition('DELIVERY','READY','COMPLETED')).toBe(false);expect(orderTransition('DINE_IN','READY','OUT_FOR_DELIVERY')).toBe(false);});
 it('disallows cancellation after serving, dispatch or completion',()=>{for(const status of ['SERVED','OUT_FOR_DELIVERY','COMPLETED','CANCELLED'])expect(orderTransition('DELIVERY',status,'CANCELLED')).toBe(false);});
});

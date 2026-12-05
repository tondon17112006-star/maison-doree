import { describe,it,expect } from 'vitest';
import { confirmCashSchema } from './cash.service.js';
import { promotionCreateSchema,promotionUpdateSchema } from '../promotions/promotion.service.js';
const body={version:1,amountReceived:'150000',collected:true,note:'Cash actually collected, controlled test fixture',collectionContext:'RESTAURANT'};
const promo={code:'WELCOME',name:'Ưu đãi Maison',discountType:'PERCENT',discountValue:'1250',startsAt:'2026-12-01T11:00:00+07:00',endsAt:'2026-12-08T22:00:00+07:00'};
describe('CASH attestation and promotion input security',()=>{
 it('requires affirmative collection attestation',()=>{expect(confirmCashSchema.safeParse(body).success).toBe(true);for(const collected of [false,undefined,'true'])expect(confirmCashSchema.safeParse({...body,collected}).success).toBe(false);});
 it('rejects caller role/status/amount override fields',()=>{for(const extra of [{role:'ADMIN'},{status:'PAID'},{amount:'1'},{confirmedById:'other'}])expect(confirmCashSchema.safeParse({...body,...extra}).success).toBe(false);});
 it('accepts exact 18-digit received string but no floating/negative/numeric coercion',()=>{expect(confirmCashSchema.parse({...body,amountReceived:'999999999999999999'}).amountReceived).toBe('999999999999999999');for(const amountReceived of [150000,'-1','1.5','1e6','0150000'])expect(confirmCashSchema.safeParse({...body,amountReceived}).success).toBe(false);});
 it('requires version, useful note and known receipt context',()=>{for(const extra of [{version:0},{note:'short'},{note:'<script>bad</script>'},{collectionContext:'ONLINE'}])expect(confirmCashSchema.safeParse({...body,...extra}).success).toBe(false);});
 it('normalizes coupon code and preserves integer basis points',()=>{const p=promotionCreateSchema.parse({...promo,code:' welcome '});expect(p.code).toBe('WELCOME');expect(p.discountValue).toBe('1250');});
 it('bounds percent and rejects zero discounts',()=>{for(const discountValue of ['0','10001','12.5','-1'])expect(promotionCreateSchema.safeParse({...promo,discountValue}).success).toBe(false);});
 it('allows exact 18-digit fixed VND amounts',()=>expect(promotionCreateSchema.parse({...promo,discountType:'FIXED',discountValue:'999999999999999999'}).discountValue).toBe('999999999999999999'));
 it('rejects expired window direction, unknown fields and forged counters',()=>{for(const extra of [{endsAt:promo.startsAt},{startsAt:'2026-12-01T11:00'},{reservedCount:100},{redeemedCount:-1},{role:'ADMIN'}])expect(promotionCreateSchema.safeParse({...promo,...extra}).success).toBe(false);});
 it('rejects duplicate category and invalid quotas',()=>{const id='723936b4-febd-4da4-841e-8c3c3e21f540';expect(promotionCreateSchema.safeParse({...promo,categoryIds:[id,id]}).success).toBe(false);for(const extra of [{totalUsageLimit:0},{perCustomerLimit:0},{totalUsageLimit:1.5}])expect(promotionCreateSchema.safeParse({...promo,...extra}).success).toBe(false);});
 it('requires positive version on updates',()=>{expect(promotionUpdateSchema.safeParse({...promo,version:1}).success).toBe(true);expect(promotionUpdateSchema.safeParse(promo).success).toBe(false);});
});

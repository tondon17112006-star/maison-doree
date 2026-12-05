import { describe, expect, it } from 'vitest';
import { areaFields, closureFields, commands, hourFields, hoursFields, policyFields, tableFields } from './config.validators.js';
import { fitsOpeningHours } from '../reservations/reservation.rules.js';

const id = 'a1111111-1111-4111-8111-111111111111';
const area = { code:'test-01',name:'Khu sân vườn',description:null,isActive:true,sortOrder:0 };
const table = {code:'T-01',areaId:id,capacity:4,minPartySize:1,status:'ACTIVE'};
const h = {dayOfWeek:1,opensAtLocal:'11:00',closesAtLocal:'22:00',closesNextDay:false,isClosed:false};
const approval = {revision:'a'.repeat(64),confirmed:true,reason:'Thử nghiệm cấu hình'};
const policy = {durationMinutes:120,bufferBeforeMinutes:0,bufferAfterMinutes:15,pendingMinutes:15,minAdvanceMinutes:60,maxAdvanceDays:30,changeCutoffMinutes:120,maxPartySize:20,idempotencyHours:48};
describe('Restaurant configuration boundaries', () => {
  it('normalizes codes and allows Unicode Vietnamese descriptions', () => { expect(areaFields.parse(area).code).toBe('TEST-01'); });
  it.each(['<script>','A\u0000B',''])('rejects unsafe/empty names %s', name => {expect(areaFields.safeParse({...area,name}).success).toBe(false);});
  it('requires explicit confirmation and a current revision', () => {expect(commands.area.safeParse({...approval,confirmed:false,values:area}).success).toBe(false);expect(commands.area.safeParse({...approval,revision:'',values:area}).success).toBe(false);});
  it('rejects arbitrary policy keys or injected privileges', () => {expect(commands.area.safeParse({...approval,values:area,role:'ADMIN'}).success).toBe(false);expect(policyFields.safeParse({...policy,'payment.secret':'x'}).success).toBe(false);});
  it('bounds table capacity and minimum party', () => {expect(tableFields.safeParse({...table,capacity:0}).success).toBe(false);expect(tableFields.safeParse({...table,minPartySize:5}).success).toBe(false);expect(tableFields.parse(table).capacity).toBe(4);});
  it('accepts only actual SQL table statuses', () => {expect(tableFields.safeParse({...table,status:'DELETED'}).success).toBe(false);expect(tableFields.safeParse({...table,status:'MAINTENANCE'}).success).toBe(true);});
  it('validates all seven unique weekdays', () => {expect(hoursFields.safeParse(Array.from({length:7},(_,dayOfWeek)=>({...h,dayOfWeek}))).success).toBe(true);expect(hoursFields.safeParse(Array(7).fill(h)).success).toBe(false);});
  it.each([{opensAtLocal:'24:00'},{closesAtLocal:'10:00'},{closesNextDay:true,closesAtLocal:'23:00'}])('rejects invalid hours %o', change => {expect(hourFields.safeParse({...h,...change}).success).toBe(false);});
  it('keeps booking hour boundaries including overnight and closed day', () => {
    const hours=[{...h,opensAtLocal:'20:00',closesAtLocal:'02:00',closesNextDay:true}];
    expect(fitsOpeningHours(new Date('2026-12-08T01:00:00+07:00'),new Date('2026-12-08T02:00:00+07:00'),hours)).toBe(true);
    expect(fitsOpeningHours(new Date('2026-12-08T01:00:00+07:00'),new Date('2026-12-08T02:01:00+07:00'),hours)).toBe(false);
    expect(fitsOpeningHours(new Date('2026-12-08T01:00:00+07:00'),new Date('2026-12-08T02:00:00+07:00'),hours.map(h=>({...h,isClosed:true})))).toBe(false);
  });
  it('checks full policy ranges and advance cross-field rule', () => {expect(policyFields.safeParse(policy).success).toBe(true);expect(policyFields.safeParse({...policy,pendingMinutes:0}).success).toBe(false);expect(policyFields.safeParse({...policy,minAdvanceMinutes:10000,maxAdvanceDays:1}).success).toBe(false);});
  it('requires Vietnam offsets and positive closure intervals', () => {
    const c={areaId:null,startsAt:'2026-12-20T11:00:00+07:00',endsAt:'2026-12-20T22:00:00+07:00',reason:'Bảo trì định kỳ'};
    expect(closureFields.safeParse(c).success).toBe(true);expect(closureFields.safeParse({...c,endsAt:c.startsAt}).success).toBe(false);expect(closureFields.safeParse({...c,startsAt:'2026-12-20T04:00:00Z'}).success).toBe(false);
  });
});

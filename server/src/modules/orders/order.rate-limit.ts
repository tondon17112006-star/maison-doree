import type { RequestHandler } from 'express';
import { AppError } from '../../middlewares/error-handler.js';
import type { SessionActor } from '../session/session.types.js';
// Per-account, per-operation process guard. SQL idempotency/quota locks remain authoritative.
export function orderRateLimit(limit:number):RequestHandler{
  const buckets=new Map<string,{count:number;until:number}>();
  return(_req,res,next)=>{const actor=res.locals.actor as SessionActor|undefined;if(!actor){next(new AppError(401,'UNAUTHORIZED','Vui lòng đăng nhập.'));return;}const at=Date.now(),key=actor.user.id;let value=buckets.get(key);if(!value||value.until<=at){for(const[k,v]of buckets)if(v.until<=at)buckets.delete(k);if(buckets.size>=10000){res.setHeader('Retry-After','60');next(new AppError(429,'ORDER_RATE_LIMITED','Hệ thống đang bận. Vui lòng thử lại sau một phút.'));return;}value={count:0,until:at+60000};buckets.set(key,value);}if(++value.count>limit){res.setHeader('Retry-After',String(Math.ceil((value.until-at)/1000)));next(new AppError(429,'ORDER_RATE_LIMITED','Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.'));return;}next();};
}

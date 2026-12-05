import express from 'express';
import request from 'supertest';
import { describe,it,expect } from 'vitest';
import { errorHandler } from '../../middlewares/error-handler.js';
import { orderRateLimit } from './order.rate-limit.js';
function app(){const app=express();app.use((req,res,next)=>{const id=req.get('X-QA-Actor');if(id)res.locals.actor={user:{id}};next();});app.get('/quote',orderRateLimit(2),(_req,res)=>res.sendStatus(200));app.get('/status',orderRateLimit(2),(_req,res)=>res.sendStatus(200));app.use(errorHandler);return app;}
describe('order rate guard uses separate account/action budgets',()=>{
 it('requires authenticated middleware actor',async()=>expect((await request(app()).get('/quote')).status).toBe(401));
 it('limits repeated requests and exposes Retry-After',async()=>{const server=app();for(let i=0;i<2;i++)expect((await request(server).get('/quote').set('X-QA-Actor','customer-a')).status).toBe(200);const r=await request(server).get('/quote').set('X-QA-Actor','customer-a');expect(r.status).toBe(429);expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);});
 it('does not share budgets across accounts on same IP',async()=>{const server=app();for(let i=0;i<3;i++)await request(server).get('/quote').set('X-QA-Actor','customer-a');expect((await request(server).get('/quote').set('X-QA-Actor','staff-b')).status).toBe(200);});
 it('does not share quote and staff operation budgets',async()=>{const server=app();for(let i=0;i<3;i++)await request(server).get('/quote').set('X-QA-Actor','staff');expect((await request(server).get('/status').set('X-QA-Actor','staff')).status).toBe(200);});
});

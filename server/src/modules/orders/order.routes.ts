import { Router } from 'express';
import { z } from 'zod';
import { orderRateLimit } from './order.rate-limit.js';
import { createSessionService,type SessionService } from '../session/session.service.js';
import { actor,requireAuth,requireCsrf,requireRoles } from '../session/session.http.js';
import { createOrderService,type OrderService } from './order.service.js';
export function createOrderRouter(options:{session?:SessionService;service?:OrderService}={}){
  const router=Router(),service=options.service??createOrderService(),session=options.session??createSessionService(),auth=requireAuth(session),customer=requireRoles('CUSTOMER'),staff=requireRoles('STAFF','ADMIN');
  const read=orderRateLimit(120),cart=orderRateLimit(60),quote=orderRateLimit(30),create=orderRateLimit(10),change=orderRateLimit(120);
  router.use(['/orders','/cart','/me/orders','/staff/orders'],(_req,res,next)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');next();});
  router.get('/orders/options',auth,customer,read,async(_req,res)=>res.json({data:await service.options()}));
  router.post('/cart/quote',auth,customer,requireCsrf,cart,async(req,res)=>res.json({data:await service.cart(req.body,actor(res))}));
  router.post('/orders/quote',auth,customer,requireCsrf,quote,async(req,res)=>res.json({data:await service.quote(req.body,actor(res))}));
  router.post('/orders',auth,customer,requireCsrf,create,async(req,res)=>res.status(201).json({data:await service.create(req.body,actor(res),req.get('Idempotency-Key')??'')}));
  router.get('/me/orders',auth,customer,read,async(req,res)=>res.json(await service.list(req.query,actor(res))));
  router.get('/staff/orders',auth,staff,read,async(req,res)=>res.json(await service.list(req.query,actor(res),true)));
  router.get('/orders/:id',auth,read,async(req,res)=>res.json({data:await service.detail(z.uuid().parse(req.params.id),actor(res))}));
  router.post('/orders/:id/cancel',auth,requireCsrf,change,async(req,res)=>res.json({data:await service.status(z.uuid().parse(req.params.id),req.body,actor(res),true)}));
  router.patch('/staff/orders/:id/status',auth,staff,requireCsrf,change,async(req,res)=>res.json({data:await service.status(z.uuid().parse(req.params.id),req.body,actor(res))}));return router;
}

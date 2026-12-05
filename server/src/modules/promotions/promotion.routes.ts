import { Router } from 'express';
import { z } from 'zod';
import { createSessionService,type SessionService } from '../session/session.service.js';
import { actor,requireAuth,requireCsrf,requireRoles } from '../session/session.http.js';
import { orderRateLimit } from '../orders/order.rate-limit.js';
import { createPromotionService,type PromotionService } from './promotion.service.js';
export function createPromotionRouter(options:{session?:SessionService;service?:PromotionService}={}){const router=Router(),service=options.service??createPromotionService(),auth=requireAuth(options.session??createSessionService());router.use('/admin/promotions',auth,requireRoles('ADMIN'),orderRateLimit(120),(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});router.get('/admin/promotions',async(req,res)=>res.json(await service.list(req.query,actor(res))));router.post('/admin/promotions',requireCsrf,async(req,res)=>res.status(201).json({data:await service.create(req.body,actor(res))}));router.patch('/admin/promotions/:id',requireCsrf,async(req,res)=>res.json({data:await service.update(z.uuid().parse(req.params.id),req.body,actor(res))}));router.post('/admin/promotions/:id/archive',requireCsrf,async(req,res)=>res.json({data:await service.archive(z.uuid().parse(req.params.id),req.body,actor(res))}));return router;}

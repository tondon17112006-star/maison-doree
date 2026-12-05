import { Router } from 'express';
import { z } from 'zod';
import { createSessionService, type SessionService } from '../session/session.service.js';
import { actor, requireAuth, requireCsrf, requireRoles } from '../session/session.http.js';
import { createReservationService, type ReservationService } from './reservation.service.js';
import { authRateLimit } from '../../middlewares/auth-rate-limit.js';

export function createReservationRouter(options: {service?:ReservationService;session?:SessionService}={}) {
  const router=Router(),service=options.service??createReservationService(),session=options.session??createSessionService();
  const auth=requireAuth(session),customer=requireRoles('CUSTOMER'),staff=requireRoles('STAFF','ADMIN');
  const readLimit=authRateLimit(),writeLimit=authRateLimit();
  router.use(['/reservations','/staff/reservations','/me/reservations'],(req,res,next)=>{if(req.method==='GET')readLimit(req,res,next);else writeLimit(req,res,next);});
  const id=(value:unknown)=>z.uuid().parse(value);
  router.get('/reservations/options',async(_req,res)=>res.json({data:await service.options()}));
  router.get('/reservations/availability',async(req,res)=>res.json(await service.availability(req.query)));
  router.get('/me/reservations',auth,customer,async(req,res)=>res.json(await service.list(req.query,actor(res))));
  router.get('/staff/reservations',auth,staff,async(req,res)=>res.json(await service.list(req.query,actor(res),true)));
  router.post('/staff/reservations',auth,staff,requireCsrf,async(req,res)=>res.status(201).json({data:await service.staffCreate(req.body,actor(res),req.get('Idempotency-Key')??'')}));
  router.patch('/staff/reservations/:id/status',auth,staff,requireCsrf,async(req,res)=>res.json({data:await service.status(id(req.params.id),req.body,actor(res))}));
  router.patch('/staff/reservations/:id/table',auth,staff,requireCsrf,async(req,res)=>res.json({data:await service.table(id(req.params.id),req.body,actor(res))}));
  router.post('/reservations',auth,customer,requireCsrf,async(req,res)=>res.status(201).json({data:await service.create(req.body,actor(res),req.get('Idempotency-Key')??'')}));
  router.get('/reservations/:id',auth,async(req,res)=>res.json({data:await service.detail(id(req.params.id),actor(res))}));
  router.patch('/reservations/:id',auth,requireCsrf,async(req,res)=>res.json({data:await service.change(id(req.params.id),req.body,actor(res))}));
  router.post('/reservations/:id/cancel',auth,requireCsrf,async(req,res)=>res.json({data:await service.cancel(id(req.params.id),req.body,actor(res))}));
  return router;
}

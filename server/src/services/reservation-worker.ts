import { createReservationService } from '../modules/reservations/reservation.service.js';

export function startReservationWorker():()=>Promise<void> {
  let stopped=false,inflight:Promise<void>|undefined;
  const service=createReservationService();
  const tick=()=>{if(stopped||inflight)return;inflight=service.expire().then(()=>{}).catch(()=>{process.stderr.write('RESERVATION_EXPIRY_RETRY: next batch will retry.\n');}).finally(()=>{inflight=undefined;});};
  const timer=setInterval(tick,15000);timer.unref();tick();
  return async()=>{stopped=true;clearInterval(timer);await inflight;};
}

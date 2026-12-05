import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnectDatabase } from './config/prisma.js';
import { startAuthOutboxWorker } from './services/auth-outbox-worker.js';
import { startReservationWorker } from './services/reservation-worker.js';
import { startOrderWorker } from './services/order-worker.js';
import { createServer } from 'node:http';
import { createRealtimeServer } from './modules/realtime/realtime.server.js';

let stopOutboxWorker: (() => Promise<void>) | undefined;
let stopReservationWorker: (() => Promise<void>) | undefined;
let stopOrderWorker: (() => Promise<void>) | undefined;
const server = createServer(createApp());
const realtime = process.env.REALTIME_ENABLED === 'false' ? null : createRealtimeServer(server);
server.listen(env.API_PORT, env.API_HOST, () => {
  process.stdout.write(`Maison Dorée API: http://${env.API_HOST}:${env.API_PORT}/api/v1/health\n`);
  stopOutboxWorker = startAuthOutboxWorker();
  stopReservationWorker = startReservationWorker();
  stopOrderWorker = startOrderWorker();
});

server.on('error', (error: NodeJS.ErrnoException) => {
  const message = error.code === 'EADDRINUSE'
    ? `Cổng ${env.API_PORT} đang được sử dụng. Hãy dừng tiến trình cũ hoặc đổi API_PORT.`
    : 'Không thể khởi động API. Vui lòng kiểm tra cấu hình máy chủ.';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});

let shuttingDown = false;
function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  const timeout = setTimeout(() => {
    process.stderr.write('API vượt thời gian chờ dừng; đóng tiến trình.\n');
    process.exit(1);
  }, 35000);
  timeout.unref();
  const closeServer = realtime ? realtime.close() : new Promise<void>(resolve => server.close(() => resolve()));
  void closeServer.then(() => Promise.all([stopOutboxWorker?.(),stopReservationWorker?.(),stopOrderWorker?.()])).then(() => disconnectDatabase()).then(() => {
      clearTimeout(timeout);
      process.exitCode = 0;
    }).catch(() => {
      clearTimeout(timeout);
      process.stderr.write('Không thể đóng kết nối database sạch.\n');
      process.exitCode = 1;
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

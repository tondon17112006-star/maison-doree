import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export const requestContext: RequestHandler = (_request, response, next) => {
  // A server-generated identifier prevents arbitrary values/control characters in logs.
  const requestId = randomUUID();
  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  next();
};

export function requestLogger(enabled: boolean): RequestHandler {
  return (request, response, next) => {
    if (enabled) {
      const started = performance.now();
      response.on('finish', () => {
        // No URL query string, headers, body, credentials or exception object is logged.
        process.stdout.write(`${JSON.stringify({
          level: 'info',
          event: 'http.request',
          requestId: response.locals.requestId as string,
          method: request.method,
          status: response.statusCode,
          durationMs: Math.round(performance.now() - started),
        })}\n`);
      });
    }
    next();
  };
}

import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { RequestContext, runWithContext } from './request-context.js';

const VALID_ID = /^[\w-]{8,64}$/;
const CLIENT_CLOSED = 499;
const logger = new Logger('Request');

export function requestLog(request: Request, response: Response, next: NextFunction): void {
  const sent = request.headers['x-request-id'];
  const context: RequestContext = {
    requestId: typeof sent === 'string' && VALID_ID.test(sent) ? sent : randomUUID(),
    method: request.method,
    path: request.originalUrl.split('?')[0],
  };
  const started = performance.now();
  response.setHeader('X-Request-Id', context.requestId);

  response.on('close', () => {
    context.status = response.writableFinished ? response.statusCode : CLIENT_CLOSED;
    context.ms = Math.round(performance.now() - started);
    if (context.path?.startsWith('/health') && context.status < 400) return;
    const text =
      `${context.method} ${context.path} ${context.status} ${context.ms}ms` +
      `${context.user ? ` ${context.user}` : ''}${context.reason ? ` - ${context.reason}` : ''}`;
    runWithContext(context, () => {
      if (context.status! >= 500) logger.error(text);
      else if (context.status! >= 400) logger.warn(text);
      else logger.log(text);
    });
  });

  runWithContext(context, next);
}

import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { currentRequest, shortCode } from '../logging/request-context.js';
import { languageOf, translate } from './translate.js';

interface LibraryError {
  statusCode: number;
  message: string;
}

const isLibraryError = (error: unknown): error is LibraryError =>
  error instanceof Error &&
  typeof (error as { expose?: unknown }).expose === 'boolean' &&
  typeof (error as { statusCode?: unknown }).statusCode === 'number' &&
  (error as unknown as LibraryError).statusCode < 500;

@Catch()
export class TranslateExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const language = languageOf(http.getRequest<Request>().headers['accept-language']);
    const { status, body } = this.describe(exception);
    const context = currentRequest();
    if (status >= 500) {
      this.logFailure(exception);
      if (context) body.requestId = context.requestId;
    } else if (context) {
      context.reason = [body.message].flat().join(', ').slice(0, 500);
    }
    if (typeof body.message === 'string') {
      body.message = translate(body.message, language);
    } else if (Array.isArray(body.message)) {
      body.message = body.message.map((message: unknown) =>
        typeof message === 'string' ? translate(message, language) : message,
      );
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(status).json(body);
  }

  private describe(exception: unknown): { status: number; body: Record<string, unknown> } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      return {
        status,
        body: typeof response === 'string' ? { statusCode: status, message: response } : { ...(response as object) },
      };
    }
    if (isLibraryError(exception)) {
      return { status: exception.statusCode, body: { statusCode: exception.statusCode, message: exception.message } };
    }
    const context = currentRequest();
    return {
      status: 500,
      body: {
        statusCode: 500,
        message: context
          ? `Something went wrong on our side. Code: ${shortCode(context.requestId)}`
          : 'Internal server error',
      },
    };
  }

  private logFailure(exception: unknown): void {
    if (!(exception instanceof Error)) {
      this.logger.error(`Thrown value: ${String(exception)}`);
      return;
    }
    const code = (exception as { code?: unknown }).code;
    const context = currentRequest();
    if (context && typeof code === 'string') context.errorCode = code;
    this.logger.error(`${exception.name}: ${exception.message || String(code)}`, exception.stack);
  }
}

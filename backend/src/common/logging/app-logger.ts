import { ConsoleLogger } from '@nestjs/common';
import { currentRequest, shortCode } from './request-context.js';

const VERSION = process.env.IMAGE_TAG?.slice(0, 7);

export class AppLogger extends ConsoleLogger {
  constructor() {
    super({ json: process.env.NODE_ENV === 'production' });
  }

  protected override getJsonLogObject(...args: Parameters<ConsoleLogger['getJsonLogObject']>) {
    return {
      ...super.getJsonLogObject(...args),
      ...(VERSION ? { version: VERSION } : {}),
      ...currentRequest(),
    };
  }

  protected override formatContext(context: string): string {
    const request = currentRequest();
    return `${request ? `[${shortCode(request.requestId)}] ` : ''}${super.formatContext(context)}`;
  }
}

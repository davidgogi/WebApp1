import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  requestId: string;
  method?: string;
  path?: string;
  user?: string;
  companyId?: string | null;
  status?: number;
  ms?: number;
  reason?: string;
  errorCode?: string;
  page?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(context: RequestContext, work: () => T): T {
  return storage.run(context, work);
}

export function currentRequest(): RequestContext | undefined {
  return storage.getStore();
}

export function shortCode(requestId: string): string {
  return requestId.slice(0, 8);
}

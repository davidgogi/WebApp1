export const DEFERRED_PAYMENT_MAX_DAYS = 3650;

export function deferredPaymentProblem(days: number | null | undefined): string {
  if (days === null || days === undefined || Number.isNaN(days)) {
    return 'Enter the deferred payment term in days';
  }
  if (!Number.isInteger(days) || days <= 0) {
    return 'The term must be greater than 0';
  }
  if (days > DEFERRED_PAYMENT_MAX_DAYS) {
    return 'The term can be at most 3650 days';
  }
  return '';
}

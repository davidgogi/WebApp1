import { AbstractControl, ValidationErrors } from '@angular/forms';

const EMAIL_PATTERN =
  /^(?=.{6,254}$)[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

export const isValidEmail = (value: string): boolean => EMAIL_PATTERN.test(value.trim());

export function validEmail(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = control.value ?? '';
  return value.trim() === '' || isValidEmail(value) ? null : { email: true };
}

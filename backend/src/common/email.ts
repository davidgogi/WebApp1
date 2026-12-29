import { Matches } from 'class-validator';

export const EMAIL_PATTERN =
  /^(?=.{6,254}$)[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

export const EMAIL_MESSAGE = 'Enter a valid email address';

export const isValidEmail = (value: string): boolean => EMAIL_PATTERN.test(value);

export const IsValidEmail = (): PropertyDecorator => Matches(EMAIL_PATTERN, { message: EMAIL_MESSAGE });

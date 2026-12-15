import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { ACCOUNT_CURRENCIES } from '../counterparty-bank-account.entity.js';
import type { AccountCurrency } from '../counterparty-bank-account.entity.js';

const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const given = (_: object, value: unknown) => value !== undefined && value !== null;

export class BankAccountDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Enter the account number' })
  @MaxLength(60)
  iban!: string;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(80)
  bankName?: string | null;

  @IsIn(ACCOUNT_CURRENCIES)
  currency!: AccountCurrency;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(200)
  note?: string | null;

  @IsBoolean()
  isMain!: boolean;
}

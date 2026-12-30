import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsPositive,
  IsNumber,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CounterpartyStatus } from '../counterparty-status.enum.js';
import { LegalForm } from '../legal-form.enum.js';
import { OrganizationType } from '../organization-type.enum.js';
import { IsValidEmail } from '../../common/email.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const sent = (_: object, value: unknown) => value !== undefined;
const given = (_: object, value: unknown) =>
  value !== undefined && value !== null;
export const IDENTIFICATION_CODE = /^[A-Z0-9]{1,30}$/;
export const IDENTIFICATION_CODE_MESSAGE =
  'The identification code has up to 30 letters and digits';
export const normalizeCode = (value: string) =>
  value.replace(/\s+/g, '').toUpperCase();
const code = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeCode(value) : value;
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const DEFERRED_PAYMENT_DAYS = 'The term must be greater than 0';
const SUPPLIER_PAYMENT_DAYS = "The supplier's payment term is 1–365 days";
const DELIVERY_DAYS = 'The delivery term is 1–365 working days';
const DISCOUNT = 'The discount is 0–100% with at most 2 decimals';
const CREDIT_LIMIT = 'The credit limit is 0 or more with at most 2 decimals';

export class CounterpartyContactDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName!: string;

  @Transform(trim)
  @IsNotEmpty()
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'phone must be a phone number' })
  phone!: string;

  @Transform(blankToNull)
  @ValidateIf(given)
  @IsString()
  @MaxLength(80)
  position?: string | null;

  @Transform(blankToNull)
  @ValidateIf(given)
  @IsValidEmail()
  email?: string | null;
}

export class CounterpartyDetailsDto {
  @ValidateIf(given)
  @IsInt({ message: DEFERRED_PAYMENT_DAYS })
  @IsPositive({ message: DEFERRED_PAYMENT_DAYS })
  @Max(3650, { message: 'The term can be at most 3650 days' })
  deferredPaymentDays?: number | null;

  @ValidateIf(given)
  @IsEnum(LegalForm)
  legalForm?: LegalForm | null;

  @ValidateIf(given)
  @Transform(trim)
  @IsString()
  @MaxLength(240)
  actualAddress?: string | null;

  @ValidateIf(given)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: DISCOUNT })
  @Min(0, { message: DISCOUNT })
  @Max(100, { message: DISCOUNT })
  discountPercent?: number | null;

  @ValidateIf(given)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: CREDIT_LIMIT })
  @Min(0, { message: CREDIT_LIMIT })
  @Max(9999999999.99, { message: CREDIT_LIMIT })
  creditLimit?: number | null;

  @ValidateIf(given)
  @IsInt({ message: SUPPLIER_PAYMENT_DAYS })
  @Min(1, { message: SUPPLIER_PAYMENT_DAYS })
  @Max(365, { message: SUPPLIER_PAYMENT_DAYS })
  supplierPaymentDays?: number | null;

  @ValidateIf(given)
  @IsInt({ message: DELIVERY_DAYS })
  @Min(1, { message: DELIVERY_DAYS })
  @Max(365, { message: DELIVERY_DAYS })
  deliveryDays?: number | null;

  @ValidateIf(given)
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  bankAccount?: string | null;
}

export class CreateCounterpartyDto extends CounterpartyDetailsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  name!: string;

  @IsEnum(OrganizationType)
  organizationType!: OrganizationType;

  @IsBoolean()
  isSupplier!: boolean;

  @IsBoolean()
  isClient!: boolean;

  @Transform(code)
  @IsNotEmpty()
  @Matches(IDENTIFICATION_CODE, { message: IDENTIFICATION_CODE_MESSAGE })
  identificationCode!: string;

  @IsBoolean()
  vatPayer!: boolean;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(120)
  contactPerson?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'phone must be a phone number' })
  phone?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsValidEmail()
  email?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(240)
  address?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsUUID('all', { message: 'Choose the category' })
  categoryId?: string | null;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsEnum(CounterpartyStatus)
  status!: CounterpartyStatus;

  @ValidateIf(sent)
  @IsIn(['form', 'rs'])
  source?: 'form' | 'rs';

  @ValidateIf(sent)
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CounterpartyContactDto)
  contacts?: CounterpartyContactDto[];
}

export class UpdateCounterpartyDto extends CounterpartyDetailsDto {
  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  name?: string;

  @ValidateIf(sent)
  @IsEnum(OrganizationType)
  organizationType?: OrganizationType;

  @ValidateIf(sent)
  @IsBoolean()
  isSupplier?: boolean;

  @ValidateIf(sent)
  @IsBoolean()
  isClient?: boolean;

  @ValidateIf(sent)
  @Transform(code)
  @IsNotEmpty()
  @Matches(IDENTIFICATION_CODE, { message: IDENTIFICATION_CODE_MESSAGE })
  identificationCode?: string;

  @ValidateIf(sent)
  @IsBoolean()
  vatPayer?: boolean;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(120)
  contactPerson?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'phone must be a phone number' })
  phone?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsValidEmail()
  email?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsString()
  @MaxLength(240)
  address?: string | null;

  @ValidateIf(given)
  @Transform(blankToNull)
  @IsUUID('all', { message: 'Choose the category' })
  categoryId?: string | null;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ValidateIf(sent)
  @IsEnum(CounterpartyStatus)
  status?: CounterpartyStatus;

  @ValidateIf(sent)
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CounterpartyContactDto)
  contacts?: CounterpartyContactDto[];
}

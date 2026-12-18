import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';
import { currentRequest } from './request-context.js';

const cut = (length: number) =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.slice(0, length) : value));

export class ClientErrorDto {
  @cut(500)
  @IsString()
  message!: string;

  @IsOptional()
  @cut(4000)
  @IsString()
  stack?: string;

  @IsOptional()
  @cut(300)
  @IsString()
  page?: string;
}

@Controller('client-errors')
export class ClientErrorsController {
  private readonly logger = new Logger('Browser');

  @Post()
  @HttpCode(204)
  report(@Body() dto: ClientErrorDto): void {
    const context = currentRequest();
    if (context) context.page = dto.page?.split('?')[0];
    this.logger.error(dto.message, dto.stack);
  }
}

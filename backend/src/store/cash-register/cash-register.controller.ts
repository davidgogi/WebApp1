import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { atLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import {
  CashRegisterService,
  OpenRegisters,
  RegisterAvailability,
  SessionDetail,
  SessionView,
} from './cash-register.service.js';
import {
  CashMoveDto,
  CloseRegisterDto,
  CommentDto,
  CoverageDto,
  OpenRegisterDto,
  PeriodQuery,
  PinDto,
} from './dto/register.dto.js';

@Controller('cash-register')
@Access(AppModuleName.STORE)
export class CashRegisterController {
  constructor(private readonly cashRegisterService: CashRegisterService) {}

  @Get('pin')
  @Roles(...atLeast(UserRole.CASHIER))
  pinStatus(@CurrentUser() user: AuthUser): Promise<{ hasPin: boolean }> {
    return this.cashRegisterService.pinStatus(user);
  }

  @Put('pin')
  @Roles(...atLeast(UserRole.CASHIER))
  setPin(
    @CurrentUser() user: AuthUser,
    @Body() dto: PinDto,
  ): Promise<{ hasPin: boolean }> {
    return this.cashRegisterService.setPin(user, dto);
  }

  @Get('registers')
  @Roles(...atLeast(UserRole.CASHIER))
  registers(
    @CurrentUser() user: AuthUser,
    @Query('storeId', ParseUUIDPipe) storeId: string,
  ): Promise<RegisterAvailability[]> {
    return this.cashRegisterService.registers(user, storeId);
  }

  @Get('sessions')
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: PeriodQuery,
  ): Promise<SessionView[]> {
    return this.cashRegisterService.findAll(user, query);
  }

  @Get('sessions/open')
  @Roles(...atLeast(UserRole.MANAGER))
  openRegisters(@CurrentUser() user: AuthUser): Promise<OpenRegisters> {
    return this.cashRegisterService.openRegisters(user);
  }

  @Get('sessions/current')
  @Roles(...atLeast(UserRole.CASHIER))
  current(@CurrentUser() user: AuthUser): Promise<SessionDetail | null> {
    return this.cashRegisterService.current(user);
  }

  @Get('sessions/:id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.findOne(user, id);
  }

  @Post('sessions')
  @Roles(...atLeast(UserRole.CASHIER))
  open(
    @CurrentUser() user: AuthUser,
    @Body() dto: OpenRegisterDto,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.open(user, dto);
  }

  @Post('sessions/:id/close')
  @Roles(...atLeast(UserRole.CASHIER))
  close(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseRegisterDto,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.close(user, id, dto);
  }

  @Post('sessions/:id/cash-moves')
  @Roles(...atLeast(UserRole.CASHIER))
  moveCash(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CashMoveDto,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.moveCash(user, id, dto);
  }

  @Patch('sessions/:id/comment')
  @Roles(...atLeast(UserRole.CASHIER))
  comment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CommentDto,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.comment(user, id, dto);
  }

  @Post('sessions/:id/coverages')
  @Roles(...atLeast(UserRole.MANAGER))
  cover(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CoverageDto,
  ): Promise<SessionDetail> {
    return this.cashRegisterService.cover(user, id, dto);
  }
}

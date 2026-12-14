import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { atLeast, UserRole } from '../../auth/user-role.enum.js';
import { Credentials } from '../../auth/users.service.js';
import { EmployeesService, EmployeeView, Workplaces } from './employees.service.js';
import { SetEmployeeModulesDto } from './dto/employee-modules.dto.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { UpdateEmployeeDto } from './dto/update-employee.dto.js';

@Controller('employees')
@Access('hr')
@Roles(...atLeast(UserRole.MANAGER))
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser): Promise<EmployeeView[]> {
    return this.employeesService.findAll(user);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<EmployeeView> {
    return this.employeesService.findOne(user, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateEmployeeDto,
  ): Promise<EmployeeView> {
    return this.employeesService.create(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
  ): Promise<EmployeeView> {
    return this.employeesService.update(user, id, dto);
  }

  @Put(':id/modules')
  @Roles(UserRole.SYSTEM_ADMIN)
  setModules(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SetEmployeeModulesDto,
  ): Promise<{ employee: EmployeeView; credentials: Credentials | null }> {
    return this.employeesService.setModules(user, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.employeesService.remove(user, id);
  }

  @Get(':id/workplaces')
  workplaces(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<Workplaces> {
    return this.employeesService.workplaces(user, id);
  }

  @Post(':id/pin-reset')
  resetPin(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.employeesService.resetPin(user, id);
  }

  @Post(':id/credentials')
  issueCredentials(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<Credentials> {
    return this.employeesService.issueCredentials(user, id);
  }
}

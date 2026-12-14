import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { AuthUser, ModuleRoles, SessionUser, toSessionUser } from './auth-user.js';
import { primaryRole } from './access.js';
import { AppModuleName } from '../companies/app-module.enum.js';
import { EmployeeRole } from '../hr/employees/employee-role.enum.js';
import { hashPassword, verifyPassword } from './password.js';
import { signToken, verifyToken } from './token.js';
import { CompanyStatus } from '../companies/company-status.enum.js';
import { acrossCompanies, scopeTo } from '../database/tenant-scope.js';
import { UserRole } from './user-role.enum.js';
import { User } from './user.entity.js';
import { PlatformAdmin } from './platform-admin.entity.js';

export const MODULE_ROLES: Record<EmployeeRole, UserRole> = {
  [EmployeeRole.ADMIN]: UserRole.MODULE_ADMIN,
  [EmployeeRole.MANAGER]: UserRole.MANAGER,
  [EmployeeRole.CASHIER]: UserRole.CASHIER,
  [EmployeeRole.VIEWER]: UserRole.VIEWER,
};

const MODULE_NAMES: Record<string, string> = {
  wms: 'WMS',
  store: 'Store',
  restaurant: 'Restaurant',
  projects: 'Projects',
};

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(PlatformAdmin)
    private readonly adminsRepository: Repository<PlatformAdmin>,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): Promise<void> {
    return acrossCompanies(() => this.ensureSuperuser());
  }

  private async ensureSuperuser(): Promise<void> {
    const username =
      this.config.get<string>('SUPERUSER_USERNAME') ?? 'superuser';
    const password = this.config.get<string>('SUPERUSER_PASSWORD');
    if ((await this.adminsRepository.count()) === 0) {
      await this.adminsRepository.save(
        this.adminsRepository.create({
          username,
          passwordHash: hashPassword(password ?? 'superuser'),
          displayName: 'Superuser',
        }),
      );
      this.logger.log(
        password
          ? `Created the superuser "${username}" with the password from SUPERUSER_PASSWORD`
          : `Created the superuser "${username}" with the default password "superuser" (set SUPERUSER_PASSWORD in .env to choose another)`,
      );
      return;
    }
    if (!password) {
      return;
    }
    const admin = await this.adminsRepository.findOneBy({ username });
    if (admin && !verifyPassword(password, admin.passwordHash)) {
      admin.passwordHash = hashPassword(password);
      await this.adminsRepository.save(admin);
      this.logger.log(
        `Changed the superuser "${username}"'s password to the one in SUPERUSER_PASSWORD`,
      );
    }
  }

  async login(
    username: string,
    password: string,
    superuser: boolean,
  ): Promise<{ token: string; user: SessionUser }> {
    if (superuser) {
      return this.loginPlatformAdmin(username, password);
    }
    const user = await acrossCompanies(() =>
      this.usersRepository.findOne({
        where: { username: username.trim() },
        relations: { company: true, employee: { modules: true } },
      }),
    );
    const passwordOk = !!user && verifyPassword(password, user.passwordHash);
    if (!user || !passwordOk) {
      throw new UnauthorizedException('Wrong username or password');
    }
    if (user.company && user.company.status !== CompanyStatus.ACTIVE) {
      throw new UnauthorizedException(
        `${user.company.name}'s access is ${user.company.status === CompanyStatus.SUSPENDED ? 'suspended' : 'cancelled'}. Please contact the app provider.`,
      );
    }
    const removed = this.removedModule(user);
    if (removed) {
      throw new UnauthorizedException(
        `${user.company!.name} no longer has the ${MODULE_NAMES[removed] ?? removed} module, so you can't log in. Please contact your system admin.`,
      );
    }
    const authUser = this.toAuthUser(user);
    if (!authUser) {
      throw new UnauthorizedException(
        user.employee?.endDate
          ? 'Wrong username or password'
          : "You have no role in the app any more. Please contact your system admin.",
      );
    }

    scopeTo(authUser);
    await this.audit.record(
      authUser,
      'auth.login',
      `${authUser.displayName} logged in`,
    );
    return { token: signToken(user.id, 'user'), user: toSessionUser(authUser) };
  }

  private async loginPlatformAdmin(
    username: string,
    password: string,
  ): Promise<{ token: string; user: SessionUser }> {
    const admin = await this.adminsRepository.findOneBy({
      username: username.trim(),
    });
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      throw new UnauthorizedException('Wrong username or password');
    }
    const authUser = this.toPlatformUser(admin);
    scopeTo(authUser);
    await this.audit.record(
      authUser,
      'auth.login',
      `${authUser.displayName} logged in`,
    );
    return {
      token: signToken(admin.id, 'platform'),
      user: toSessionUser(authUser),
    };
  }

  async setLanguage(actor: AuthUser, language: string): Promise<SessionUser> {
    if (actor.role === UserRole.SUPERUSER) {
      await this.adminsRepository.update({ id: actor.userId }, { language });
    } else {
      await this.usersRepository.update({ id: actor.userId }, { language });
    }
    return toSessionUser({ ...actor, language });
  }

  async authenticate(token: string): Promise<AuthUser | null> {
    const subject = verifyToken(token);
    if (!subject) {
      return null;
    }
    if (subject.kind === 'platform') {
      const admin = await this.adminsRepository.findOneBy({ id: subject.id });
      return admin ? this.toPlatformUser(admin) : null;
    }
    const user = await acrossCompanies(() =>
      this.usersRepository.findOne({
        where: { id: subject.id },
        relations: { company: true, employee: { modules: true } },
      }),
    );
    return user ? this.toAuthUser(user) : null;
  }

  private toPlatformUser(admin: PlatformAdmin): AuthUser {
    return {
      userId: admin.id,
      username: admin.username,
      displayName: admin.displayName,
      role: UserRole.SUPERUSER,
      module: null,
      roles: {},
      companyId: null,
      companyName: null,
      companyModules: [],
      employeeId: null,
      language: admin.language,
    };
  }

  private toAuthUser(user: User): AuthUser | null {
    const today = new Date().toISOString().slice(0, 10);
    if (!user.employee || (user.company && user.company.status !== CompanyStatus.ACTIVE)) {
      return null;
    }
    if (user.employee.endDate && user.employee.endDate <= today) {
      return null;
    }
    const base = {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      companyId: user.companyId,
      companyName: user.company?.name ?? null,
      companyModules: user.company?.modules ?? [],
      employeeId: user.employeeId,
      language: user.language,
    };
    if (user.employee.isSystemAdmin) {
      return { ...base, role: UserRole.SYSTEM_ADMIN, module: null, roles: {} };
    }
    const roles = this.rolesOf(user);
    const primary = primaryRole(roles);
    return primary ? { ...base, role: primary.role, module: primary.module, roles } : null;
  }

  private rolesOf(user: User): ModuleRoles {
    const roles: ModuleRoles = {};
    for (const membership of user.employee?.modules ?? []) {
      if (membership.role && user.company?.modules.includes(membership.module)) {
        roles[membership.module] = MODULE_ROLES[membership.role];
      }
    }
    return roles;
  }

  private removedModule(user: User): AppModuleName | null {
    if (!user.employee || user.employee.isSystemAdmin || primaryRole(this.rolesOf(user))) {
      return null;
    }
    return (
      user.employee.modules?.find(
        (membership) => membership.role && !user.company?.modules.includes(membership.module),
      )?.module ?? null
    );
  }
}

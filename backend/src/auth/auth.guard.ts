import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { inModule } from './access.js';
import { AuthService } from './auth.service.js';
import { AuthUser } from './auth-user.js';
import { ACCESS_MODULE, AccessModule, IS_PUBLIC, ROLES } from './decorators.js';
import { UserRole } from './user-role.enum.js';
import { currentRequest } from '../common/logging/request-context.js';
import { scopeTo } from '../database/tenant-scope.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AuthUser;
    }>();
    const header = request.headers.authorization ?? '';
    const user = await this.authService.authenticate(
      header.startsWith('Bearer ') ? header.slice(7) : '',
    );
    if (!user) {
      throw new UnauthorizedException('Please log in');
    }
    scopeTo(user);
    const logged = currentRequest();
    if (logged) {
      logged.user = user.username;
      logged.companyId = user.companyId;
    }

    const module = this.reflector.getAllAndOverride<AccessModule | undefined>(
      ACCESS_MODULE,
      targets,
    );
    const effective = inModule(user, module ?? null);
    if (!effective) {
      throw new ForbiddenException(
        `You do not have access to ${module!.toUpperCase()}`,
      );
    }
    request.user = effective;

    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES,
      targets,
    );
    if (roles && !roles.includes(effective.role)) {
      throw new ForbiddenException('Your role cannot do this');
    }

    return true;
  }
}

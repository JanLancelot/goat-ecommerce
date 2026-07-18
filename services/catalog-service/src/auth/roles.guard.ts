import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles) {
      return true;
    }

    const ctx = GqlExecutionContext.create(context);
    const req = ctx.getContext().req;
    if (!req) {
      return true;
    }

    const rolesHeader = req.headers['x-user-roles'];
    if (!rolesHeader) {
      return false;
    }

    try {
      const userRoles: string[] = JSON.parse(rolesHeader);
      return requiredRoles.some((role) => userRoles.includes(role));
    } catch (e) {
      return false;
    }
  }
}

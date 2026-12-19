import { createParamDecorator, UnauthorizedException } from '@nestjs/common';

import type { ExecutionContext } from '@nestjs/common';
import { AuthenticatedRequest } from '../types/auth.type.js';


export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.auth) {
      throw new UnauthorizedException();
    }

    return request.auth;
  },
);

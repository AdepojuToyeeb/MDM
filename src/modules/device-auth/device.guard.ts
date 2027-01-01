import {
  createParamDecorator,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { ROUTE_ACCESS_KEY } from '../../common/decorators/route.decorator.js';
import { REQUIRED_PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator.js';
import { DeviceAuthService, deviceFailure } from './device-auth.service.js';
import { DeviceTokens, denied } from './device-token.service.js';
import type { DeviceIdentity } from './device-auth.dto.js';

const scope = 'device-auth-controller',
  mode = 'device-route';
export const DeviceController = () => SetMetadata(scope, true);
type Mode = 'challenge' | 'verify' | 'authenticated';
export const DeviceRoute =
  (access: Mode): MethodDecorator =>
  (target, key, descriptor) => {
    if (Reflect.hasOwnMetadata(mode, descriptor.value!))
      throw new Error('Duplicate device classification');
    SetMetadata(mode, access)(target, key, descriptor);
  };
export const DeviceAuthenticated = () => DeviceRoute('authenticated');
interface DeviceRequest extends Request {
  deviceIdentity?: DeviceIdentity;
}
export const CurrentDevice = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<DeviceRequest>().deviceIdentity ?? denied(),
);

export function deviceMode(ctx: ExecutionContext, reflector: Reflector) {
  const handler = ctx.getHandler(),
    controller = ctx.getClass();
  const access = reflector.get<Mode>(mode, handler);
  if (access === undefined && !reflector.get(scope, controller)) return;
  if (
    !reflector.get(scope, controller) ||
    !['authenticated', 'challenge', 'verify'].includes(access) ||
    [handler, controller].some(
      (target) =>
        reflector.get(ROUTE_ACCESS_KEY, target) !== undefined ||
        reflector.get(REQUIRED_PERMISSIONS_KEY, target) !== undefined,
    )
  )
    throw new InternalServerErrorException(
      'Invalid device route classification',
    );
  return access;
}
@Injectable()
export class DeviceGuard {
  constructor(
    private readonly config: ConfigService,
    private readonly tokens: DeviceTokens,
    private readonly service: DeviceAuthService,
  ) {}
  async authorize(ctx: ExecutionContext, access: Mode) {
    const http = ctx.switchToHttp(),
      req = http.getRequest<DeviceRequest>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    if (this.config.get('AGENT_AUTH_ENABLED') !== true)
      throw new NotFoundException();
    if (
      req.headers['x-api-version'] !== '1' ||
      req.headers['x-tenant-id'] !== undefined ||
      Object.keys(req.query).length
    )
      throw new BadRequestException('Invalid device request context');
    if (access === 'authenticated') {
      if (req.method === 'GET' && req.body !== undefined)
        throw new BadRequestException('Unexpected request body');
      req.deviceIdentity = await this.service
        .current(this.tokens.authenticate(req.headers.authorization))
        .catch(deviceFailure);
    } else {
      if (req.method !== 'POST' || req.headers.authorization !== undefined)
        denied();
    }
    return true;
  }
}

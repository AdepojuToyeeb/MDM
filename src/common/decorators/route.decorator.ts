import { SetMetadata } from '@nestjs/common';

export const ROUTE_ACCESS_KEY = 'route-access';

export enum RouteAccess {
  PUBLIC = 'PUBLIC',
  AUTHENTICATED = 'AUTHENTICATED',
  PLATFORM_ONLY = 'PLATFORM_ONLY',
  PERMISSIONS = 'PERMISSIONS',
  GLOBAL_CAPABLE_READ = 'GLOBAL_CAPABLE_READ',
  PERMISSION_CATALOGUE = 'PERMISSION_CATALOGUE',
}
export const Public = () => SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.PUBLIC);

export const Authenticated = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.AUTHENTICATED);

export const PlatformOnly = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.PLATFORM_ONLY);

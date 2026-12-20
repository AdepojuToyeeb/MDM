import { SetMetadata } from '@nestjs/common';

export const ROUTE_ACCESS_KEY = 'route-access';

export enum RouteAccess {
  PUBLIC = 'PUBLIC',
  AUTHENTICATED = 'AUTHENTICATED',
  SYSTEM_ONLY = 'SYSTEM_ONLY',
  PERMISSIONS = 'PERMISSIONS',
  GLOBAL_CAPABLE_READ = 'GLOBAL_CAPABLE_READ',
  PERMISSION_CATALOGUE = 'PERMISSION_CATALOGUE',
}
export const Public = () => SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.PUBLIC);

export const Authenticated = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.AUTHENTICATED);

export const SystemOnly = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.SYSTEM_ONLY);

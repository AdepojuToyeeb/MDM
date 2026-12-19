import { applyDecorators, SetMetadata } from '@nestjs/common';

import type { PermissionKey } from '../../constants/index.js';
import { ROUTE_ACCESS_KEY, RouteAccess } from './route.decorator.js';

export const REQUIRED_PERMISSIONS_KEY = 'required_permissions';

const permissionsFor =
  (access: RouteAccess) =>
  (first: PermissionKey, ...additional: PermissionKey[]): MethodDecorator =>
    applyDecorators(
      SetMetadata(ROUTE_ACCESS_KEY, access),
      SetMetadata(REQUIRED_PERMISSIONS_KEY, [first, ...additional]),
    );

export const RequirePermissions = permissionsFor(RouteAccess.PERMISSIONS);
export const GlobalCapableRead = permissionsFor(
  RouteAccess.GLOBAL_CAPABLE_READ,
);
export const PermissionCatalogue = permissionsFor(
  RouteAccess.PERMISSION_CATALOGUE,
);

import { PickType } from '@nestjs/swagger';

import { CreateRoleDto } from './create-role.dto.js';

export class ReplaceRolePermissionsDto extends PickType(CreateRoleDto, [
  'permissions',
] as const) {}

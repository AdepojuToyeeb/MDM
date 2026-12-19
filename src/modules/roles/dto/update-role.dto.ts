import {
  OmitType,
  PartialType,
} from '@nestjs/swagger';

import { CreateRoleDto } from './create-role.dto.js';

export class UpdateRoleDto extends PartialType(
  OmitType(CreateRoleDto, ['permissions'] as const),
) {}
import { ApiProperty } from '@nestjs/swagger';
import { PermissionKey, SystemRole } from '../../../constants/index.js';
import type { AuthenticatedIdentity } from '../../../common/types/auth.type.js';

export class IdentityResponseDto implements AuthenticatedIdentity {
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) sessionId!: string;
  @ApiProperty({ type: String, nullable: true }) requestId!: string | null;
  @ApiProperty({ enum: SystemRole }) systemRole!: SystemRole;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  tenantId!: string | null;
  @ApiProperty({ enum: PermissionKey, isArray: true })
  permissions!: PermissionKey[];
}

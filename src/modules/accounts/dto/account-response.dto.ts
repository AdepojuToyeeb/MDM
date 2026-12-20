import { ApiProperty, PickType } from '@nestjs/swagger';
import { MembershipStatus, SystemRole } from '../../../constants/index.js';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';
import { TenantSummaryDto } from '../../tenants/dto/tenant-response.dto.js';
import { RoleResponseDto } from '../../roles/dto/role-response.dto.js';

class AccountRoleDto extends PickType(RoleResponseDto, [
  'id',
  'name',
] as const) {}

class AccountMembershipDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty({ enum: MembershipStatus }) status!: MembershipStatus;
  @ApiProperty({ type: TenantSummaryDto, nullable: true })
  tenant!: TenantSummaryDto | null;
  @ApiProperty({ type: AccountRoleDto, nullable: true })
  role!: AccountRoleDto | null;
}

export class AccountResponseDto extends PickType(UserResponseDto, [
  'id',
  'firstName',
  'lastName',
  'email',
  'status',
  'createdAt',
  'updatedAt',
] as const) {
  @ApiProperty({ enum: SystemRole }) systemRole!: SystemRole;
  @ApiProperty({ type: AccountMembershipDto, nullable: true })
  membership!: AccountMembershipDto | null;
}

import { ApiProperty, PickType } from '@nestjs/swagger';
import { MembershipState, MembershipStatus, UserStatus } from '../../../constants/index.js';
import { RoleResponseDto } from '../../roles/dto/role-response.dto.js';
import { TenantSummaryDto } from '../../tenants/dto/tenant-response.dto.js';

class AssignedRoleDto extends PickType(RoleResponseDto, [
  'id',
  'name',
] as const) {}

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ enum: UserStatus }) status!: UserStatus;
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty({ enum: MembershipStatus }) membershipStatus!: MembershipStatus;
  @ApiProperty({ type: AssignedRoleDto }) role!: AssignedRoleDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

export class ListedUserDto extends UserResponseDto {
  @ApiProperty({ type: TenantSummaryDto }) tenant!: TenantSummaryDto;
  @ApiProperty({
    enum: [MembershipState.CURRENT, MembershipState.REMOVED],
  })
  membershipState!: MembershipState.CURRENT | MembershipState.REMOVED;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
  })
  removedAt!: Date | null;
}

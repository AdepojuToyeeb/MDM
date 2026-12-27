import { ApiProperty } from '@nestjs/swagger';
import { InvitationStatus, UserStatus } from '../../../constants/index.js';
import { TenantSummaryDto } from '../../tenants/dto/tenant-response.dto.js';

export class InvitationResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty({ format: 'uuid' }) roleId!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ format: 'uuid' }) invitedBy!: string;
  @ApiProperty({ enum: InvitationStatus }) status!: InvitationStatus;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  acceptedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class ListedInvitationDto extends InvitationResponseDto {
  @ApiProperty({ type: TenantSummaryDto }) tenant!: TenantSummaryDto;
}

export class SentInvitationDto extends InvitationResponseDto {
  @ApiProperty() emailAccepted!: boolean;
}

export class AcceptedInvitationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty({ enum: UserStatus }) status!: UserStatus;
}

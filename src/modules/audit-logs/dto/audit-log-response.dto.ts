import { ApiProperty } from '@nestjs/swagger';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../../constants/index.js';

export class AuditActorDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
}

export class AuditResourceDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class AuditLogResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) tenantId!:
    string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) actorId!:
    string | null;
  @ApiProperty({ enum: AuditActorType }) actorType!: AuditActorType;
  @ApiProperty({ type: AuditActorDto, nullable: true })
  actor!: AuditActorDto | null;
  @ApiProperty({ enum: AuditAction }) action!: AuditAction;
  @ApiProperty({ enum: AuditResourceType }) resourceType!: AuditResourceType;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) resourceId!:
    string | null;
  @ApiProperty({ type: AuditResourceDto, nullable: true })
  resource!: AuditResourceDto | null;
  @ApiProperty({ type: 'object', additionalProperties: true })
  metadata!: Record<string, unknown>;
  @ApiProperty({ type: String, nullable: true }) requestId!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

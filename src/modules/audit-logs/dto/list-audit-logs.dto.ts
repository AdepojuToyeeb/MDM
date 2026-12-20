import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../../constants/index.js';

// Require a full timestamp and explicit timezone, with PostgreSQL microsecond precision.
const timestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export class ListAuditLogsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AuditAction })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ enum: AuditActorType })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(AuditActorType)
  actorType?: AuditActorType;

  @ApiPropertyOptional({ enum: AuditResourceType })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(AuditResourceType)
  resourceType?: AuditResourceType;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  resourceId?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(128)
  requestId?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'Inclusive start timestamp with timezone. Up to six fractional second digits.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Matches(timestampPattern)
  @IsISO8601({ strict: true, strictSeparator: true })
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'Exclusive end timestamp with timezone. Must be later than from.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Matches(timestampPattern)
  @IsISO8601({ strict: true, strictSeparator: true })
  to?: string;
}

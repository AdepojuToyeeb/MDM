import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsUUID,
  IsString,
  Length,
  NotContains,
  IsEnum,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  EnrollmentTokenType,
  EnrollmentApprovalMode,
  EnrollmentTokenStatus,
  SortOrder,
} from '../../../constants/index.js';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';
import { trimEnrollmentText } from './create-enrollment-token.dto.js';
export enum TokenSortField {
  NAME = 'name',
  CREATED_AT = 'createdAt',
  EXPIRES_AT = 'expiresAt',
  MAX_USES = 'maxUses',
  USED_COUNT = 'usedCount',
}
export class ListEnrollmentTokensDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 150,
    description: 'Literal case-insensitive name substring.',
  })
  @IsOptional()
  @Transform(trimEnrollmentText)
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  search?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  createdBy?: string;
  @ApiPropertyOptional({ enum: EnrollmentTokenType })
  @IsOptional()
  @IsEnum(EnrollmentTokenType)
  tokenType?: EnrollmentTokenType;
  @ApiPropertyOptional({
    enum: EnrollmentApprovalMode,
    description: 'Issued approval mode.',
  })
  @IsOptional()
  @IsEnum(EnrollmentApprovalMode)
  approvalMode?: EnrollmentApprovalMode;
  @ApiPropertyOptional({ enum: EnrollmentTokenStatus })
  @IsOptional()
  @IsEnum(EnrollmentTokenStatus)
  status?: EnrollmentTokenStatus;
  @ApiPropertyOptional({
    enum: TokenSortField,
    default: TokenSortField.CREATED_AT,
  })
  @IsOptional()
  @IsEnum(TokenSortField)
  sortBy: TokenSortField = TokenSortField.CREATED_AT;
  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.DESC;
}

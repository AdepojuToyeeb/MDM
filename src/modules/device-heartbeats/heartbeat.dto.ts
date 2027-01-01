import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsBoolean,
  IsEnum,
  IsInt,
  Max,
  Min,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { NetworkType } from '../../entities/device-runtime-state.entity.js';
export class HeartbeatDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 64,
    minLength: 1,
    example: '1.0',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^(?!.*\p{Cc})(?=.*\S).*$/u)
  agentVersion?: string | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: 100,
    example: 85,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  batteryLevel?: number | null;
  @ApiPropertyOptional({ type: Boolean, nullable: true, example: true })
  @IsOptional()
  @IsBoolean()
  charging?: boolean | null;
  @ApiPropertyOptional({ enum: NetworkType, nullable: true, example: 'WIFI' })
  @IsOptional()
  @IsEnum(NetworkType)
  networkType?: NetworkType | null;
}
export class ReceiptDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2027-01-01T12:00:00.000Z',
  })
  receivedAt!: Date;
}

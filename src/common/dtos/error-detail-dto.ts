import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

export class ErrorDetailDto {
  @ApiProperty({
    example: 'Conflict',
  })
  title!: string;

  @ApiProperty({
    example: 409,
    type: Number,
  })
  status!: number;

  @ApiProperty({
    example: 'Property already exists',
  })
  detail!: string;

  @ApiPropertyOptional({
    example: 'PROPERTY_ALREADY_EXISTS',
  })
  code?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Property must be a string'],
  })
  errors?: string[];
}
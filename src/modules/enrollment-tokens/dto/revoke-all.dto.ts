import { ApiProperty } from '@nestjs/swagger';
import { Equals } from 'class-validator';
export class RevokeAllDto {
  @ApiProperty({ type: Boolean, enum: [true], example: true })
  @Equals(true)
  confirm!: boolean;
}
export class RevokeAllResponseDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 12 })
  revokedCount!: number;
}

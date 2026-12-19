import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateUserRoleDto {
  @ApiProperty({
    example: '8d84a23d-76bf-4604-bc81-c1c6b31ffd46',
  })
  @IsUUID()
  roleId!: string;
}

import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class RestoreUserDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Role to assign to the restored membership',
  })
  @IsUUID()
  roleId!: string;
}

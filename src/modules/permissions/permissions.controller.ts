import { Controller, Get } from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { PermissionsService } from './permissions.service.js';
import { PermissionCatalogue } from '../../common/decorators/permissions.decorator.js';
import { PermissionKey } from '../../constants/permission-key.enum.js';

import { ApiAccessErrors } from '../../common/swagger/tenant-access.js';

@ApiAccessErrors()
@ApiTags('Permissions')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@Controller({
  path: 'permissions',
  version: '1',
})
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @ApiOperation({
    summary:
      'List the global permission catalogue. No tenant selection is required.',
  })
  @ApiOkResponse({
    schema: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'key', 'description'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          key: { type: 'string', enum: Object.values(PermissionKey) },
          description: { type: 'string', nullable: true },
        },
      },
    },
  })
  @PermissionCatalogue(PermissionKey.PERMISSIONS_READ)
  async findAll() {
    return this.permissionsService.findAll();
  }
}

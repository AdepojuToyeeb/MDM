import { Controller } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';

@ApiHeader({
  name: 'X-API-Version',
  description: 'API contract version',
  required: true,
  schema: {
    type: 'string',
    default: '1',
  },
})
@Controller('tenants')
export class TenantsController {}

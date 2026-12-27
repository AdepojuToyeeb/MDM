import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AppService } from './app.service.js';

import {
  errrorResponse,
  unauthorizedResponse,
} from './common/swagger/response.js';

@ApiBearerAuth()
@ApiUnauthorizedResponse(unauthorizedResponse)
@ApiForbiddenResponse(
  errrorResponse({
    status: 403,
    detail: 'You do not have permission to access this resource',
    code: 'ACCESS_DENIED',
  }),
)
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}

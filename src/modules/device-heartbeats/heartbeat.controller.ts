import { Controller, Body, Post, HttpCode, Header } from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiBody,
  ApiResponse,
} from '@nestjs/swagger';
import { errrorResponse } from '../../common/swagger/response.js';
import {
  DeviceAuthenticated,
  DeviceController,
  CurrentDevice,
} from '../device-auth/device.guard.js';
import { DeviceIdentity } from '../device-auth/device-auth.dto.js';
import { HeartbeatDto, ReceiptDto } from './heartbeat.dto.js';
import { HeartbeatService } from './heartbeat.service.js';

function problem(status: number, detail: string) {
  return ApiResponse({ status, ...errrorResponse({ status, detail }) });
}
@ApiTags('Device heartbeats')
@DeviceController()
@Controller({ path: 'agent/heartbeat', version: '1' })
export class HeartbeatController {
  constructor(private readonly service: HeartbeatService) {}
  @Post()
  @DeviceAuthenticated()
  @ApiBearerAuth('device')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Replace the latest runtime snapshot',
    description:
      'Operational bearer only. No tenant header or query. An empty object is valid. Omitted and null fields both clear previous measurements. Maximum 2048 bytes. Responses use no-store. Respect Retry-After on 429.',
  })
  @ApiBody({
    type: HeartbeatDto,
    examples: {
      complete: {
        value: {
          batteryLevel: 85,
          charging: true,
          networkType: 'WIFI',
          agentVersion: '1.0',
        },
      },
      unavailable: {
        value: { batteryLevel: null, charging: null, networkType: 'UNKNOWN' },
      },
    },
  })
  @ApiOkResponse({ type: ReceiptDto })
  @problem(400, 'Request validation failed')
  @problem(401, 'Device authentication failed')
  @problem(404, 'Not Found')
  @problem(413, 'Payload Too Large')
  @problem(429, 'Retry later')
  @problem(500, 'An unexpected server error occurred')
  @problem(503, 'Service temporarily unavailable')
  send(@CurrentDevice() identity: DeviceIdentity, @Body() body: HeartbeatDto) {
    return this.service.accept(identity, body);
  }
}

import { Body, Controller, Get, HttpCode, Post, Header } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiNotFoundResponse,
  ApiInternalServerErrorResponse,
  ApiServiceUnavailableResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  badRequestResponse,
  errrorResponse,
  internalErrorResponse,
} from '../../common/swagger/response.js';
import { DeviceAuthService, deviceFailure } from './device-auth.service.js';
import {
  DeviceController,
  DeviceRoute,
  DeviceAuthenticated,
  CurrentDevice,
} from './device.guard.js';
import {
  DeviceChallengeDto,
  DeviceProofDto,
  DeviceIdentity,
  DeviceChallengeResponse,
  DeviceTokenResponse,
} from './device-auth.dto.js';

@ApiTags('Operational device authentication')
@ApiBadRequestResponse(badRequestResponse)
@ApiUnauthorizedResponse(
  errrorResponse({ status: 401, detail: 'Device authentication failed' }),
)
@ApiNotFoundResponse(
  errrorResponse({ status: 404, detail: 'Device authentication unavailable' }),
)
@ApiResponse({
  status: 429,
  ...errrorResponse({ status: 429, detail: 'Retry later' }),
})
@ApiInternalServerErrorResponse(internalErrorResponse)
@ApiServiceUnavailableResponse(
  errrorResponse({ status: 503, detail: 'Service temporarily unavailable' }),
)
@DeviceController()
@Controller({ path: 'agent/auth', version: '1' })
export class DeviceAuthController {
  constructor(private readonly service: DeviceAuthService) {}
  @Post('challenge')
  @ApiResponse({
    status: 413,
    ...errrorResponse({ status: 413, detail: 'Payload Too Large' }),
  })
  @DeviceRoute('challenge')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Issue a single-use challenge for 60 seconds',
    description:
      'No bearer or X-Tenant-ID. Requires an active operational credential. Disabled returns 404. Responses use no-store.',
    security: [],
  })
  @ApiResponse({ status: 200, type: DeviceChallengeResponse })
  challenge(@Body() dto: DeviceChallengeDto) {
    return this.service.challenge(dto).catch(deviceFailure);
  }
  @Post('verify')
  @ApiResponse({
    status: 413,
    ...errrorResponse({ status: 413, detail: 'Payload Too Large' }),
  })
  @DeviceRoute('verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Exchange a P-256 proof for a device bearer',
    description:
      'No bearer or X-Tenant-ID. Up to 900 seconds capped by credential expiration. No refresh token. Responses use no-store.',
    security: [],
  })
  @ApiResponse({ status: 200, type: DeviceTokenResponse })
  verify(@Body() dto: DeviceProofDto) {
    return this.service.verify(dto).catch(deviceFailure);
  }
  @Get('me')
  @DeviceAuthenticated()
  @ApiBearerAuth('device')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read live operational identity',
    description:
      'Device bearer only. Rejects X-Tenant-ID. No heartbeat. Responses use no-store.',
  })
  @ApiResponse({ status: 200, type: DeviceIdentity })
  me(@CurrentDevice() identity: DeviceIdentity) {
    return identity;
  }
}

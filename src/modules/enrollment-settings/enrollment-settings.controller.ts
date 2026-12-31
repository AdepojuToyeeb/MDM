import { Controller, Get, Patch, Body, HttpCode } from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import {
  ApiAccessErrors,
  ApiTenantSelection,
} from '../../common/swagger/tenant-access.js';
import { internalErrorResponse } from '../../common/swagger/response.js';
import { CurrentTenantContext } from '../../common/decorators/tenant-id.decorator.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import type { TenantAccessContext } from '../../common/types/tenants.type.js';
import { PermissionKey } from '../../constants/index.js';
import { EnrollmentSettingsService } from './enrollment-settings.service.js';
import { UpdateEnrollmentSettingsDto } from './dto/update-enrollment-settings.dto.js';
import { EnrollmentSettingsResponseDto } from './dto/enrollment-settings-response.dto.js';
@ApiTags('enrollment-settings')
@ApiBearerAuth()
@ApiAccessErrors()
@ApiInternalServerErrorResponse(internalErrorResponse)
@Controller({ path: 'enrollment-settings', version: '1' })
export class EnrollmentSettingsController {
  constructor(private readonly service: EnrollmentSettingsService) {}
  @Get()
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_SETTINGS_READ)
  @ApiOperation({
    summary: 'Read tenant enrollment policy',
    description:
      'Requires enrollment-settings:read. Returns current policy including tenant limits.',
  })
  @HttpCode(200)
  @ApiOkResponse({ type: EnrollmentSettingsResponseDto })
  read(@CurrentTenantContext() context: TenantAccessContext) {
    return this.service.read(context);
  }

  @Patch()
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_SETTINGS_UPDATE)
  @ApiOperation({
    summary: 'Update tenant enrollment policy',
    description:
      'Requires enrollment-settings:update. Supply at least one change. Pausing preserves outstanding tokens and their deadlines.',
  })
  @HttpCode(200)
  @ApiOkResponse({ type: EnrollmentSettingsResponseDto })
  update(
    @CurrentTenantContext() context: TenantAccessContext,
    @Body() dto: UpdateEnrollmentSettingsDto,
  ) {
    return this.service.update(context, dto);
  }
}

import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Header,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiInternalServerErrorResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import {
  ApiListResponse,
  ApiAccessErrors,
  ApiTenantSelection,
} from '../../common/swagger/tenant-access.js';
import {
  internalErrorResponse,
  errrorResponse,
} from '../../common/swagger/response.js';
import { CurrentTenantContext } from '../../common/decorators/tenant-id.decorator.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import type { TenantAccessContext } from '../../common/types/tenants.type.js';
import { PermissionKey } from '../../constants/index.js';
import { EnrollmentTokensService } from './enrollment-tokens.service.js';
import { CreateEnrollmentTokenDto } from './dto/create-enrollment-token.dto.js';
import { ListEnrollmentTokensDto } from './dto/list-enrollment-tokens.dto.js';
import {
  EnrollmentTokenResponseDto,
  CreatedEnrollmentTokenResponseDto,
} from './dto/enrollment-token-response.dto.js';
import { RevokeAllDto, RevokeAllResponseDto } from './dto/revoke-all.dto.js';
@ApiTags('enrollment-tokens')
@ApiBearerAuth()
@ApiAccessErrors()
@ApiInternalServerErrorResponse(internalErrorResponse)
@Controller({ path: 'enrollment-tokens', version: '1' })
export class EnrollmentTokensController {
  constructor(private readonly service: EnrollmentTokensService) {}
  @Post()
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_TOKENS_CREATE)
  @ApiOperation({
    summary: 'Issue an enrollment token',
    description:
      'Requires enrollment-tokens:create. Multi-use requires enrollment-tokens:create-bulk. Device binding requires devices:read. Copy the one-time secret securely at issuance. This is the only secret response. Enrolled devices require separate credentials.',
  })
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: CreatedEnrollmentTokenResponseDto })
  @ApiConflictResponse(
    errrorResponse({
      status: 409,
      code: 'ENROLLMENT_DISABLED',
      detail: 'Enrollment is disabled',
      description:
        'Enrollment paused, device ineligible or existing outstanding authorization.',
    }),
  )
  create(
    @CurrentTenantContext() context: TenantAccessContext,
    @Body() dto: CreateEnrollmentTokenDto,
  ) {
    return this.service.create(context, dto);
  }

  @Get()
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_TOKENS_READ)
  @ApiOperation({
    summary: 'List enrollment authorizations',
    description:
      'Requires enrollment-tokens:read. Lists issued restrictions, lifecycle and current availability.',
  })
  @ApiListResponse(EnrollmentTokenResponseDto)
  list(
    @CurrentTenantContext() context: TenantAccessContext,
    @Query() dto: ListEnrollmentTokensDto,
  ) {
    return this.service.list(context, dto);
  }

  @Get(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_TOKENS_READ)
  @ApiOperation({
    summary: 'Read token metadata',
    description: 'Requires enrollment-tokens:read. Returns metadata only.',
  })
  @HttpCode(200)
  @ApiOkResponse({ type: EnrollmentTokenResponseDto })
  read(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.read(context, id);
  }

  @Post('revoke-all')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_TOKENS_REVOKE_ALL)
  @ApiOperation({
    summary: 'Revoke all outstanding tokens',
    description:
      'Requires enrollment-tokens:revoke-all. Confirm to revoke every outstanding authorization in this tenant.',
  })
  @HttpCode(200)
  @ApiOkResponse({ type: RevokeAllResponseDto })
  revokeAll(
    @CurrentTenantContext() context: TenantAccessContext,
    @Body() dto: RevokeAllDto,
  ) {
    return this.service.revokeAll(context, dto.confirm);
  }

  @Post(':id/revoke')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ENROLLMENT_TOKENS_REVOKE)
  @ApiOperation({
    summary: 'Revoke an enrollment token',
    description:
      'Requires enrollment-tokens:revoke. Terminal tokens return 204 without a new audit event.',
  })
  @HttpCode(204)
  @ApiNoContentResponse()
  revoke(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    if (
      body != null &&
      (typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Revocation takes no request fields',
      });
    }
    return this.service.revoke(context, id);
  }
}

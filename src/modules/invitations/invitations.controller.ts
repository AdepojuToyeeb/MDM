import type { AuthenticatedRequest } from '../../common/types/auth.type.js';
import {
  Controller,
  Req,
  Get,
  Post,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';

import {
  ApiTags,
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
} from '@nestjs/swagger';

import { InvitationsService } from './invitations.service.js';

import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';

import { PermissionKey } from '../../constants/index.js';

import { Public } from '../../common/decorators/route.decorator.js';

import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';
import {
  GlobalCapableRead,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator.js';
import {
  CurrentReadScope,
  CurrentTenantContext,
} from '../../common/decorators/tenant-id.decorator.js';
import { PaginationQueryDto } from '../../common/dtos/pagination-query.dto.js';
import { ApiTenantSelection } from '../../common/swagger/tenant-access.js';

@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@ApiTags('Invitations')
@Controller({
  path: 'invitations',
  version: '1',
})
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post()
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Tenant-ID',
    required: false,
    description: 'Required for system administrators',
  })
  @RequirePermissions(PermissionKey.USERS_CREATE)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create and send an invitation',
  })
  async create(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Body()
    dto: CreateInvitationDto,
  ) {
    return this.invitationsService.create(context, dto);
  }

  @Get()
  @ApiBearerAuth()
  @ApiTenantSelection('list')
  @GlobalCapableRead(PermissionKey.USERS_READ)
  @ApiOperation({
    summary: 'List invitations',
  })
  async findAll(
    @CurrentReadScope()
    context: ReadScope,

    @Query()
    query: PaginationQueryDto,
  ) {
    return this.invitationsService.findAll(context, query.page, query.limit);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Tenant-ID',
    required: false,
  })
  @RequirePermissions(PermissionKey.USERS_READ)
  @ApiOperation({
    summary: 'Retrieve an invitation',
  })
  async findOne(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.invitationsService.findOne(context, id);
  }

  @Post(':id/resend')
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Tenant-ID',
    required: false,
  })
  @RequirePermissions(PermissionKey.USERS_CREATE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resend an invitation',
  })
  async resend(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.invitationsService.resend(context, id);
  }

  @Post(':id/revoke')
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Tenant-ID',
    required: false,
  })
  @RequirePermissions(PermissionKey.USERS_CREATE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke an invitation',
  })
  async revoke(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    id: string,
  ): Promise<void> {
    await this.invitationsService.revoke(context, id);
  }

  @Post('accept')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Accept an invitation',
  })
  async accept(
    @Req() request: AuthenticatedRequest,
    @Body()
    dto: AcceptInvitationDto,
  ) {
    return this.invitationsService.accept(
      dto,
      request.id == null ? null : String(request.id),
    );
  }
}

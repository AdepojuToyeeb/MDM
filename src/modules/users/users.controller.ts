import {
  Controller,
  Get,
  Patch,
  Put,
  Delete,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';

import {
  ApiTags,
  ApiConflictResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';

import { UsersService } from './users.service.js';

import { UpdateUserDto } from './dto/update-user.dto.js';
import { UpdateUserRoleDto } from './dto/update-user-role.dto.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';

import { PermissionKey } from '../../constants/index.js';
import {
  GlobalCapableRead,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator.js';
import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';
import {
  CurrentReadScope,
  CurrentTenantContext,
} from '../../common/decorators/tenant-id.decorator.js';

import { ListedUserDto, UserResponseDto } from './dto/user-response.dto.js';
import {
  ApiAccessErrors,
  ApiTenantSelection,
  ApiListResponse,
} from '../../common/swagger/tenant-access.js';
import { RestoreUserDto } from './dto/restore-user.dto.js';
import { ListUsersDto } from './dto/list-users.dto.js';

@ApiTags('Users')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@ApiAccessErrors()
@Controller({
  path: 'users',
  version: '1',
})
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiTenantSelection('list')
  @ApiListResponse(ListedUserDto)
  @GlobalCapableRead(PermissionKey.USERS_READ)
  @ApiOperation({
    summary: 'List tenant users',
  })
  async findAll(
    @CurrentReadScope()
    context: ReadScope,

    @Query()
    query: ListUsersDto,
  ) {
    return this.usersService.findAll(
      context,
      query.page,
      query.limit,
      query.membershipState,
    );
  }

  @ApiOkResponse({ type: UserResponseDto })
  @Get(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.USERS_READ)
  @ApiOperation({
    summary: 'Retrieve a tenant user',
  })
  async findOne(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    userId: string,
  ) {
    return this.usersService.findOne(context, userId);
  }

  @ApiOkResponse({ type: UserResponseDto })
  @Patch(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.USERS_UPDATE)
  @ApiOperation({
    summary: 'Update user information',
  })
  async update(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    userId: string,

    @Body()
    dto: UpdateUserDto,
  ) {
    return this.usersService.update(context, userId, dto);
  }

  @ApiOkResponse({ type: UserResponseDto })
  @Put(':id/role')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.USERS_UPDATE)
  @ApiOperation({
    summary: 'Replace the assigned user role',
  })
  async updateRole(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    userId: string,

    @Body()
    dto: UpdateUserRoleDto,
  ) {
    return this.usersService.updateRole(context, userId, dto);
  }

  @Patch(':id/status')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.USERS_SUSPEND)
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Suspend or reactivate a user',
  })
  async updateStatus(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    userId: string,

    @Body()
    dto: UpdateUserStatusDto,
  ): Promise<void> {
    await this.usersService.updateStatus(context, userId, dto);
  }

  @Delete(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.USERS_DELETE)
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a user from the tenant',
  })
  async remove(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    userId: string,
  ): Promise<void> {
    await this.usersService.remove(context, userId);
  }

  @Post(':id/restore')
  @ApiConflictResponse({ description: 'Membership is current, account is ineligible or tenant is inactive' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PermissionKey.USERS_RESTORE)
  @ApiTenantSelection('scoped')
  @ApiOperation({
    summary:
      'Restores a previously removed user to the organization and assigns a new role.',
  })
  @ApiNoContentResponse({
    description: 'Membership restored successfully',
  })
  async restore(
    @CurrentTenantContext()
    context: TenantAccessContext,

    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    dto: RestoreUserDto,
  ): Promise<void> {
    await this.usersService.restore(context, id, dto);
  }
}

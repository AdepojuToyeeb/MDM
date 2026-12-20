import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiCreatedResponse,
  ApiConflictResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { RolesService } from './roles.service.js';
import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { ReplaceRolePermissionsDto } from './dto/replace-role-permissions.dto.js';
import { PermissionKey } from '../../constants/index.js';
import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';
import {
  GlobalCapableRead,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator.js';
import { PaginationQueryDto } from '../../common/dtos/pagination-query.dto.js';
import {
  CurrentReadScope,
  CurrentTenantContext,
} from '../../common/decorators/tenant-id.decorator.js';

import { ListedRoleDto, RoleResponseDto } from './dto/role-response.dto.js';
import {
  ApiAccessErrors,
  ApiTenantSelection,
  ApiListResponse,
} from '../../common/swagger/tenant-access.js';

@ApiTags('Roles')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@ApiAccessErrors()
@Controller({
  path: 'roles',
  version: '1',
})
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @ApiCreatedResponse({ type: RoleResponseDto })
  @ApiConflictResponse({ description: 'A role with this name already exists in the tenant.' })
  @ApiServiceUnavailableResponse({ description: 'The permission registry is not synchronized.' })
  @Post()
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ROLES_CREATE)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a tenant role',
  })
  async create(
    @CurrentTenantContext() context: TenantAccessContext,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.create(context, dto);
  }

  @Get()
  @ApiTenantSelection('list')
  @ApiListResponse(ListedRoleDto, 'data')
  @GlobalCapableRead(PermissionKey.ROLES_READ)
  @ApiOperation({
    summary: 'List tenant roles',
  })
  async findAll(
    @CurrentReadScope() context: ReadScope,
    @Query() query: PaginationQueryDto,
  ) {
    return this.rolesService.findAll(context, query.page, query.limit);
  }

  @ApiOkResponse({ type: RoleResponseDto })
  @Get(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ROLES_READ)
  @ApiOperation({
    summary: 'Retrieve a tenant role',
  })
  async findOne(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) roleId: string,
  ) {
    return this.rolesService.findOne(context, roleId);
  }

  @ApiOkResponse({ type: RoleResponseDto })
  @ApiConflictResponse({ description: 'A role with this name already exists in the tenant.' })
  @Patch(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ROLES_UPDATE)
  @ApiOperation({
    summary: 'Update role metadata',
  })
  async update(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) roleId: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rolesService.update(context, roleId, dto);
  }

  @ApiOkResponse({ type: RoleResponseDto })
  @ApiServiceUnavailableResponse({ description: 'The permission registry is not synchronized.' })
  @Put(':id/permissions')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ROLES_UPDATE)
  @ApiOperation({
    summary: 'Replace role permissions',
  })
  async replacePermissions(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) roleId: string,
    @Body() dto: ReplaceRolePermissionsDto,
  ) {
    return this.rolesService.replacePermissions(
      context,
      roleId,
      dto.permissions,
    );
  }

  @ApiConflictResponse({ description: 'The role is still assigned to a member.' })
  @Delete(':id')
  @ApiTenantSelection('scoped')
  @RequirePermissions(PermissionKey.ROLES_DELETE)
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a tenant role',
  })
  async remove(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) roleId: string,
  ): Promise<void> {
    await this.rolesService.remove(context, roleId);
  }
}

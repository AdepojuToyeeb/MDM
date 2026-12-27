import { CurrentAuth } from '../../common/decorators/auth.decorators.js';
import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import {
  ApiTags,
  ApiHeader,
  ApiOperation,
  ApiCreatedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiExtraModels,
  ApiParam,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiInternalServerErrorResponse,
  ApiNoContentResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { TenantsService } from './tenants.service.js';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
import { TenantResponseDto } from './dto/tenant-response.dto.js';
import { toTenantResponse } from './mapper/tenant.mapper.js';
import { ErrorDetailDto } from '../../common/dtos/error-detail-dto.js';
import {
  badRequestResponse,
  internalErrorResponse,
  invalidUuidResponse,
  tenantNotFoundResponse,
  tenantSlugConflictResponse,
} from '../../common/swagger/response.js';
import type { PaginatedResponse } from '../../common/types/paginated-response.type.js';
import { ApiAccessErrors, ApiListResponse } from '../../common/swagger/tenant-access.js';
import { ListTenantsQueryDto } from './dto/get-tenants.dto.js';
import { UpdateTenantDto } from './dto/update-tenant.dto.js';
import { UpdateTenantStatusDto } from './dto/update-tenant-status.dto.js';
import { SystemOnly } from '../../common/decorators/route.decorator.js';

@ApiTags('Tenants')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: {
    type: 'string',
    default: '1',
  },
})
@Controller({
  path: 'tenants',
  version: '1',
})
@ApiInternalServerErrorResponse(internalErrorResponse)
@ApiExtraModels(ErrorDetailDto)
@ApiAccessErrors(true)
@SystemOnly()
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a tenant' })
  @ApiCreatedResponse({
    description: 'Tenant successfully created',
    type: TenantResponseDto,
  })
  @ApiBadRequestResponse(badRequestResponse)
  @ApiConflictResponse(tenantSlugConflictResponse)
  async create(
    @Body() dto: CreateTenantDto,
    @CurrentAuth() identity: AuthenticatedIdentity,
  ): Promise<TenantResponseDto> {
    const tenant = await this.tenantsService.create(dto, identity);
    return toTenantResponse(tenant);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve a tenant by ID' })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
    description: 'Unique tenant identifier',
  })
  @ApiOkResponse({
    description: 'Tenant successfully retrieved',
    type: TenantResponseDto,
  })
  @ApiBadRequestResponse(invalidUuidResponse)
  @ApiNotFoundResponse(tenantNotFoundResponse)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TenantResponseDto> {
    const tenant = await this.tenantsService.findOne(id);
    return toTenantResponse(tenant);
  }

  @Get()
  @ApiOperation({ summary: 'Retrieve paginated tenants' })
  @ApiListResponse(TenantResponseDto)
  @ApiBadRequestResponse(badRequestResponse)
  async findAll(
    @Query() query: ListTenantsQueryDto,
  ): Promise<PaginatedResponse<TenantResponseDto>> {
    const result = await this.tenantsService.findAll(query);

    return {
      ...result,
      data: result.data.map(toTenantResponse),
    };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a tenant' })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Tenant successfully updated',
    type: TenantResponseDto,
  })
  @ApiBadRequestResponse(badRequestResponse)
  @ApiNotFoundResponse(tenantNotFoundResponse)
  @ApiConflictResponse(tenantSlugConflictResponse)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
    @CurrentAuth() identity: AuthenticatedIdentity,
  ): Promise<TenantResponseDto> {
    const tenant = await this.tenantsService.update(id, dto, identity);

    return toTenantResponse(tenant);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update tenant status' })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
  })
  @ApiOkResponse({
    description: 'Tenant status successfully updated',
    type: TenantResponseDto,
  })
  @ApiBadRequestResponse(badRequestResponse)
  @ApiNotFoundResponse(tenantNotFoundResponse)
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantStatusDto,
    @CurrentAuth() identity: AuthenticatedIdentity,
  ): Promise<TenantResponseDto> {
    const tenant = await this.tenantsService.updateStatus(id, dto, identity);

    return toTenantResponse(tenant);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a tenant' })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
  })
  @ApiNoContentResponse({
    description: 'Tenant successfully deleted',
  })
  @ApiBadRequestResponse(invalidUuidResponse)
  @ApiNotFoundResponse(tenantNotFoundResponse)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() identity: AuthenticatedIdentity,
  ): Promise<void> {
    await this.tenantsService.remove(id, identity);
  }
}

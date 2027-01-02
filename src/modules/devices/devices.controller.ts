import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import { PermissionKey } from '../../constants/index.js';
import {
  GlobalCapableRead,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator.js';
import {
  CurrentReadScope,
  CurrentTenantContext,
} from '../../common/decorators/tenant-id.decorator.js';
import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';
import {
  ApiAccessErrors,
  ApiListResponse,
  ApiTenantSelection,
} from '../../common/swagger/tenant-access.js';
import {
  errrorResponse,
  internalErrorResponse,
} from '../../common/swagger/response.js';
import { DevicesService } from './devices.service.js';
import { CreateDeviceDto } from './dto/create-device.dto.js';
import { ListDevicesDto } from './dto/list-devices.dto.js';
import { UpdateDeviceDto } from './dto/update-device.dto.js';
import {
  DeviceDetailDto,
  DeviceResponseDto,
  ListedDeviceDto,
} from './dto/device-response.dto.js';

const missing = errrorResponse({
  status: 404,
  code: 'DEVICE_NOT_FOUND',
  detail: 'Device not found',
  description: 'Tenant or scoped device not found.',
});
const duplicate = errrorResponse({
  status: 409,
  code: 'DEVICE_SERIAL_NUMBER_ALREADY_EXISTS',
  detail: 'Serial number already registered in this tenant',
  description:
    'DEVICE_SERIAL_NUMBER_ALREADY_EXISTS or DEVICE_ASSET_TAG_ALREADY_EXISTS.',
});

@ApiTags('Devices')
@ApiBearerAuth()
@ApiAccessErrors()
@ApiInternalServerErrorResponse(internalErrorResponse)
@Controller({ path: 'devices', version: '1' })
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Post()
  @RequirePermissions(PermissionKey.DEVICES_CREATE)
  @ApiTenantSelection('scoped')
  @ApiOperation({
    summary: 'Register a device',
    description:
      'Requires devices:create. Registers an asset pending enrollment in the active tenant.',
  })
  @ApiCreatedResponse({ type: DeviceResponseDto })
  @ApiConflictResponse(duplicate)
  create(
    @CurrentTenantContext() context: TenantAccessContext,
    @Body() dto: CreateDeviceDto,
  ) {
    return this.devices.create(context, dto);
  }

  @Get()
  @GlobalCapableRead(PermissionKey.DEVICES_READ)
  @ApiTenantSelection('list')
  @ApiOperation({
    summary: 'List registered devices',
    description:
      'Requires devices:read. Inventory filters also require device-inventory:read and match only fields observed in the most recent report. manufacturer refers to the registry. Returns matching assets in the authorized scope. Sort by lastSeenAt with sortBy=lastSeenAt. Sort ties use device ID and nulls sort last.',
  })
  @ApiListResponse(ListedDeviceDto)
  findAll(
    @CurrentReadScope() scope: ReadScope,
    @Query() query: ListDevicesDto,
  ) {
    return this.devices.findAll(scope, query);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.DEVICES_READ)
  @ApiTenantSelection('scoped')
  @ApiOperation({
    summary: 'Retrieve a device',
    description: 'Requires devices:read in the selected active tenant.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: DeviceDetailDto })
  @ApiNotFoundResponse(missing)
  findOne(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.devices.findOne(context, id);
  }

  @Patch(':id')
  @RequirePermissions(PermissionKey.DEVICES_UPDATE)
  @ApiTenantSelection('scoped')
  @ApiOperation({
    summary: 'Edit registered device information',
    description:
      'Requires devices:update. Supply at least one field (otherwise 400 NO_FIELDS_TO_UPDATE). Null clears optional values. Serial changes require a never-enrolled pending device.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: DeviceResponseDto })
  @ApiNotFoundResponse(missing)
  @ApiConflictResponse({
    ...duplicate,
    description:
      duplicate.description +
      ' Also DEVICE_SERIAL_NUMBER_IMMUTABLE or DEVICE_NOT_EDITABLE.',
  })
  update(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeviceDto,
  ) {
    return this.devices.update(context, id, dto);
  }
}

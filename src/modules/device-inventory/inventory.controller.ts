import {
  applyDecorators,
  Controller,
  Header,
  Param,
  ParseUUIDPipe,
  Body,
  Get,
  Put,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiResponse,
  ApiParam,
} from '@nestjs/swagger';
import { errrorResponse } from '../../common/swagger/response.js';
import {
  ApiTenantSelection,
  ApiAccessErrors,
} from '../../common/swagger/tenant-access.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentTenantContext } from '../../common/decorators/tenant-id.decorator.js';
import type { TenantAccessContext } from '../../common/types/tenants.type.js';
import { PermissionKey } from '../../constants/index.js';
import {
  DeviceAuthenticated,
  DeviceController,
  CurrentDevice,
} from '../device-auth/device.guard.js';
import { DeviceIdentity } from '../device-auth/device-auth.dto.js';
import { InventoryService } from './inventory.service.js';
import {
  HardwareReport,
  OsReport,
  SecurityReport,
  SyncResponse,
  InventoryAck,
  InventoryOverview,
  HardwareObservation,
  OsObservation,
  SecurityObservation,
} from './inventory.dto.js';

function problem(status: number, detail: string, code?: string) {
  return ApiResponse({ status, ...errrorResponse({ status, detail, code }) });
}
function operational(write = false) {
  return applyDecorators(
    DeviceAuthenticated(),
    ApiBearerAuth('device'),
    Header('Cache-Control', 'no-store'),
    ApiOperation({
      summary: write
        ? 'Submit section inventory'
        : 'Read accepted inventory revisions',
      description:
        'Device JWT only. No tenant or query. Respect Retry-After on 429. ' +
        (write
          ? '8192 bytes. Schema 1. Other versions return 400 UNSUPPORTED_INVENTORY_SCHEMA. Start at 1, advance up to 1024. Retry identical revision for original receipt. STALE_REVISION, REVISION_CONFLICT and REVISION_GAP require reconciliation. COMPLETE requires all fields and no limitations. PARTIAL requires a nonempty subset and a limitation. FAILED requires COLLECTION_ERROR and UNAVAILABLE excludes it. Both require empty data and limitations describing the failure. Omit unavailable values. Null is invalid. Report both storage values together.'
          : ''),
    }),
    ApiOkResponse({ type: write ? InventoryAck : SyncResponse }),
    problem(400, 'Request validation failed'),
    problem(401, 'Device authentication failed', 'DEVICE_AUTH_FAILED'),
    problem(404, 'Not Found'),
    problem(429, 'Retry later'),
    problem(500, 'An unexpected server error occurred'),
    problem(503, 'Service temporarily unavailable'),
    ...(write
      ? [
          problem(409, 'Reconcile inventory revision', 'REVISION_CONFLICT'),
          problem(413, 'Payload Too Large'),
        ]
      : []),
  );
}
@ApiTags('Agent inventory')
@DeviceController()
@Controller({ path: 'agent/inventory', version: '1' })
export class AgentInventoryController {
  constructor(private readonly service: InventoryService) {}
  @Get('sync-state') @operational() state(@CurrentDevice() id: DeviceIdentity) {
    return this.service.sync(id);
  }
  @Put('hardware') @operational(true) hardware(
    @CurrentDevice() id: DeviceIdentity,
    @Body() report: HardwareReport,
  ) {
    return this.service.accept(id, 'HARDWARE', report);
  }
  @Put('os') @operational(true) os(
    @CurrentDevice() id: DeviceIdentity,
    @Body() report: OsReport,
  ) {
    return this.service.accept(id, 'OPERATING_SYSTEM', report);
  }
  @Put('security') @operational(true) security(
    @CurrentDevice() id: DeviceIdentity,
    @Body() report: SecurityReport,
  ) {
    return this.service.accept(id, 'SECURITY', report);
  }
}
@ApiTags('Device inventory')
@ApiBearerAuth()
@ApiAccessErrors()
@Controller({ path: 'devices/:id/inventory', version: '1' })
export class InventoryController {
  constructor(private readonly service: InventoryService) {}
  @Get('')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PermissionKey.DEVICE_INVENTORY_READ)
  @ApiTenantSelection('scoped')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Read current inventory',
    description:
      'Requires device-inventory:read. Active enrollment only. Retained data outside observedFields is stale.',
  })
  @ApiOkResponse({ type: InventoryOverview })
  @problem(404, 'Device not found', 'DEVICE_NOT_FOUND')
  async overview(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return await this.service.read(context, id);
  }
  @Get('hardware')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PermissionKey.DEVICE_INVENTORY_READ)
  @ApiTenantSelection('scoped')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Read hardware inventory',
    description:
      'Requires device-inventory:read. Active enrollment only. Retained data outside observedFields is stale.',
  })
  @ApiOkResponse({ type: HardwareObservation })
  @problem(404, 'Device not found', 'DEVICE_NOT_FOUND')
  async hardware(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return (await this.service.read(context, id)).hardware;
  }
  @Get('os')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PermissionKey.DEVICE_INVENTORY_READ)
  @ApiTenantSelection('scoped')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Read os inventory',
    description:
      'Requires device-inventory:read. Active enrollment only. Retained data outside observedFields is stale.',
  })
  @ApiOkResponse({ type: OsObservation })
  @problem(404, 'Device not found', 'DEVICE_NOT_FOUND')
  async os(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return (await this.service.read(context, id)).os;
  }
  @Get('security')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PermissionKey.DEVICE_INVENTORY_READ)
  @ApiTenantSelection('scoped')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Read security inventory',
    description:
      'Requires device-inventory:read. Active enrollment only. Retained data outside observedFields is stale.',
  })
  @ApiOkResponse({ type: SecurityObservation })
  @problem(404, 'Device not found', 'DEVICE_NOT_FOUND')
  async security(
    @CurrentTenantContext() context: TenantAccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return (await this.service.read(context, id)).security;
  }
}

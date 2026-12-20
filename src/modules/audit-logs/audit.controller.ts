import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { PermissionKey } from '../../constants/index.js';
import { GlobalCapableRead } from '../../common/decorators/permissions.decorator.js';
import { CurrentReadScope } from '../../common/decorators/tenant-id.decorator.js';
import type { ReadScope } from '../../common/types/tenants.type.js';
import {
  ApiAccessErrors,
  ApiListResponse,
  ApiTenantSelection,
} from '../../common/swagger/tenant-access.js';
import { AuditService } from './audit.service.js';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto.js';
import { AuditLogResponseDto } from './dto/audit-log-response.dto.js';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@ApiAccessErrors()
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@Controller({ path: 'audit-logs', version: '1' })
export class AuditLogsController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @GlobalCapableRead(PermissionKey.AUDIT_LOGS_READ)
  @ApiTenantSelection('list')
  @ApiListResponse(AuditLogResponseDto)
  @ApiOperation({ summary: 'List audit logs within the authorized scope' })
  findAll(
    @CurrentReadScope() scope: ReadScope,
    @Query() query: ListAuditLogsDto,
  ) {
    return this.auditService.findAll(scope, query);
  }

  @Get(':id')
  @GlobalCapableRead(PermissionKey.AUDIT_LOGS_READ)
  @ApiTenantSelection('list')
  @ApiOkResponse({ type: AuditLogResponseDto })
  @ApiOperation({
    summary: 'Retrieve an audit log within the authorized scope',
    description:
      'Returns 404 when the record is outside the authorized scope or does not exist. System administrators may omit X-Tenant-ID for global access.',
  })
  findOne(
    @CurrentReadScope() scope: ReadScope,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.auditService.findOne(scope, id);
  }
}

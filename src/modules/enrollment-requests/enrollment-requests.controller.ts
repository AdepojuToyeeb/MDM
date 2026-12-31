import {
  applyDecorators,
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PermissionKey as P } from '../../constants/index.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentTenantContext } from '../../common/decorators/tenant-id.decorator.js';
import type { TenantAccessContext as Context } from '../../common/types/tenants.type.js';
import {
  ApiTenantSelection,
  ApiAccessErrors,
  ApiListResponse,
} from '../../common/swagger/tenant-access.js';
import {
  badRequestResponse,
  internalErrorResponse,
  errrorResponse,
} from '../../common/swagger/response.js';
import { ReviewService } from './review.service.js';
import { EnrollmentReads } from './enrollment-reads.service.js';
import {
  RequestQueryDto,
  HistoryQueryDto,
  RequestDto,
  RequestDetailDto,
  HistoryDto,
  HistoryDetailDto,
  BulkDto,
  BulkResultDto,
  ApprovalDto,
  RejectDto,
  CancelDto,
} from './review.dto.js';
function access(summary: string, permission: P, ...extra: P[]) {
  return applyDecorators(
    RequirePermissions(permission, ...extra),
    ApiTenantSelection('scoped'),
    Header('Cache-Control', 'no-store'),
    ApiOperation({
      summary,
      description:
        'Active tenant. Requires ' + [permission, ...extra].join(' and ') + '.',
    }),
  );
}
const mutation = () =>
  ApiResponse(
    errrorResponse({
      status: 409,
      detail: 'Enrollment cannot proceed',
      description: 'Lifecycle, quota, ownership or credential conflict',
    }),
  );
@ApiTags('Enrollment administration')
@ApiBearerAuth()
@ApiAccessErrors()
@ApiResponse(badRequestResponse)
@ApiResponse(internalErrorResponse)
@ApiResponse(errrorResponse({ status: 404, detail: 'Resource not found' }))
@Controller({ version: '1' })
export class EnrollmentRequestsController {
  constructor(
    private readonly reads: EnrollmentReads,
    private readonly review: ReviewService,
  ) {}
  @Get('enrollment-requests')
  @access(
    'List attempts by effective status and creation date',
    P.ENROLLMENT_REQUESTS_READ,
  )
  @ApiListResponse(RequestDto)
  list(@CurrentTenantContext() ctx: Context, @Query() query: RequestQueryDto) {
    return this.reads.requests(ctx, query);
  }
  @Get('enrollment-requests/:id')
  @access(
    'Read registered and reported information separately',
    P.ENROLLMENT_REQUESTS_READ,
  )
  @ApiResponse({ status: 200, type: RequestDetailDto })
  detail(
    @CurrentTenantContext() ctx: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reads.requests(ctx, new RequestQueryDto(), id.toLowerCase());
  }
  @Post('enrollment-requests/bulk-approve')
  @HttpCode(200)
  @access(
    'Approve up to 50 requests in order. Independent reviewer rules apply. Retries report ALREADY_COMPLETED.',
    P.ENROLLMENT_REQUESTS_APPROVE,
    P.ENROLLMENT_REQUESTS_APPROVE_BULK,
  )
  @ApiResponse({
    status: 200,
    type: BulkResultDto,
    description:
      'Input order. Successful, failed and alreadyCompleted counts are separate. Each item commits independently.',
  })
  bulk(@CurrentTenantContext() ctx: Context, @Body() dto: BulkDto) {
    return this.review.bulk(ctx, dto);
  }
  @Post('enrollment-requests/:id/approve')
  @HttpCode(200)
  @access(
    'Approve once or return the existing result. Independent review excludes the token creator.',
    P.ENROLLMENT_REQUESTS_APPROVE,
  )
  @mutation()
  @ApiResponse({
    status: 200,
    type: ApprovalDto,
    description:
      'Completed and activated. Repeating an eligible approval returns the same references.',
  })
  approve(
    @CurrentTenantContext() ctx: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    if (
      body !== undefined &&
      (!body ||
        Array.isArray(body) ||
        typeof body !== 'object' ||
        Object.keys(body).length)
    )
      throw new BadRequestException('Approval accepts no fields');
    return this.review.approve(ctx, id.toLowerCase());
  }
  @Post('enrollment-requests/:id/reject')
  @HttpCode(204)
  @access(
    'Reject a verified reservation. Identical retries have no effect.',
    P.ENROLLMENT_REQUESTS_REJECT,
  )
  @mutation()
  @ApiResponse({ status: 204, description: 'Rejected' })
  reject(
    @CurrentTenantContext() ctx: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
  ) {
    return this.review.reject(ctx, id.toLowerCase(), dto);
  }
  @Post('enrollment-requests/:id/cancel')
  @HttpCode(204)
  @access(
    'Cancel a pending attempt. Repeated cancellation has no effect.',
    P.ENROLLMENT_REQUESTS_CANCEL,
  )
  @mutation()
  @ApiResponse({ status: 204, description: 'Cancelled' })
  cancel(
    @CurrentTenantContext() ctx: Context,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelDto,
  ) {
    return this.review.cancel(ctx, id.toLowerCase(), dto);
  }
  @Get('device-enrollments')
  @access(
    'List enrollment history by enrollment date',
    P.DEVICE_ENROLLMENTS_READ,
  )
  @ApiListResponse(HistoryDto)
  history(@CurrentTenantContext() ctx: Context, @Query() dto: HistoryQueryDto) {
    return this.reads.history(ctx, dto);
  }
  @Get('device-enrollments/:id')
  @access(
    'Read enrollment and credential lifecycle summaries',
    P.DEVICE_ENROLLMENTS_READ,
  )
  @ApiResponse({ status: 200, type: HistoryDetailDto })
  enrollment(
    @CurrentTenantContext() ctx: Context,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reads.history(ctx, new HistoryQueryDto(), id.toLowerCase());
  }
}

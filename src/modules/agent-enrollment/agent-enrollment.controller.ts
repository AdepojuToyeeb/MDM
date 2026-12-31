import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  AgentAccess,
  RouteAccess,
} from '../../common/decorators/route.decorator.js';
import {
  badRequestResponse,
  errrorResponse,
  internalErrorResponse,
} from '../../common/swagger/response.js';
import { AgentEnrollmentService } from './agent-enrollment.service.js';
import type { AgentRequest } from './enrollment.guard.js';
import {
  SubmitEnrollmentDto,
  ChallengeDto,
  VerifyEnrollmentDto,
  ChallengeResponseDto,
  SessionResponseDto,
  StatusResponseDto,
  CompletedSessionDto,
  CompletedOutcomeDto,
} from './enrollment.dto.js';

@ApiExtraModels(
  SessionResponseDto,
  StatusResponseDto,
  CompletedSessionDto,
  CompletedOutcomeDto,
)
@ApiTags('Agent Enrollment')
@ApiResponse(badRequestResponse)
@ApiResponse(
  errrorResponse({
    status: 401,
    detail: 'Invalid enrollment authorization, proof or session',
  }),
)
@ApiResponse(
  errrorResponse({ status: 404, detail: 'Agent enrollment unavailable' }),
)
@ApiResponse(
  errrorResponse({
    status: 429,
    detail: 'Retry later',
    code: 'RATE_LIMIT_EXCEEDED',
  }),
)
@ApiResponse(internalErrorResponse)
@Controller('agent/enrollments')
export class AgentEnrollmentController {
  constructor(private readonly service: AgentEnrollmentService) {}
  @Post()
  @AgentAccess(RouteAccess.AGENT_SUBMISSION)
  @ApiOperation({
    summary: 'Submit an enrollment attempt with the enrollment secret',
    description:
      'Bound, pre-registered or new assets under effective token policy. Retry identical submissions for a fresh challenge.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiResponse({
    status: 201,
    type: ChallengeResponseDto,
    description: 'New request, challenge valid for at most 60 seconds',
  })
  @ApiResponse({
    status: 200,
    type: ChallengeResponseDto,
    description: 'Existing attempt recovered',
  })
  @ApiResponse(
    errrorResponse({ status: 403, detail: 'Enrollment path unavailable' }),
  )
  @ApiResponse(
    errrorResponse({ status: 409, detail: 'Enrollment request conflict' }),
  )
  @ApiResponse(
    errrorResponse({ status: 413, detail: 'Invalid enrollment request' }),
  )
  async submit(
    @Body() dto: SubmitEnrollmentDto,
    @Headers('idempotency-key') key: string,
    @Req() req: AgentRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.submit(dto, key, String(req.id));
    response.status(result.created ? 201 : 200);
    return result.body;
  }
  @Post(':id/challenge')
  @HttpCode(200)
  @AgentAccess(RouteAccess.AGENT_CHALLENGE)
  @ApiOperation({
    summary: 'Request fresh proof for a registered installation',
    description:
      'Initial verification before proof. After proof supply an enrollment bearer for renewal or omit it for recovery. Sign with the original key.',
    security: [{}, { enrollment: [] }],
  })
  @ApiResponse({
    status: 200,
    type: ChallengeResponseDto,
    description: 'Purpose-bound challenge, maximum 60 seconds',
  })
  @ApiResponse(
    errrorResponse({ status: 413, detail: 'Invalid enrollment request' }),
  )
  challenge(
    @Param('id') id: string,
    @Body() dto: ChallengeDto,
    @Req() req: AgentRequest,
  ) {
    return this.service.challenge(
      id.toLowerCase(),
      dto.installationId.toLowerCase(),
      req.sessionInstallation,
    );
  }
  @Post(':id/verify')
  @HttpCode(200)
  @AgentAccess(RouteAccess.AGENT_VERIFICATION)
  @ApiOperation({
    summary:
      'Verify P-256 proof and obtain a status-only bearer for up to 15 minutes',
    description:
      'Manual proof reserves a use. Eligible automatic proof completes enrollment. Completed recovery is limited to 24 hours.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      oneOf: [
        { $ref: getSchemaPath(SessionResponseDto) },
        { $ref: getSchemaPath(CompletedSessionDto) },
      ],
    },
  })
  @ApiResponse(
    errrorResponse({ status: 403, detail: 'Enrollment path unavailable' }),
  )
  @ApiResponse(
    errrorResponse({ status: 409, detail: 'Enrollment request conflict' }),
  )
  @ApiResponse(
    errrorResponse({ status: 413, detail: 'Invalid enrollment request' }),
  )
  verify(
    @Param('id') id: string,
    @Body() dto: VerifyEnrollmentDto,
    @Req() req: AgentRequest,
  ) {
    return this.service.verify(id.toLowerCase(), dto, String(req.id));
  }
  @Get(':id/status')
  @AgentAccess(RouteAccess.AGENT_SESSION)
  @ApiBearerAuth('enrollment')
  @ApiOperation({
    summary: 'Poll the bound request no faster than every five seconds',
  })
  @ApiResponse({
    status: 200,
    schema: {
      oneOf: [
        { $ref: getSchemaPath(StatusResponseDto) },
        { $ref: getSchemaPath(CompletedOutcomeDto) },
      ],
    },
  })
  status(@Param('id') id: string, @Req() req: AgentRequest) {
    return this.service.status(id.toLowerCase(), req.sessionInstallation!);
  }
}

import {
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import {
  ApiTags,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiBearerAuth,
  ApiOperation,
  ApiHeader,
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';

import {
  badRequestResponse,
  errrorResponse,
} from '../../common/swagger/response.js';
import { AccountsService } from './accounts.service.js';

import { UpdateAccountStatusDto } from './dto/update-account-status.dto.js';

import { SystemOnly } from '../../common/decorators/route.decorator.js';

import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';
import { CurrentAuth } from '../../common/decorators/auth.decorators.js';
import { ListAccountsDto } from './dto/list-accounts.dto.js';

import { AccountResponseDto } from './dto/account-response.dto.js';
import {
  ApiListResponse,
  ApiAccessErrors,
} from '../../common/swagger/tenant-access.js';

const accountMissing = errrorResponse({
  status: 404,
  detail: 'Account not found',
  code: 'ACCOUNT_NOT_FOUND',
});

@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: { type: 'string', default: '1' },
})
@ApiTags('Accounts')
@ApiBadRequestResponse(badRequestResponse)
@ApiAccessErrors(true)
@ApiBearerAuth()
@SystemOnly()
@Controller({
  path: 'accounts',
  version: '1',
})
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @ApiListResponse(AccountResponseDto)
  @Get()
  @ApiOperation({
    summary: 'List global user accounts',
  })
  async findAll(
    @CurrentAuth()
    identity: AuthenticatedIdentity,

    @Query()
    query: ListAccountsDto,
  ) {
    return this.accountsService.findAll(
      identity,
      query.page,
      query.limit,
      query.systemRole,
    );
  }

  @ApiOkResponse({ type: AccountResponseDto })
  @Get(':id')
  @ApiNotFoundResponse(accountMissing)
  @ApiOperation({
    summary: 'Retrieve a global user account',
  })
  async findOne(
    @CurrentAuth()
    identity: AuthenticatedIdentity,

    @Param('id', ParseUUIDPipe)
    userId: string,
  ) {
    return this.accountsService.findOne(identity, userId);
  }

  @Patch(':id/status')
  @ApiNotFoundResponse(accountMissing)
  @ApiConflictResponse({ description: 'Last active system administrator' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Suspend or reactivate a global account',
  })
  async updateStatus(
    @CurrentAuth()
    identity: AuthenticatedIdentity,

    @Param('id', ParseUUIDPipe)
    userId: string,

    @Body()
    dto: UpdateAccountStatusDto,
  ): Promise<void> {
    await this.accountsService.updateStatus(identity, userId, dto);
  }

  @Delete(':id')
  @ApiNotFoundResponse(accountMissing)
  @ApiConflictResponse({ description: 'Last active system administrator' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a global user account',
  })
  async remove(
    @CurrentAuth()
    identity: AuthenticatedIdentity,

    @Param('id', ParseUUIDPipe)
    userId: string,
  ): Promise<void> {
    await this.accountsService.remove(identity, userId);
  }
}

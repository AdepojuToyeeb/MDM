import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  ApiOperation,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiTags,
  ApiHeader,
  ApiBearerAuth,
} from '@nestjs/swagger';

import type { Request, Response, CookieOptions } from 'express';

import {
  badRequestResponse,
  errrorResponse,
  unauthorizedResponse,
} from '../../common/swagger/response.js';
import { IdentityResponseDto } from './dto/identity-response.dto.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { REFRESH_TOKEN_COOKIE_NAME } from '../../constants/auth.constant.js';
import {
  Authenticated,
  Public,
} from '../../common/decorators/route.decorator.js';
import { CurrentAuth } from '../../common/decorators/auth.decorators.js';
import type {
  AuthenticatedIdentity,
  AuthenticatedRequest,
} from '../../common/types/auth.type.js';
import { PasswordManagementService } from './services/password-management.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';

@ApiTags('Authentication')
@ApiHeader({
  name: 'X-API-Version',
  required: true,
  schema: {
    type: 'string',
    default: '1',
  },
})
@Controller({
  path: 'auth',
  version: '1',
})
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly passwordManagementService: PasswordManagementService,
  ) {}

  private refreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.configService.get('NODE_ENV') === 'production',
      sameSite: 'strict',
      path: '/api/auth',
    };
  }

  private setRefreshCookie(
    response: Response,
    token: string,
    expiresAt: Date,
  ): void {
    response.cookie(REFRESH_TOKEN_COOKIE_NAME, token, {
      ...this.refreshCookieOptions(),
      expires: expiresAt,
    });
  }

  private assertTrustedOrigin(request: Request): void {
    const expectedOrigin = new URL(
      this.configService.getOrThrow<string>('APP_WEB_URL'),
    ).origin;

    if (request.headers.origin !== expectedOrigin) {
      throw new ForbiddenException({
        message: 'Request origin is not allowed',
        code: 'ORIGIN_NOT_ALLOWED',
      });
    }
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Authenticate a user' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse(badRequestResponse)
  @ApiUnauthorizedResponse(
    errrorResponse({
      status: 401,
      detail: 'Invalid email or password',
      code: 'INVALID_CREDENTIALS',
    }),
  )
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponseDto> {
    const result = await this.authService.login(dto);

    response.cookie(REFRESH_TOKEN_COOKIE_NAME, result.refreshToken, {
      httpOnly: true,
      secure: this.configService.get('NODE_ENV') === 'production',
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: Math.max(0, result.sessionExpiresAt.getTime() - Date.now()),
    });

    return {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: result.expiresIn,
    };
  }

  @Authenticated()
  @ApiBearerAuth()
  @ApiUnauthorizedResponse(unauthorizedResponse)
  @Get('me')
  @ApiOkResponse({ type: IdentityResponseDto })
  @ApiOperation({ summary: 'Get authenticated user' })
  getMe(@CurrentAuth() identity: AuthenticatedIdentity) {
    return identity;
  }

  @Public()
  @Post('refresh')
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE_NAME)
  @ApiHeader({
    name: 'Origin',
    required: true,
    description: 'Configured web origin',
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse(
    errrorResponse({
      status: 401,
      detail: 'Invalid or expired session',
      code: 'INVALID_SESSION',
    }),
  )
  @ApiForbiddenResponse(
    errrorResponse({
      status: 403,
      detail: 'Request origin is not allowed',
      code: 'ORIGIN_NOT_ALLOWED',
    }),
  )
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertTrustedOrigin(request);

    const cookies = request.cookies as Record<string, unknown> | undefined;

    const cookie = cookies?.[REFRESH_TOKEN_COOKIE_NAME];

    const result = await this.authService.refresh(
      typeof cookie === 'string' ? cookie : undefined,
    );

    this.setRefreshCookie(
      response,
      result.refreshToken,
      result.sessionExpiresAt,
    );

    return {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: result.expiresIn,
    };
  }

  @Authenticated()
  @ApiBearerAuth()
  @ApiUnauthorizedResponse(unauthorizedResponse)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logout(
    @CurrentAuth() identity: AuthenticatedIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout(identity);

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }

  @Authenticated()
  @ApiBearerAuth()
  @ApiUnauthorizedResponse(unauthorizedResponse)
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logoutAll(
    @CurrentAuth() identity: AuthenticatedIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logoutAll(identity);

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }

  @Post('change-password')
  @ApiBadRequestResponse(badRequestResponse)
  @Authenticated()
  @ApiBearerAuth()
  @ApiUnauthorizedResponse(unauthorizedResponse)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Change the current user password',
  })
  async changePassword(
    @CurrentAuth()
    identity: AuthenticatedIdentity,

    @Body()
    dto: ChangePasswordDto,

    @Res({ passthrough: true })
    response: Response,
  ): Promise<void> {
    await this.passwordManagementService.changePassword(identity, dto);

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }

  @Post('forgot-password')
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['message'],
      properties: { message: { type: 'string' } },
    },
  })
  @ApiBadRequestResponse(badRequestResponse)
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Request a password reset',
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.passwordManagementService.forgotPassword(dto);

    return {
      message:
        'If an eligible account exists, password reset instructions will be sent.',
    };
  }

  @Post('reset-password')
  @ApiBadRequestResponse(badRequestResponse)
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Reset a password using a reset token',
  })
  async resetPassword(
    @Req() request: AuthenticatedRequest,
    @Body()
    dto: ResetPasswordDto,

    @Res({ passthrough: true })
    response: Response,
  ): Promise<void> {
    await this.passwordManagementService.resetPassword(
      dto,
      request.id == null ? null : String(request.id),
    );

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }
}

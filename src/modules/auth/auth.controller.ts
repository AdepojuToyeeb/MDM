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
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiTags,
  ApiHeader,
  ApiBearerAuth,
} from '@nestjs/swagger';

import type { Request, Response, CookieOptions } from 'express';

import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { REFRESH_TOKEN_COOKIE_NAME } from '../../constants/auth.constant.js';
import {
  Authenticated,
  Public,
} from '../../common/decorators/route.decorator.js';
import { CurrentAuth } from '../../common/decorators/auth.decorators.js';
import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';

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
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials',
  })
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
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user' })
  getMe(@CurrentAuth() identity: AuthenticatedIdentity) {
    return identity;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: Request,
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
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() identity: AuthenticatedIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout(identity.userId, identity.sessionId);

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }

  @Authenticated()
  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @CurrentAuth() identity: AuthenticatedIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logoutAll(identity.userId);

    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      this.refreshCookieOptions(),
    );
  }
}

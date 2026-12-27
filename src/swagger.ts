import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { REFRESH_TOKEN_COOKIE_NAME } from './constants/auth.constant.js';
import { ErrorDetailDto } from './common/dtos/error-detail-dto.js';

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('MDM Engine API')
    .setDescription('API documentation for MDM Engine')
    .setVersion('1.0.0')
    .addGlobalParameters({
      name: 'X-API-Version',
      in: 'header',
      required: true,
      schema: {
        type: 'string',
        default: '1',
      },
    })
    .addBearerAuth()
    .addCookieAuth(
      REFRESH_TOKEN_COOKIE_NAME,
      undefined,
      REFRESH_TOKEN_COOKIE_NAME,
    )
    .build();

  SwaggerModule.setup(
    'docs',
    app,
    () =>
      SwaggerModule.createDocument(app, config, {
        extraModels: [ErrorDetailDto],
      }),
    { jsonDocumentUrl: 'swagger/json' },
  );
}

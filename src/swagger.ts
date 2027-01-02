import { ConfigService } from '@nestjs/config';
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
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Operational devices only',
      },
      'device',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Temporary enrollment status only',
      },
      'enrollment',
    )
    .addCookieAuth(
      REFRESH_TOKEN_COOKIE_NAME,
      undefined,
      REFRESH_TOKEN_COOKIE_NAME,
    )
    .build();

  SwaggerModule.setup(
    'docs',
    app,
    () => {
      const document = SwaggerModule.createDocument(app, config, {
        extraModels: [ErrorDetailDto],
      });
      if (app.get(ConfigService).get('AGENT_ENROLLMENT_ENABLED') !== true) {
        for (const path of Object.keys(document.paths)) {
          if (path.startsWith('/api/agent/enrollments'))
            delete document.paths[path];
        }
      }
      if (app.get(ConfigService).get('AGENT_AUTH_ENABLED') !== true) {
        for (const path of Object.keys(document.paths))
          if (
            path.startsWith('/api/agent/auth/') ||
            path.startsWith('/api/agent/inventory/') ||
            path === '/api/agent/heartbeat'
          )
            delete document.paths[path];
      }
      return document;
    },
    { jsonDocumentUrl: 'swagger/json' },
  );
}

import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorDetailDto } from './common/dtos/error-detail-dto.js';

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('MDM Engine API')
    .setDescription('API documentation for MDM Engine')
    .setVersion('1.0.0')
    .addBearerAuth()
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

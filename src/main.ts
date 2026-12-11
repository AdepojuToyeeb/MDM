import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module.js';
import { setupSwagger } from './swagger.js';
import { Logger } from 'nestjs-pino';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    bufferLogs: true,
  });

  if (process.env.NODE_ENV !== 'production') {
    setupSwagger(app);
  }

  app.useLogger(app.get(Logger));

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

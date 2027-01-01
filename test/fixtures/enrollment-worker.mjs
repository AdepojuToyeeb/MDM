// Run only from completion.e2e-spec.ts after building the current source.
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
if (
  !process.send ||
  process.env.NODE_ENV !== 'test' ||
  !/^mdm_[a-f0-9]{32}_test$/.test(process.env.DB_DATABASE ?? '')
)
  throw Error('Disposable fixture required');
const { AppModule } = await import('../../dist/app.module.js');
const { limitEnrollmentBody } =
  await import('../../dist/modules/agent-enrollment/body-limit.js');
const app = await NestFactory.create(AppModule, { logger: false });
limitEnrollmentBody(app);
app.setGlobalPrefix('api');
app.enableVersioning({
  type: VersioningType.HEADER,
  header: 'X-API-Version',
  defaultVersion: '1',
});
app.useGlobalPipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
);
// Drop the socket when Nest writes a successful response, after service commit.
app.use((req, res, next) => {
  if (req.headers['x-drop-result'] === 'yes') {
    const end = res.end;
    res.end = function (...args) {
      if (this.statusCode >= 200 && this.statusCode < 300) {
        process.send({ dropped: this.statusCode });
        this.destroy();
        return this;
      }
      return end.apply(this, args);
    };
  }
  next();
});
await app.listen(0, '127.0.0.1');
process.send({ url: await app.getUrl() });
process.on('disconnect', () => process.exit(0));

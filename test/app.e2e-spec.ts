import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, VersioningType } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { setupSwagger } from './../src/swagger.js';

import { DataSource } from 'typeorm';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

describe.skipIf(!isTestDatabase)('AppController (e2e)', () => {
  let app: INestApplication<App>;

  let database: Awaited<ReturnType<typeof createIsolatedDatabase>> | undefined;
  beforeAll(async () => {
    database = await createIsolatedDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DataSource)
      .useValue(database.source)
      .compile();

    app = moduleFixture.createNestApplication();
    setupSwagger(app);
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.HEADER,
      header: 'X-API-Version',
      defaultVersion: '1',
    });
    await app.init();
  });

  it('requires authentication for the root endpoint', () => {
    return request(app.getHttpServer())
      .get('/api')
      .set('X-API-Version', '1')
      .expect(401);
  });

  it('allows unauthenticated requests to the login endpoint', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-API-Version', '1')
      .send({ email: 'nonexistent@example.invalid', password: 'incorrect' })
      .expect(401);

    expect(response.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('serves Swagger UI and the OpenAPI document', async () => {
    await request(app.getHttpServer())
      .get('/docs')
      .expect(200)
      .expect('Content-Type', /html/);
    const response = await request(app.getHttpServer())
      .get('/swagger/json')
      .expect(200);
    expect(response.body.info.title).toBe('MDM Engine API');
    expect(response.body.paths['/api'].get).toBeDefined();
    const paths = response.body.paths;
    expect(paths['/api/accounts'].get.security).toContainEqual({ bearer: [] });
    expect(paths['/api/accounts'].get.parameters).toContainEqual(
      expect.objectContaining({
        name: 'systemRole',
        schema: expect.objectContaining({ enum: ['NONE', 'SYSTEM_ADMIN'] }),
      }),
    );
    for (const [path, method] of [
      ['/api/accounts', 'get'],
      ['/api/accounts/{id}', 'get'],
      ['/api/accounts/{id}/status', 'patch'],
      ['/api/accounts/{id}', 'delete'],
    ])
      expect(paths[path][method]).toBeDefined();
    expect(paths['/api/platform/accounts']).toBeUndefined();
    expect(
      response.body.components.schemas.AccountResponseDto.properties.systemRole
        .enum,
    ).toEqual(['NONE', 'SYSTEM_ADMIN']);

    for (const [path, model] of [
      ['users', 'ListedUserDto'],
      ['roles', 'ListedRoleDto'],
    ]) {
      const list = paths['/api/' + path].get;
      expect(list.security).toContainEqual({ bearer: [] });
      expect(list.parameters).toContainEqual(
        expect.objectContaining({
          name: 'X-Tenant-ID',
          required: false,
          description: expect.stringContaining('suspended'),
        }),
      );
      const schema = list.responses['200'].content['application/json'].schema;
      expect(
        schema.properties[path === 'users' ? 'items' : 'data'].items.$ref,
      ).toBe('#/components/schemas/' + model);
      expect(response.body.components.schemas[model].required).toContain(
        'tenant',
      );
      expect(paths['/api/' + path + '/{id}'].patch.parameters).toContainEqual(
        expect.objectContaining({
          name: 'X-Tenant-ID',
          description: expect.stringContaining(
            'Required for system administrators',
          ),
        }),
      );
    }
    expect(paths['/api/permissions'].get.parameters).not.toContainEqual(
      expect.objectContaining({ name: 'X-Tenant-ID' }),
    );
    for (const path of Object.values(response.body.paths) as Array<
      Record<
        string,
        { parameters?: Array<{ name: string; in: string; required: boolean }> }
      >
    >) {
      for (const operation of Object.values(path)) {
        expect(operation.parameters).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              name: 'X-API-Version',
              in: 'header',
              required: true,
            }),
          ]),
        );
      }
    }
  });

  afterAll(async () => {
    await app?.close();
    await database?.close();
  });
});

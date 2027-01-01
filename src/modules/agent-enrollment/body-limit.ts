import { limitDeviceAuth } from '../device-auth/body-limit.js';
import {
  json,
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';

// Install before Nest's general body parser. Never echo parser diagnostics.
export function limitEnrollmentBody(app: INestApplication) {
  limitDeviceAuth(app);
  const server: Express = app.getHttpAdapter().getInstance();
  const config = app.get(ConfigService);
  const parse = json({ limit: 8192, inflate: false });
  server.use(
    '/api/agent/enrollments',
    (req: Request, res: Response, next: NextFunction) => {
      res.setHeader('Cache-Control', 'no-store');
      if (config.get('AGENT_ENROLLMENT_ENABLED') !== true) {
        res
          .status(404)
          .type('application/problem+json')
          .json({ title: 'Not Found', status: 404, detail: 'Not Found' });
        return;
      }
      if (req.method !== 'POST') return next();
      function failure(status: number) {
        res
          .status(status)
          .type('application/problem+json')
          .json({
            title: status === 413 ? 'Payload Too Large' : 'Bad Request',
            status,
            detail: 'Invalid enrollment request',
            code: 'INVALID_ENROLLMENT_REQUEST',
          });
      }
      if (!req.is('application/json')) return failure(400);
      parse(req, res, (error?: { status?: number }) =>
        error ? failure(error.status === 413 ? 413 : 400) : next(),
      );
    },
  );
}

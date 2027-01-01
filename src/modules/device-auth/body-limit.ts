import { Injectable, type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { json, type Express } from 'express';

@Injectable()
export class DeviceLimits {
  readonly counts = new Map<string, number>();
}
// Enforce bounds before JSON parsing, including malformed requests.
export function limitDeviceAuth(app: INestApplication) {
  const server: Express = app.getHttpAdapter().getInstance();
  const config = app.get(ConfigService);
  const parse = json({ limit: 2048, inflate: false });
  const counts = app.get(DeviceLimits).counts;
  let window = 0;
  server.use('/api/agent/auth', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    function fail(status: number, title: string) {
      res.setHeader('X-Request-ID', randomUUID());
      res
        .status(status)
        .type('application/problem+json')
        .json({ title, status, detail: title });
    }
    if (config.get('AGENT_AUTH_ENABLED') !== true)
      return fail(404, 'Not Found');
    const now = Date.now(),
      minute = Math.floor(now / 60000);
    if (window !== minute) {
      window = minute;
      counts.clear();
    }
    const path = req.path.toLowerCase().replace(/\/$/, '');
    const bucket =
      path === '/challenge'
        ? 'challenge'
        : path === '/verify'
          ? 'verify'
          : 'other';
    const key = bucket + ':' + req.socket.remoteAddress;
    const count = counts.get(key) ?? 0;
    if (
      count >= { challenge: 30, verify: 60, other: 120 }[bucket] ||
      (!count && counts.size >= 10000)
    ) {
      res.setHeader('Retry-After', Math.ceil((60000 - (now % 60000)) / 1000));
      return fail(429, 'Too Many Requests');
    }
    counts.set(key, count + 1);
    if (req.method !== 'POST') {
      if (
        req.headers['transfer-encoding'] ||
        Number(req.headers['content-length']) > 0
      )
        return fail(400, 'Bad Request');
      return next();
    }
    if (!req.is('application/json')) return fail(400, 'Bad Request');
    parse(req, res, (err?: { status?: number }) =>
      err
        ? err.status === 413
          ? fail(413, 'Payload Too Large')
          : fail(400, 'Bad Request')
        : next(),
    );
  });
}

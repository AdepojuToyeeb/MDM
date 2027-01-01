import type { Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

export function getLoggerConfig(isProduction: boolean): Params {
  return {
    pinoHttp: {
      level: isProduction ? 'info' : 'debug',

      genReqId: (_req, res) => {
        const id = randomUUID();

        res.setHeader('X-Request-ID', id);

        return id;
      },
      serializers: {
        req: (req) => {
          // Only emit a fixed action name. Never serialize URLs, queries or bodies.
          const action =
            /^\/api\/agent\/auth\/(challenge|verify|me)\/?(?:\?|$)/.exec(
              req.url ?? '',
            )?.[1];
          return {
            id: req.id,
            method: req.method,
            ...(/^\/api\/agent\/heartbeat\/?(?:\?|$)/.test(req.url ?? '')
              ? { operation: 'heartbeat' }
              : {}),
            ...(action ? { deviceAuth: action } : {}),
          };
        },

        res: (res) => ({
          statusCode: res.statusCode,
        }),
      },

      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'password',
        'token',
      ],

      ...(isProduction
        ? {}
        : {
            transport: {
              target: 'pino-pretty',
              options: {
                colorize: true,
                singleLine: true,
                translateTime: 'SYS:standard',
                ignore: 'pid,hostname',
              },
            },
          }),
    },
  };
}

import {
  Injectable,
  NotFoundException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { isUUID } from 'class-validator';
import {
  RouteAccess as Access,
  type AgentMode,
} from '../../common/decorators/route.decorator.js';
import { EnrollmentSessionService } from './enrollment-session.service.js';
import { invalid, limited } from './protocol.js';

export interface AgentRequest extends Request {
  id: string;
  sessionInstallation?: string;
}
const limits = {
  [Access.AGENT_SUBMISSION]: 12,
  [Access.AGENT_CHALLENGE]: 20,
  [Access.AGENT_VERIFICATION]: 24,
  [Access.AGENT_SESSION]: 30,
};
@Injectable()
export class EnrollmentGuard {
  private readonly counts = new Map<string, number>();
  private window = 0;
  constructor(
    private readonly config: ConfigService,
    private readonly sessions: EnrollmentSessionService,
  ) {}
  authorize(context: ExecutionContext, mode: AgentMode) {
    const http = context.switchToHttp(),
      req = http.getRequest<AgentRequest>(),
      res = http.getResponse<Response>();
    res.setHeader('Cache-Control', 'no-store');
    if (this.config.get('AGENT_ENROLLMENT_ENABLED') !== true)
      throw new NotFoundException();
    const now = Date.now(),
      window = Math.floor(now / 60000);
    if (this.window !== window) {
      this.counts.clear();
      this.window = window;
    }
    const key = mode + ':' + req.socket.remoteAddress;
    const count = this.counts.get(key) ?? 0;
    if (count >= limits[mode] || (!count && this.counts.size >= 10000)) {
      res.setHeader('Retry-After', Math.ceil(60 - (now % 60000) / 1000));
      limited();
    }
    this.counts.set(key, count + 1);
    if (
      req.headers['x-tenant-id'] !== undefined ||
      (mode === Access.AGENT_SESSION && req.body !== undefined) ||
      Object.keys(req.query).length
    )
      invalid();
    if (mode === Access.AGENT_SUBMISSION) {
      if (!isUUID(req.headers['idempotency-key'])) invalid();
    } else {
      const id = req.params.id;
      if (typeof id !== 'string' || !isUUID(id)) invalid();
      if (
        mode === Access.AGENT_SESSION ||
        (mode === Access.AGENT_CHALLENGE && req.headers.authorization)
      ) {
        req.sessionInstallation = this.sessions.authenticate(
          req.headers.authorization,
          id.toLowerCase(),
        );
      }
    }
    return true;
  }
}

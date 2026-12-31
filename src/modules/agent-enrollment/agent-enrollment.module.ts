import { Module } from '@nestjs/common';
import { AuditModule } from '../audit-logs/audit.module.js';
import { EnrollmentSecurityModule } from './enrollment-security.module.js';
import { AgentEnrollmentController } from './agent-enrollment.controller.js';
import { AgentEnrollmentService } from './agent-enrollment.service.js';
import { EnrollmentChallenges } from './enrollment-challenges.js';
@Module({
  imports: [AuditModule, EnrollmentSecurityModule],
  controllers: [AgentEnrollmentController],
  providers: [AgentEnrollmentService, EnrollmentChallenges],
})
export class AgentEnrollmentModule {}

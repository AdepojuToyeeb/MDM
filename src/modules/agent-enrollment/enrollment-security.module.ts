import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EnrollmentGuard } from './enrollment.guard.js';
import { EnrollmentSessionService } from './enrollment-session.service.js';
@Module({
  imports: [ConfigModule],
  providers: [EnrollmentGuard, EnrollmentSessionService],
  exports: [EnrollmentGuard, EnrollmentSessionService],
})
export class EnrollmentSecurityModule {}

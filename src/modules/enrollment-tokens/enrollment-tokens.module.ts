import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import { AuditModule } from '../audit-logs/audit.module.js';
import { EnrollmentTokensController } from './enrollment-tokens.controller.js';
import { EnrollmentTokensService } from './enrollment-tokens.service.js';
@Module({
  imports: [TypeOrmModule.forFeature([DeviceEnrollmentToken]), AuditModule],
  controllers: [EnrollmentTokensController],
  providers: [EnrollmentTokensService],
})
export class EnrollmentTokensModule {}

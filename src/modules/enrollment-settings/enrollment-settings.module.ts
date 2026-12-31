import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { AuditModule } from '../audit-logs/audit.module.js';
import { EnrollmentSettingsController } from './enrollment-settings.controller.js';
import { EnrollmentSettingsService } from './enrollment-settings.service.js';
@Module({
  imports: [TypeOrmModule.forFeature([TenantEnrollmentSettings]), AuditModule],
  controllers: [EnrollmentSettingsController],
  providers: [EnrollmentSettingsService],
})
export class EnrollmentSettingsModule {}

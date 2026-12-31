import { Module } from '@nestjs/common';
import { AuditModule } from '../audit-logs/audit.module.js';
import { CompletionService } from './completion.service.js';
import { EnrollmentReads } from './enrollment-reads.service.js';
import { OwnershipService } from './ownership.service.js';
import { ReviewService } from './review.service.js';
import { EnrollmentRequestsController } from './enrollment-requests.controller.js';
@Module({
  imports: [AuditModule],
  controllers: [EnrollmentRequestsController],
  providers: [
    CompletionService,
    EnrollmentReads,
    OwnershipService,
    ReviewService,
  ],
  exports: [CompletionService],
})
export class EnrollmentRequestsModule {}

import { AuditModule } from '../audit-logs/audit.module.js';
import { Module } from '@nestjs/common';

import { AccountsController } from './accounts.controller.js';

import { AccountsService } from './accounts.service.js';

@Module({
  imports: [AuditModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}

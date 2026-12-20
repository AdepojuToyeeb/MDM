import { AuditModule } from '../audit-logs/audit.module.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Invitation } from '../../entities/inviitation.entity.js';

import { EmailModule } from '../email/email.module.js';
import { PasswordModule } from '../auth/password.module.js';

import { InvitationsService } from './invitations.service.js';
import { InvitationsController } from './invitations.controller.js';

@Module({
  imports: [
    AuditModule,
    ConfigModule,
    EmailModule,
    PasswordModule,
    TypeOrmModule.forFeature([Invitation]),
  ],
  controllers: [InvitationsController],
  providers: [InvitationsService],
  exports: [InvitationsService],
})
export class InvitationsModule {}

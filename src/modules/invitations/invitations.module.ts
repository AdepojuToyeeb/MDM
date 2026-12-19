import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Invitation } from '../../entities/inviitation.entity.js';

import { EmailModule } from '../email/email.module.js';
import { InvitationsService } from './invitations.service.js';
import { PasswordModule } from '../auth/password.module.js';

@Module({
  imports: [
    ConfigModule,
    EmailModule,
    PasswordModule,
    TypeOrmModule.forFeature([Invitation]),
  ],
  providers: [InvitationsService],
  exports: [InvitationsService],
})
export class InvitationsModule {}

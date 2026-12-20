import { AuditService } from '../audit-logs/audit.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { EmailService } from '../email/email.service.js';
import { PasswordService } from '../auth/services/password.service.js';
import { InvitationsService } from './invitations.service.js';

describe('InvitationsService', () => {
  let service: InvitationsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        InvitationsService,
        { provide: DataSource, useValue: {} },
        { provide: EmailService, useValue: {} },
        { provide: ConfigService, useValue: {} },
        { provide: PasswordService, useValue: {} },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

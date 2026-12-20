import { AuditService } from '../audit-logs/audit.service.js';
import { SystemRole, UserStatus } from '../../constants/index.js';
import { User } from '../../entities/user.entity.js';
import { DataSource } from 'typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from './accounts.service.js';

describe('AccountsService', () => {
  let service: AccountsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        AccountsService,
        { provide: DataSource, useValue: {} },
      ],
    }).compile();

    service = module.get<AccountsService>(AccountsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
  it('protects the last active system administrator', () => {
    const administrator = Object.assign(new User(), {
      systemRole: SystemRole.SYSTEM_ADMIN,
      status: UserStatus.ACTIVE,
    });
    expect(() =>
      service['assertNotLastAdministrator'](administrator, [administrator]),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'LAST_SYSTEM_ADMIN' }),
      }),
    );
    expect(() =>
      service['assertNotLastAdministrator'](administrator, [
        administrator,
        administrator,
      ]),
    ).not.toThrow();
  });
});

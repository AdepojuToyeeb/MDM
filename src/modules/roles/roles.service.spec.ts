import { AuditService } from '../audit-logs/audit.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { RolesService } from './roles.service.js';

describe('RolesService', () => {
  let service: RolesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        RolesService,
        { provide: DataSource, useValue: {} },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

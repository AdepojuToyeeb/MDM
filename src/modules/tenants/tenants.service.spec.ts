import { AuditService } from '../audit-logs/audit.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TenantsService } from './tenants.service.js';
import { Tenant } from '../../entities/tenant.entity.js';

describe('TenantsService', () => {
  let service: TenantsService;

  const tenantRepository = {
    create: vi.fn(),
    save: vi.fn(),
    findOneBy: vi.fn(),
    createQueryBuilder: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: AuditService, useValue: { record: vi.fn() } },
        TenantsService,
        { provide: getRepositoryToken(Tenant), useValue: tenantRepository },
      ],
    }).compile();

    service = module.get<TenantsService>(TenantsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

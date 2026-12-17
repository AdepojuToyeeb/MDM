import { Test, TestingModule } from '@nestjs/testing';
import { TenantsController } from './tenants.controller.js';
import { TenantsService } from './tenants.service.js';

describe('TenantsController', () => {
  let controller: TenantsController;

  const tenantsService = {
    create: vi.fn(),
    findOne: vi.fn(),
    findAll: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TenantsController],
      providers: [{ provide: TenantsService, useValue: tenantsService }],
    }).compile();

    controller = module.get<TenantsController>(TenantsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Permission } from '../../entities/permission.entity.js';
import { PermissionKey } from '../../constants/index.js';
import { PermissionsService } from './permissions.service.js';

describe('PermissionsService', () => {
  let service: PermissionsService;
  const permissionRepository = { find: vi.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsService,
        { provide: getRepositoryToken(Permission), useValue: permissionRepository },
      ],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns only registered permissions ordered by key', async () => {
    const permissions = [{ key: PermissionKey.ROLES_READ }];
    permissionRepository.find.mockResolvedValueOnce(permissions);

    await expect(service.findAll()).resolves.toEqual(permissions);
    const options = permissionRepository.find.mock.calls.at(-1)?.[0];
    expect(options.order).toEqual({ key: 'ASC' });
    expect(options.where.key.value).toEqual(Object.values(PermissionKey));
  });
});

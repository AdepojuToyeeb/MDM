import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';

import { Permission } from '../../entities/permission.entity.js';
import { PermissionKey } from '../../constants/index.js';

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
  ) {}

  async findAll(): Promise<Permission[]> {
    return this.permissionRepository.find({
      where: {
        key: In(Object.values(PermissionKey)),
      },
      order: {
        key: 'ASC',
      },
    });
  }
}

import {
  DeviceInventory,
  InventorySyncState,
} from '../../entities/device-inventory.entity.js';
import { DeviceRuntimeState } from '../../entities/device-runtime-state.entity.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../../entities/device.entity.js';
import { AuditModule } from '../audit-logs/audit.module.js';
import { DevicesController } from './devices.controller.js';
import { DevicesService } from './devices.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Device,
      DeviceRuntimeState,
      DeviceInventory,
      InventorySyncState,
    ]),
    AuditModule,
  ],
  controllers: [DevicesController],
  providers: [DevicesService],
})
export class DevicesModule {}

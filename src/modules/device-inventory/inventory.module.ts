import { Module } from '@nestjs/common';
import { DeviceAuthModule } from '../device-auth/device-auth.module.js';
import {
  AgentInventoryController,
  InventoryController,
} from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';
@Module({
  imports: [DeviceAuthModule],
  controllers: [AgentInventoryController, InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}

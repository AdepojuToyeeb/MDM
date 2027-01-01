import { Module } from '@nestjs/common';
import { DeviceAuthModule } from '../device-auth/device-auth.module.js';
import { HeartbeatController } from './heartbeat.controller.js';
import { HeartbeatService } from './heartbeat.service.js';
@Module({
  imports: [DeviceAuthModule],
  controllers: [HeartbeatController],
  providers: [HeartbeatService],
})
export class DeviceHeartbeatsModule {}

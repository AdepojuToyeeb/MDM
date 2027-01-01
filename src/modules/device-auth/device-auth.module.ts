import { DeviceLimits } from './body-limit.js';
import { ConfigModule } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceAuthChallenge } from '../../entities/device-auth-challenge.entity.js';
import { DeviceAuthController } from './device-auth.controller.js';
import { DeviceAuthService } from './device-auth.service.js';
import { DeviceGuard } from './device.guard.js';
import { DeviceTokens } from './device-token.service.js';
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([DeviceAuthChallenge])],
  controllers: [DeviceAuthController],
  providers: [DeviceLimits, DeviceAuthService, DeviceGuard, DeviceTokens],
  exports: [DeviceGuard, DeviceAuthService],
})
export class DeviceAuthModule {}

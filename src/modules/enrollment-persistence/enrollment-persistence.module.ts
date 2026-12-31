import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentChallenge } from '../../entities/device-enrollment-challenge.entity.js';
import { DeviceEnrollment } from '../../entities/device-enrollment.entity.js';
import { DeviceCredential } from '../../entities/device-credential.entity.js';
import { DeviceOwnershipClaim } from '../../entities/device-ownership-claim.entity.js';
@Module({
  imports: [
    TypeOrmModule.forFeature([
      DeviceEnrollmentRequest,
      DeviceEnrollmentChallenge,
      DeviceEnrollment,
      DeviceCredential,
      DeviceOwnershipClaim,
    ]),
  ],
})
export class EnrollmentPersistenceModule {}

export enum DevicePlatform {
  ANDROID = 'ANDROID',
}

export enum DeviceManagementProvider {
  CUSTOM_AGENT = 'CUSTOM_AGENT',
}

export enum DeviceStatus {
  PENDING_ENROLLMENT = 'PENDING_ENROLLMENT',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DECOMMISSIONING = 'DECOMMISSIONING',
  DECOMMISSIONED = 'DECOMMISSIONED',
}

export enum DeviceDecommissionReason {
  RETIRED = 'RETIRED',
  DAMAGED = 'DAMAGED',
  LOST = 'LOST',
  STOLEN = 'STOLEN',
  SOLD = 'SOLD',
  TRANSFERRED = 'TRANSFERRED',
  OTHER = 'OTHER',
}

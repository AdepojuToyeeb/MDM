import { connectivity } from '../connectivity.js';
import type { DeviceRuntimeState } from '../../../entities/device-runtime-state.entity.js';
import type { Device } from '../../../entities/device.entity.js';
import type {
  DeviceResponseDto,
  ListedDeviceDto,
} from '../dto/device-response.dto.js';
export function toDeviceResponse(device: Device) {
  return {
    id: device.id,
    tenantId: device.tenantId,
    name: device.name,
    serialNumber: device.serialNumber,
    assetTag: device.assetTag,
    manufacturer: device.manufacturer,
    model: device.model,
    description: device.description,
    platform: device.platform,
    managementProvider: device.managementProvider,
    status: device.status,
    firstEnrolledAt: device.firstEnrolledAt,
    lastSeenAt: device.lastSeenAt,
    decommissionedAt: device.decommissionedAt,
    decommissionedBy: device.decommissionedBy,
    decommissionReason: device.decommissionReason,
    decommissionNotes: device.decommissionNotes,
    createdAt: device.createdAt,
    updatedAt: device.updatedAt,
  } satisfies DeviceResponseDto;
}
type Observed = Device & { runtime?: DeviceRuntimeState | null };
export function toDeviceDetail(device: Observed, now: Date) {
  const r = device.runtime;
  return {
    ...toDeviceResponse(device),
    connectivityStatus: connectivity(device.lastSeenAt, now),
    runtimeState: r
      ? {
          batteryLevel: r.batteryLevel,
          charging: r.charging,
          networkType: r.networkType,
          agentVersion: r.agentVersion,
          updatedAt: r.updatedAt,
        }
      : null,
  };
}
export function toListedDevice(device: Observed, now: Date): ListedDeviceDto {
  if (!device.tenant) throw new Error('Device tenant was not loaded');
  return {
    ...toDeviceDetail(device, now),
    tenant: { id: device.tenant.id, name: device.tenant.name },
  };
}

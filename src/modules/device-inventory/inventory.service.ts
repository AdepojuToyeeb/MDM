import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  DeviceInventory,
  InventorySyncState,
} from '../../entities/device-inventory.entity.js';
import { DeviceEnrollment } from '../../entities/device-enrollment.entity.js';
import { Device } from '../../entities/device.entity.js';
import {
  DeviceEnrollmentStatus,
  PermissionKey,
} from '../../constants/index.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import type { TenantAccessContext } from '../../common/types/tenants.type.js';
import type { DeviceIdentity } from '../device-auth/device-auth.dto.js';
import {
  DeviceAuthService,
  deviceFailure,
} from '../device-auth/device-auth.service.js';
import { HeartbeatLimit } from '../device-heartbeats/heartbeat.service.js';
import { decisionTime } from '../enrollment-persistence/decision-time.js';
import {
  fields,
  type Section,
  type Report,
  type InventoryOverview,
} from './inventory.dto.js';
import { decide, normalize } from './protocol.js';

const prefixes = {
  HARDWARE: 'hardware',
  OPERATING_SYSTEM: 'os',
  SECURITY: 'security',
} as const;
export function observation(
  section: Section,
  row: DeviceInventory | null,
  states: InventorySyncState[],
) {
  const state = states.find((s) => s.section === section);
  const data: Record<string, unknown> = {};
  if (row && state)
    for (const key of fields[section])
      if (row[key] != null) data[key] = row[key];
  return {
    section,
    collectionStatus: state?.collectionStatus ?? 'NEVER_REPORTED',
    acceptedRevision: state?.acceptedRevision ?? null,
    observedAt: state?.observedAt ?? null,
    receivedAt: state?.receivedAt ?? null,
    lastSuccessfulCollectionAt: state?.lastSuccessfulCollectionAt ?? null,
    lastCompleteCollectionAt: state?.lastCompleteCollectionAt ?? null,
    lastSuccessfulObservedAt: row?.[`${prefixes[section]}ObservedAt`] ?? null,
    limitations: state?.limitations ?? [],
    observedFields: state?.observedFields ?? [],
    data,
  };
}

@Injectable()
export class InventoryService {
  private readonly writes = new HeartbeatLimit();
  private readonly reads = new HeartbeatLimit();
  constructor(
    private readonly db: DataSource,
    private readonly auth: DeviceAuthService,
  ) {}
  async accept(identity: DeviceIdentity, section: Section, body: Report) {
    this.writes.take(identity.deviceId, Date.now());
    const { data, ...report } = normalize(section, body);
    return this.db
      .transaction(async (m) => {
        // Live binding locks serialize even first submissions without a snapshot row.
        const { tenantId, deviceId, enrollmentId, installationId } =
          await this.auth.current(identity, m);
        const binding = { tenantId, deviceId, enrollmentId, installationId };
        const key = { ...binding, section };
        const previous = await m.findOneBy(InventorySyncState, key);
        const acceptedRevision = body.revision;
        const result = decide(
          previous,
          acceptedRevision,
          report.acceptedPayloadDigest,
        );
        if (previous && result === 'ALREADY_ACCEPTED')
          return {
            section,
            acceptedRevision,
            result,
            receivedAt: previous.receivedAt,
          };
        const current = await m.findOne(DeviceInventory, {
          where: { deviceId, tenantId },
          select: { enrollmentId: true },
        });
        const receivedAt = await decisionTime(m);
        const usable = report.observedFields.length > 0;
        const prefix = prefixes[section];
        const patch = usable
          ? {
              ...data,
              [prefix + 'ObservedAt']: report.observedAt,
              [prefix + 'ReceivedAt']: receivedAt,
              updatedAt: receivedAt,
            }
          : {};
        if (current?.enrollmentId !== enrollmentId) {
          if (current) await m.delete(DeviceInventory, { tenantId, deviceId });
          await m.insert(DeviceInventory, {
            ...binding,
            createdAt: receivedAt,
            updatedAt: receivedAt,
            ...patch,
          });
        } else if (usable) await m.update(DeviceInventory, binding, patch);
        const state = {
          ...report,
          acceptedRevision,
          receivedAt,
          collectionStatus: body.collectionStatus,
          schemaVersion: body.schemaVersion,
          updatedAt: receivedAt,
          ...(usable ? { lastSuccessfulCollectionAt: receivedAt } : {}),
          ...(body.collectionStatus === 'COMPLETE'
            ? { lastCompleteCollectionAt: receivedAt }
            : {}),
        };
        if (previous) await m.update(InventorySyncState, key, state);
        else
          await m.insert(InventorySyncState, {
            ...key,
            ...state,
            createdAt: receivedAt,
          });
        return { section, acceptedRevision, result, receivedAt };
      })
      .catch(deviceFailure);
  }
  async sync({
    deviceId,
    enrollmentId,
    tenantId,
    installationId,
  }: DeviceIdentity) {
    this.reads.take(deviceId, Date.now());
    const sections = await this.db.manager
      .find(InventorySyncState, {
        where: { deviceId, enrollmentId, tenantId, installationId },
        select: {
          section: true,
          schemaVersion: true,
          acceptedRevision: true,
          collectionStatus: true,
          receivedAt: true,
          lastCompleteCollectionAt: true,
        },
        order: { section: 'ASC' },
      })
      .catch(deviceFailure);
    return { sections };
  }
  async read(
    context: TenantAccessContext,
    id: string,
  ): Promise<InventoryOverview> {
    assertPermission(context, PermissionKey.DEVICE_INVENTORY_READ);
    const tenantId = context.tenantId;
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const device = await m.findOneBy(Device, { id, tenantId });
      if (!device)
        throw new NotFoundException({
          code: 'DEVICE_NOT_FOUND',
          message: 'Device not found',
        });
      const deviceId = device.id;
      const enrollment = await m.findOneBy(DeviceEnrollment, {
        tenantId,
        deviceId,
        status: DeviceEnrollmentStatus.ACTIVE,
      });
      const row = enrollment
        ? await m.findOneBy(DeviceInventory, {
            tenantId,
            deviceId,
            enrollmentId: enrollment.id,
          })
        : null;
      const states = row
        ? await m.findBy(InventorySyncState, {
            tenantId,
            deviceId,
            enrollmentId: row.enrollmentId,
          })
        : [];
      return {
        deviceId,
        hardware: observation('HARDWARE', row, states),
        os: observation('OPERATING_SYSTEM', row, states),
        security: observation('SECURITY', row, states),
      };
    });
  }
}

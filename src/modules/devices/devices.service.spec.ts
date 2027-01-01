import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DataSource, QueryFailedError } from 'typeorm';
import { Device } from '../../entities/device.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import {
  DeviceStatus,
  PermissionKey,
  SystemRole,
  SortOrder,
} from '../../constants/index.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { DevicesService } from './devices.service.js';
import {
  CreateDeviceDto,
  normalizeIdentifier,
} from './dto/create-device.dto.js';
import { UpdateDeviceDto } from './dto/update-device.dto.js';
import { ListDevicesDto, DeviceSortField } from './dto/list-devices.dto.js';
import { toListedDevice, toDeviceResponse } from './mapper/device.mapper.js';

describe('device identifiers', () => {
  it.each([
    ['sam001', 'SAM001'],
    [' aB-0_1 /+.% ! ', 'AB-0_1 /+.% !'],
    ['\tA', 'A'],
    ['a\n', 'A'],
    [null, null],
    [undefined, undefined],
  ])('normalizes %s', (input, expected) =>
    expect(normalizeIdentifier(input)).toBe(expected),
  );
  it.each(['', '   ', 23, false, [], {}, '模型', 'ß', 'abc\tdef', '\0'])(
    'rejects %j',
    (value) => {
      const dto = plainToInstance(CreateDeviceDto, {
        name: 'Tablet',
        serialNumber: value,
        assetTag: value,
      });
      expect(validateSync(dto).map((error) => error.property)).toEqual([
        'serialNumber',
        'assetTag',
      ]);
    },
  );
  it.each([
    ['assetTag', 100],
    ['serialNumber', 150],
  ] as const)('checks %s length after trimming', (field, max) => {
    const dto = (length: number) =>
      plainToInstance(CreateDeviceDto, {
        name: 'Tablet',
        [field]: ' ' + 'a'.repeat(length) + ' ',
      });
    expect(validateSync(dto(max))).toEqual([]);
    expect(validateSync(dto(max + 1))).toHaveLength(1);
  });
});

describe('DevicesService', () => {
  const context = {
    userId: 'actor',
    tenantId: 'tenant',
    systemRole: SystemRole.NONE,
    requestId: 'request',
    permissions: [
      PermissionKey.DEVICES_CREATE,
      PermissionKey.DEVICES_READ,
      PermissionKey.DEVICES_UPDATE,
    ],
  };
  function fixture() {
    const db = new DataSource({ type: 'postgres' });
    const manager = db.createEntityManager();
    const audit = new AuditService(db);
    const record = vi.spyOn(audit, 'record').mockResolvedValue(undefined);
    const service = new DevicesService(db, audit);
    const tenant = Object.assign(new Tenant(), {
      id: 'tenant',
      name: 'Tenant',
      slug: 'internal',
    });
    const device: Device = Object.assign(new Device(), {
      id: 'device',
      tenantId: 'tenant',
      name: 'Desk',
      tenant,
      serialNumber: 'SAM',
      description: 'Original',
      status: DeviceStatus.PENDING_ENROLLMENT,
      firstEnrolledAt: null,
      deletedAt: null,
    });
    const repository = manager.getRepository(Device);
    vi.spyOn(db, 'transaction').mockImplementation(
      async (...args: unknown[]) => {
        const callback = args.at(-1);
        if (typeof callback !== 'function') throw Error('Missing transaction');
        return callback(manager);
      },
    );
    vi.spyOn(manager.getRepository(Tenant), 'findOne').mockResolvedValue(
      tenant,
    );
    const find = vi.spyOn(repository, 'findOne').mockResolvedValue(device);
    const update = vi
      .spyOn(repository, 'update')
      .mockResolvedValue({ raw: [], generatedMaps: [], affected: 1 });
    vi.spyOn(repository, 'create').mockImplementation((values) =>
      Object.assign(new Device(), values),
    );
    const save = vi
      .spyOn(repository, 'save')
      .mockImplementation(async (values) =>
        Object.assign(new Device(), values, { id: 'device' }),
      );
    return { db, service, device, manager, record, save, find, update };
  }
  it('registers in the verified tenant and audits with the transaction manager', async () => {
    const { service, manager, record } = fixture();
    expect(await service.create(context, { name: 'Desk' })).toMatchObject({
      tenantId: 'tenant',
      name: 'Desk',
      platform: 'ANDROID',
      managementProvider: 'CUSTOM_AGENT',
      status: 'PENDING_ENROLLMENT',
      assetTag: null,
      firstEnrolledAt: null,
    });
    expect(record).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        resourceId: 'device',
        action: 'DEVICE_REGISTERED',
      }),
    );
  });
  it('blocks unprivileged writes and reads', async () => {
    const { service, record, save } = fixture();
    const denied = { ...context, permissions: [] };
    for (const attempt of [
      () => service.create(denied, { name: 'Desk' }),
      () => service.update(denied, 'device', { name: 'New' }),
      () => service.findOne(denied, 'device'),
      () =>
        service.findAll({ ...denied, kind: 'tenant' }, new ListDevicesDto()),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ status: 403 });
    }
    expect(record).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
  it('scopes detail and reports missing devices', async () => {
    const { service, manager } = fixture();
    const find = vi
      .spyOn(manager.getRepository(Device), 'findOne')
      .mockResolvedValue(null);
    await expect(service.findOne(context, 'device')).rejects.toMatchObject({
      response: { code: 'DEVICE_NOT_FOUND' },
    });
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant', id: 'device' } }),
    );
  });
  it.each([
    ['uq_devices_tenant_serial_number', 'DEVICE_SERIAL_NUMBER_ALREADY_EXISTS'],
    ['uq_devices_tenant_asset_tag', 'DEVICE_ASSET_TAG_ALREADY_EXISTS'],
    ['other', null],
  ])('only translates the expected constraint %s', async (constraint, code) => {
    const { service, save } = fixture();
    const error = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error(), { code: '23505', constraint }),
    );
    save.mockRejectedValue(error);
    const result = expect(service.create(context, { name: 'Desk' })).rejects;
    if (code) await result.toMatchObject({ response: { code } });
    else await result.toBe(error);
  });
  it('updates only changed fields under a scoped lock', async () => {
    const { service, manager, record, update, find } = fixture();
    await service.update(context, 'device', {
      name: 'New',
      description: null,
      serialNumber: 'SAM',
    });
    expect(find).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', id: 'device' },
      lock: { mode: 'pessimistic_write' },
    });
    expect(update).toHaveBeenCalledWith(
      { tenantId: 'tenant', id: 'device' },
      { name: 'New', description: null },
    );
    expect(record).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        metadata: { changedFields: ['name', 'description'] },
      }),
    );
  });
  it('distinguishes empty, unchanged, enrolled and retired edits', async () => {
    const { device, service, record, update } = fixture();
    device.firstEnrolledAt = new Date();
    const patch = (values: object) =>
      service.update(
        context,
        'device',
        plainToInstance(UpdateDeviceDto, values),
      );
    await patch({ serialNumber: ' sam ' });
    await expect(patch({})).rejects.toMatchObject({
      response: { code: 'NO_FIELDS_TO_UPDATE' },
    });
    await expect(patch({ serialNumber: 'new' })).rejects.toMatchObject({
      response: { code: 'DEVICE_SERIAL_NUMBER_IMMUTABLE' },
    });
    device.status = DeviceStatus.DECOMMISSIONED;
    await expect(patch({ name: 'New' })).rejects.toMatchObject({
      response: { code: 'DEVICE_NOT_EDITABLE' },
    });
    expect(update).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it('propagates audit failures', async () => {
    const { service, record } = fixture();
    record.mockRejectedValue(new Error('Audit failure'));
    await expect(service.create(context, { name: 'Desk' })).rejects.toThrow(
      'Audit failure',
    );
  });
  it('maps only public fields, including a compact tenant on lists', () => {
    const { device } = fixture();
    const result = toDeviceResponse(device);
    expect(result).toMatchObject({
      name: 'Desk',
      serialNumber: 'SAM',
      firstEnrolledAt: null,
    });
    for (const field of ['deletedAt', 'tenant', 'decommissioner'])
      expect(result).not.toHaveProperty(field);
    expect(toListedDevice(device, new Date()).tenant).toEqual({
      id: 'tenant',
      name: 'Tenant',
    });
  });
  it('binds combined filters, escapes patterns and orders pages deterministically', async () => {
    const { db, service, manager } = fixture();
    vi.spyOn(manager, 'query').mockResolvedValue([{ instant: new Date() }]);
    const qb = db.createQueryBuilder();
    vi.spyOn(qb, 'leftJoinAndMapOne').mockReturnThis();
    vi.spyOn(
      manager.getRepository(Device),
      'createQueryBuilder',
    ).mockReturnValue(qb);
    vi.spyOn(qb, 'innerJoin').mockReturnThis();
    vi.spyOn(qb, 'addSelect').mockReturnThis();
    const andWhere = vi.spyOn(qb, 'andWhere').mockReturnThis();
    const orderBy = vi.spyOn(qb, 'orderBy').mockReturnThis();
    const addOrderBy = vi.spyOn(qb, 'addOrderBy').mockReturnThis();
    const limit = vi.spyOn(qb, 'limit').mockReturnThis();
    const offset = vi.spyOn(qb, 'offset').mockReturnThis();
    vi.spyOn(qb, 'getManyAndCount').mockResolvedValue([[], 0]);
    const scope = { ...context, kind: 'tenant' as const };
    const query = new ListDevicesDto();
    await service.findAll(scope, query);
    expect(orderBy).toHaveBeenCalledWith(
      'device.createdAt',
      'DESC',
      'NULLS LAST',
    );
    await service.findAll(scope, {
      page: 3,
      limit: 5,
      manufacturer: 'AB',
      search: '%_!',
      status: DeviceStatus.ACTIVE,
      sortBy: DeviceSortField.MODEL,
      sortOrder: SortOrder.ASC,
    });
    expect(orderBy).toHaveBeenCalledWith('device.model', 'ASC', 'NULLS LAST');
    expect(addOrderBy).toHaveBeenCalledWith('device.id', 'ASC');
    expect(offset).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(5);
    for (const params of [
      { tenantId: 'tenant' },
      { manufacturer: 'AB' },
      { status: 'ACTIVE' },
      { pattern: '%!%!_!!%' },
    ])
      expect(andWhere).toHaveBeenCalledWith(expect.any(String), params);
  });
});

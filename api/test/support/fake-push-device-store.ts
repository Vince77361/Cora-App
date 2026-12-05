import type {
  PushDevice,
  PushDeviceStore,
} from '../../src/core/integrations/push/push-device-store';

// 손으로 쓴 메모리 기기 저장소. 지운 기기 ID를 기록해 테스트가 확인한다.
export class FakePushDeviceStore implements PushDeviceStore {
  readonly removed: string[] = [];
  private readonly devices: Array<PushDevice & { userId: string }> = [];

  add(
    userId: string,
    token: string,
    platform: 'IOS' | 'ANDROID' = 'ANDROID',
  ): PushDevice {
    const device = { id: `device-${this.devices.length + 1}`, token, platform };
    this.devices.push({ userId, ...device });
    return device;
  }

  listForUser(userId: string): Promise<PushDevice[]> {
    return Promise.resolve(
      this.devices
        .filter((d) => d.userId === userId && !this.removed.includes(d.id))
        .map(({ id, token, platform }) => ({ id, token, platform })),
    );
  }

  removeById(id: string): Promise<void> {
    this.removed.push(id);
    return Promise.resolve();
  }
}

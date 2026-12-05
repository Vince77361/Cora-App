import { Injectable } from '@nestjs/common';
import { DevicePlatform } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import {
  PushDevice,
  PushDeviceStore,
} from '../../core/integrations/push/push-device-store';
import { DevicesRepository } from './devices.repository';

// 한 사용자가 가질 수 있는 기기 수. 넘으면 가장 오래 안 쓴 기기부터 지운다.
export const MAX_DEVICES_PER_USER = 10;

// 컨트롤러가 쓰는 등록·해제와, 푸시 어댑터가 쓰는 PushDeviceStore(목록·정리)를 함께 낸다.
@Injectable()
export class DevicesService extends PushDeviceStore {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async register(
    userId: string,
    input: { token: string; platform: DevicePlatform },
  ): Promise<void> {
    await this.devices.upsert(
      userId,
      input.token,
      input.platform,
      this.clock.now(),
    );
    await this.devices.pruneOldest(userId, MAX_DEVICES_PER_USER);
  }

  // 로그아웃 직전에 부른다. 없는 토큰이어도 같은 결과다.
  unregister(userId: string, token: string): Promise<void> {
    return this.devices.deleteByToken(userId, token);
  }

  async listForUser(userId: string): Promise<PushDevice[]> {
    return this.devices.listForUser(userId);
  }

  removeById(id: string): Promise<void> {
    return this.devices.deleteById(id);
  }
}

import { Logger } from '@nestjs/common';
import { PushDeviceStore } from './push-device-store';
import { PushData, PushPort } from './push.port';

export class FakePushAdapter extends PushPort {
  private readonly logger = new Logger(FakePushAdapter.name);

  // devices가 있으면 그 사용자의 기기 수를 로그에 남긴다(실제 어댑터가 보낼 기기 수와 같다). 기기 토큰은 읽지도 남기지도 않는다.
  constructor(private readonly devices?: PushDeviceStore) {
    super();
  }

  async send(input: {
    userId: string;
    title: string;
    body: string;
    data?: PushData;
  }): Promise<void> {
    const count = this.devices
      ? ` devices=${(await this.devices.listForUser(input.userId)).length}`
      : '';
    // 본문에는 개인정보가 들어갈 수 있어 로그에 남기지 않는다. data는 ID와 종류뿐이라 함께 남긴다.
    const data = input.data ? ` data=${JSON.stringify(input.data)}` : '';
    this.logger.log(
      `푸시(가짜) userId=${input.userId}${count} title=${input.title}${data}`,
    );
  }
}

import { Global, Module } from '@nestjs/common';
import { PushDeviceStore } from '../../core/integrations/push/push-device-store';
import { DevicesController } from './devices.controller';
import { DevicesDeletionParticipant } from './devices-deletion.participant';
import { DevicesRepository } from './devices.repository';
import { DevicesService } from './devices.service';

// 푸시 기기 토큰. 어댑터(core/integrations/push)는 이 모듈의 PushDeviceStore 포트로만 기기를 읽는다.
// IntegrationsModule이 이 모듈을 import하면 DB(PrismaService)가 없는 시험(작업 큐 등)까지 따라와야 해서, 전역으로 두고
// IntegrationsModule은 포트를 optional로 받는다. 이 모듈은 IntegrationsModule을 import하지 않아 순환도 없다.
@Global()
@Module({
  controllers: [DevicesController],
  providers: [
    // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
    DevicesDeletionParticipant,
    DevicesRepository,
    DevicesService,
    { provide: PushDeviceStore, useExisting: DevicesService },
  ],
  exports: [PushDeviceStore],
})
export class DevicesModule {}

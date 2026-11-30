import { Injectable } from '@nestjs/common';
import type { JobPayload } from '../../../core/jobs/job-scheduler';
import { OffersService } from '../offers.service';
import { offerIdOf } from './offer-job-payload';

// 결제 기한 작업. 읽을 때 만료와 같은 길(서비스의 정리)로 오퍼를 만료하고 협업을 취소한다.
// 수락된 오퍼의 방에는 협업이 붙어 있어, 결제 기한으로 끝나도 방은 닫지 않는다(공통 9장: 협업이 있는 방은 차단으로만 닫힌다).
@Injectable()
export class PaymentDueExpiryHandler {
  constructor(private readonly offers: OffersService) {}

  async run(payload: JobPayload): Promise<void> {
    await this.offers.expireUnpaid(offerIdOf(payload));
  }
}

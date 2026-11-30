import { ApiProperty } from '@nestjs/swagger';
import { CreatorSummaryModel } from '../../../accounts/creators/dto/creator-profile.model';
import { OFFER_VIEWS } from '../../offers/offer-rules';
import type { OfferView } from '../../offers/offer-rules';

// 입찰 결과(B7) 한 줄. 거절 이유는 광고주에게 보이지 않아 싣지 않는다(설계 B12).
export class BidResultModel {
  @ApiProperty({ format: 'uuid' })
  offerId!: string;

  @ApiProperty({ type: CreatorSummaryModel })
  creator!: CreatorSummaryModel;

  @ApiProperty({ type: 'integer', description: '입찰 금액(원).' })
  amount!: number;

  @ApiProperty({
    enum: OFFER_VIEWS,
    enumName: 'OfferView',
    description:
      '광고주에게 보이는 상태. 거절은 되돌리기 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다.',
  })
  view!: OfferView;

  @ApiProperty({
    description:
      '수락된 협업의 결제가 승인됐으면 true. 그 뒤 환급·취소가 있어도 true다.',
  })
  paid!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '수락돼 만들어진 협업의 id. 수락 전이면 null.',
  })
  collaborationId!: string | null;

  @ApiProperty({
    format: 'date-time',
    description: '크리에이터의 응답 기한(보낸 때부터 2일, ISO 8601).',
  })
  respondDueAt!: string;

  @ApiProperty({ format: 'date-time', description: '보낸 시각(ISO 8601).' })
  sentAt!: string;
}

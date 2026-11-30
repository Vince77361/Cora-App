import { ApiProperty } from '@nestjs/swagger';
import { CreatorSummaryModel } from '../../../accounts/creators/dto/creator-profile.model';
import { OfferTermsModel } from '../../../accounts/stores/dto/offer-terms.model';
import { OFFER_VIEWS } from '../offer-rules';
import type { OfferView } from '../offer-rules';

// 사장님이 보는 보낸 오퍼 한 줄.
export class SentOfferModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '수락돼 만들어진 협업의 id. 수락 전이면 null.',
  })
  collaborationId!: string | null;

  @ApiProperty({ type: CreatorSummaryModel })
  creator!: CreatorSummaryModel;

  @ApiProperty({ type: OfferTermsModel })
  terms!: OfferTermsModel;

  @ApiProperty({
    type: 'integer',
    description: '최신 판본의 번호. 수락은 이 번호와 함께 보낸다.',
  })
  version!: number;

  @ApiProperty({
    description:
      '사장님이 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.',
  })
  myTurn!: boolean;

  @ApiProperty({
    enum: OFFER_VIEWS,
    enumName: 'OfferView',
    description:
      '사장님에게 보이는 상태. 거절은 30초가 지나야 DECLINED로 보이고 그전에는 WAITING이다.',
  })
  view!: OfferView;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: '수락됐고 아직 결제 기한 전일 때 남은 날(올림). 아니면 null.',
  })
  paymentDaysLeft!: number | null;

  @ApiProperty({ format: 'date-time', description: '보낸 시각(ISO 8601).' })
  sentAt!: string;

  @ApiProperty({
    description:
      '받는 쪽이 최신 판본을 봤으면 true("상대가 봤어요"). 최신 판본을 쓴 쪽에게만 값이 있고, 받는 쪽에게는 늘 false다. 새 판본이 나오면 다시 false가 된다.',
  })
  seenByCounterpart!: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      '받는 쪽이 최신 판본을 처음 본 시각(ISO 8601). seenByCounterpart가 false면 null.',
  })
  seenAt!: string | null;
}

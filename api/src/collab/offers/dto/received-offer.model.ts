import { ApiProperty } from '@nestjs/swagger';
import { OfferKind } from '@prisma/client';
import { OfferTermsModel } from '../../../accounts/stores/dto/offer-terms.model';
import { StoreSummaryModel } from '../../../accounts/stores/dto/store-public.model';
import { OFFER_VIEWS, REQUIRED_CONNECTIONS } from '../offer-rules';
import type { OfferView, RequiredConnection } from '../offer-rules';

// 크리에이터가 보는 받은 오퍼 한 장.
export class ReceivedOfferModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: '수락돼 만들어진 협업의 id. 수락 전이면 null.',
  })
  collaborationId!: string | null;

  @ApiProperty({ type: StoreSummaryModel })
  store!: StoreSummaryModel;

  @ApiProperty({ type: String, nullable: true })
  storeIntro!: string | null;

  @ApiProperty({ type: String, nullable: true })
  bestShootingTime!: string | null;

  @ApiProperty({ type: OfferTermsModel })
  terms!: OfferTermsModel;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2026-12-20',
    description:
      '최신 판본의 합의 납품일(한국 날짜, YYYY-MM-DD). 비어 있으면 결제 후 14일이라 null이다.',
  })
  deliveryDueDate!: string | null;

  @ApiProperty({
    type: 'integer',
    description: '최신 판본의 번호. 수락은 이 번호와 함께 보낸다.',
  })
  version!: number;

  @ApiProperty({
    description:
      '크리에이터가 응답할 차례이면 true. 답을 기다리는 오퍼에만 해당한다.',
  })
  myTurn!: boolean;

  @ApiProperty({
    enum: OFFER_VIEWS,
    enumName: 'OfferView',
    description: '크리에이터에게 보이는 상태. 거절은 바로 DECLINED로 보인다.',
  })
  view!: OfferView;

  @ApiProperty({ format: 'date-time', description: '도착한 시각(ISO 8601).' })
  receivedAt!: string;

  @ApiProperty({
    enum: OfferKind,
    enumName: 'OfferKind',
    description:
      '오퍼의 종류. STANDARD: 보통 오퍼. BID: 빠른 입찰(응답 기한 2일, 조건을 바꿀 수 없어 수락·거절만 한다).',
  })
  kind!: OfferKind;

  @ApiProperty({
    format: 'date-time',
    description:
      '가장 새 판본의 응답 기한(ISO 8601). 이 시각이 지나면 만료된다. 입찰은 받은 때부터 2일, 보통 오퍼는 7일이다.',
  })
  respondDueAt!: string;

  @ApiProperty({
    description: '방금 거절해 30초 안에 되돌릴 수 있으면 true.',
  })
  canUndoDecline!: boolean;

  @ApiProperty({
    description:
      '릴스·카드뉴스의 조회수 보상을 받으려면 인스타그램 연동이 필요한데 아직 연동하지 않았으면 true. true인 오퍼는 수락할 수 없다. 기다리는 중(WAITING)이 아닌 오퍼는 항상 false.',
  })
  needsInstagram!: boolean;

  @ApiProperty({
    enum: REQUIRED_CONNECTIONS,
    enumName: 'RequiredConnection',
    nullable: true,
    description:
      '이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null.',
  })
  requiredConnection!: RequiredConnection | null;
}
